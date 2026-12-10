import {
  cancelListing,
  deleteChatMessage,
  getGuildForPlayer,
  getGuildMembers,
  getSocialOverview,
  listPlayersHere,
  writeAudit,
} from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth, requireRole } from '../auth-guard';

export async function socialRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/social', { preHandler: requireAuth }, async () => {
    return getSocialOverview();
  });

  app.get('/api/social/locations/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = request.params as { id: string };
    return {
      locationId: id,
      players: listPlayersHere(id),
    };
  });

  app.get('/api/social/guilds/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = request.params as { id: string };
    return { members: getGuildMembers(Number(id)) };
  });

  app.delete(
    '/api/social/chat/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      if (!deleteChatMessage(Number(id))) {
        return reply.code(404).send({ error: 'Сообщение не найдено' });
      }
      writeAudit(request.admin!.id, 'social.chat.delete', 'chat', id);
      return { ok: true };
    },
  );

  app.delete(
    '/api/social/market/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const { id } = request.params as { id: string };
      const result = cancelListing(0, Number(id), true);
      if (!result.ok) {
        return reply.code(404).send({ error: result.error });
      }
      writeAudit(request.admin!.id, 'social.market.cancel', 'market', id);
      return { ok: true };
    },
  );

  app.get(
    '/api/social/me',
    { preHandler: requireAuth },
    async () => {
      return { ok: true };
    },
  );

  // Сводка по гильдии игрока нужна странице игрока.
  app.get(
    '/api/social/players/:id/guild',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = request.params as { id: string };
      return { guild: getGuildForPlayer(Number(id)) };
    },
  );
}
