import {
  countSuperadmins,
  createAdmin,
  deleteAdminAccount,
  getGameSettings,
  listAdmins,
  saveGameSettings,
  updateAdminAccount,
  writeAudit,
  type AdminRole,
  type GameSettings,
} from '@rpg/core';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { requireAuth } from '../auth-guard';

function superadminOnly(role: string, reply: FastifyReply): boolean {
  if (role === 'superadmin') return true;
  reply.code(403).send({ error: 'Доступно только superadmin' });
  return false;
}

const ROLES: AdminRole[] = ['superadmin', 'admin', 'moderator'];

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/settings', { preHandler: requireAuth }, async () => ({
    settings: getGameSettings(),
  }));

  app.put(
    '/api/settings',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!superadminOnly(request.admin!.role, reply)) return;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const patch: Partial<GameSettings> = {};

      if (typeof body.worldName === 'string') {
        patch.worldName = body.worldName.trim().slice(0, 60) || 'Эльдория';
      }
      if (typeof body.maintenance === 'boolean') patch.maintenance = body.maintenance;
      if (typeof body.maintenanceMessage === 'string') {
        patch.maintenanceMessage =
          body.maintenanceMessage.trim().slice(0, 300) || 'Мир на паузе.';
      }
      if (typeof body.registrationOpen === 'boolean') {
        patch.registrationOpen = body.registrationOpen;
      }
      if (typeof body.pvpEnabled === 'boolean') patch.pvpEnabled = body.pvpEnabled;
      if (typeof body.chatEnabled === 'boolean') patch.chatEnabled = body.chatEnabled;
      if (typeof body.premiumEnabled === 'boolean') {
        patch.premiumEnabled = body.premiumEnabled;
      }
      if (body.startingGold !== undefined) {
        const value = Math.trunc(Number(body.startingGold));
        if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
          return reply.code(400).send({ error: 'Некорректное стартовое золото' });
        }
        patch.startingGold = value;
      }
      if (body.xpRate !== undefined) {
        const value = Number(body.xpRate);
        if (!Number.isFinite(value) || value < 0.1 || value > 100) {
          return reply.code(400).send({ error: 'Некорректный множитель XP' });
        }
        patch.xpRate = value;
      }
      if (body.premiumStars !== undefined) {
        const value = Math.trunc(Number(body.premiumStars));
        if (!Number.isFinite(value) || value < 0 || value > 100_000) {
          return reply.code(400).send({ error: 'Некорректная цена Premium' });
        }
        patch.premiumStars = value;
      }
      if (body.premiumDays !== undefined) {
        const value = Math.trunc(Number(body.premiumDays));
        if (!Number.isFinite(value) || value < 1 || value > 3650) {
          return reply.code(400).send({ error: 'Некорректный срок Premium' });
        }
        patch.premiumDays = value;
      }
      if (body.premiumDailyGold !== undefined) {
        const value = Math.trunc(Number(body.premiumDailyGold));
        if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
          return reply.code(400).send({ error: 'Некорректный ежедневный бонус' });
        }
        patch.premiumDailyGold = value;
      }
      if (typeof body.donationUrl === 'string') {
        const value = body.donationUrl.trim();
        if (value && !/^https?:\/\//i.test(value)) {
          return reply
            .code(400)
            .send({ error: 'Ссылка на донаты должна начинаться с http(s)://' });
        }
        patch.donationUrl = value.slice(0, 300);
      }
      if (body.guildCreateGold !== undefined) {
        const value = Math.trunc(Number(body.guildCreateGold));
        if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
          return reply.code(400).send({ error: 'Некорректная цена гильдии' });
        }
        patch.guildCreateGold = value;
      }
      if (body.marketTaxPercent !== undefined) {
        const value = Math.trunc(Number(body.marketTaxPercent));
        if (!Number.isFinite(value) || value < 0 || value > 50) {
          return reply.code(400).send({ error: 'Некорректный налог рынка' });
        }
        patch.marketTaxPercent = value;
      }
      if (body.duelCooldownSeconds !== undefined) {
        const value = Math.trunc(Number(body.duelCooldownSeconds));
        if (!Number.isFinite(value) || value < 0 || value > 3600) {
          return reply.code(400).send({ error: 'Некорректный кулдаун дуэли' });
        }
        patch.duelCooldownSeconds = value;
      }

      if (Object.keys(patch).length === 0) {
        return reply.code(400).send({ error: 'Нет полей для обновления' });
      }

      const settings = saveGameSettings(patch);
      writeAudit(request.admin!.id, 'settings.update', 'settings', null, patch);
      return { settings };
    },
  );
}

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/admins', { preHandler: requireAuth }, async (request, reply) => {
    if (!superadminOnly(request.admin!.role, reply)) return;
    return { admins: listAdmins() };
  });

  app.post('/api/admins', { preHandler: requireAuth }, async (request, reply) => {
    if (!superadminOnly(request.admin!.role, reply)) return;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const username = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    const role = ROLES.includes(body.role as AdminRole)
      ? (body.role as AdminRole)
      : 'admin';

    if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) {
      return reply.code(400).send({
        error: 'Логин: 3–32 символа, латиница, цифры и подчёркивание',
      });
    }
    if (password.length < 8 || password.length > 128) {
      return reply.code(400).send({ error: 'Пароль: от 8 до 128 символов' });
    }

    try {
      const admin = createAdmin(username, password, role);
      writeAudit(request.admin!.id, 'admin.create', 'admin', admin.id, {
        username,
        role,
      });
      return { admin };
    } catch {
      return reply.code(409).send({ error: 'Такой логин уже занят' });
    }
  });

  app.patch(
    '/api/admins/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!superadminOnly(request.admin!.role, reply)) return;
      const { id } = request.params as { id: string };
      const adminId = Number(id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const patch: { role?: AdminRole; password?: string } = {};

      if (body.role !== undefined) {
        if (!ROLES.includes(body.role as AdminRole)) {
          return reply.code(400).send({ error: 'Неизвестная роль' });
        }
        patch.role = body.role as AdminRole;
        if (
          patch.role !== 'superadmin' &&
          adminId === request.admin!.id &&
          countSuperadmins() <= 1
        ) {
          return reply.code(409).send({
            error: 'Нельзя снять последнего superadmin',
          });
        }
      }
      if (body.password !== undefined) {
        const password = String(body.password);
        if (password.length < 8 || password.length > 128) {
          return reply.code(400).send({ error: 'Пароль: от 8 до 128 символов' });
        }
        patch.password = password;
      }

      if (Object.keys(patch).length === 0) {
        return reply.code(400).send({ error: 'Нет полей для обновления' });
      }
      if (!updateAdminAccount(adminId, patch)) {
        return reply.code(404).send({ error: 'Админ не найден' });
      }
      writeAudit(request.admin!.id, 'admin.update', 'admin', adminId, {
        role: patch.role,
        passwordChanged: Boolean(patch.password),
      });
      return { ok: true, admins: listAdmins() };
    },
  );

  app.delete(
    '/api/admins/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!superadminOnly(request.admin!.role, reply)) return;
      const { id } = request.params as { id: string };
      const adminId = Number(id);
      if (adminId === request.admin!.id) {
        return reply.code(409).send({ error: 'Нельзя удалить самого себя' });
      }
      if (countSuperadmins() <= 1) {
        const target = listAdmins().find((admin) => admin.id === adminId);
        if (target?.role === 'superadmin') {
          return reply.code(409).send({
            error: 'Нельзя удалить последнего superadmin',
          });
        }
      }
      if (!deleteAdminAccount(adminId)) {
        return reply.code(404).send({ error: 'Админ не найден' });
      }
      writeAudit(request.admin!.id, 'admin.delete', 'admin', adminId);
      return { ok: true, admins: listAdmins() };
    },
  );
}
