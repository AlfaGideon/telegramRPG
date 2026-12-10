import {
  getPlayerDetail,
  listPlayers,
  updatePlayer,
  type PlayerUpdate,
} from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth-guard';

export async function playerRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/players',
    { preHandler: requireAuth },
    async (request) => {
      const query = request.query as { search?: string; limit?: string };
      const search = typeof query.search === 'string' ? query.search : '';
      const limit = Number(query.limit ?? 100);
      return { players: listPlayers(search, Number.isFinite(limit) ? limit : 100) };
    },
  );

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

      const updated = updatePlayer(
        Number(id),
        patch,
        request.admin!.id,
      );
      if (!updated) {
        return reply.code(404).send({ error: 'Игрок не найден' });
      }
      return { player: updated };
    },
  );
}
