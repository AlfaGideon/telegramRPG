import {
  createWorldEvent,
  damageWorldBoss,
  deleteWorldEvent,
  endWorldBoss,
  getActivityChart,
  getDashboard,
  getGameSettings,
  getLocationStats,
  getTopPlayers,
  getWorldBoss,
  getWorldCounts,
  getWorldSummary,
  listAudit,
  listWorldEvents,
  spawnWorldBoss,
  writeAudit,
} from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth, requireRole } from '../auth-guard';
import { botStatus, broadcast } from '../bot/manager';

const AUDIENCES = ['all', 'online', 'premium', 'with_character'] as const;
type Audience = (typeof AUDIENCES)[number];

export async function overviewRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/dashboard', { preHandler: requireAuth }, async () => ({
    ...getDashboard(),
    bot: botStatus(),
    chart: getActivityChart(24),
    top: getTopPlayers(5),
    locations: getLocationStats().slice(0, 5),
    world: getWorldBoss(),
  }));

  app.get('/api/world', { preHandler: requireAuth }, async () => {
    const summary = getWorldSummary();
    return {
      online: summary.online,
      boss: getWorldBoss(),
      events: listWorldEvents(30),
      locations: getLocationStats(),
      counts: getWorldCounts(),
      settings: getGameSettings(),
    };
  });

  app.get('/api/audit', { preHandler: requireAuth }, async (request) => {
    const query = request.query as { limit?: string };
    const limit = Number(query.limit ?? 100);
    return { audit: listAudit(Number.isFinite(limit) ? limit : 100) };
  });

  app.post(
    '/api/world/boss',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const name = String(body.name ?? '').trim();
      const hp = Number(body.hp);
      const maxHp = Number(body.maxHp ?? hp);
      if (!name || !Number.isFinite(hp) || !Number.isFinite(maxHp)) {
        return reply.code(400).send({ error: 'Укажите имя и HP босса' });
      }
      if (hp <= 0 || maxHp <= 0 || maxHp > 100_000_000) {
        return reply.code(400).send({ error: 'Некорректное HP' });
      }
      const boss = spawnWorldBoss({
        name,
        hp,
        maxHp,
        note: body.note ? String(body.note) : undefined,
      });
      writeAudit(request.admin!.id, 'world.boss.spawn', 'world', null, boss);
      return { boss };
    },
  );

  app.post(
    '/api/world/boss/damage',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const amount = Math.trunc(Number(body.amount));
      if (!Number.isFinite(amount) || amount <= 0) {
        return reply.code(400).send({ error: 'Укажите урон' });
      }
      const boss = damageWorldBoss(amount);
      if (!boss) {
        return reply.code(404).send({ error: 'Босс ещё не пробуждён' });
      }
      writeAudit(request.admin!.id, 'world.boss.damage', 'world', null, {
        amount,
        hp: boss.hp,
      });
      return { boss };
    },
  );

  app.delete(
    '/api/world/boss',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      if (!endWorldBoss()) {
        return reply.code(404).send({ error: 'Босс уже спит' });
      }
      writeAudit(request.admin!.id, 'world.boss.end', 'world', null);
      return { ok: true };
    },
  );

  app.get('/api/world/events', { preHandler: requireAuth }, async () => ({
    events: listWorldEvents(50),
  }));

  app.post(
    '/api/world/events',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const title = String(body.title ?? '').trim();
      const message = String(body.message ?? '').trim();
      if (!title || !message) {
        return reply.code(400).send({ error: 'Укажите заголовок и текст' });
      }
      const event = createWorldEvent({
        title,
        message,
        kind: body.kind ? String(body.kind) : 'event',
      });
      writeAudit(request.admin!.id, 'world.event.create', 'world', event.id, {
        title,
      });
      return { event, events: listWorldEvents(50) };
    },
  );

  app.delete(
    '/api/world/events/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const { id } = request.params as { id: string };
      if (!deleteWorldEvent(Number(id))) {
        return reply.code(404).send({ error: 'Событие не найдено' });
      }
      writeAudit(request.admin!.id, 'world.event.delete', 'world', id);
      return { ok: true, events: listWorldEvents(50) };
    },
  );

  app.post(
    '/api/world/broadcast',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const message = String(body.message ?? '').trim();
      const audience = AUDIENCES.includes(body.audience as Audience)
        ? (body.audience as Audience)
        : 'all';

      if (message.length < 1 || message.length > 1000) {
        return reply
          .code(400)
          .send({ error: 'Сообщение должно быть от 1 до 1000 символов' });
      }

      try {
        const result = await broadcast(message, audience);
        writeAudit(
          request.admin!.id,
          'world.broadcast',
          'world',
          null,
          { message, audience, ...result },
        );
        return { ...result, audience };
      } catch (error) {
        return reply.code(409).send({
          error: error instanceof Error ? error.message : 'Ошибка рассылки',
        });
      }
    },
  );
}
