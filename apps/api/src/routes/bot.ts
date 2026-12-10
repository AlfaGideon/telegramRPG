import {
  getBotToken,
  isAutostart,
  saveBotToken,
  setAutostart,
  writeAudit,
} from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth-guard';
import { botStatus, checkBotToken, startBot, stopBot } from '../bot/manager';

function maskToken(token: string): string {
  const [id, secret] = token.split(':');
  if (!secret) return '••••••••';
  return `${id}:••••••••${secret.slice(-4)}`;
}

export async function botRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/bot/status',
    { preHandler: requireAuth },
    async () => {
      const token = getBotToken();
      return {
        ...botStatus(),
        tokenHint: token ? maskToken(token) : null,
      };
    },
  );

  app.post(
    '/api/bot/check',
    { preHandler: requireAuth },
    async (request, reply) => {
      const body = (request.body ?? {}) as { token?: unknown };
      const token = String(body.token ?? '').trim();
      try {
        const me = await checkBotToken(token);
        return { ok: true, ...me };
      } catch (error) {
        return reply.code(400).send({
          error: error instanceof Error ? error.message : 'Токен не принят',
        });
      }
    },
  );

  app.put(
    '/api/bot/token',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (request.admin!.role !== 'superadmin') {
        return reply
          .code(403)
          .send({ error: 'Менять токен может только superadmin' });
      }
      if (botStatus().state === 'running' || botStatus().state === 'starting') {
        return reply
          .code(409)
          .send({ error: 'Сначала остановите бота, затем смените токен' });
      }

      const body = (request.body ?? {}) as { token?: unknown };
      const token = String(body.token ?? '').trim();

      try {
        const me = await checkBotToken(token);
        saveBotToken(token);
        writeAudit(request.admin!.id, 'bot.token.update', 'bot', me.id, {
          username: me.username,
        });
        return {
          ok: true,
          username: me.username,
          tokenHint: maskToken(token),
          autostart: isAutostart(),
        };
      } catch (error) {
        return reply.code(400).send({
          error: error instanceof Error ? error.message : 'Токен не принят',
        });
      }
    },
  );

  app.post(
    '/api/bot/start',
    { preHandler: requireAuth },
    async (request, reply) => {
      try {
        await startBot();
        writeAudit(request.admin!.id, 'bot.start', 'bot', null);
        return { ok: true, status: botStatus() };
      } catch (error) {
        return reply.code(409).send({
          error: error instanceof Error ? error.message : 'Не удалось запустить',
        });
      }
    },
  );

  app.post(
    '/api/bot/stop',
    { preHandler: requireAuth },
    async (request) => {
      await stopBot();
      writeAudit(request.admin!.id, 'bot.stop', 'bot', null);
      return { ok: true, status: botStatus() };
    },
  );

  app.put(
    '/api/bot/autostart',
    { preHandler: requireAuth },
    async (request, reply) => {
      const body = (request.body ?? {}) as { enabled?: unknown };
      if (typeof body.enabled !== 'boolean') {
        return reply.code(400).send({ error: 'enabled должен быть boolean' });
      }
      setAutostart(body.enabled);
      writeAudit(
        request.admin!.id,
        'bot.autostart',
        'bot',
        null,
        { enabled: body.enabled },
      );
      return { ok: true, autostart: body.enabled };
    },
  );
}
