import {
  adminCount,
  createAdmin,
  createSession,
  destroySession,
  getSession,
  verifyAdmin,
  writeAudit,
} from '@rpg/core';
import type { FastifyInstance, FastifyReply } from 'fastify';

const SESSION_MAX_AGE = 7 * 24 * 60 * 60;

function setSessionCookies(
  reply: FastifyReply,
  token: string,
  csrf: string,
): void {
  reply.setCookie('sid', token, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    maxAge: SESSION_MAX_AGE,
  });
  reply.setCookie('csrf', csrf, {
    path: '/',
    httpOnly: false,
    sameSite: 'strict',
    maxAge: SESSION_MAX_AGE,
  });
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/auth/state', async (request, reply) => {
    const needsSetup = adminCount() === 0;
    const token = request.cookies.sid;
    const session = token ? getSession(token) : null;

    if (token && !session) {
      reply.clearCookie('sid', { path: '/' });
      reply.clearCookie('csrf', { path: '/' });
    }

    return {
      needsSetup,
      authenticated: Boolean(session),
      admin: session?.admin ?? null,
    };
  });

  app.post(
    '/api/auth/setup',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      if (adminCount() > 0) {
        return reply.code(409).send({ error: 'Администратор уже создан' });
      }

      const body = (request.body ?? {}) as {
        username?: unknown;
        password?: unknown;
      };
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');

      if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) {
        return reply.code(400).send({
          error: 'Логин: 3–32 символа, латиница, цифры и подчёркивание',
        });
      }
      if (password.length < 8 || password.length > 128) {
        return reply
          .code(400)
          .send({ error: 'Пароль должен быть от 8 до 128 символов' });
      }

      const admin = createAdmin(username, password, 'superadmin');
      const session = createSession(admin.id);
      setSessionCookies(reply, session.token, session.csrf);
      writeAudit(admin.id, 'auth.setup', 'admin', admin.id, {
        username: admin.username,
      });

      return { admin };
    },
  );

  app.post(
    '/api/auth/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        username?: unknown;
        password?: unknown;
      };
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');

      const admin = verifyAdmin(username, password);
      if (!admin) {
        return reply.code(401).send({ error: 'Неверный логин или пароль' });
      }

      const session = createSession(admin.id);
      setSessionCookies(reply, session.token, session.csrf);
      writeAudit(admin.id, 'auth.login', 'admin', admin.id);

      return { admin };
    },
  );

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies.sid;
    if (token) {
      const session = getSession(token);
      if (session) {
        writeAudit(session.admin.id, 'auth.logout', 'admin', session.admin.id);
      }
      destroySession(token);
    }

    reply.clearCookie('sid', { path: '/' });
    reply.clearCookie('csrf', { path: '/' });
    return { ok: true };
  });
}
