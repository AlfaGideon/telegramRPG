import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { ROOT_DIR, getDb } from '@rpg/core';
import Fastify from 'fastify';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { isAllowedOrigin } from './web-origins';
import { authRoutes } from './routes/auth';
import { botRoutes } from './routes/bot';
import { feedRoutes } from './routes/feed';
import { monetizationRoutes } from './routes/monetization';
import { overviewRoutes } from './routes/overview';
import { playerRoutes } from './routes/players';
import { adminRoutes, settingsRoutes } from './routes/settings';
import { socialRoutes } from './routes/social';

export async function buildApp() {
  getDb();

  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info' },
    trustProxy: true,
  });

  await app.register(cookie);
  // Панель на GitHub Pages ходит в этот API с другого origin.
  // Разрешены только origin из WEB_ORIGINS (см. .env.example).
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin) return callback(null, false);
      callback(null, isAllowedOrigin(origin));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-csrf-token'],
    exposedHeaders: ['x-csrf-token'],
  });
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
    allowList: [],
  });

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'same-origin');
    return payload;
  });

  app.get('/api/health', async () => ({
    ok: true,
    time: new Date().toISOString(),
  }));

  await app.register(authRoutes);
  await app.register(overviewRoutes);
  await app.register(playerRoutes);
  await app.register(socialRoutes);
  await app.register(monetizationRoutes);
  await app.register(botRoutes);
  await app.register(feedRoutes);
  await app.register(settingsRoutes);
  await app.register(adminRoutes);

  const webDist = path.join(ROOT_DIR, 'apps/web/dist');
  const hasWeb = existsSync(path.join(webDist, 'index.html'));

  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: false,
    });
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.raw.url?.startsWith('/api/')) {
      return reply.code(404).send({ error: 'Не найдено' });
    }
    if (hasWeb) {
      return reply.sendFile('index.html');
    }
    return reply
      .code(503)
      .type('text/html; charset=utf-8')
      .send(
        '<h1>Админка не собрана</h1><p>Выполните <code>pnpm build</code> и перезапустите сервер.</p>',
      );
  });

  app.setErrorHandler((error, request, reply) => {
    request.log.error(error);
    return reply.code(500).send({ error: 'Внутренняя ошибка сервера' });
  });

  return app;
}
