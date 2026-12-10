import { Bot } from 'grammy';
import {
  getBotToken,
  isAutostart,
  listBroadcastRecipients,
  logActivity,
} from '@rpg/core';

export type BotState = 'stopped' | 'starting' | 'running' | 'error';

export interface BotStatus {
  state: BotState;
  username: string | null;
  error: string | null;
  startedAt: string | null;
  hasToken: boolean;
  autostart: boolean;
}

let bot: Bot | null = null;
let state: BotState = 'stopped';
let username: string | null = null;
let lastError: string | null = null;
let startedAt: string | null = null;
let stopping = false;

export function botStatus(): BotStatus {
  return {
    state,
    username,
    error: lastError,
    startedAt,
    hasToken: Boolean(getBotToken()),
    autostart: isAutostart(),
  };
}

export interface TelegramMe {
  id: number;
  username: string;
  name: string;
}

export async function checkBotToken(token: string): Promise<TelegramMe> {
  const trimmed = token.trim();
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
    throw new Error('Формат токена не похож на токен Telegram');
  }

  const response = await fetch(
    `https://api.telegram.org/bot${trimmed}/getMe`,
    { signal: AbortSignal.timeout(10_000) },
  );
  const payload = (await response.json()) as {
    ok: boolean;
    description?: string;
    result?: { id: number; username: string; first_name: string };
  };

  if (!payload.ok || !payload.result) {
    throw new Error(payload.description ?? 'Telegram отклонил токен');
  }

  return {
    id: payload.result.id,
    username: payload.result.username,
    name: payload.result.first_name,
  };
}

export async function startBot(token?: string): Promise<void> {
  if (state === 'running' || state === 'starting') return;

  const resolved = token?.trim() || getBotToken();
  if (!resolved) throw new Error('Токен не сохранён');

  await stopBot();

  state = 'starting';
  lastError = null;
  username = null;
  startedAt = null;
  stopping = false;

  const instance = new Bot(resolved);

  instance.command('start', async (ctx) => {
    await ctx.reply(
      '⚔️ Мир ещё просыпается…\n\nБот подключён к админ-панели. Скоро здесь начнётся пролог.',
    );
  });

  instance.command('help', async (ctx) => {
    await ctx.reply(
      'Пока доступны только /start. Игровые команды появятся вместе с первой главой.',
    );
  });

  instance.catch((error) => {
    lastError = error.message;
    state = 'error';
    logActivity(null, 'bot_error', `Ошибка бота: ${error.message}`);
  });

  bot = instance;

  instance
    .start({
      onStart: (info) => {
        state = 'running';
        username = info.username ?? null;
        startedAt = new Date().toISOString();
        lastError = null;
        logActivity(null, 'bot_start', `Бот @${info.username} запущен`);
      },
    })
    .catch((error: unknown) => {
      if (stopping) return;
      state = 'error';
      lastError = error instanceof Error ? error.message : String(error);
      bot = null;
      logActivity(null, 'bot_error', `Не удалось запустить бота: ${lastError}`);
    });
}

export async function stopBot(): Promise<void> {
  if (!bot) {
    state = 'stopped';
    username = null;
    startedAt = null;
    return;
  }

  const instance = bot;
  bot = null;
  stopping = true;

  try {
    await instance.stop();
  } catch {
    // Бот мог уже остановиться сам.
  }

  state = 'stopped';
  username = null;
  startedAt = null;
  stopping = false;
  logActivity(null, 'bot_stop', 'Бот остановлен');
}

export async function broadcast(text: string): Promise<{
  sent: number;
  failed: number;
  total: number;
}> {
  if (!bot || state !== 'running') {
    throw new Error('Сначала запустите бота');
  }

  const recipients = listBroadcastRecipients();
  let sent = 0;
  let failed = 0;

  for (const recipient of recipients) {
    try {
      await bot.api.sendMessage(recipient.telegramId, text);
      sent += 1;
    } catch {
      failed += 1;
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }

  logActivity(null, 'broadcast', `Рассылка: доставлено ${sent}, ошибок ${failed}`);
  return { sent, failed, total: recipients.length };
}

