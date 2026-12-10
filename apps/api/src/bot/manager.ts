import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  CLASSES,
  RACES,
  classById,
  createCharacter,
  ensureTelegramPlayer,
  getBotToken,
  getCharacter,
  getFlag,
  getGameSettings,
  getPlayer,
  getPlayerByTelegramId,
  getTopPlayers,
  getWorldBoss,
  grantGold,
  grantItem,
  grantXp,
  healPlayer,
  isAutostart,
  listBroadcastRecipients,
  logActivity,
  raceById,
  setFlag,
  touchTelegramPlayer,
} from '@rpg/core';
import { Bot, InlineKeyboard, InputFile, type Context } from 'grammy';
import { getScene, renderScene, type Scene, type SceneChoice } from './scenes';

const SCENE_IMAGE_DIR = path.resolve(
  import.meta.dirname,
  '../../../../assets/scenes',
);

function sceneImage(sceneId: string): string | null {
  const safe = sceneId.replace(/[^a-z0-9_-]/gi, '');
  const file = path.join(SCENE_IMAGE_DIR, `${safe}.png`);
  return existsSync(file) ? file : null;
}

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

  const response = await fetch(`https://api.telegram.org/bot${trimmed}/getMe`, {
    signal: AbortSignal.timeout(10_000),
  });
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

/* ------------------------------------------------------------------ */
/* Клавиатуры                                                          */
/* ------------------------------------------------------------------ */

function raceKeyboard(): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  RACES.forEach((race, index) => {
    keyboard.text(race.name, `create:race:${race.id}`);
    if (index % 2 === 1) keyboard.row();
  });
  return keyboard;
}

function classKeyboard(raceId: string): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  CLASSES.forEach((klass, index) => {
    keyboard.text(klass.name, `create:class:${raceId}:${klass.id}`);
    if (index % 2 === 1) keyboard.row();
  });
  keyboard.row().text('← Выбрать другой народ', 'create:back');
  return keyboard;
}

function sceneKeyboard(scene: Scene): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  scene.choices.forEach((choice) => {
    keyboard.text(choice.label, `scene:${scene.id}:${choice.id}`).row();
  });
  return keyboard;
}

/* ------------------------------------------------------------------ */
/* Сцены                                                               */
/* ------------------------------------------------------------------ */

function currentSceneId(playerId: number): string {
  return getFlag(playerId, 'prologue_step') ?? 'awakening';
}

async function sendScene(
  ctx: Context,
  playerId: number,
  sceneId: string,
  prefix = '',
): Promise<void> {
  const character = getCharacter(playerId);
  if (!character) return;
  const scene = getScene(sceneId);
  const text = `${prefix}${renderScene(
    scene,
    character.name,
    character.race,
    character.className,
  )}`;
  const keyboard = sceneKeyboard(scene);
  const image = sceneImage(scene.id);

  if (image) {
    if (text.length <= 1024) {
      try {
        await ctx.replyWithPhoto(new InputFile(image), {
          caption: text,
          reply_markup: keyboard,
        });
        return;
      } catch {
        // Если Telegram не принял фото, сцена всё равно должна дойти.
      }
    } else {
      try {
        await ctx.replyWithPhoto(new InputFile(image));
      } catch {
        // Без фото тоже играбельно.
      }
    }
  }

  await ctx.reply(text, { reply_markup: keyboard });
}

async function sendProfile(ctx: Context, playerId: number): Promise<void> {
  const character = getCharacter(playerId);
  if (!character) return;
  const player = getPlayer(playerId);
  const flags = getFlag(playerId, 'chapter') === '1' ? 'Глава 1' : 'Пролог';
  await ctx.reply(
    [
      `☗ ${character.name}`,
      `${character.race} · ${character.className} · ${character.level} ур.`,
      '',
      `HP: ${character.hp}/${character.maxHp}`,
      `XP: ${character.xp}`,
      `Золото: ${character.gold}`,
      `Локация: ${character.locationId}`,
      `Прогресс: ${flags}`,
      player?.premium ? 'Статус: Premium' : 'Статус: свободный игрок',
    ].join('\n'),
  );
}

async function handleStart(ctx: Context): Promise<void> {
  if (!ctx.from) return;
  const profile = ensureTelegramPlayer({
    id: ctx.from.id,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
  });

  if (profile.banned) {
    await ctx.reply(
      '⛔ Доступ к миру закрыт. Если это ошибка — напиши мастерам в админ-панели.',
    );
    return;
  }

  const settings = getGameSettings();
  if (settings.maintenance) {
    await ctx.reply(`🌙 ${settings.maintenanceMessage}`);
    return;
  }

  if (!profile.character) {
    if (!settings.registrationOpen) {
      await ctx.reply('Регистрация сейчас закрыта. Загляни чуть позже.');
      return;
    }
    const name =
      [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') ||
      'странник';
    await ctx.reply(
      [
        `⚔️ Добро пожаловать в ${settings.worldName}, ${name}.`,
        '',
        'Мир ещё не знает твоего имени — но уже чувствует твой шаг.',
        '',
        'Кем ты был(а) до того, как всё сломалось?',
      ].join('\n'),
      { reply_markup: raceKeyboard() },
    );
    return;
  }

  await sendScene(
    ctx,
    profile.playerId,
    currentSceneId(profile.playerId),
    'Ты снова здесь. Мир помнит твой прошлый шаг.\n\n',
  );
}

async function handleWorld(ctx: Context): Promise<void> {
  const boss = getWorldBoss();
  const settings = getGameSettings();
  const lines = [
    `✧ ${settings.worldName}`,
    '',
    boss
      ? `Мировой босс: ${boss.name}\nHP: ${boss.hp}/${boss.maxHp}`
      : 'Мировой босс ещё спит. Мастера решают, когда будить.',
    '',
    'Скоро здесь появятся локации, чат, гильдии и рынок.',
  ];
  await ctx.reply(lines.join('\n'));
}

async function handleTop(ctx: Context): Promise<void> {
  const top = getTopPlayers(10);
  if (top.length === 0) {
    await ctx.reply('Пока в мире нет героев. Стань первым.');
    return;
  }
  const lines = ['🏆 Сильнейшие в мире', ''];
  top.forEach((player, index) => {
    lines.push(
      `${index + 1}. ${player.name} — ${player.race} ${player.className}, ${player.level} ур.`,
    );
  });
  await ctx.reply(lines.join('\n'));
}

async function handleSceneCommand(ctx: Context): Promise<void> {
  if (!ctx.from) return;
  const profile = ensureTelegramPlayer({
    id: ctx.from.id,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
  });
  if (profile.banned) {
    await ctx.reply('⛔ Доступ к миру закрыт.');
    return;
  }
  if (!profile.character) {
    await ctx.reply('Сначала создай персонажа: /start');
    return;
  }
  await sendScene(ctx, profile.playerId, currentSceneId(profile.playerId));
}

function applyChoice(playerId: number, choice: SceneChoice): void {
  if (choice.gold) grantGold(playerId, choice.gold);
  if (choice.xp) {
    const rate = getGameSettings().xpRate;
    grantXp(playerId, Math.round(choice.xp * rate));
  }
  if (choice.heal) healPlayer(playerId);
  if (choice.item) grantItem(playerId, choice.item.id, choice.item.qty);
  if (choice.flags) {
    for (const [key, value] of Object.entries(choice.flags)) {
      setFlag(playerId, key, value);
    }
  }
  setFlag(playerId, 'prologue_step', choice.next);
  const character = getCharacter(playerId);
  logActivity(
    playerId,
    'choice',
    `${character?.name ?? 'Игрок'} ${choice.log}`,
    { scene: choice.next, choice: choice.id },
  );
}

async function handleCreateCallback(ctx: Context, data: string): Promise<void> {
  if (!ctx.from) return;
  const profile = ensureTelegramPlayer({
    id: ctx.from.id,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
  });
  if (profile.banned) {
    await ctx.answerCallbackQuery({ text: 'Доступ закрыт' });
    return;
  }
  if (profile.character) {
    await ctx.answerCallbackQuery({ text: 'Персонаж уже создан' });
    return;
  }

  const parts = data.split(':');
  // create:race:<id> | create:class:<race>:<class> | create:back
  if (parts[1] === 'race' && parts[2]) {
    const race = raceById(parts[2]);
    if (!race) {
      await ctx.answerCallbackQuery({ text: 'Неизвестный народ' });
      return;
    }
    setFlag(profile.playerId, 'pending_race', race.id);
    await ctx.answerCallbackQuery({ text: `${race.name}: ${race.blurb}` });
    await ctx.editMessageText(
      [
        `✦ ${race.name}`,
        race.blurb,
        '',
        'Теперь выбери путь. Он определит твои сильные стороны — но не судьбу.',
      ].join('\n'),
      { reply_markup: classKeyboard(race.id) },
    );
    return;
  }

  if (parts[1] === 'back') {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(
      'Кем ты был(а) до того, как всё сломалось?',
      { reply_markup: raceKeyboard() },
    );
    return;
  }

  if (parts[1] === 'class' && parts[2] && parts[3]) {
    const race = raceById(parts[2]);
    const klass = classById(parts[3]);
    if (!race || !klass) {
      await ctx.answerCallbackQuery({ text: 'Неизвестный путь' });
      return;
    }

    const character = createCharacter(profile.playerId, {
      name:
        [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') ||
        'Странник',
      raceId: race.id,
      classId: klass.id,
    });
    if (!character) {
      await ctx.answerCallbackQuery({ text: 'Не удалось создать персонажа' });
      return;
    }
    await ctx.answerCallbackQuery({ text: 'Персонаж создан' });
    await ctx.editMessageText(
      [
        `✦ ${character.name}`,
        `${character.race} · ${character.className}`,
        '',
        'Ты сделал(а) первый шаг. Мир ответил.',
      ].join('\n'),
    );
    await sendScene(ctx, profile.playerId, currentSceneId(profile.playerId));
  }
}

async function handleSceneCallback(
  ctx: Context,
  sceneId: string,
  choiceId: string,
): Promise<void> {
  if (!ctx.from) return;
  const profile = ensureTelegramPlayer({
    id: ctx.from.id,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
  });
  if (profile.banned) {
    await ctx.answerCallbackQuery({ text: 'Доступ закрыт' });
    return;
  }
  if (!profile.character) {
    await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' });
    await handleStart(ctx);
    return;
  }

  const current = currentSceneId(profile.playerId);
  if (current !== sceneId) {
    await ctx.answerCallbackQuery({ text: 'Эта сцена уже позади' });
    await sendScene(ctx, profile.playerId, current);
    return;
  }

  const scene = getScene(sceneId);
  const choice = scene.choices.find((item) => item.id === choiceId);
  if (!choice) {
    await ctx.answerCallbackQuery({ text: 'Такого выбора нет' });
    return;
  }

  if (choice.id === 'profile') {
    await ctx.answerCallbackQuery();
    await sendProfile(ctx, profile.playerId);
    return;
  }

  applyChoice(profile.playerId, choice);
  await ctx.answerCallbackQuery({ text: 'Выбор записан' });

  try {
    await ctx.editMessageReplyMarkup({
      reply_markup: { inline_keyboard: [] },
    });
  } catch {
    // У старого сообщения могло не быть клавиатуры.
  }

  await sendScene(
    ctx,
    profile.playerId,
    choice.next,
    `Ты ${choice.log}.\n\n`,
  );
}

/* ------------------------------------------------------------------ */
/* Запуск и остановка                                                  */
/* ------------------------------------------------------------------ */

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

  instance.use(async (ctx, next) => {
    if (ctx.from) touchTelegramPlayer(ctx.from.id);
    await next();
  });

  instance.command('start', handleStart);
  instance.command('scene', handleSceneCommand);
  instance.command('profile', async (ctx) => {
    if (!ctx.from) return;
    const profile = ensureTelegramPlayer({
      id: ctx.from.id,
      username: ctx.from.username,
      firstName: ctx.from.first_name,
      lastName: ctx.from.last_name,
    });
    if (profile.banned) {
      await ctx.reply('⛔ Доступ к миру закрыт.');
      return;
    }
    if (!profile.character) {
      await ctx.reply('Сначала создай персонажа: /start');
      return;
    }
    await sendProfile(ctx, profile.playerId);
  });
  instance.command('world', handleWorld);
  instance.command('top', handleTop);
  instance.command('help', async (ctx) => {
    await ctx.reply(
      [
        '⚔️ Команды:',
        '/start — войти в мир или продолжить путь',
        '/scene — текущая сцена',
        '/profile — персонаж, HP и золото',
        '/world — состояние мира',
        '/top — сильнейшие игроки',
        '/help — эта справка',
        '',
        'Выборы делаются кнопками под сценой. Каждый выбор остаётся в истории.',
      ].join('\n'),
    );
  });

  instance.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data;
    if (data.startsWith('create:')) {
      await handleCreateCallback(ctx, data).catch(() => undefined);
      return;
    }
    if (data.startsWith('scene:')) {
      const [, sceneId, choiceId] = data.split(':');
      if (sceneId && choiceId) {
        await handleSceneCallback(ctx, sceneId, choiceId);
      }
    }
  });

  instance.on('message:text', async (ctx) => {
    if (ctx.message.text.startsWith('/')) return;
    if (!ctx.from) return;
    const profile = ensureTelegramPlayer({
      id: ctx.from.id,
      username: ctx.from.username,
      firstName: ctx.from.first_name,
      lastName: ctx.from.last_name,
    });
    if (profile.banned) {
      await ctx.reply('⛔ Доступ к миру закрыт.');
      return;
    }
    if (!profile.character) {
      await ctx.reply('Сначала создай персонажа: /start');
      return;
    }
    await ctx.reply(
      'Мир слышит тебя, но пока отвечает только сценами.\n\n/scene — продолжить путь.',
    );
  });

  instance.catch((error) => {
    lastError = error.message;
    logActivity(null, 'bot_error', `Ошибка обработки: ${error.message}`);
  });

  bot = instance;

  try {
    await instance.api.deleteWebhook({ drop_pending_updates: false });
  } catch {
    // Не критично: возможно, вебхука и не было.
  }

  instance
    .start({
      onStart: (info) => {
        state = 'running';
        username = info.username ?? null;
        startedAt = new Date().toISOString();
        lastError = null;
        logActivity(null, 'bot_start', `Бот @${info.username} запущен`);
        void instance.api
          .setMyCommands([
            { command: 'start', description: 'Войти в мир' },
            { command: 'scene', description: 'Текущая сцена' },
            { command: 'profile', description: 'Профиль персонажа' },
            { command: 'world', description: 'Состояние мира' },
            { command: 'top', description: 'Сильнейшие игроки' },
            { command: 'help', description: 'Справка' },
          ])
          .catch(() => undefined);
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

export async function broadcast(
  text: string,
  audience: 'all' | 'online' | 'premium' | 'with_character' = 'all',
): Promise<{
  sent: number;
  failed: number;
  total: number;
}> {
  if (!bot || state !== 'running') {
    throw new Error('Сначала запустите бота');
  }

  const recipients = listBroadcastRecipients(audience);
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

  logActivity(
    null,
    'broadcast',
    `Рассылка (${audience}): доставлено ${sent}, ошибок ${failed}`,
  );
  return { sent, failed, total: recipients.length };
}

export async function sendMessageToPlayer(
  playerId: number,
  text: string,
): Promise<boolean> {
  if (!bot || state !== 'running') {
    throw new Error('Сначала запустите бота');
  }
  const player = getPlayer(playerId);
  if (!player) throw new Error('Игрок не найден');
  try {
    await bot.api.sendMessage(player.telegramId, text);
    logActivity(playerId, 'admin_message', `Мастер отправил сообщение игроку`);
    return true;
  } catch {
    return false;
  }
}

export function findPlayerByTelegram(telegramId: string | number) {
  return getPlayerByTelegramId(telegramId);
}
