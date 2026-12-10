import {
  getDashboard,
  getWorldSummary,
  listAudit,
  writeAudit,
} from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth-guard';
import { botStatus, broadcast } from '../bot/manager';

export async function overviewRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/dashboard',
    { preHandler: requireAuth },
    async () => ({
      ...getDashboard(),
      bot: botStatus(),
    }),
  );

  app.get(
    '/api/world',
    { preHandler: requireAuth },
    async () => getWorldSummary(),
  );

  app.get(
    '/api/audit',
    { preHandler: requireAuth },
    async (request) => {
      const query = request.query as { limit?: string };
      const limit = Number(query.limit ?? 100);
      return { audit: listAudit(Number.isFinite(limit) ? limit : 100) };
    },
  );

  app.post(
    '/api/world/broadcast',
    { preHandler: requireAuth },
    async (request, reply) => {
      const body = (request.body ?? {}) as { message?: unknown };
      const message = String(body.message ?? '').trim();

      if (message.length < 1 || message.length > 1000) {
        return reply
          .code(400)
          .send({ error: 'Сообщение должно быть от 1 до 1000 символов' });
      }

      try {
        const result = await broadcast(message);
        writeAudit(
          request.admin!.id,
          'world.broadcast',
          'world',
          null,
          { message, ...result },
        );
        return result;
      } catch (error) {
        return reply.code(409).send({
          error: error instanceof Error ? error.message : 'Ошибка рассылки',
        });
      }
    },
  );
}
