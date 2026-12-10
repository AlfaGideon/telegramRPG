import { closeDb, getBotToken, isAutostart } from '@rpg/core';
import { buildApp } from './app';
import { startBot, stopBot } from './bot/manager';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';

const app = await buildApp();
await app.listen({ port, host });

app.log.info(`Админка доступна: http://${host}:${port}`);

if (isAutostart() && getBotToken()) {
  app.log.info('Autostart включён — поднимаю бота');
  startBot().catch((error) => {
    app.log.error(error, 'Не удалось запустить бота при старте');
  });
}

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info(`Получен ${signal}, останавливаюсь`);
  await stopBot();
  await app.close();
  closeDb();
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
