import {
  deleteFlag,
  deleteItem,
  deletePlayer,
  getPlayer,
  getPlayerDetail,
  grantGold,
  grantItem,
  grantXp,
  healPlayer,
  listItems,
  listPlayers,
  logActivity,
  purgeDemoPlayers,
  resetProgress,
  setBanStatus,
  setFlag,
  setNotes,
  setPremium,
  teleportPlayer,
  updatePlayer,
  upsertItem,
  writeAudit,
  type PlayerUpdate,
} from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth, requireRole } from '../auth-guard';
import { sendMessageToPlayer } from '../bot/manager';

function isSuperadmin(role: string): boolean {
  return role === 'superadmin';
}

export async function playerRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/players', { preHandler: requireAuth }, async (request) => {
    const query = request.query as {
      search?: string;
      status?: string;
      sort?: string;
      order?: string;
      limit?: string;
      offset?: string;
    };
    const status = ['all', 'online', 'banned', 'active', 'no_character'].includes(
      query.status ?? '',
    )
      ? (query.status as 'all' | 'online' | 'banned' | 'active' | 'no_character')
      : 'all';
    const sort = ['last_seen', 'created', 'level', 'gold'].includes(
      query.sort ?? '',
    )
      ? (query.sort as 'last_seen' | 'created' | 'level' | 'gold')
      : 'last_seen';
    const order = query.order === 'asc' ? 'asc' : 'desc';
    const limit = Number(query.limit ?? 100);
    const offset = Number(query.offset ?? 0);

    return listPlayers({
      search: typeof query.search === 'string' ? query.search : '',
      status,
      sort,
      order,
      limit: Number.isFinite(limit) ? limit : 100,
      offset: Number.isFinite(offset) ? offset : 0,
    });
  });

  app.get(
    '/api/players/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const player = getPlayerDetail(Number(id));
      if (!player) {
        return reply.code(404).send({ error: 'Игрок не найден' });
      }
      return { player };
    },
  );

  app.patch(
    '/api/players/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = (request.body ?? {}) as Record<string, unknown>;
      const patch: PlayerUpdate = {};
      const moderator = request.admin!.role === 'moderator';

      if (body.level !== undefined) {
        const value = Number(body.level);
        if (!Number.isFinite(value)) {
          return reply.code(400).send({ error: 'Некорректный уровень' });
        }
        patch.level = value;
      }
      if (body.xp !== undefined) {
        const value = Number(body.xp);
        if (!Number.isFinite(value)) {
          return reply.code(400).send({ error: 'Некорректный XP' });
        }
        patch.xp = value;
      }
      if (body.gold !== undefined) {
        const value = Number(body.gold);
        if (!Number.isFinite(value)) {
          return reply.code(400).send({ error: 'Некорректное золото' });
        }
        patch.gold = value;
      }
      if (body.locationId !== undefined) {
        patch.locationId = String(body.locationId);
      }
      if (body.banned !== undefined) {
        patch.banned = Boolean(body.banned);
      }
      if (body.banReason !== undefined) {
        patch.banReason =
          body.banReason === null ? null : String(body.banReason);
      }

      if (Object.keys(patch).length === 0) {
        return reply.code(400).send({ error: 'Нет полей для обновления' });
      }
      if (
        moderator &&
        Object.keys(patch).some((key) => key !== 'banned' && key !== 'banReason')
      ) {
        return reply
          .code(403)
          .send({ error: 'Модератор может только выдавать и снимать бан' });
      }

      const updated = updatePlayer(Number(id), patch, request.admin!.id);
      if (!updated) {
        return reply.code(404).send({ error: 'Игрок не найден' });
      }
      return { player: updated };
    },
  );

  app.post(
    '/api/players/:id/action',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const playerId = Number(id);
      const player = getPlayer(playerId);
      if (!player) {
        return reply.code(404).send({ error: 'Игрок не найден' });
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      const action = String(body.action ?? '');
      if (
        request.admin!.role === 'moderator' &&
        action !== 'message' &&
        action !== 'unban'
      ) {
        return reply.code(403).send({
          error: 'Модератор может только писать игрокам и снимать бан',
        });
      }
      const adminId = request.admin!.id;

      try {
        let details: Record<string, unknown> = {};

        if (action === 'give_gold') {
          const amount = Math.trunc(Number(body.amount));
          if (!Number.isFinite(amount) || amount === 0) {
            return reply.code(400).send({ error: 'Укажите сумму' });
          }
          const gold = grantGold(playerId, amount);
          details = { amount, gold };
        } else if (action === 'give_xp') {
          const amount = Math.trunc(Number(body.amount));
          if (!Number.isFinite(amount) || amount === 0) {
            return reply.code(400).send({ error: 'Укажите XP' });
          }
          const xp = grantXp(playerId, amount);
          details = { amount, xp };
        } else if (action === 'heal') {
          if (!healPlayer(playerId)) {
            return reply.code(400).send({ error: 'У игрока нет персонажа' });
          }
          details = {};
        } else if (action === 'unban') {
          setBanStatus(playerId, false);
          details = {};
        } else if (action === 'teleport') {
          const locationId = String(body.locationId ?? '').trim();
          if (!locationId) {
            return reply.code(400).send({ error: 'Укажите локацию' });
          }
          if (!teleportPlayer(playerId, locationId)) {
            return reply.code(400).send({ error: 'У игрока нет персонажа' });
          }
          details = { locationId };
        } else if (action === 'give_item') {
          const itemId = String(body.itemId ?? '').trim();
          const qty = Number(body.qty ?? 1);
          if (!itemId) {
            return reply.code(400).send({ error: 'Выберите предмет' });
          }
          if (!grantItem(playerId, itemId, Number.isFinite(qty) ? qty : 1)) {
            return reply.code(400).send({ error: 'Предмет не найден' });
          }
          details = { itemId, qty };
        } else if (action === 'set_flag') {
          const key = String(body.key ?? '').trim();
          const value = String(body.value ?? '').trim();
          if (!key) return reply.code(400).send({ error: 'Укажите ключ флага' });
          setFlag(playerId, key, value);
          details = { key, value };
        } else if (action === 'delete_flag') {
          const key = String(body.key ?? '').trim();
          if (!key) return reply.code(400).send({ error: 'Укажите ключ флага' });
          deleteFlag(playerId, key);
          details = { key };
        } else if (action === 'reset_progress') {
          if (!resetProgress(playerId)) {
            return reply.code(400).send({ error: 'У игрока нет персонажа' });
          }
          details = {};
        } else if (action === 'premium') {
          const enabled = Boolean(body.enabled);
          const until = body.until ? String(body.until) : null;
          setPremium(playerId, enabled, until);
          details = { enabled, until };
        } else if (action === 'notes') {
          const notes = body.notes === null ? null : String(body.notes ?? '');
          setNotes(playerId, notes);
          details = { notes };
        } else if (action === 'message') {
          const text = String(body.text ?? '').trim();
          if (!text) return reply.code(400).send({ error: 'Введите текст' });
          const sent = await sendMessageToPlayer(playerId, text);
          if (!sent) {
            return reply.code(409).send({
              error: 'Не удалось отправить: игрок не начинал чат с ботом',
            });
          }
          details = { text };
        } else {
          return reply.code(400).send({ error: 'Неизвестное действие' });
        }

        writeAudit(adminId, `player.${action}`, 'player', playerId, details);
        if (action !== 'message') {
          logActivity(
            playerId,
            'admin_action',
            `Мастер применил действие: ${action}`,
            details,
          );
        }

        return { ok: true, player: getPlayerDetail(playerId) };
      } catch (error) {
        return reply.code(400).send({
          error: error instanceof Error ? error.message : 'Действие не выполнено',
        });
      }
    },
  );

  app.delete(
    '/api/players/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!isSuperadmin(request.admin!.role)) {
        return reply.code(403).send({ error: 'Удалять игроков может только superadmin' });
      }
      const { id } = request.params as { id: string };
      const playerId = Number(id);
      const player = getPlayer(playerId);
      if (!player) {
        return reply.code(404).send({ error: 'Игрок не найден' });
      }
      if (!deletePlayer(playerId)) {
        return reply.code(400).send({ error: 'Не удалось удалить игрока' });
      }
      writeAudit(request.admin!.id, 'player.delete', 'player', playerId, {
        username: player.username,
        telegramId: player.telegramId,
      });
      logActivity(null, 'admin_delete', `Удалён игрок #${playerId}`);
      return { ok: true };
    },
  );

  app.post(
    '/api/players/purge-demo',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!isSuperadmin(request.admin!.role)) {
        return reply.code(403).send({ error: 'Только superadmin' });
      }
      const removed = purgeDemoPlayers();
      writeAudit(request.admin!.id, 'players.purge_demo', 'player', null, {
        removed,
      });
      logActivity(null, 'admin_purge', `Удалено демо-игроков: ${removed}`);
      return { ok: true, removed };
    },
  );

  app.get('/api/items', { preHandler: requireAuth }, async () => ({
    items: listItems(),
  }));

  app.post(
    '/api/items',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const id = String(body.id ?? '').trim();
      const name = String(body.name ?? '').trim();
      const rarity = String(body.rarity ?? 'common').trim();
      const description =
        body.description === undefined || body.description === null
          ? null
          : String(body.description);

      if (!id || !name) {
        return reply.code(400).send({ error: 'Укажите id и название' });
      }
      if (!/^[a-z0-9_/-]{2,80}$/i.test(id)) {
        return reply.code(400).send({
          error: 'id: латиница, цифры, _ / - (2–80 символов)',
        });
      }

      upsertItem({ id, name, rarity, description });
      writeAudit(request.admin!.id, 'item.upsert', 'item', id, {
        name,
        rarity,
      });
      return { ok: true, items: listItems() };
    },
  );

  app.delete(
    '/api/items/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const { id } = request.params as { id: string };
      if (!deleteItem(id)) {
        return reply.code(409).send({
          error: 'Нельзя удалить предмет, который уже есть у игроков',
        });
      }
      writeAudit(request.admin!.id, 'item.delete', 'item', id);
      return { ok: true, items: listItems() };
    },
  );
}
