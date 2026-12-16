import { eventBus, listActivity, type ActivityEvent } from '@rpg/core';
import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth-guard';
import { isAllowedOrigin } from '../web-origins';

export async function feedRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/feed',
    { preHandler: requireAuth },
    async (request, reply) => {
      // reply.hijack() отдаёт заголовки напрямую, поэтому CORS-заголовки
      // для панели на GitHub Pages прописываем в writeHead вручную.
      const origin = request.headers.origin;
      const headers: Record<string, string> = {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      };
      if (isAllowedOrigin(origin)) {
        headers['Access-Control-Allow-Origin'] = origin;
        headers['Access-Control-Allow-Credentials'] = 'true';
        headers['Vary'] = 'Origin';
      }
      reply.raw.writeHead(200, headers);
      reply.hijack();

      const send = (event: ActivityEvent) => {
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
      };

      const recent = listActivity(40).reverse();
      for (const event of recent) send(event);
      reply.raw.write(': connected\n\n');

      const onActivity = (event: ActivityEvent) => send(event);
      eventBus.on('activity', onActivity);

      const ping = setInterval(() => {
        reply.raw.write(': ping\n\n');
      }, 20_000);

      request.raw.on('close', () => {
        clearInterval(ping);
        eventBus.off('activity', onActivity);
      });
    },
  );
}
