import type { Admin, AdminRole, SessionInfo } from '@rpg/core';
import { getSession } from '@rpg/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sessionCookiePolicy } from './web-origins';

declare module 'fastify' {
  interface FastifyRequest {
    admin?: Admin;
    session?: SessionInfo;
  }
}

export function requireRole(
  request: FastifyRequest,
  reply: FastifyReply,
  roles: AdminRole[],
): boolean {
  if (request.admin && roles.includes(request.admin.role)) return true;
  reply.code(403).send({ error: 'Недостаточно прав' });
  return false;
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const token = request.cookies.sid;
  if (!token) {
    reply.code(401).send({ error: 'Требуется авторизация' });
    return;
  }

  const session = getSession(token);
  if (!session) {
    const policy = sessionCookiePolicy(request.headers.origin);
    reply.clearCookie('sid', {
      path: '/',
      sameSite: policy.sameSite,
      secure: policy.secure,
    });
    reply.clearCookie('csrf', {
      path: '/',
      sameSite: policy.sameSite,
      secure: policy.secure,
    });
    reply.code(401).send({ error: 'Сессия истекла' });
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const csrf = request.headers['x-csrf-token'];
    if (!csrf || csrf !== session.csrf) {
      reply.code(403).send({ error: 'Неверный CSRF-токен' });
      return;
    }
  }

  request.admin = session.admin;
  request.session = session;
}
