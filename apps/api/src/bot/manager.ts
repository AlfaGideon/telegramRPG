import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  ROOT_DIR,
  CLASSES,
  RACES,
  COSMETIC_KINDS,
  buyListing,
  cancelListing,
  claimDailyBonus,
  classById,
  createCharacter,
  createGuild,
  createListing,
  depositGuildGold,
  duelPlayer,
  ensureTelegramPlayer,
  equipCosmetic,
  getActiveEntitlements,
  getCosmetic,
  getEquippedCosmetics,
  getPremiumInfo,
  getBotToken,
  getCharacter,
  getCharacterLocation,
  getFlag,
  getGameSettings,
  getGuildForPlayer,
  getGuildMembers,
  getMarketStats,
  getPlayer,
  getPlayerByTelegramId,
  getPlayerDetail,
  getPlayerWorldSummary,
  getPvpLeaderboard,
  getPvpRating,
  getTopPlayers,
  getWorldBoss,
  grantGold,
  grantItem,
  grantXp,
  healPlayer,
  isAutostart,
  isPremium,
  joinGuild,
  leaveGuild,
  listBroadcastRecipients,
  listChatMessages,
  listCosmetics,
  listGuilds,
  listLocations,
  listMarket,
  listPlayersHere,
  locationName,
  logActivity,
  ownsCosmetic,
  promoteGuildMember,
  purchaseCosmeticWithStars,
  purchasePremiumWithStars,
  raceById,
  isConsumableItem,
  resetProgress,
  restPlayer,
  sendChatMessage,
  setFlag,
  teleportPlayer,
  touchTelegramPlayer,
  travelTo,
  unequipCosmetic,
  useInventoryItem,
  withdrawGuildGold,
} from '@rpg/core';
import { Bot, InlineKeyboard, InputFile, type Context } from 'grammy';
import { getScene, renderScene, type Scene, type SceneChoice } from './scenes';
import {
  LANDMARKS,
  LANDMARK_BY_LOCATION,
  MAP_LEGEND,
  SCENE_ANCHORS,
  WORLD_START,
  biomeAt,
  isValidPos,
  mapText,
  posKey,
  questHint,
  step,
  type BiomePos,
  type Dir,
} from './world';
import { LOCATION_EVENTS, type LocationEvent } from './location-events';

const SCENE_IMAGE_DIR = path.join(ROOT_DIR, 'assets/scenes');
const SCENE_PLACEHOLDER_DIR = path.join(SCENE_IMAGE_DIR, 'placeholder');

function sceneImage(sceneId: string): string | null {
  const safe = sceneId.replace(/[^a-z0-9_-]/gi, '');
  for (const dir of [SCENE_IMAGE_DIR, SCENE_PLACEHOLDER_DIR]) {
    for (const ext of ['jpg', 'png']) {
      const file = path.join(dir, `${safe}.${ext}`);
      if (existsSync(file)) return file;
    }
  }
  return null;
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

function choiceVisible(playerId: number, choice: SceneChoice): boolean {
  if (choice.once && getFlag(playerId, choice.once) !== null) return false;
  if (choice.showIf) {
    const value = getFlag(playerId, choice.showIf.flag);
    if (choice.showIf.value === undefined ? value === null : value !== choice.showIf.value) {
      return false;
    }
  }
  if (choice.hideIf) {
    const value = getFlag(playerId, choice.hideIf.flag);
    if (choice.hideIf.value === undefined ? value !== null : value === choice.hideIf.value) {
      return false;
    }
  }
  return true;
}

function visibleChoices(playerId: number, scene: Scene): SceneChoice[] {
  return scene.choices.filter((choice) => choiceVisible(playerId, choice));
}

function sceneKeyboard(scene: Scene, playerId: number): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const choice of visibleChoices(playerId, scene)) {
    keyboard.text(choice.label, `scene:${scene.id}:${choice.id}`).row();
  }
  keyboard.text('🗺 Мир', 'menu:go').text('🎛 Меню', 'menu:main');
  return keyboard;
}

/* ------------------------------------------------------------------ */
/* Инлайн-меню: всё управление кнопками, без слеш-команд               */
/* ------------------------------------------------------------------ */

const PENDING_TTL_MS = 5 * 60 * 1000;

type PendingInput =
  | { kind: 'chat'; channel: 'local' | 'global' }
  | { kind: 'guild_create' }
  | { kind: 'guild_join' }
  | { kind: 'guild_deposit' }
  | { kind: 'guild_withdraw' }
  | { kind: 'sell'; inventoryId: number };

const pendingInputs = new Map<
  number,
  { input: PendingInput; expires: number }
>();

function setPendingInput(playerId: number, input: PendingInput): void {
  pendingInputs.set(playerId, {
    input,
    expires: Date.now() + PENDING_TTL_MS,
  });
}

function takePendingInput(playerId: number): PendingInput | null {
  const entry = pendingInputs.get(playerId);
  if (!entry) return null;
  pendingInputs.delete(playerId);
  return entry.expires >= Date.now() ? entry.input : null;
}

function backToMenu(keyboard: InlineKeyboard): InlineKeyboard {
  return keyboard.row().text('⬅️ Меню', 'menu:main');
}

function mainMenuKeyboard(): InlineKeyboard {
  // Плотное меню: сюжет живёт на карте (метка !), отдельного раздела нет.
  return new InlineKeyboard()
    .text('🗺 Мир', 'menu:go')
    .text('👤 Профиль', 'menu:profile')
    .row()
    .text('💬 Чат', 'menu:chat')
    .text('⚔️ Дела', 'menu:deeds')
    .row()
    .text('⋯ Ещё', 'menu:more');
}

function chatSubmenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('💬 Локальный чат', 'menu:chat:local')
    .text('📣 Мировой чат', 'menu:chat:global')
    .row()
    .text('⬅️ Назад', 'menu:main');
}

function deedsSubmenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('⚔️ Дуэль', 'menu:duel')
    .text('🛏 Отдых', 'menu:rest')
    .row()
    .text('🛒 Рынок', 'menu:market')
    .text('🎨 Лавка', 'menu:shop')
    .row()
    .text('🏰 Гильдия', 'menu:guild')
    .text('🏆 Топ', 'menu:top')
    .row()
    .text('⬅️ Назад', 'menu:main');
}

function moreSubmenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('💎 Premium', 'menu:premium')
    .text('🎁 Бонус', 'menu:daily')
    .row()
    .text('❤️ Поддержать', 'menu:donate')
    .text('🌍 Обзор мира', 'menu:world')
    .row()
    .text('ℹ️ Помощь', 'menu:help')
    .text('⬅️ Назад', 'menu:main');
}

async function sendMainMenu(ctx: Context): Promise<void> {
  await ctx.reply(
    [
      '🎛 Меню',
      '🗺 Мир — биомы 10×10: ходи по клеткам стрелками, квесты — метка !,',
      'переходы между биомами — через «+» на ребре карты.',
      '👤 Профиль, 💬 Чат, ⚔️ Дела, ⋯ Ещё — остальные разделы.',
    ].join('\n'),
    { reply_markup: mainMenuKeyboard() },
  );
}

async function sendHelp(ctx: Context): Promise<void> {
  await ctx.reply(
    [
      '⚔️ Как играть',
      '',
      'Мир — биомы, каждый размером 10×10. Двигайся стрелками ⬆️⬇️⬅️➡️.',
      '• Клетка «@» — ты; «!» — квест; «+» — проход в соседний биом;',
      '  за край биома — только через «+» (перевал, брод, ворота).',
      '• Сюжет встроен в карту: дошёл(а) до «!» — история продолжается.',
      '• Ориентиры «$» (деревня, храм, кузница, арена…) — картинка места,',
      '  действия ✨ и «Кто здесь».',
      '',
      'Разделы меню: 🗺 Мир, 👤 Профиль, 💬 Чат, ⚔️ Дела, ⋯ Ещё.',
      'Слеш-команд всего две: /start — войти в мир, /restart — начать заново.',
    ].join('\n'),
    { reply_markup: mainMenuKeyboard() },
  );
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
  const keyboard = sceneKeyboard(scene, playerId);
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
  const detail = getPlayerDetail(playerId);
  const world = getPlayerWorldSummary(playerId);
  const chapter =
    getFlag(playerId, 'chapter') === '1'
      ? getFlag(playerId, 'capital_entered') === 'true'
        ? 'Глава 1 · столица'
        : 'Глава 1'
      : 'Пролог';
  const inventory = (detail?.inventory ?? [])
    .slice(0, 10)
    .map(
      (item) =>
        `#${item.id} ${item.name}${item.qty > 1 ? ` ×${item.qty}` : ''}${
          item.equipped ? ' (надето)' : ''
        }`,
    );
  const equipped = getEquippedCosmetics(playerId);
  const premium = getPremiumInfo(playerId);

  const lines = [
    `☗ ${character.name}${equipped.title ? ` · «${equipped.title.name}»` : ''}`,
    `${character.race} · ${character.className} · ${character.level} ур.`,
    '',
    `HP: ${character.hp}/${character.maxHp}`,
    `XP: ${character.xp}`,
    `Золото: ${character.gold}`,
    `Локация: ${world.location?.name ?? character.locationId}`,
    `Гильдия: ${world.guild ? `[${world.guild.tag}] ${world.guild.name}` : 'нет'}`,
    `Арена: ${world.rating.rating} (${world.rating.wins}П / ${world.rating.losses}П)`,
    `Прогресс: ${chapter}`,
    premium.active
      ? `Статус: Premium${premium.daysLeft > 0 ? ` (${premium.daysLeft} дн.)` : ''}`
      : 'Статус: свободный игрок',
  ];
  const looks = [
    equipped.frame ? `Рамка: ${equipped.frame.name}` : '',
    equipped.color ? `Цвет: ${equipped.color.name}` : '',
    equipped.aura ? `Аура: ${equipped.aura.name}` : '',
    equipped.pet ? `Питомец: ${equipped.pet.name}` : '',
  ].filter(Boolean);
  if (looks.length > 0) lines.push('', 'Облик:', ...looks);
  if (inventory.length > 0) {
    lines.push('', 'Сумка:', ...inventory);
  }
  await ctx.reply(lines.join('\n'), {
    reply_markup: new InlineKeyboard()
      .text('🎒 Сумка', 'menu:bag')
      .text('🏆 Топ', 'menu:top')
      .row()
      .text('⚔️ Дела', 'menu:deeds')
      .text('⬅️ Меню', 'menu:main'),
  });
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
    await ctx.reply(`🌙 ${settings.maintenanceMessage}`, { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }

  if (!profile.character) {
    if (!settings.registrationOpen) {
      await ctx.reply('Регистрация сейчас закрыта. Загляни чуть позже.', { reply_markup: backToMenu(new InlineKeyboard()) });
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

  // Настойчивая нижняя кнопка: заменяет любую старую клавиатуру
  // (включая устаревшие кнопки «Сюжет» из прошлых версий).
  await ctx.reply('🎛 Меню всегда внизу — нажимай «☰ Меню».', {
    reply_markup: {
      keyboard: [[{ text: '☰ Меню' }]],
      resize_keyboard: true,
      is_persistent: true,
    },
  });
  await sendScene(
    ctx,
    profile.playerId,
    currentSceneId(profile.playerId),
    'Ты снова здесь. Мир помнит твой прошлый шаг.\n\n',
  );
}

async function handleTop(ctx: Context): Promise<void> {
  const top = getTopPlayers(10);
  if (top.length === 0) {
    await ctx.reply('Пока в мире нет героев. Стань первым.', { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  const lines = ['🏆 Сильнейшие в мире', ''];
  top.forEach((player, index) => {
    lines.push(
      `${index + 1}. ${player.name} — ${player.race} ${player.className}, ${player.level} ур.`,
    );
  });
  await ctx.reply(lines.join('\n'), {
    reply_markup: new InlineKeyboard()
      .text('👤 Профиль', 'menu:profile')
      .text('⬅️ Меню', 'menu:main'),
  });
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
  if (choice.once) setFlag(playerId, choice.once, 'true');
  if (choice.teleport) teleportPlayer(playerId, choice.teleport);
  setFlag(playerId, 'prologue_step', choice.next);
  const character = getCharacter(playerId);
  logActivity(
    playerId,
    'choice',
    `${character?.name ?? 'Игрок'} ${choice.log}`,
    {
      scene: choice.next,
      choice: choice.id,
      ...(choice.teleport ? { teleport: choice.teleport } : {}),
    },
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
  if (!choice || !choiceVisible(profile.playerId, choice)) {
    await ctx.answerCallbackQuery({ text: 'Этот выбор уже сделан' });
    await sendScene(ctx, profile.playerId, current);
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

  const logPrefix = `Ты ${choice.log}.\n\n`;
  // Телепорт выбора переносит и точку на карте — история не рвётся.
  if (choice.teleport) {
    const cell = LANDMARK_BY_LOCATION[choice.teleport];
    if (cell) setWorldPos(profile.playerId, cell);
  }

  // Следующий шаг истории: если его якорь здесь же — показываем сразу,
  // иначе возвращаем на карту: дальше игрок идёт к клетке !.
  const nextAnchor = SCENE_ANCHORS[choice.next] ?? null;
  const pos = getWorldPos(profile.playerId);
  if (
    nextAnchor &&
    nextAnchor.biome === pos.biome &&
    nextAnchor.x === pos.x &&
    nextAnchor.y === pos.y
  ) {
    await sendScene(ctx, profile.playerId, choice.next, logPrefix);
    return;
  }
  // Одиночное короткое сообщение: лог выбора + куда идти за квестом.
  // Без карты, биомов и фото — это отдельный экран «🗺 Мир».
  await sendQuestNudge(ctx, profile.playerId, logPrefix);
}

async function sendQuestNudge(
  ctx: Context,
  playerId: number,
  prefix: string,
): Promise<void> {
  const pos = getWorldPos(playerId);
  const current = currentSceneId(playerId);
  const anchor = SCENE_ANCHORS[current] ?? null;
  const lines = [prefix.trimEnd()];
  if (anchor) {
    const title = getScene(current).title;
    const hint = questHint(pos, anchor);
    lines.push(
      '',
      hint === 'здесь же'
        ? `📌 «${title}» — ждёт здесь.`
        : `📌 «${title}»: ${hint}.`,
    );
  }
  await ctx.reply(lines.join('\n'), {
    reply_markup: new InlineKeyboard()
      .text('🗺 Мир', 'menu:go')
      .text('🎛 Меню', 'menu:main'),
  });
}

/* ------------------------------------------------------------------ */
/* Мир: локации, чат, рынок, гильдии, PvP                              */
/* ------------------------------------------------------------------ */

function commandArg(ctx: Context): string {
  return typeof ctx.match === 'string' ? ctx.match.trim() : '';
}

async function withCharacter(
  ctx: Context,
): Promise<{ playerId: number; name: string } | null> {
  if (!ctx.from) return null;
  const profile = ensureTelegramPlayer({
    id: ctx.from.id,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
  });
  if (profile.banned) {
    await ctx.reply('⛔ Доступ к миру закрыт.');
    return null;
  }
  if (!profile.character) {
    await ctx.reply('Сначала создай персонажа.', {
      reply_markup: new InlineKeyboard().text('▶️ Начать', 'menu:main'),
    });
    return null;
  }
  return { playerId: profile.playerId, name: profile.character.name };
}

/** События локации, доступные игроку прямо сейчас (одноразовые уже выполненные — скрыты). */
function visibleLocationEvents(playerId: number, locationId: string): LocationEvent[] {
  const events = LOCATION_EVENTS[locationId] ?? [];
  return events.filter((event) => {
    if (event.once && getFlag(playerId, `evt_${event.id}`) !== null) return false;
    return true;
  });
}

/** Сколько миллисекунд осталось кулдауна события (0 — можно). */
function eventCooldownLeft(playerId: number, event: LocationEvent): number {
  if (!event.cooldownMs) return 0;
  const started = Number(getFlag(playerId, `evt_cd_${event.id}`) ?? '0');
  if (!started) return 0;
  const left = started + event.cooldownMs - Date.now();
  return left > 0 ? left : 0;
}

function locationKeyboard(locationId: string, playerId: number): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const location = listLocations().find((item) => item.id === locationId);
  for (const event of visibleLocationEvents(playerId, locationId)) {
    const cooling = eventCooldownLeft(playerId, event) > 0;
    keyboard
      .text(`${cooling ? '⏳' : '✨'} ${event.label}`, `evt:${locationId}:${event.id}`)
      .row();
  }
  for (const exit of location?.exits ?? []) {
    keyboard.text(`→ ${locationName(exit)}`, `go:${exit}`).row();
  }
  keyboard
    .text('👥 Кто здесь', 'menu:who')
    .text('🌍 Обзор мира', 'menu:world')
    .row()
    .text('🗺 Мир', 'menu:go')
    .text('⬅️ Меню', 'menu:main');
  return keyboard;
}

function formatLocation(playerId: number, locationId: string): string {
  const location =
    listLocations().find((item) => item.id === locationId) ?? null;
  if (!location) return `Локация: ${locationId}`;
  const here = listPlayersHere(location.id, playerId);
  const exits = location.exits.map(
    (id) => `→ ${locationName(id)}`,
  );
  const flags = [
    location.pvp ? '⚔ PvP' : '🛡 безопасно',
    `ур. ${location.minLevel}+`,
  ].join(' · ');
  return [
    `✧ ${location.name}`,
    `${location.region} · ${flags}`,
    '',
    location.description,
    '',
    `Пути: ${exits.length > 0 ? exits.join(' · ') : 'нет'}`,
    here.length > 0
      ? `Здесь: ${here
          .map((player) => `${player.name} (${player.level})`)
          .join(', ')}`
      : 'Здесь пока никого.',
    'Выбери путь кнопкой ниже.',
  ].join('\n');
}

/** Картина локации: assets/scenes/loc_<id>.jpg (см. LOCATION_ART в build-scene-art.ts). */
function locationImage(locationId: string): string | null {
  const safe = locationId.replace(/[^a-z0-9]+/gi, '_');
  for (const ext of ['jpg', 'png']) {
    const file = path.join(SCENE_IMAGE_DIR, `loc_${safe}.${ext}`);
    if (existsSync(file)) return file;
  }
  return null;
}

async function sendLocation(
  ctx: Context,
  playerId: number,
  prefix = '',
): Promise<void> {
  const character = getCharacter(playerId);
  if (!character) return;
  const text = `${prefix}${formatLocation(playerId, character.locationId)}`;
  const keyboard = locationKeyboard(character.locationId, playerId);
  const image = locationImage(character.locationId);
  if (image) {
    try {
      if (text.length <= 1024) {
        await ctx.replyWithPhoto(new InputFile(image), {
          caption: text,
          reply_markup: keyboard,
        });
        return;
      }
      await ctx.replyWithPhoto(new InputFile(image), { reply_markup: keyboard });
      await ctx.reply(text);
      return;
    } catch {
      // Картина не ушла — отдаём текстом, кнопки важнее картинки.
    }
  }
  await ctx.reply(text, { reply_markup: keyboard });
}


async function handleTravelCallback(
  ctx: Context,
  targetId: string,
): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) {
    await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' });
    return;
  }
  const result = travelTo(who.playerId, targetId);
  if (!result.ok) {
    await ctx.answerCallbackQuery({ text: result.error });
    return;
  }
  await ctx.answerCallbackQuery({ text: `Ты в «${result.location.name}»` });
  const landmark = LANDMARK_BY_LOCATION[targetId];
  if (landmark) setWorldPos(who.playerId, landmark);
  await sendLocation(
    ctx,
    who.playerId,
    result.fast ? '✨ Быстрый путь Premium.\n\n' : '',
  );
}

/* ------------------------------------------------------------------ */
/* Мир 10×10: биомы, клетки, стрелки, квесты на карте                  */
/* ------------------------------------------------------------------ */

function getWorldPos(playerId: number): BiomePos {
  const biome = getFlag(playerId, 'world_biome');
  const rawX = getFlag(playerId, 'world_x');
  const rawY = getFlag(playerId, 'world_y');
  if (biome === null || rawX === null || rawY === null) return { ...WORLD_START };
  const pos: BiomePos = { biome, x: Number(rawX), y: Number(rawY) };
  return isValidPos(pos) ? pos : { ...WORLD_START };
}

function setWorldPos(playerId: number, pos: BiomePos): void {
  setFlag(playerId, 'world_biome', pos.biome);
  setFlag(playerId, 'world_x', String(pos.x));
  setFlag(playerId, 'world_y', String(pos.y));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function worldKeyboard(playerId: number, landmarkId: string | null): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  keyboard.text('⬆️', 'menu:world:n').row();
  keyboard.text('⬅️', 'menu:world:w').text('⬇️', 'menu:world:s').text('➡️', 'menu:world:e').row();
  if (landmarkId) {
    for (const event of visibleLocationEvents(playerId, landmarkId)) {
      const cooling = eventCooldownLeft(playerId, event) > 0;
      keyboard
        .text(`${cooling ? '⏳' : '✨'} ${event.label}`, `evt:${landmarkId}:${event.id}`)
        .row();
    }
  }
  keyboard
    .text('👥 Кто здесь', 'menu:who')
    .text('🌍 Обзор мира', 'menu:world')
    .row()
    .text('⬅️ Меню', 'menu:main');
  return keyboard;
}

/**
 * Карта мира: биом текущей клетки, картинка ориентира (если он здесь),
 * текст карты с метками (@ ты, ! квест, + проход) и стрелки движения.
 */
async function sendWorld(ctx: Context, playerId: number, prefix = ''): Promise<void> {
  const character = getCharacter(playerId);
  if (!character) return;
  const pos = getWorldPos(playerId);
  const current = currentSceneId(playerId);
  const anchor = SCENE_ANCHORS[current] ?? null;

  // Стоим на якоре текущего шага истории — сцена разыгрывается на месте.
  if (anchor && anchor.biome === pos.biome && anchor.x === pos.x && anchor.y === pos.y) {
    await sendScene(ctx, playerId, current, prefix);
    return;
  }

  const biome = biomeAt(pos);
  const landmarkId = LANDMARKS[posKey(pos)] ?? null;
  const location = landmarkId
    ? listLocations().find((item) => item.id === landmarkId) ?? null
    : null;

  const lines: string[] = [];
  if (prefix.trim().length > 0) lines.push(prefix.trimEnd(), '');
  // Компактный заголовок: одно место + биом, без «полотна» описаний.
  lines.push(
    location
      ? `✧ ${escapeHtml(location.name)} · ${biome?.name ?? ''}`
      : `🌍 ${biome?.name ?? 'Край карты'}`,
  );
  lines.push('', `<pre>${mapText(pos, anchor)}</pre>`, '', MAP_LEGEND);
  if (anchor) {
    const quest = getScene(current);
    const hint = questHint(pos, anchor);
    lines.push(
      '',
      hint === 'здесь же'
        ? `📌 «${escapeHtml(quest.title)}» — ждёт здесь.`
        : `📌 «${escapeHtml(quest.title)}»: ${hint}.`,
    );
  }

  const caption = lines.join('\n');
  const keyboard = worldKeyboard(playerId, landmarkId);
  const image = landmarkId ? locationImage(landmarkId) : null;

  if (image && caption.length <= 1024) {
    try {
      await ctx.replyWithPhoto(new InputFile(image), {
        caption,
        parse_mode: 'HTML',
        reply_markup: keyboard,
      });
      return;
    } catch {
      // Картина не ушла — карта важнее картинки.
    }
  }
  await ctx.reply(caption, { parse_mode: 'HTML', reply_markup: keyboard });
}

/** Шаг по карте: ⬆️⬇️⬅️➡️. Между биомами — только через проход «+» на ребре. */
async function handleWorldMove(ctx: Context, dir: Dir): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) {
    await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' }).catch(() => undefined);
    return;
  }
  const from = getWorldPos(who.playerId);
  const result = step(from, dir);
  if (!result.ok) {
    const text =
      result.reason === 'world_edge'
        ? 'Край мира — дальше только внутрь.'
        : result.reason === 'sea'
          ? 'Море непроходимо.'
          : 'Здесь непроходимо. Между биомами — только через проход «+» на ребре карты.';
    await ctx.answerCallbackQuery({ text, show_alert: true }).catch(() => undefined);
    return;
  }

  const to = result.to;
  setWorldPos(who.playerId, to);
  await ctx.answerCallbackQuery().catch(() => undefined);

  const landmarkId = LANDMARKS[posKey(to)] ?? null;
  let prefix = '';
  if (landmarkId) {
    const character = getCharacter(who.playerId);
    if (character && character.locationId !== landmarkId) {
      teleportPlayer(who.playerId, landmarkId);
    }
    // Заголовок экрана и так покажет место и биом — без лишних строк.
  } else if (result.crossing && result.pass) {
    prefix = `🛤 ${result.pass}\n\n`;
  }

  const current = currentSceneId(who.playerId);
  const anchor = SCENE_ANCHORS[current];
  if (anchor && anchor.biome === to.biome && anchor.x === to.x && anchor.y === to.y) {
    await sendScene(ctx, who.playerId, current, prefix);
    return;
  }
  await sendWorld(ctx, who.playerId, prefix);
}

/** ✨ Событие локации: награда + результат. Одноразовые пропадают, кулдауны — по таймеру. */
async function handleLocationEvent(ctx: Context, data: string): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) {
    await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' });
    return;
  }
  const [, locationId, eventId] = data.split(':');
  const character = getCharacter(who.playerId);
  if (!character) return;
  if (!locationId || !eventId || character.locationId !== locationId) {
    await ctx.answerCallbackQuery({ text: 'Ты уже не здесь', show_alert: true });
    return;
  }
  const event = (LOCATION_EVENTS[locationId] ?? []).find((item) => item.id === eventId);
  if (!event) {
    await ctx.answerCallbackQuery({ text: 'Это событие уже прошло' });
    return;
  }
  if (event.once && getFlag(who.playerId, `evt_${event.id}`) !== null) {
    await ctx.answerCallbackQuery({ text: 'Ты уже это делал(а)' });
    return;
  }
  const cooling = eventCooldownLeft(who.playerId, event);
  if (cooling > 0) {
    const minutes = Math.max(1, Math.ceil(cooling / 60_000));
    await ctx.answerCallbackQuery({ text: `⏳ Ещё ${minutes} мин. перерыв` });
    return;
  }

  if (event.once) setFlag(who.playerId, `evt_${event.id}`, 'true');
  if (event.cooldownMs) setFlag(who.playerId, `evt_cd_${event.id}`, String(Date.now()));
  if (event.gold) grantGold(who.playerId, event.gold);
  if (event.xp) grantXp(who.playerId, Math.round(event.xp * getGameSettings().xpRate));
  if (event.heal) healPlayer(who.playerId);
  if (event.item) grantItem(who.playerId, event.item.id, event.item.qty);
  logActivity(who.playerId, 'event', `${character.name}: ${event.label}`, {
    location: locationId,
    event: eventId,
  });

  const rewards: string[] = [];
  if (event.gold) rewards.push(`${event.gold > 0 ? '+' : ''}${event.gold} зол.`);
  if (event.xp) rewards.push(`+${event.xp} опыта`);
  if (event.heal) rewards.push('восстановление сил');
  if (event.item) rewards.push(`${event.item.id.split('/').pop()} ×${event.item.qty}`);
  const rewardLine = rewards.length > 0 ? `\n\n🎁 ${rewards.join(', ')}` : '';
  await ctx.answerCallbackQuery({ text: 'Готово ✨' });
  await sendLocation(
    ctx,
    who.playerId,
    `✨ ${event.label}\n${event.text}${rewardLine}\n\n`,
  );
}

async function handleWho(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const character = getCharacter(who.playerId)!;
  const location = getCharacterLocation(who.playerId);
  if (!location) return;
  const here = listPlayersHere(location.id, who.playerId);
  if (here.length === 0) {
    await ctx.reply(`✧ ${location.name}\n\nЗдесь только ты. Пока что.`, {
      reply_markup: new InlineKeyboard()
        .text('🗺 Мир', 'menu:go')
        .text('⬅️ Меню', 'menu:main'),
    });
    return;
  }
  const lines = [`✧ ${location.name}`, ''];
  for (const player of here) {
    const tag = player.guildTag ? ` [${player.guildTag}]` : '';
    lines.push(
      `${player.name}${tag} — ${player.race} ${player.className}, ${player.level} ур., HP ${player.hp}/${player.maxHp}`,
    );
  }
  if (location.pvp) {
    lines.push('', 'Вызвать кого-то на бой можно через «⚔️ Дуэль».');
  }
  await ctx.reply(lines.join('\n'), {
    reply_markup: new InlineKeyboard()
      .text('⚔️ Дуэль', 'menu:duel')
      .text('⬅️ Меню', 'menu:main'),
  });
}

function chatLines(
  messages: ReturnType<typeof listChatMessages>,
  emptyText: string,
): string[] {
  if (messages.length === 0) return [emptyText];
  return messages.map((message) => {
    const time = message.createdAt.slice(11, 16);
    const where =
      message.channel === 'global'
        ? '🌍'
        : `✧ ${message.locationName ?? 'локация'}`;
    return `[${time}] ${where} ${message.playerName}: ${message.text}`;
  });
}


function formatMarketListing(
  listing: ReturnType<typeof listMarket>[number],
): string {
  return `#${listing.id} ${listing.itemName} ×${listing.qty} — ${listing.total} з. (${listing.price} за шт.) · ${listing.sellerName}`;
}

async function handleMarket(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const search = commandArg(ctx);
  const listings = listMarket({ search: search || undefined, limit: 10 });
  const settings = getGameSettings();
  const keyboard = new InlineKeyboard();

  if (listings.length === 0) {
    keyboard
      .text('➕ Выставить лот', 'market:sell')
      .row()
      .text('⬅️ Меню', 'menu:main');
    await ctx.reply(
      [
        `🏪 Рынок · налог ${settings.marketTaxPercent}%`,
        '',
        'Пока пусто. Выставь первый лот кнопкой ниже.',
      ].join('\n'),
      { reply_markup: keyboard },
    );
    return;
  }

  for (const listing of listings) {
    keyboard
      .text(`Купить #${listing.id} за ${listing.total}`, `buy:${listing.id}`)
      .row();
  }
  keyboard
    .text('📦 Мои лоты', 'market:lots')
    .text('➕ Выставить лот', 'market:sell');

  await ctx.reply(
    [
      `🏪 Рынок · налог ${settings.marketTaxPercent}%`,
      search ? `Поиск: «${search}»` : '',
      '',
      ...listings.map(formatMarketListing),
      '',
      'Покупка и продажа — кнопками.',
    ]
      .filter(Boolean)
      .join('\n'),
    { reply_markup: backToMenu(keyboard) },
  );
}


async function handleBuy(ctx: Context, listingId: number): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const result = buyListing(who.playerId, listingId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`, { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  await ctx.reply(
    `✅ Куплено: ${result.listing.itemName} ×${result.listing.qty} за ${result.listing.total} золота.\nНалог рынка: ${result.tax}.`,
    {
      reply_markup: new InlineKeyboard()
        .text('🛒 Рынок', 'menu:market')
        .text('🎒 Сумка', 'menu:bag')
        .row()
        .text('⬅️ Меню', 'menu:main'),
    },
  );
}

async function handleMyLots(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const listings = listMarket({ limit: 100 }).filter(
    (listing) => listing.sellerPlayerId === who.playerId,
  );
  if (listings.length === 0) {
    await ctx.reply('У тебя нет активных лотов.', {
      reply_markup: new InlineKeyboard()
        .text('➕ Выставить лот', 'market:sell')
        .row()
        .text('⬅️ Меню', 'menu:main'),
    });
    return;
  }
  const keyboard = new InlineKeyboard();
  for (const listing of listings) {
    keyboard.text(`Снять #${listing.id}`, `unlist:${listing.id}`).row();
  }
  await ctx.reply(
    ['🏪 Твои лоты', '', ...listings.map(formatMarketListing)].join('\n'),
    { reply_markup: keyboard },
  );
}

async function handleUnlist(ctx: Context, listingId: number): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const result = cancelListing(who.playerId, listingId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`, { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  await ctx.reply('✅ Лот снят, предметы вернулись в сумку.', { reply_markup: backToMenu(new InlineKeyboard()) });
}



function formatDuelResult(
  result: Extract<ReturnType<typeof duelPlayer>, { ok: true }>['result'],
  attackerId: number,
): string {
  const winner = getCharacter(result.winnerPlayerId);
  const loser = getCharacter(result.loserPlayerId);
  const iWon = result.winnerPlayerId === attackerId;
  const rating = iWon ? result.ratingWinner : result.ratingLoser;
  return [
    iWon ? '🏆 Победа!' : '💀 Поражение',
    `${winner?.name ?? '—'} победил(а) ${loser?.name ?? '—'} за ${result.rounds} раундов.`,
    `Рейтинг: ${rating}`,
    iWon ? '' : `Потеряно золота: ${result.goldLost}. Ты очнулся(ась) в храме.`,
    '',
    'Последние удары:',
    ...result.entries.slice(-6).map((entry) =>
      entry.dodged
        ? `  ${entry.actor} промахнулся(ась)`
        : `  ${entry.actor} → ${entry.damage}${entry.crit ? ' крит!' : ''} (${entry.target}: ${entry.targetHp} HP)`,
    ),
  ]
    .filter(Boolean)
    .join('\n');
}

async function handleDuelTarget(
  ctx: Context,
  playerId: number,
  targetId: number,
): Promise<void> {
  const result = duelPlayer(playerId, targetId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  const text = formatDuelResult(result.result, playerId);
  await ctx.reply(text, {
    reply_markup: new InlineKeyboard()
      .text('⚔️ Ещё дуэль', 'menu:duel')
      .text('👤 Профиль', 'menu:profile')
      .row()
      .text('⬅️ Меню', 'menu:main'),
  });

  if (!bot || state !== 'running') return;
  const defender = getPlayer(targetId);
  if (!defender) return;
  const attackerName = getCharacter(playerId)?.name ?? 'Неизвестный';
  const defenderWon = result.result.winnerPlayerId === targetId;
  try {
    await bot.api.sendMessage(
      defender.telegramId,
      [
        `⚔ Тебя вызвал(а) ${attackerName}.`,
        defenderWon
          ? '🏆 Ты победил(а) и сохранил(а) золото.'
          : `💀 Ты проиграл(а) и очнулся(ась) в храме. Потеряно ${result.result.goldLost} золота.`,
        'Ответь вызовом через «⚔️ Дуэль» в меню, если он(а) рядом.',
      ].join('\n'),
      {
        reply_markup: new InlineKeyboard()
          .text('⚔️ Дуэль', 'menu:duel')
          .text('⬅️ Меню', 'menu:main'),
      },
    );
  } catch {
    // Игрок мог заблокировать бота.
  }
}

async function handleDuel(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const character = getCharacter(who.playerId)!;
  const location = getCharacterLocation(who.playerId);
  if (!location) return;
  if (!location.pvp) {
    await ctx.reply(
      '⚔ Здесь нельзя драться. Ищи арену, северный тракт, лес или руины.',
      {
        reply_markup: new InlineKeyboard()
          .text('🗺 Мир', 'menu:go')
          .text('⬅️ Меню', 'menu:main'),
      },
    );
    return;
  }
  const targets = listPlayersHere(location.id, who.playerId);
  const arg = commandArg(ctx);

  if (!arg) {
    if (targets.length === 0) {
      await ctx.reply('⚔ Здесь не с кем драться. Позови кого-нибудь.', {
        reply_markup: new InlineKeyboard()
          .text('👥 Кто здесь', 'menu:who')
          .text('⬅️ Меню', 'menu:main'),
      });
      return;
    }
    const keyboard = new InlineKeyboard();
    for (const target of targets) {
      keyboard
        .text(
          `${target.name} · ${target.level} ур. · ${target.className}`,
          `duel:${target.playerId}`,
        )
        .row();
    }
    await ctx.reply(
      `⚔ Кто осмелится? Разница уровней — не больше 5.\nТвой уровень: ${character.level}.`,
      { reply_markup: keyboard },
    );
    return;
  }

  const numeric = Number(arg);
  const target = Number.isFinite(numeric)
    ? targets.find((item) => item.playerId === numeric)
    : targets.find(
        (item) => item.name.toLowerCase() === arg.toLowerCase(),
      ) ??
      targets.find((item) =>
        item.name.toLowerCase().includes(arg.toLowerCase()),
      );

  if (!target) {
    await ctx.reply('⚔ Такого противника здесь нет.', {
      reply_markup: new InlineKeyboard()
        .text('⚔️ Список', 'menu:duel')
        .text('⬅️ Меню', 'menu:main'),
    });
    return;
  }
  await handleDuelTarget(ctx, who.playerId, target.playerId);
}

async function handleRest(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const result = restPlayer(who.playerId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`, { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  const character = getCharacter(who.playerId)!;
  await ctx.reply(
    `🛏 Ты отдохнул(а) и восстановил(а) ${result.restored} HP.\nТеперь: ${character.hp}/${character.maxHp}.`,
    {
      reply_markup: new InlineKeyboard()
        .text('🛏 Ещё', 'menu:rest')
        .text('💬 Чат', 'menu:chat')
        .row()
        .text('⬅️ Меню', 'menu:main'),
    },
  );
}


async function handleWorld(ctx: Context): Promise<void> {
  const boss = getWorldBoss();
  const settings = getGameSettings();
  const locations = listLocations();
  const character = ctx.from
    ? getPlayerByTelegramId(ctx.from.id)?.character ?? null
    : null;
  const currentId = character?.locationId ?? null;
  const online = locations
    .map((location) => ({
      location,
      count: listPlayersHere(location.id).length,
    }))
    .filter((item) => item.count > 0);
  const guilds = listGuilds(3);
  const market = getMarketStats();

  const lines = [
    `✧ ${settings.worldName}`,
    '',
    boss
      ? `Мировой босс: ${boss.name}\nHP: ${boss.hp}/${boss.maxHp}`
      : 'Мировой босс ещё спит. Мастера решают, когда будить.',
    '',
    'Локации:',
    ...locations.map(
      (location) =>
        `${location.id === currentId ? '▸' : '·'} ${location.name}${
          location.pvp ? ' ⚔' : ''
        } — ${location.minLevel}+ ур.`,
    ),
    '',
    online.length > 0
      ? `Сейчас в мире: ${online
          .map((item) => `${item.location.name} (${item.count})`)
          .join(', ')}`
      : 'Сейчас в мире тихо.',
    `Гильдии: ${guilds.length > 0 ? guilds.map((g) => `[${g.tag}]`).join(' ') : 'пока нет'}`,
    `Рынок: ${market.active} лотов · оборот ${market.volume} з.`,
    '',
    'Путешествия, гильдии и арена — кнопками в меню.',
  ];
  await ctx.reply(lines.join('\n'), { reply_markup: mainMenuKeyboard() });
}

/* ------------------------------------------------------------------ */
/* Монетизация: Premium, косметика, оплата Stars                       */
/* ------------------------------------------------------------------ */

const PREMIUM_PERKS = [
  'увеличенный ежедневный бонус золотом;',
  'быстрый переход между локациями;',
  'эксклюзивная косметика в лавке;',
  'цветной статус и рамка в профиле.',
].join('\n');

function premiumKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text('⭐ Купить Premium', 'premium:buy');
}

async function sendPremiumInvoice(ctx: Context): Promise<void> {
  const settings = getGameSettings();
  if (!settings.premiumEnabled) {
    await ctx.reply('Premium временно недоступен. Мастера уже чинят лавку.', { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  if (settings.premiumStars < 1) {
    await ctx.reply('Цена Premium ещё не назначена. Загляни позже.', { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  await ctx.replyWithInvoice(
    `Premium на ${settings.premiumDays} дней`,
    ['Что даёт Premium:', PREMIUM_PERKS, '', 'Без боевых статов — только удобства и косметика.'].join(
      '\n',
    ),
    `premium:${settings.premiumDays}`,
    'XTR',
    [{ label: `Premium ${settings.premiumDays} дн.`, amount: settings.premiumStars }],
  );
}

async function sendCosmeticInvoice(
  ctx: Context,
  cosmeticId: string,
): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const cosmetic = getCosmetic(cosmeticId);
  if (!cosmetic || !cosmetic.active) {
    await ctx.reply('Эта косметика больше не продаётся.', { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  if (ownsCosmetic(who.playerId, cosmetic.id)) {
    await ctx.reply('У тебя уже есть эта косметика.', {
      reply_markup: new InlineKeyboard()
        .text('🎨 Надеть', `equip:${cosmetic.id}`)
        .row()
        .text('⬅️ Меню', 'menu:main'),
    });
    return;
  }
  if (cosmetic.premiumOnly && !getPremiumInfo(who.playerId).active) {
    await ctx.reply(`«${cosmetic.name}» доступна только с Premium.`, {
      reply_markup: new InlineKeyboard()
        .text('💎 Premium', 'menu:premium')
        .row()
        .text('⬅️ Меню', 'menu:main'),
    });
    return;
  }
  if (cosmetic.priceStars < 1) {
    await ctx.reply('У этой косметики ещё нет цены.', { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  await ctx.replyWithInvoice(
    cosmetic.name,
    `${cosmetic.description}\n\nПокупка навсегда. Без боевых свойств.`,
    `cosmetic:${cosmetic.id}`,
    'XTR',
    [{ label: cosmetic.name, amount: cosmetic.priceStars }],
  );
}

async function handlePremium(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const info = getPremiumInfo(who.playerId);
  const settings = getGameSettings();
  const lines = [
    info.active
      ? `👑 Premium активен${info.until ? ` до ${info.until.slice(0, 10)}` : ''}${info.daysLeft > 0 ? ` (${info.daysLeft} дн.)` : ''}`
      : '👑 Premium не активирован.',
    '',
    'Premium даёт:',
    PREMIUM_PERKS,
    '',
    'Никаких боевых статов — только удобства и косметика.',
  ];
  if (settings.premiumEnabled && settings.premiumStars > 0) {
    lines.push(
      '',
      `Продлить на ${settings.premiumDays} дн. — ${settings.premiumStars} ⭐`,
    );
  }
  const keyboard =
    settings.premiumEnabled && settings.premiumStars > 0
      ? premiumKeyboard().row().text('⬅️ Меню', 'menu:main')
      : new InlineKeyboard().text('⬅️ Меню', 'menu:main');
  await ctx.reply(lines.join('\n'), { reply_markup: keyboard });
}

async function handleDonate(ctx: Context): Promise<void> {
  const settings = getGameSettings();
  if (!settings.donationUrl) {
    await ctx.reply(
      '💛 Донаты пока не подключены. Мастера мира уже выбирают, куда пристроить сундук.',
      { reply_markup: backToMenu(new InlineKeyboard()) },
    );
    return;
  }
  await ctx.reply(
    [
      '💛 Поддержать мир',
      '',
      'Донат добровольный и не даёт боевых преимуществ. Спасибо, что помогаешь миру жить.',
      settings.donationUrl,
    ].join('\n'),
    { reply_markup: backToMenu(new InlineKeyboard()) },
  );
}

async function handleDaily(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const result = claimDailyBonus(who.playerId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`, { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  const character = getCharacter(who.playerId);
  await ctx.reply(
    `🎁 Ежедневный Premium-бонус: +${result.gold} золота.\nЗолото: ${character?.gold ?? 0}.`,
    {
      reply_markup: new InlineKeyboard()
        .text('👤 Профиль', 'menu:profile')
        .text('⬅️ Меню', 'menu:main'),
    },
  );
}

async function handleShop(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const cosmetics = listCosmetics();
  if (cosmetics.length === 0) {
    await ctx.reply('Лавка пока пуста.', { reply_markup: backToMenu(new InlineKeyboard()) });
    return;
  }
  const equipped = getEquippedCosmetics(who.playerId);
  const keyboard = new InlineKeyboard();
  const lines = ['🎨 Лавка косметики', ''];
  for (const cosmetic of cosmetics) {
    const owned = ownsCosmetic(who.playerId, cosmetic.id);
    const isEquipped = equipped[cosmetic.kind]?.id === cosmetic.id;
    const status = isEquipped
      ? 'надето'
      : owned
        ? 'куплено'
        : cosmetic.premiumOnly
          ? `Premium · ${cosmetic.priceStars}⭐`
          : `${cosmetic.priceStars}⭐`;
    lines.push(`• ${cosmetic.name} — ${status}`);
    if (owned) {
      keyboard
        .text(
          `${isEquipped ? '✓ ' : ''}${cosmetic.name}`,
          `equip:${cosmetic.id}`,
        )
        .row();
    } else {
      keyboard
        .text(`${cosmetic.name} · ${cosmetic.priceStars}⭐`, `shop:${cosmetic.id}`)
        .row();
    }
  }
  lines.push(
    '',
    'Покупка навсегда. Косметика не влияет на бой.',
    'Нажми на купленную вещь, чтобы надеть или снять её.',
  );
  await ctx.reply(lines.join('\n'), {
    reply_markup: backToMenu(keyboard),
  });
}



async function handleSuccessfulPayment(ctx: Context): Promise<void> {
  const payment = ctx.message?.successful_payment;
  if (!payment) return;
  const who = await withCharacter(ctx);
  if (!who) return;
  const payload = payment.invoice_payload;
  const chargeId = payment.telegram_payment_charge_id;
  const stars = payment.total_amount;

  if (payload.startsWith('premium:')) {
    const result = purchasePremiumWithStars(who.playerId, {
      chargeId,
      payload,
      stars,
    });
    await ctx.reply(
      [
        '👑 Premium активирован!',
        `Срок: до ${result.premium.until?.slice(0, 10) ?? '—'} (${result.days} дн.).`,
        'Твои удобства уже действуют. Косметика — в «🎨 Лавка».',
      ].join('\n'),
      {
        reply_markup: new InlineKeyboard()
          .text('🎨 Лавка', 'menu:shop')
          .text('⬅️ Меню', 'menu:main'),
      },
    );
    return;
  }

  if (payload.startsWith('cosmetic:')) {
    const cosmeticId = payload.slice('cosmetic:'.length);
    const result = purchaseCosmeticWithStars(who.playerId, cosmeticId, {
      chargeId,
      payload,
      stars,
    });
    if (!result.ok) {
      await ctx.reply(
        `Оплата прошла, но косметику выдать не удалось: ${result.error}\nНапиши мастерам мира.`,
        { reply_markup: backToMenu(new InlineKeyboard()) },
      );
      return;
    }
    await ctx.reply(
      `🎨 Куплено: ${result.cosmetic.name}.`,
      {
        reply_markup: new InlineKeyboard()
          .text('🎨 Надеть', `equip:${result.cosmetic.id}`)
          .row()
          .text('⬅️ Меню', 'menu:main'),
      },
    );
    return;
  }

  await ctx.reply('Оплата получена. Спасибо!', { reply_markup: backToMenu(new InlineKeyboard()) });
}

/* ------------------------------------------------------------------ */
/* Действия инлайн-меню                                                */
/* ------------------------------------------------------------------ */

async function sendGuildMenu(ctx: Context, playerId: number): Promise<void> {
  const guild = getGuildForPlayer(playerId);
  if (!guild) {
    const keyboard = new InlineKeyboard()
      .text('➕ Создать гильдию', 'guild:create')
      .row()
      .text('🚪 Вступить по тегу', 'guild:join')
      .row()
      .text('🏆 Топ гильдий', 'guild:top');
    await ctx.reply(
      [
        '🛡 Ты без гильдии.',
        '',
        'Создай свою или вступи в чужую — всё кнопками.',
        `Создание стоит ${getGameSettings().guildCreateGold} золота.`,
      ].join('\n'),
      { reply_markup: backToMenu(keyboard) },
    );
    return;
  }

  const members = getGuildMembers(guild.id);
  const lines = [
    `🛡 [${guild.tag}] ${guild.name}`,
    `Лидер: ${guild.leaderName}`,
    `Участники: ${guild.members}/50 · Казна: ${guild.bankGold} з.`,
    '',
    ...members.map((member) => {
      const role =
        member.role === 'leader'
          ? '👑'
          : member.role === 'officer'
            ? '⭐'
            : '·';
      return `${role} ${member.name} — ${member.level} ур.`;
    }),
  ];
  const keyboard = new InlineKeyboard()
    .text('💰 Пополнить казну', 'guild:deposit')
    .text('🏦 Снять из казны', 'guild:withdraw')
    .row()
    .text('🏆 Топ гильдий', 'guild:top')
    .text('🚪 Покинуть', 'guild:leave');
  await ctx.reply(lines.join('\n'), { reply_markup: backToMenu(keyboard) });
}

async function sendChatView(
  ctx: Context,
  playerId: number,
  channel: 'local' | 'global',
): Promise<void> {
  const character = getCharacter(playerId);
  if (!character) return;
  const messages =
    channel === 'global'
      ? listChatMessages({ channel: 'global', limit: 15 })
      : listChatMessages({
          channel: 'local',
          locationId: character.locationId,
          limit: 15,
        });
  const keyboard = new InlineKeyboard()
    .text('✍️ Написать', `chat:write:${channel}`)
    .row()
    .text('⬅️ Меню', 'menu:main');
  await ctx.reply(
    [
      channel === 'global'
        ? '🌍 Мировой чат'
        : `✧ Чат локации «${locationName(character.locationId)}»`,
      '',
      ...chatLines(messages, 'Пока тихо. Напиши первым.'),
      '',
      'Нажми «Написать» — следующее сообщение уйдёт в чат.',
    ].join('\n'),
    { reply_markup: keyboard },
  );
}

async function sendBag(ctx: Context, playerId: number): Promise<void> {
  const detail = getPlayerDetail(playerId);
  const items = detail?.inventory ?? [];
  const keyboard = new InlineKeyboard();
  const lines = ['🎒 Сумка', ''];

  if (items.length === 0) {
    lines.push('Пусто. Предметы выпадают в сценах и покупаются на рынке.');
  } else {
    for (const item of items) {
      lines.push(
        `#${item.id} ${item.name}${item.qty > 1 ? ` ×${item.qty}` : ''}${
          item.equipped ? ' (надето)' : ''
        }`,
      );
      if (isConsumableItem(item.itemId)) {
        keyboard
          .text(`🧪 Использовать: ${item.name}`, `use:${item.id}`)
          .row();
      }
    }
  }

  keyboard
    .text('🛒 Рынок', 'menu:market')
    .text('🛡 Продать', 'market:sell');
  await ctx.reply(lines.join('\n'), {
    reply_markup: backToMenu(keyboard),
  });
}

async function sendSellPicker(ctx: Context, playerId: number): Promise<void> {
  const detail = getPlayerDetail(playerId);
  const items = (detail?.inventory ?? []).filter((item) => item.qty > 0);
  if (items.length === 0) {
    await ctx.reply('Сумка пуста — выставлять нечего.', {
      reply_markup: backToMenu(new InlineKeyboard()),
    });
    return;
  }
  const keyboard = new InlineKeyboard();
  for (const item of items.slice(0, 24)) {
    keyboard
      .text(`${item.name} ×${item.qty}`, `sell:${item.id}`)
      .row();
  }
  await ctx.reply('Что выставить на рынок?', {
    reply_markup: backToMenu(keyboard),
  });
}

async function handleMenuCallback(ctx: Context, action: string): Promise<void> {
  if (!ctx.from) return;
  const profile = ensureTelegramPlayer({
    id: ctx.from.id,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
  });
  if (profile.banned) {
    await ctx.answerCallbackQuery({ text: 'Доступ к миру закрыт' }).catch(() => undefined);
    return;
  }
  if (!profile.character) {
    await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' }).catch(() => undefined);
    await handleStart(ctx);
    return;
  }

  const playerId = profile.playerId;
  // Шаги мира отвечают сами (нужен alert «непроходимо»), остальным — галочка.
  if (!action.startsWith('world:')) {
    await ctx.answerCallbackQuery().catch(() => undefined);
  }

  switch (action) {
    case 'main':
      pendingInputs.delete(playerId);
      await sendMainMenu(ctx);
      return;
    case 'scene':
      // Сюжет больше не отдельный раздел — он живёт на карте (метка !).
      await sendWorld(ctx, playerId);
      return;
    case 'profile':
      await sendProfile(ctx, playerId);
      return;
    case 'go':
      await sendWorld(ctx, playerId);
      return;
    case 'world:n':
      await handleWorldMove(ctx, 'n');
      return;
    case 'world:s':
      await handleWorldMove(ctx, 's');
      return;
    case 'world:w':
      await handleWorldMove(ctx, 'w');
      return;
    case 'world:e':
      await handleWorldMove(ctx, 'e');
      return;
    case 'who':
      await handleWho(ctx);
      return;
    case 'chat':
      await ctx.reply('💬 Чат — выбери канал:', {
        reply_markup: chatSubmenuKeyboard(),
      });
      return;
    case 'chat:local':
      await sendChatView(ctx, playerId, 'local');
      return;
    case 'chat:global':
      await sendChatView(ctx, playerId, 'global');
      return;
    case 'global':
      await sendChatView(ctx, playerId, 'global');
      return;
    case 'deeds':
      await ctx.reply('⚔️ Дела — чем займёмся?', {
        reply_markup: deedsSubmenuKeyboard(),
      });
      return;
    case 'more':
      await ctx.reply('⋯ Ещё', {
        reply_markup: moreSubmenuKeyboard(),
      });
      return;
    case 'guild':
      await sendGuildMenu(ctx, playerId);
      return;
    case 'market':
      await handleMarket(ctx);
      return;
    case 'duel':
      await handleDuel(ctx);
      return;
    case 'rest':
      await handleRest(ctx);
      return;
    case 'bag':
      await sendBag(ctx, playerId);
      return;
    case 'top':
      await handleTop(ctx);
      return;
    case 'premium':
      await handlePremium(ctx);
      return;
    case 'daily':
      await handleDaily(ctx);
      return;
    case 'shop':
      await handleShop(ctx);
      return;
    case 'world':
      await handleWorld(ctx);
      return;
    case 'donate':
      await handleDonate(ctx);
      return;
    case 'help':
      await sendHelp(ctx);
      return;
  }
}

async function handleGuildAction(ctx: Context, action: string): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) {
    await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' }).catch(() => undefined);
    return;
  }
  const playerId = who.playerId;
  await ctx.answerCallbackQuery().catch(() => undefined);

  if (action === 'top') {
    const guilds = listGuilds(10);
    const lines =
      guilds.length === 0
        ? ['🏆 Гильдий пока нет. Создай первую.']
        : [
            '🏆 Гильдии мира',
            '',
            ...guilds.map(
              (guild, index) =>
                `${index + 1}. [${guild.tag}] ${guild.name} — ${guild.members}/50 · казна ${guild.bankGold}`,
            ),
          ];
    await ctx.reply(lines.join('\n'), {
      reply_markup: backToMenu(new InlineKeyboard()),
    });
    return;
  }

  if (action === 'leave') {
    const result = leaveGuild(playerId);
    if (!result.ok) {
      await ctx.reply(`🚫 ${result.error}`, {
        reply_markup: backToMenu(new InlineKeyboard()),
      });
      return;
    }
    await ctx.reply(
      result.disbanded ? '🛡 Гильдия распущена.' : '🛡 Ты покинул(а) гильдию.',
      { reply_markup: backToMenu(new InlineKeyboard()) },
    );
    return;
  }

  if (action === 'create') {
    setPendingInput(playerId, { kind: 'guild_create' });
    await ctx.reply(
      'Отправь название и тег одним сообщением:\nНочные клинки | NIGHT',
      { reply_markup: backToMenu(new InlineKeyboard()) },
    );
    return;
  }

  if (action === 'join') {
    setPendingInput(playerId, { kind: 'guild_join' });
    await ctx.reply('Отправь тег гильдии, например: NIGHT', {
      reply_markup: backToMenu(new InlineKeyboard()),
    });
    return;
  }

  if (action === 'deposit' || action === 'withdraw') {
    setPendingInput(playerId, {
      kind: action === 'deposit' ? 'guild_deposit' : 'guild_withdraw',
    });
    await ctx.reply(
      action === 'deposit'
        ? 'Сколько золота положить в казну? Отправь число.'
        : 'Сколько золота снять из казны? Отправь число.',
      { reply_markup: backToMenu(new InlineKeyboard()) },
    );
  }
}

async function handleChatWrite(
  ctx: Context,
  channel: 'local' | 'global',
): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) {
    await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' }).catch(() => undefined);
    return;
  }
  await ctx.answerCallbackQuery().catch(() => undefined);
  setPendingInput(who.playerId, { kind: 'chat', channel });
  await ctx.reply(
    channel === 'global'
      ? '🌍 Отправь текст следующим сообщением — он уйдёт в мировой чат.'
      : '💬 Отправь текст следующим сообщением — он уйдёт в чат локации.',
    { reply_markup: backToMenu(new InlineKeyboard()) },
  );
}

async function runPendingInput(
  ctx: Context,
  playerId: number,
  input: PendingInput,
  text: string,
): Promise<void> {
  switch (input.kind) {
    case 'chat': {
      const result = sendChatMessage(playerId, input.channel, text);
      if (!result.ok) {
        await ctx.reply(`🚫 ${result.error}`, {
          reply_markup: backToMenu(new InlineKeyboard()),
        });
        return;
      }
      await ctx.reply(
        [
          `✅ Отправлено ${input.channel === 'global' ? 'в мировой чат' : 'в чат локации'}.`,
          result.message.text,
        ].join('\n'),
        {
          reply_markup: new InlineKeyboard()
            .text('✍️ Ещё', `chat:write:${input.channel}`)
            .row()
            .text('⬅️ Меню', 'menu:main'),
        },
      );
      return;
    }
    case 'guild_create': {
      const [name, tag] = text.split('|').map((part) => part.trim());
      if (!name || !tag) {
        setPendingInput(playerId, { kind: 'guild_create' });
        await ctx.reply('Нужно: Название | ТЕГ. Например: Ночные клинки | NIGHT', {
          reply_markup: backToMenu(new InlineKeyboard()),
        });
        return;
      }
      const result = createGuild(playerId, name, tag);
      await ctx.reply(
        result.ok
          ? `🛡 Гильдия создана: [${result.guild.tag}] ${result.guild.name}.`
          : `🚫 ${result.error}`,
        {
          reply_markup: new InlineKeyboard()
            .text('🏰 Гильдия', 'menu:guild')
            .row()
            .text('⬅️ Меню', 'menu:main'),
        },
      );
      return;
    }
    case 'guild_join': {
      const result = joinGuild(playerId, text);
      await ctx.reply(
        result.ok
          ? `🛡 Ты вступил(а) в [${result.guild.tag}] ${result.guild.name}.`
          : `🚫 ${result.error}`,
        {
          reply_markup: new InlineKeyboard()
            .text('🏰 Гильдия', 'menu:guild')
            .row()
            .text('⬅️ Меню', 'menu:main'),
        },
      );
      return;
    }
    case 'guild_deposit':
    case 'guild_withdraw': {
      const amount = Number(text.replace(',', '.'));
      if (!Number.isFinite(amount) || amount <= 0) {
        setPendingInput(playerId, { kind: input.kind });
        await ctx.reply('Нужно положительное число. Попробуй ещё раз.', {
          reply_markup: backToMenu(new InlineKeyboard()),
        });
        return;
      }
      const result =
        input.kind === 'guild_deposit'
          ? depositGuildGold(playerId, amount)
          : withdrawGuildGold(playerId, amount);
      await ctx.reply(
        result.ok
          ? `🛡 Казна гильдии: ${result.bankGold} золота.`
          : `🚫 ${result.error}`,
        {
          reply_markup: new InlineKeyboard()
            .text('🏰 Гильдия', 'menu:guild')
            .row()
            .text('⬅️ Меню', 'menu:main'),
        },
      );
      return;
    }
    case 'sell': {
      const [qtyRaw, priceRaw] = text.split(/\s+/);
      const qty = Number(qtyRaw);
      const price = Number(priceRaw);
      if (
        !Number.isFinite(qty) ||
        !Number.isFinite(price) ||
        qty <= 0 ||
        price <= 0
      ) {
        setPendingInput(playerId, input);
        await ctx.reply(
          'Нужно два числа: количество и цена за штуку. Например: 2 25',
          { reply_markup: backToMenu(new InlineKeyboard()) },
        );
        return;
      }
      const result = createListing(playerId, input.inventoryId, qty, price);
      if (!result.ok) {
        await ctx.reply(`🚫 ${result.error}`, {
          reply_markup: backToMenu(new InlineKeyboard()),
        });
        return;
      }
      await ctx.reply(`✅ Лот выставлен.\n${formatMarketListing(result.listing)}`, {
        reply_markup: new InlineKeyboard()
          .text('🛒 Мои лоты', 'market:lots')
          .text('⬅️ Меню', 'menu:main'),
      });
      return;
    }
  }
}

async function handleRestartCommand(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  await ctx.reply(
    [
      '♻️ Начать историю заново?',
      '',
      'Персонаж и предметы останутся, но прогресс сюжета, опыт и золото сбросятся.',
    ].join('\n'),
    {
      reply_markup: new InlineKeyboard()
        .text('♻️ Да, заново', 'restart:yes')
        .text('Отмена', 'menu:main'),
    },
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

  // Пробник сети: при недоступном Telegram — сразу понятная ошибка,
  // а не вечный статус «Запускается».
  try {
    const me = await checkBotToken(resolved);
    username = me.username;
    logActivity(null, 'bot_start', `Попытка запуска @${me.username}`);
  } catch (error) {
    state = 'error';
    bot = null;
    const message = error instanceof Error ? error.message : String(error);
    lastError = `Telegram не отвечает: ${message}. Проверь интернет/VPN на телефоне.`;
    logActivity(null, 'bot_error', lastError);
    throw new Error(lastError);
  }

  // grammy НЕ бандлится (см. build-embedded.mjs, external): внутри esbuild-бандла
  // ломается его выбор HTTP-клиента и ponyfill-сигналы, из-за чего все вызовы
  // падали с «Network request for 'deleteWebhook' failed!» при живой сети.
  // В payload он лежит обычным пакетом со своим node-fetch-стеком.
  const instance = new Bot(resolved);

  instance.use(async (ctx, next) => {
    if (ctx.from) touchTelegramPlayer(ctx.from.id);
    await next();
  });

  instance.command('start', handleStart);
  instance.command('restart', handleRestartCommand);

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
      return;
    }
    if (data.startsWith('go:')) {
      await handleTravelCallback(ctx, data.slice(3));
      return;
    }
    if (data.startsWith('evt:')) {
      await handleLocationEvent(ctx, data);
      return;
    }
    if (data.startsWith('buy:')) {
      const id = Number(data.slice(4));
      if (Number.isFinite(id)) await handleBuy(ctx, id);
      return;
    }
    if (data.startsWith('unlist:')) {
      const id = Number(data.slice(7));
      if (Number.isFinite(id)) await handleUnlist(ctx, id);
      return;
    }
    if (data.startsWith('duel:')) {
      const id = Number(data.slice(5));
      if (!Number.isFinite(id)) return;
      const who = await withCharacter(ctx);
      if (!who) {
        await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' });
        return;
      }
      await ctx.answerCallbackQuery({ text: 'Бой начинается' });
      await handleDuelTarget(ctx, who.playerId, id).catch(() => undefined);
      return;
    }
    if (data === 'premium:buy') {
      await ctx.answerCallbackQuery();
      await sendPremiumInvoice(ctx);
      return;
    }
    if (data.startsWith('shop:')) {
      await ctx.answerCallbackQuery();
      await sendCosmeticInvoice(ctx, data.slice(5));
      return;
    }
    if (data.startsWith('equip:')) {
      const who = await withCharacter(ctx);
      if (!who) {
        await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' });
        return;
      }
      const cosmeticId = data.slice(6);
      const cosmetic = getCosmetic(cosmeticId);
      const equipped = getEquippedCosmetics(who.playerId);
      if (cosmetic && equipped[cosmetic.kind]?.id === cosmetic.id) {
        unequipCosmetic(who.playerId, cosmetic.kind);
        await ctx.answerCallbackQuery({ text: `Снято: ${cosmetic.name}` }).catch(
          () => undefined,
        );
        await handleShop(ctx).catch(() => undefined);
        return;
      }
      const result = equipCosmetic(who.playerId, cosmeticId);
      await ctx.answerCallbackQuery({
        text: result.ok ? `Надето: ${result.cosmetic.name}` : result.error,
        show_alert: !result.ok,
      });
      return;
    }
    if (data.startsWith('menu:')) {
      await handleMenuCallback(ctx, data.slice(5));
      return;
    }
    if (data.startsWith('guild:')) {
      await handleGuildAction(ctx, data.slice(6));
      return;
    }
    if (data.startsWith('chat:write:')) {
      const channel = data.endsWith('global') ? 'global' : 'local';
      await handleChatWrite(ctx, channel);
      return;
    }
    if (data === 'market:lots') {
      await ctx.answerCallbackQuery().catch(() => undefined);
      await handleMyLots(ctx);
      return;
    }
    if (data === 'market:sell') {
      await ctx.answerCallbackQuery().catch(() => undefined);
      const who = await withCharacter(ctx);
      if (!who) return;
      await sendSellPicker(ctx, who.playerId);
      return;
    }
    if (data.startsWith('sell:')) {
      const inventoryId = Number(data.slice(5));
      if (!Number.isFinite(inventoryId)) return;
      const who = await withCharacter(ctx);
      if (!who) {
        await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' }).catch(() => undefined);
        return;
      }
      await ctx.answerCallbackQuery().catch(() => undefined);
      setPendingInput(who.playerId, { kind: 'sell', inventoryId });
      await ctx.reply(
        'Сколько выставить и за сколько? Отправь два числа: количество и цена за штуку.\nНапример: 2 25',
        { reply_markup: backToMenu(new InlineKeyboard()) },
      );
      return;
    }
    if (data.startsWith('use:')) {
      const inventoryId = Number(data.slice(4));
      if (!Number.isFinite(inventoryId)) return;
      const who = await withCharacter(ctx);
      if (!who) {
        await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' }).catch(() => undefined);
        return;
      }
      const result = useInventoryItem(who.playerId, inventoryId);
      await ctx.answerCallbackQuery({
        text: result.ok ? `+${result.healed} HP` : result.error,
        show_alert: !result.ok,
      }).catch(() => undefined);
      if (result.ok) {
        await ctx.reply(
          `🧪 ${result.itemName}: восстановлено ${result.healed} HP.\nТеперь: ${result.hp}.`,
          {
            reply_markup: new InlineKeyboard()
              .text('🎒 Сумка', 'menu:bag')
              .row()
              .text('⬅️ Меню', 'menu:main'),
          },
        );
      }
      return;
    }
    if (data === 'restart:yes') {
      if (!ctx.from) return;
      const profile = ensureTelegramPlayer({
        id: ctx.from.id,
        username: ctx.from.username,
        firstName: ctx.from.first_name,
        lastName: ctx.from.last_name,
      });
      if (!profile.character) {
        await ctx.answerCallbackQuery({ text: 'Сначала создай персонажа' }).catch(() => undefined);
        return;
      }
      const reset = resetProgress(profile.playerId);
      await ctx.answerCallbackQuery({
        text: reset ? 'История начата заново' : 'Не удалось сбросить прогресс',
      }).catch(() => undefined);
      if (reset) {
        await sendScene(
          ctx,
          profile.playerId,
          currentSceneId(profile.playerId),
          '♻️ Новая история начинается с того же места — но ты уже знаешь больше.\n\n',
        );
      }
      return;
    }
    await ctx.answerCallbackQuery().catch(() => undefined);
  });

  instance.on('pre_checkout_query', async (ctx) => {
    await ctx.answerPreCheckoutQuery(true);
  });

  instance.on('message:successful_payment', async (ctx) => {
    await handleSuccessfulPayment(ctx).catch(() => undefined);
  });

  instance.on('message:text', async (ctx) => {
    if (!ctx.from) return;
    const text = ctx.message.text.trim();

    if (text.startsWith('/')) {
      await ctx.reply(
        'Слеш-команд всего две: /start и /restart. Всё остальное — кнопками.',
        { reply_markup: mainMenuKeyboard() },
      );
      return;
    }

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

    const pending = takePendingInput(profile.playerId);
    if (pending) {
      await runPendingInput(ctx, profile.playerId, pending, text);
      return;
    }

    await ctx.reply(
      [
        'Мир слышит тебя — но сначала выбери действие кнопкой.',
        'Сказать в чат: «💬 Чат» или «📣 Мировой чат».',
      ].join('\n'),
      { reply_markup: mainMenuKeyboard() },
    );
  });

  instance.catch((error) => {
    lastError = error.message;
    logActivity(null, 'bot_error', `Ошибка обработки: ${error.message}`);
  });

  bot = instance;

  try {
    await Promise.race([
      instance.api.deleteWebhook({ drop_pending_updates: false }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('deleteWebhook: таймаут 10 секунд')),
          10_000,
        ),
      ),
    ]);
  } catch (error) {
    // Без ответа от Telegram дальше бессмысленно идти — падаем явно.
    if (stopping) return;
    state = 'error';
    bot = null;
    const message = error instanceof Error ? error.message : String(error);
    lastError = `Telegram не отвечает: ${message}. Проверь интернет/VPN на телефоне.`;
    logActivity(null, 'bot_error', lastError);
    throw new Error(lastError);
  }

  // Дедлайн инициализации: если getMe внутри grammy зависнет,
  // статус не должен навсегда остаться «Запускается».
  let bootTimer: ReturnType<typeof setTimeout> | null = null;
  const failBoot = (message: string): void => {
    if (bootTimer) clearTimeout(bootTimer);
    bootTimer = null;
    if (state !== 'starting') return;
    state = 'error';
    lastError = message;
    bot = null;
    logActivity(null, 'bot_error', message);
    void instance.stop().catch(() => undefined);
  };
  bootTimer = setTimeout(() => {
    failBoot('Бот не подключился за 20 секунд — Telegram не отвечает. Проверь интернет/VPN.');
  }, 20_000);

  instance
    .start({
      onStart: (info) => {
        if (bootTimer) clearTimeout(bootTimer);
        bootTimer = null;
        state = 'running';
        username = info.username ?? null;
        startedAt = new Date().toISOString();
        lastError = null;
        logActivity(null, 'bot_start', `Бот @${info.username} запущен`);
        void instance.api
          .setMyCommands([
            { command: 'start', description: 'Войти в мир' },
            { command: 'restart', description: 'Начать историю заново' },
          ])
          .catch(() => undefined);
      },
    })
    .catch((error: unknown) => {
      if (stopping) return;
      if (bootTimer) clearTimeout(bootTimer);
      bootTimer = null;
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
