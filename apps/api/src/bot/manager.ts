import { existsSync } from 'node:fs';
import path from 'node:path';
import {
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

const SCENE_IMAGE_DIR = path.resolve(
  import.meta.dirname,
  '../../../../assets/scenes',
);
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
  await ctx.reply(lines.join('\n'));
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

  await sendScene(
    ctx,
    profile.playerId,
    choice.next,
    `Ты ${choice.log}.\n\n`,
  );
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
    await ctx.reply('Сначала создай персонажа: /start');
    return null;
  }
  return { playerId: profile.playerId, name: profile.character.name };
}

function locationKeyboard(locationId: string): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const location = listLocations().find((item) => item.id === locationId);
  for (const exit of location?.exits ?? []) {
    keyboard.text(`→ ${locationName(exit)}`, `go:${exit}`).row();
  }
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
    'Кто здесь и подробнее: /who',
  ].join('\n');
}

async function sendLocation(
  ctx: Context,
  playerId: number,
  prefix = '',
): Promise<void> {
  const character = getCharacter(playerId);
  if (!character) return;
  await ctx.reply(`${prefix}${formatLocation(playerId, character.locationId)}`, {
    reply_markup: locationKeyboard(character.locationId),
  });
}

async function handleGo(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const target = commandArg(ctx);
  if (!target) {
    await sendLocation(ctx, who.playerId);
    return;
  }

  const result = travelTo(who.playerId, target);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  await sendLocation(
    ctx,
    who.playerId,
    result.fast ? '✨ Быстрый путь Premium.\n\n' : '',
  );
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
  await sendLocation(
    ctx,
    who.playerId,
    result.fast ? '✨ Быстрый путь Premium.\n\n' : '',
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
    await ctx.reply(`✧ ${location.name}\n\nЗдесь только ты. Пока что.`);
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
    lines.push('', 'Можно вызвать на бой: /duel');
  }
  await ctx.reply(lines.join('\n'));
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

async function handleChat(ctx: Context, channel: 'local' | 'global'): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const text = commandArg(ctx);
  const character = getCharacter(who.playerId)!;

  if (!text) {
    const messages =
      channel === 'global'
        ? listChatMessages({ channel: 'global', limit: 15 })
        : listChatMessages({
            channel: 'local',
            locationId: character.locationId,
            limit: 15,
          });
    await ctx.reply(
      [
        channel === 'global'
          ? '🌍 Мировой чат'
          : `✧ Чат локации «${locationName(character.locationId)}»`,
        '',
        ...chatLines(messages, 'Пока тихо. Напиши первым.'),
        '',
        channel === 'global'
          ? 'Написать: /g <текст>'
          : 'Написать: /chat <текст>',
      ].join('\n'),
    );
    return;
  }

  const result = sendChatMessage(who.playerId, channel, text);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }

  const recipient =
    channel === 'global'
      ? '🌍 в мировой чат'
      : `✧ в чат «${locationName(character.locationId)}»`;
  await ctx.reply(`✅ Отправлено ${recipient}.\n${result.message.text}`);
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
  if (listings.length === 0) {
    await ctx.reply(
      '🏪 Рынок пуст. Выставь лот: /sell <номер предмета> <кол-во> <цена>',
    );
    return;
  }

  const keyboard = new InlineKeyboard();
  for (const listing of listings) {
    keyboard
      .text(`Купить #${listing.id} за ${listing.total}`, `buy:${listing.id}`)
      .row();
  }

  await ctx.reply(
    [
      `🏪 Рынок · налог ${settings.marketTaxPercent}%`,
      search ? `Поиск: «${search}»` : '',
      '',
      ...listings.map(formatMarketListing),
      '',
      'Купить: /buy <id> · Свои лоты: /mylots',
    ]
      .filter(Boolean)
      .join('\n'),
    { reply_markup: keyboard },
  );
}

async function handleSell(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const parts = commandArg(ctx).split(/\s+/);
  if (parts.length < 3) {
    await ctx.reply(
      'Формат: /sell <номер предмета из профиля> <кол-во> <цена за штуку>\nПример: /sell 4 2 25',
    );
    return;
  }
  const inventoryId = Number(parts[0]);
  const qty = Number(parts[1]);
  const price = Number(parts[2]);
  if (![inventoryId, qty, price].every(Number.isFinite)) {
    await ctx.reply('Нужны три числа: номер предмета, количество и цена.');
    return;
  }
  const result = createListing(who.playerId, inventoryId, qty, price);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  await ctx.reply(
    `✅ Лот выставлен.\n${formatMarketListing(result.listing)}\n\nСнять: /unlist ${result.listing.id}`,
  );
}

async function handleBuy(ctx: Context, listingId: number): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const result = buyListing(who.playerId, listingId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  await ctx.reply(
    `✅ Куплено: ${result.listing.itemName} ×${result.listing.qty} за ${result.listing.total} золота.\nНалог рынка: ${result.tax}.`,
  );
}

async function handleMyLots(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const listings = listMarket({ limit: 100 }).filter(
    (listing) => listing.sellerPlayerId === who.playerId,
  );
  if (listings.length === 0) {
    await ctx.reply('У тебя нет активных лотов. Выставить: /sell');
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
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  await ctx.reply('✅ Лот снят, предметы вернулись в сумку.');
}

function guildSummaryText(playerId: number): string {
  const guild = getGuildForPlayer(playerId);
  if (!guild) {
    return [
      '🛡 Ты без гильдии.',
      '',
      'Создать: /guild create Название | ТЕГ',
      'Вступить: /guild join ТЕГ',
      'Топ гильдий: /guild top',
    ].join('\n');
  }
  const members = getGuildMembers(guild.id);
  return [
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
    '',
    'Пополнить казну: /guild deposit <сумма>',
  ].join('\n');
}

async function handleGuild(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const args = commandArg(ctx);
  if (!args) {
    await ctx.reply(guildSummaryText(who.playerId));
    return;
  }

  const [sub, ...rest] = args.split(/\s+/);
  const tail = rest.join(' ').trim();

  if (sub === 'top') {
    const guilds = listGuilds(10);
    if (guilds.length === 0) {
      await ctx.reply('Гильдий пока нет. Стань первым: /guild create');
      return;
    }
    await ctx.reply(
      [
        '🏆 Гильдии мира',
        '',
        ...guilds.map(
          (guild, index) =>
            `${index + 1}. [${guild.tag}] ${guild.name} — ${guild.members}/50 · казна ${guild.bankGold}`,
        ),
      ].join('\n'),
    );
    return;
  }

  if (sub === 'create') {
    const [name, tag] = tail.split('|').map((part) => part.trim());
    if (!name || !tag) {
      await ctx.reply(
        'Формат: /guild create Название | ТЕГ\nПример: /guild create Ночные клинки | NIGHT',
      );
      return;
    }
    const result = createGuild(who.playerId, name, tag);
    if (!result.ok) {
      await ctx.reply(`🚫 ${result.error}`);
      return;
    }
    await ctx.reply(
      `🛡 Гильдия создана: [${result.guild.tag}] ${result.guild.name}\n${guildSummaryText(who.playerId)}`,
    );
    return;
  }

  if (sub === 'join') {
    if (!tail) {
      await ctx.reply('Формат: /guild join ТЕГ');
      return;
    }
    const result = joinGuild(who.playerId, tail);
    if (!result.ok) {
      await ctx.reply(`🚫 ${result.error}`);
      return;
    }
    await ctx.reply(
      `🛡 Ты вступил(а) в [${result.guild.tag}] ${result.guild.name}.`,
    );
    return;
  }

  if (sub === 'leave') {
    const result = leaveGuild(who.playerId);
    if (!result.ok) {
      await ctx.reply(`🚫 ${result.error}`);
      return;
    }
    await ctx.reply(
      result.disbanded ? '🛡 Гильдия распущена.' : '🛡 Ты покинул(а) гильдию.',
    );
    return;
  }

  if (sub === 'deposit' || sub === 'withdraw') {
    const amount = Number(tail);
    if (!Number.isFinite(amount)) {
      await ctx.reply(`Формат: /guild ${sub} <сумма>`);
      return;
    }
    const result =
      sub === 'deposit'
        ? depositGuildGold(who.playerId, amount)
        : withdrawGuildGold(who.playerId, amount);
    if (!result.ok) {
      await ctx.reply(`🚫 ${result.error}`);
      return;
    }
    await ctx.reply(`🛡 Казна гильдии: ${result.bankGold} золота.`);
    return;
  }

  if (sub === 'promote') {
    const targetId = Number(tail);
    if (!Number.isFinite(targetId)) {
      await ctx.reply('Формат: /guild promote <id игрока>');
      return;
    }
    const result = promoteGuildMember(who.playerId, targetId);
    if (!result.ok) {
      await ctx.reply(`🚫 ${result.error}`);
      return;
    }
    await ctx.reply('🛡 Участник повышен до офицера.');
    return;
  }

  if (sub === 'members') {
    await ctx.reply(guildSummaryText(who.playerId));
    return;
  }

  await ctx.reply(
    'Команды гильдии:\n/guild — моя гильдия\n/guild top\n/guild create Название | ТЕГ\n/guild join ТЕГ\n/guild leave\n/guild deposit <сумма>\n/guild withdraw <сумма>\n/guild promote <id>',
  );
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
  await ctx.reply(text);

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
        `/duel ${playerId} — ответный вызов, если он(а) рядом.`,
      ].join('\n'),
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
      '⚔ Здесь нельзя драться. Ищи арену, северный тракт, лес или руины: /go',
    );
    return;
  }
  const targets = listPlayersHere(location.id, who.playerId);
  const arg = commandArg(ctx);

  if (!arg) {
    if (targets.length === 0) {
      await ctx.reply('⚔ Здесь не с кем драться. Позови кого-нибудь: /who');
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
    await ctx.reply('⚔ Такого противника здесь нет. Список: /duel');
    return;
  }
  await handleDuelTarget(ctx, who.playerId, target.playerId);
}

async function handleRest(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const result = restPlayer(who.playerId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  const character = getCharacter(who.playerId)!;
  await ctx.reply(
    `🛏 Ты отдохнул(а) и восстановил(а) ${result.restored} HP.\nТеперь: ${character.hp}/${character.maxHp}.`,
  );
}

async function handleUse(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const inventoryId = Number(commandArg(ctx));
  if (!Number.isFinite(inventoryId) || inventoryId <= 0) {
    await ctx.reply(
      'Формат: /use <номер предмета из профиля>\nПосмотреть сумку: /profile',
    );
    return;
  }
  const result = useInventoryItem(who.playerId, inventoryId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  await ctx.reply(
    `🧪 ${result.itemName}: восстановлено ${result.healed} HP.\nТеперь: ${result.hp}.`,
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
    'Путешествие: /go · Кто рядом: /who · Гильдии: /guild · Арена: /duel',
  ];
  await ctx.reply(lines.join('\n'));
}

/* ------------------------------------------------------------------ */
/* Монетизация: Premium, косметика, оплата Stars                       */
/* ------------------------------------------------------------------ */

const PREMIUM_PERKS = [
  'ежедневный бонус золотом (/daily);',
  'быстрый переход между локациями (/go);',
  'эксклюзивная косметика в магазине;',
  'цветной статус и рамка в профиле.',
].join('\n');

function premiumKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text('⭐ Купить Premium', 'premium:buy');
}

async function sendPremiumInvoice(ctx: Context): Promise<void> {
  const settings = getGameSettings();
  if (!settings.premiumEnabled) {
    await ctx.reply('Premium временно недоступен. Мастера уже чинят лавку.');
    return;
  }
  if (settings.premiumStars < 1) {
    await ctx.reply('Цена Premium ещё не назначена. Загляни позже.');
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
    await ctx.reply('Эта косметика больше не продаётся.');
    return;
  }
  if (ownsCosmetic(who.playerId, cosmetic.id)) {
    await ctx.reply('У тебя уже есть эта косметика. Надеть: /equip ' + cosmetic.id);
    return;
  }
  if (cosmetic.premiumOnly && !getPremiumInfo(who.playerId).active) {
    await ctx.reply(
      `«${cosmetic.name}» доступна только с Premium. Открыть Premium: /premium`,
    );
    return;
  }
  if (cosmetic.priceStars < 1) {
    await ctx.reply('У этой косметики ещё нет цены.');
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
  await ctx.reply(lines.join('\n'), {
    reply_markup:
      settings.premiumEnabled && settings.premiumStars > 0
        ? premiumKeyboard()
        : undefined,
  });
}

async function handleDonate(ctx: Context): Promise<void> {
  const settings = getGameSettings();
  if (!settings.donationUrl) {
    await ctx.reply(
      '💛 Донаты пока не подключены. Мастера мира уже выбирают, куда пристроить сундук.',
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
  );
}

async function handleDaily(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const result = claimDailyBonus(who.playerId);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  const character = getCharacter(who.playerId);
  await ctx.reply(
    `🎁 Ежедневный Premium-бонус: +${result.gold} золота.\nЗолото: ${character?.gold ?? 0}.`,
  );
}

async function handleShop(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const cosmetics = listCosmetics();
  if (cosmetics.length === 0) {
    await ctx.reply('Лавка пока пуста.');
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
    'Снять: /unequip title|frame|color|aura|pet',
  );
  await ctx.reply(lines.join('\n'), { reply_markup: keyboard });
}

async function handleEquip(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const id = commandArg(ctx);
  if (!id) {
    await ctx.reply('Формат: /equip <id косметики>. Список: /shop');
    return;
  }
  const result = equipCosmetic(who.playerId, id);
  if (!result.ok) {
    await ctx.reply(`🚫 ${result.error}`);
    return;
  }
  await ctx.reply(`✅ Надето: ${result.cosmetic.name}.`);
}

async function handleUnequip(ctx: Context): Promise<void> {
  const who = await withCharacter(ctx);
  if (!who) return;
  const kind = commandArg(ctx).toLowerCase();
  if (!(COSMETIC_KINDS as string[]).includes(kind)) {
    await ctx.reply(
      'Формат: /unequip title|frame|color|aura|pet\nСписок косметики: /shop',
    );
    return;
  }
  const removed = unequipCosmetic(who.playerId, kind as (typeof COSMETIC_KINDS)[number]);
  await ctx.reply(removed ? '✅ Снято.' : 'На тебе нет косметики этого типа.');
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
        'Ежедневный бонус: /daily · Косметика: /shop',
      ].join('\n'),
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
      await ctx.reply(`Оплата прошла, но косметику выдать не удалось: ${result.error}\nНапиши мастерам мира.`);
      return;
    }
    await ctx.reply(
      `🎨 Куплено: ${result.cosmetic.name}.\nНадеть: /equip ${result.cosmetic.id}`,
    );
    return;
  }

  await ctx.reply('Оплата получена. Спасибо!');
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
  instance.command('go', handleGo);
  instance.command('who', handleWho);
  instance.command('chat', (ctx) => handleChat(ctx, 'local'));
  instance.command('g', (ctx) => handleChat(ctx, 'global'));
  instance.command('market', handleMarket);
  instance.command('sell', handleSell);
  instance.command('buy', async (ctx) => {
    const id = Number(commandArg(ctx));
    if (!Number.isFinite(id) || id <= 0) {
      await ctx.reply('Формат: /buy <id лота>. Список: /market');
      return;
    }
    await handleBuy(ctx, id);
  });
  instance.command('mylots', handleMyLots);
  instance.command('unlist', async (ctx) => {
    const id = Number(commandArg(ctx));
    if (!Number.isFinite(id) || id <= 0) {
      await ctx.reply('Формат: /unlist <id лота>. Свои лоты: /mylots');
      return;
    }
    await handleUnlist(ctx, id);
  });
  instance.command('guild', handleGuild);
  instance.command('duel', handleDuel);
  instance.command('rest', handleRest);
  instance.command('use', handleUse);
  instance.command('premium', handlePremium);
  instance.command('donate', handleDonate);
  instance.command('daily', handleDaily);
  instance.command('shop', handleShop);
  instance.command('equip', handleEquip);
  instance.command('unequip', handleUnequip);
  instance.command('world', handleWorld);
  instance.command('top', handleTop);
  instance.command('help', async (ctx) => {
    await ctx.reply(
      [
        '⚔️ Команды:',
        '/start — войти в мир или продолжить путь',
        '/scene — текущая сцена',
        '/profile — персонаж, сумка, гильдия и рейтинг',
        '/go — карта и переходы (кнопками)',
        '/who — кто в этой локации',
        '/chat <текст> — чат локации',
        '/g <текст> — мировой чат',
        '/market [поиск] — рынок',
        '/sell <#предмета> <кол-во> <цена> — выставить лот',
        '/mylots — свои лоты',
        '/guild — гильдия (create/join/leave/top/deposit)',
        '/duel — арена и вызовы рядом',
        '/rest — отдохнуть в безопасном месте',
        '/use <#предмета> — выпить зелье или использовать предмет',
        '/premium — Premium и его преимущества',
        '/donate — поддержать мир',
        '/daily — ежедневный Premium-бонус',
        '/shop — косметика за Telegram Stars',
        '/equip <id> · /unequip <тип> — надеть или снять косметику',
        '/world — карта, босс, гильдии и рынок',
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
      return;
    }
    if (data.startsWith('go:')) {
      await handleTravelCallback(ctx, data.slice(3));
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
      const result = equipCosmetic(who.playerId, data.slice(6));
      await ctx.answerCallbackQuery({
        text: result.ok ? `Надето: ${result.cosmetic.name}` : result.error,
        show_alert: !result.ok,
      });
    }
  });

  instance.on('pre_checkout_query', async (ctx) => {
    await ctx.answerPreCheckoutQuery(true);
  });

  instance.on('message:successful_payment', async (ctx) => {
    await handleSuccessfulPayment(ctx).catch(() => undefined);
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
      [
        'Мир слышит тебя.',
        '',
        'Сказать это всем рядом: /chat <текст>',
        'Сказать всему миру: /g <текст>',
        'Продолжить сюжет: /scene',
      ].join('\n'),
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
            { command: 'go', description: 'Карта и переходы' },
            { command: 'who', description: 'Кто в локации' },
            { command: 'chat', description: 'Чат локации' },
            { command: 'g', description: 'Мировой чат' },
            { command: 'market', description: 'Рынок' },
            { command: 'guild', description: 'Гильдии' },
            { command: 'duel', description: 'Арена и PvP' },
            { command: 'rest', description: 'Отдых и лечение' },
            { command: 'use', description: 'Использовать предмет' },
            { command: 'premium', description: 'Premium' },
            { command: 'donate', description: 'Поддержать мир' },
            { command: 'daily', description: 'Ежедневный бонус' },
            { command: 'shop', description: 'Косметика' },
            { command: 'equip', description: 'Надеть косметику' },
            { command: 'unequip', description: 'Снять косметику' },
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
