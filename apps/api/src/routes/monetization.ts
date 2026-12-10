import {
  COSMETIC_KINDS,
  getActiveEntitlements,
  getMonetizationSummary,
  getPayment,
  getPremiumInfo,
  grantCosmetic,
  grantPremium,
  listPayments,
  refundPayment,
  revokeEntitlement,
  revokePremium,
  saveCosmetic,
  setCosmeticActive,
  writeAudit,
  type CosmeticKind,
} from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth, requireRole } from '../auth-guard';

function isKind(value: unknown): value is CosmeticKind {
  return typeof value === 'string' && (COSMETIC_KINDS as string[]).includes(value);
}

function int(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.trunc(parsed);
}

export async function monetizationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/monetization', { preHandler: requireAuth }, async () => {
    return getMonetizationSummary();
  });

  app.get(
    '/api/monetization/players/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      const playerId = Number((request.params as { id: string }).id);
      if (!Number.isFinite(playerId)) {
        return reply.code(400).send({ error: 'Некорректный игрок' });
      }
      return {
        premium: getPremiumInfo(playerId),
        entitlements: getActiveEntitlements(playerId),
        payments: listPayments({ playerId, limit: 50 }),
      };
    },
  );

  app.post(
    '/api/monetization/cosmetics',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const id = typeof body.id === 'string' ? body.id.trim() : '';
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!id || !name) {
        return reply.code(400).send({ error: 'Нужны id и название' });
      }
      if (!isKind(body.kind)) {
        return reply.code(400).send({ error: 'Неизвестный тип косметики' });
      }
      const price = int(body.priceStars);
      if (price === null || price < 0 || price > 100_000) {
        return reply.code(400).send({ error: 'Некорректная цена' });
      }
      const cosmetic = saveCosmetic({
        id,
        name,
        kind: body.kind,
        description:
          typeof body.description === 'string' ? body.description : '',
        priceStars: price,
        premiumOnly: body.premiumOnly === true,
        active: body.active !== false,
        sort: int(body.sort) ?? 100,
      });
      if (!cosmetic) {
        return reply.code(400).send({ error: 'Не удалось сохранить косметику' });
      }
      writeAudit(request.admin!.id, 'monetization.cosmetic.save', 'cosmetic', id);
      return { cosmetic };
    },
  );

  app.patch(
    '/api/monetization/cosmetics/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const { id } = request.params as { id: string };
      const body = (request.body ?? {}) as Record<string, unknown>;
      if (body.active !== undefined) {
        if (!setCosmeticActive(id, body.active === true)) {
          return reply.code(404).send({ error: 'Косметика не найдена' });
        }
        writeAudit(
          request.admin!.id,
          'monetization.cosmetic.active',
          'cosmetic',
          id,
        );
      }
      return { ok: true };
    },
  );

  app.post(
    '/api/monetization/premium',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const playerId = int(body.playerId);
      const days = int(body.days);
      if (
        playerId === null ||
        playerId <= 0 ||
        days === null ||
        days < 1 ||
        days > 3650
      ) {
        return reply
          .code(400)
          .send({ error: 'Нужны игрок и срок от 1 до 3650 дней' });
      }
      const premium = grantPremium(playerId, days, 'manual');
      writeAudit(
        request.admin!.id,
        'monetization.premium.grant',
        'player',
        String(playerId),
        { days },
      );
      return { premium };
    },
  );

  app.delete(
    '/api/monetization/premium/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const playerId = Number((request.params as { id: string }).id);
      if (!Number.isFinite(playerId)) {
        return reply.code(400).send({ error: 'Некорректный игрок' });
      }
      revokePremium(playerId);
      writeAudit(
        request.admin!.id,
        'monetization.premium.revoke',
        'player',
        String(playerId),
      );
      return { ok: true };
    },
  );

  app.post(
    '/api/monetization/entitlements',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const playerId = int(body.playerId);
      const cosmeticId =
        typeof body.cosmeticId === 'string' ? body.cosmeticId.trim() : '';
      if (playerId === null || playerId <= 0 || !cosmeticId) {
        return reply.code(400).send({ error: 'Нужны игрок и косметика' });
      }
      const entitlement = grantCosmetic(playerId, cosmeticId, 'manual');
      if (!entitlement) {
        return reply.code(400).send({ error: 'Косметика не найдена' });
      }
      writeAudit(
        request.admin!.id,
        'monetization.cosmetic.grant',
        'player',
        String(playerId),
        { cosmeticId },
      );
      return { entitlement };
    },
  );

  app.delete(
    '/api/monetization/entitlements/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const { id } = request.params as { id: string };
      if (!revokeEntitlement(Number(id))) {
        return reply.code(404).send({ error: 'Право не найдено' });
      }
      writeAudit(request.admin!.id, 'monetization.entitlement.revoke', 'entitlement', id);
      return { ok: true };
    },
  );

  app.post(
    '/api/monetization/payments/:id/refund',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!requireRole(request, reply, ['superadmin', 'admin'])) return;
      const { id } = request.params as { id: string };
      const payment = getPayment(Number(id));
      if (!payment) {
        return reply.code(404).send({ error: 'Платёж не найден' });
      }
      if (!refundPayment(Number(id))) {
        return reply.code(400).send({ error: 'Платёж уже возвращён' });
      }
      writeAudit(
        request.admin!.id,
        'monetization.payment.refund',
        'payment',
        id,
        { stars: payment.stars, playerId: payment.playerId },
      );
      return { ok: true };
    },
  );
}
