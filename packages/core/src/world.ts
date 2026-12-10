import { logActivity } from './activity';
import { getGameSettings } from './admin';
import { getDb } from './db';
import { getCharacter, grantItem, grantXp, type GameCharacter } from './game';
import { nowIso, parseJson } from './util';

const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const RESPAWN_LOCATION = 'eldoria/temple';

/* ------------------------------------------------------------------ */
/* Локации                                                             */
/* ------------------------------------------------------------------ */

export interface Location {
  id: string;
  name: string;
  region: string;
  description: string;
  minLevel: number;
  pvp: boolean;
  safe: boolean;
  exits: string[];
  sort: number;
}

function mapLocation(row: {
  id: string;
  name: string;
  region: string;
  description: string;
  min_level: number;
  pvp: number;
  safe: number;
  exits_json: string;
  sort: number;
}): Location {
  return {
    id: row.id,
    name: row.name,
    region: row.region,
    description: row.description,
    minLevel: row.min_level,
    pvp: row.pvp === 1,
    safe: row.safe === 1,
    exits: parseJson<string[]>(row.exits_json, []),
    sort: row.sort,
  };
}

export function listLocations(): Location[] {
  return (
    getDb()
      .prepare('SELECT * FROM locations ORDER BY sort, name')
      .all() as Array<Parameters<typeof mapLocation>[0]>
  ).map(mapLocation);
}

export function getLocation(id: string): Location | null {
  const row = getDb()
    .prepare('SELECT * FROM locations WHERE id = ?')
    .get(id) as Parameters<typeof mapLocation>[0] | undefined;
  return row ? mapLocation(row) : null;
}

export function locationName(id: string): string {
  return getLocation(id)?.name ?? id;
}

export function findLocation(query: string): Location | null {
  const term = query.trim();
  if (!term) return null;
  const exact = getLocation(term);
  if (exact) return exact;
  const lower = term.toLowerCase();
  return (
    listLocations().find(
      (location) =>
        location.id.toLowerCase() === lower ||
        location.name.toLowerCase() === lower ||
        location.name.toLowerCase().includes(lower),
    ) ?? null
  );
}

export function isPremium(playerId: number): boolean {
  const row = getDb()
    .prepare('SELECT premium, premium_until FROM players WHERE id = ?')
    .get(playerId) as
    | { premium: number; premium_until: string | null }
    | undefined;
  if (!row || row.premium !== 1) return false;
  if (!row.premium_until) return true;
  return row.premium_until > nowIso();
}

export function getCharacterLocation(playerId: number): Location | null {
  const character = getCharacter(playerId);
  if (!character) return null;
  return getLocation(character.locationId);
}

export function travelTo(
  playerId: number,
  targetId: string,
):
  | { ok: true; location: Location; fast: boolean }
  | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  const target = findLocation(targetId);
  if (!target) return { ok: false, error: 'Такой локации нет на карте' };

  const current = getLocation(character.locationId);
  if (current && current.id === target.id) {
    return { ok: true, location: target, fast: false };
  }

  const premium = isPremium(playerId);
  const neighbouring = current?.exits.includes(target.id) ?? false;
  if (!neighbouring && !premium) {
    return {
      ok: false,
      error: `Отсюда туда не дойти напрямую. Ближайшие пути: ${
        current?.exits.map(locationName).join(', ') || 'нет'
      }`,
    };
  }

  if (character.level < target.minLevel) {
    return {
      ok: false,
      error: `Слишком опасно. Нужен ${target.minLevel} уровень.`,
    };
  }

  getDb()
    .prepare('UPDATE characters SET location_id = ? WHERE player_id = ?')
    .run(target.id, playerId);
  logActivity(
    playerId,
    'travel',
    `${character.name} прибыл(а) в локацию «${target.name}»`,
    { from: character.locationId, to: target.id, fast: premium && !neighbouring },
  );
  return { ok: true, location: target, fast: premium && !neighbouring };
}

export interface PlayerHere {
  playerId: number;
  name: string;
  level: number;
  race: string;
  className: string;
  hp: number;
  maxHp: number;
  guildTag: string | null;
}

export function listPlayersHere(
  locationId: string,
  excludePlayerId?: number,
): PlayerHere[] {
  const cutoff = new Date(Date.now() - ONLINE_WINDOW_MS).toISOString();
  const rows = getDb()
    .prepare(
      `SELECT p.id AS player_id, c.name, c.level, c.race, c.class AS class_name,
              c.hp, c.max_hp,
              (SELECT g.tag FROM guild_members gm
                 JOIN guilds g ON g.id = gm.guild_id
                WHERE gm.player_id = p.id) AS guild_tag
       FROM characters c
       JOIN players p ON p.id = c.player_id
       WHERE c.location_id = ? AND p.banned = 0 AND p.last_seen_at >= ?
       ORDER BY c.level DESC, p.id`,
    )
    .all(locationId, cutoff) as Array<{
    player_id: number;
    name: string;
    level: number;
    race: string;
    class_name: string;
    hp: number;
    max_hp: number;
    guild_tag: string | null;
  }>;

  return rows
    .filter((row) => row.player_id !== excludePlayerId)
    .map((row) => ({
      playerId: row.player_id,
      name: row.name,
      level: row.level,
      race: row.race,
      className: row.class_name,
      hp: row.hp,
      maxHp: row.max_hp,
      guildTag: row.guild_tag,
    }));
}

/* ------------------------------------------------------------------ */
/* Кулдауны                                                            */
/* ------------------------------------------------------------------ */

export function cooldownRemainingMs(playerId: number, key: string): number {
  const row = getDb()
    .prepare('SELECT until_at FROM cooldowns WHERE player_id = ? AND key = ?')
    .get(playerId, key) as { until_at: string } | undefined;
  if (!row) return 0;
  return Math.max(0, new Date(row.until_at).getTime() - Date.now());
}

export function startCooldown(
  playerId: number,
  key: string,
  seconds: number,
): void {
  const until = new Date(Date.now() + Math.max(0, seconds) * 1000).toISOString();
  getDb()
    .prepare(
      `INSERT INTO cooldowns (player_id, key, until_at) VALUES (?, ?, ?)
       ON CONFLICT(player_id, key) DO UPDATE SET until_at = excluded.until_at`,
    )
    .run(playerId, key, until);
}

export function clearCooldown(playerId: number, key: string): void {
  getDb()
    .prepare('DELETE FROM cooldowns WHERE player_id = ? AND key = ?')
    .run(playerId, key);
}

/* ------------------------------------------------------------------ */
/* Чат                                                                 */
/* ------------------------------------------------------------------ */

const CHAT_COOLDOWN_SECONDS = 8;
const CHAT_MAX_LENGTH = 280;
const CHAT_LIMIT = 40;

const BAD_WORDS = /(ху[йеё]|пизд|бля[дт]|еба[тлн]|ёбан|сук[аи]|мудак|залуп|дроч|fuck|shit|bitch)/gi;

export function cleanChatText(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, CHAT_MAX_LENGTH)
    .replace(BAD_WORDS, '***');
}

export type ChatChannel = 'local' | 'global';

export interface ChatMessage {
  id: number;
  playerId: number;
  playerName: string;
  channel: ChatChannel;
  locationId: string | null;
  locationName: string | null;
  text: string;
  createdAt: string;
}

function mapChatRow(row: {
  id: number;
  player_id: number;
  player_name: string;
  channel: string;
  location_id: string | null;
  text: string;
  created_at: string;
}): ChatMessage {
  return {
    id: row.id,
    playerId: row.player_id,
    playerName: row.player_name,
    channel: row.channel === 'global' ? 'global' : 'local',
    locationId: row.location_id,
    locationName: row.location_id ? locationName(row.location_id) : null,
    text: row.text,
    createdAt: row.created_at,
  };
}

export function sendChatMessage(
  playerId: number,
  channel: ChatChannel,
  rawText: string,
):
  | { ok: true; message: ChatMessage }
  | { ok: false; error: string; remainingMs?: number } {
  const settings = getGameSettings();
  if (!settings.chatEnabled) {
    return { ok: false, error: 'Чат сейчас выключен мастерами мира.' };
  }
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };

  const text = cleanChatText(rawText);
  if (!text) return { ok: false, error: 'Пустое сообщение.' };
  if (text.length > CHAT_MAX_LENGTH) {
    return { ok: false, error: 'Слишком длинное сообщение.' };
  }

  const remaining = cooldownRemainingMs(playerId, `chat:${channel}`);
  if (remaining > 0) {
    return {
      ok: false,
      error: `Подожди ${Math.ceil(remaining / 1000)} с перед новым сообщением.`,
      remainingMs: remaining,
    };
  }

  const db = getDb();
  const locationId = channel === 'local' ? character.locationId : null;
  const createdAt = nowIso();
  const info = db
    .prepare(
      `INSERT INTO chat_messages (player_id, channel, location_id, text, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(playerId, channel, locationId, text, createdAt);

  startCooldown(playerId, `chat:${channel}`, CHAT_COOLDOWN_SECONDS);
  logActivity(
    playerId,
    'chat',
    channel === 'global'
      ? `${character.name} в мировой чат: ${text}`
      : `${character.name} в чат «${locationName(character.locationId)}»: ${text}`,
    { channel, locationId },
  );

  return {
    ok: true,
    message: {
      id: Number(info.lastInsertRowid),
      playerId,
      playerName: character.name,
      channel,
      locationId,
      locationName: locationId ? locationName(locationId) : null,
      text,
      createdAt,
    },
  };
}

export function listChatMessages(options: {
  channel?: ChatChannel;
  locationId?: string;
  limit?: number;
} = {}): ChatMessage[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];
  if (options.channel) {
    conditions.push('m.channel = ?');
    params.push(options.channel);
  }
  if (options.locationId) {
    conditions.push('m.location_id = ?');
    params.push(options.locationId);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.min(
    200,
    Math.max(1, Math.trunc(options.limit ?? CHAT_LIMIT)),
  );

  const rows = getDb()
    .prepare(
      `SELECT m.id, m.player_id, m.channel, m.location_id, m.text, m.created_at,
              COALESCE(c.name, p.display_name, p.username, 'Странник') AS player_name
       FROM chat_messages m
       JOIN players p ON p.id = m.player_id
       LEFT JOIN characters c ON c.player_id = p.id
       ${where}
       ORDER BY m.id DESC
       LIMIT ?`,
    )
    .all(...params, limit) as Array<{
    id: number;
    player_id: number;
    channel: string;
    location_id: string | null;
    text: string;
    created_at: string;
    player_name: string;
  }>;

  return rows.reverse().map(mapChatRow);
}

export function deleteChatMessage(id: number): boolean {
  const info = getDb().prepare('DELETE FROM chat_messages WHERE id = ?').run(id);
  return info.changes > 0;
}

/* ------------------------------------------------------------------ */
/* Гильдии                                                             */
/* ------------------------------------------------------------------ */

export type GuildRole = 'leader' | 'officer' | 'member';

export interface Guild {
  id: number;
  name: string;
  tag: string;
  leaderPlayerId: number;
  leaderName: string;
  description: string | null;
  bankGold: number;
  members: number;
  createdAt: string;
}

export interface GuildMember {
  playerId: number;
  name: string;
  level: number;
  role: GuildRole;
  joinedAt: string;
}

function mapGuild(row: {
  id: number;
  name: string;
  tag: string;
  leader_player_id: number;
  leader_name: string;
  description: string | null;
  bank_gold: number;
  members: number;
  created_at: string;
}): Guild {
  return {
    id: row.id,
    name: row.name,
    tag: row.tag,
    leaderPlayerId: row.leader_player_id,
    leaderName: row.leader_name,
    description: row.description,
    bankGold: row.bank_gold,
    members: row.members,
    createdAt: row.created_at,
  };
}

const GUILD_SELECT = `
  SELECT g.id, g.name, g.tag, g.leader_player_id, g.description, g.bank_gold,
         g.created_at,
         COALESCE(lc.name, '—') AS leader_name,
         (SELECT COUNT(*) FROM guild_members gm WHERE gm.guild_id = g.id) AS members
  FROM guilds g
  LEFT JOIN characters lc ON lc.player_id = g.leader_player_id
`;

export function listGuilds(limit = 20): Guild[] {
  return (
    getDb()
      .prepare(`${GUILD_SELECT} ORDER BY members DESC, g.id LIMIT ?`)
      .all(Math.min(100, Math.max(1, limit))) as Array<
      Parameters<typeof mapGuild>[0]
    >
  ).map(mapGuild);
}

export function getGuildForPlayer(playerId: number): Guild | null {
  const row = getDb()
    .prepare(
      `${GUILD_SELECT}
       WHERE g.id = (SELECT guild_id FROM guild_members WHERE player_id = ?)`,
    )
    .get(playerId) as Parameters<typeof mapGuild>[0] | undefined;
  return row ? mapGuild(row) : null;
}

export function getGuildMembers(guildId: number): GuildMember[] {
  const rows = getDb()
    .prepare(
      `SELECT gm.player_id, gm.role, gm.joined_at, c.name, c.level
       FROM guild_members gm
       JOIN characters c ON c.player_id = gm.player_id
       WHERE gm.guild_id = ?
       ORDER BY CASE gm.role WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END,
                gm.joined_at`,
    )
    .all(guildId) as Array<{
    player_id: number;
    role: string;
    joined_at: string;
    name: string;
    level: number;
  }>;
  return rows.map((row) => ({
    playerId: row.player_id,
    name: row.name,
    level: row.level,
    role:
      row.role === 'leader'
        ? 'leader'
        : row.role === 'officer'
          ? 'officer'
          : 'member',
    joinedAt: row.joined_at,
  }));
}

export function createGuild(
  playerId: number,
  rawName: string,
  rawTag: string,
): { ok: true; guild: Guild } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  if (getGuildForPlayer(playerId)) {
    return { ok: false, error: 'Ты уже состоишь в гильдии.' };
  }

  const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 30);
  const tag = rawTag.trim().toUpperCase().slice(0, 5);
  if (name.length < 3) {
    return { ok: false, error: 'Название гильдии — минимум 3 символа.' };
  }
  if (!/^[A-ZА-Я0-9]{2,5}$/.test(tag)) {
    return { ok: false, error: 'Тег — 2–5 букв или цифр, например WOLF.' };
  }

  const settings = getGameSettings();
  const cost = Math.max(0, settings.guildCreateGold);
  if (character.gold < cost) {
    return {
      ok: false,
      error: `Нужно ${cost} золота. У тебя ${character.gold}.`,
    };
  }

  const db = getDb();
  const existing = db
    .prepare(
      'SELECT name, tag FROM guilds WHERE name = ? COLLATE NOCASE OR tag = ? COLLATE NOCASE',
    )
    .get(name, tag) as { name: string; tag: string } | undefined;
  if (existing) {
    return { ok: false, error: 'Гильдия с таким названием или тегом уже есть.' };
  }

  const createdAt = nowIso();
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE characters SET gold = gold - ? WHERE player_id = ?').run(
      cost,
      playerId,
    );
    const info = db
      .prepare(
        `INSERT INTO guilds (name, tag, leader_player_id, description, bank_gold, created_at)
         VALUES (?, ?, ?, NULL, 0, ?)`,
      )
      .run(name, tag, playerId, createdAt);
    const guildId = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO guild_members (guild_id, player_id, role, joined_at)
       VALUES (?, ?, 'leader', ?)`,
    ).run(guildId, playerId, createdAt);
    db.exec('COMMIT');

    logActivity(
      playerId,
      'guild_create',
      `${character.name} основал(а) гильдию «${name}» [${tag}]`,
      { guildId, name, tag, cost },
    );
    return { ok: true, guild: getGuildForPlayer(playerId)! };
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: `Не удалось создать гильдию: ${
        error instanceof Error ? error.message : 'неизвестная ошибка'
      }`,
    };
  }
}

export function joinGuild(
  playerId: number,
  query: string,
): { ok: true; guild: Guild } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  if (getGuildForPlayer(playerId)) {
    return { ok: false, error: 'Ты уже состоишь в гильдии.' };
  }

  const row = getDb()
    .prepare(
      'SELECT id FROM guilds WHERE tag = ? COLLATE NOCASE OR name = ? COLLATE NOCASE',
    )
    .get(query.trim(), query.trim()) as { id: number } | undefined;
  if (!row) return { ok: false, error: 'Гильдия не найдена.' };

  const count = getDb()
    .prepare('SELECT COUNT(*) AS value FROM guild_members WHERE guild_id = ?')
    .get(row.id) as { value: number };
  if (count.value >= 50) {
    return { ok: false, error: 'В гильдии уже 50 участников.' };
  }

  getDb()
    .prepare(
      `INSERT INTO guild_members (guild_id, player_id, role, joined_at)
       VALUES (?, ?, 'member', ?)`,
    )
    .run(row.id, playerId, nowIso());

  const guild = getGuildForPlayer(playerId)!;
  logActivity(
    playerId,
    'guild_join',
    `${character.name} вступил(а) в гильдию «${guild.name}» [${guild.tag}]`,
    { guildId: guild.id },
  );
  return { ok: true, guild };
}

export function leaveGuild(
  playerId: number,
): { ok: true; disbanded: boolean } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  const guild = getGuildForPlayer(playerId);
  if (!guild) return { ok: false, error: 'Ты не в гильдии.' };

  const db = getDb();
  if (guild.leaderPlayerId === playerId) {
    if (guild.members > 1) {
      return {
        ok: false,
        error: 'Ты лидер. Передай лидерство офицеру или распусти гильдию.',
      };
    }
    db.prepare('DELETE FROM guilds WHERE id = ?').run(guild.id);
    logActivity(
      playerId,
      'guild_disband',
      `${character.name} распустил(а) гильдию «${guild.name}»`,
      { guildId: guild.id },
    );
    return { ok: true, disbanded: true };
  }

  db.prepare(
    'DELETE FROM guild_members WHERE guild_id = ? AND player_id = ?',
  ).run(guild.id, playerId);
  logActivity(
    playerId,
    'guild_leave',
    `${character.name} покинул(а) гильдию «${guild.name}»`,
    { guildId: guild.id },
  );
  return { ok: true, disbanded: false };
}

export function promoteGuildMember(
  playerId: number,
  targetPlayerId: number,
): { ok: true } | { ok: false; error: string } {
  const guild = getGuildForPlayer(playerId);
  if (!guild) return { ok: false, error: 'Ты не в гильдии.' };
  if (guild.leaderPlayerId !== playerId) {
    return { ok: false, error: 'Только лидер может повышать участников.' };
  }
  const member = getDb()
    .prepare(
      'SELECT player_id FROM guild_members WHERE guild_id = ? AND player_id = ?',
    )
    .get(guild.id, targetPlayerId) as { player_id: number } | undefined;
  if (!member) return { ok: false, error: 'Этот игрок не в твоей гильдии.' };

  getDb()
    .prepare(
      "UPDATE guild_members SET role = 'officer' WHERE guild_id = ? AND player_id = ?",
    )
    .run(guild.id, targetPlayerId);
  logActivity(
    playerId,
    'guild_promote',
    `В гильдии «${guild.name}» новый офицер`,
    { guildId: guild.id, targetPlayerId },
  );
  return { ok: true };
}

export function depositGuildGold(
  playerId: number,
  amount: number,
): { ok: true; bankGold: number } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  const guild = getGuildForPlayer(playerId);
  if (!guild) return { ok: false, error: 'Ты не в гильдии.' };
  const value = Math.trunc(amount);
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: 'Укажи сумму больше нуля.' };
  }
  if (character.gold < value) {
    return { ok: false, error: `У тебя только ${character.gold} золота.` };
  }

  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE characters SET gold = gold - ? WHERE player_id = ?').run(
      value,
      playerId,
    );
    db.prepare('UPDATE guilds SET bank_gold = bank_gold + ? WHERE id = ?').run(
      value,
      guild.id,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Ошибка казны',
    };
  }

  const bankGold = guild.bankGold + value;
  logActivity(
    playerId,
    'guild_bank',
    `${character.name} положил(а) ${value} золота в казну «${guild.name}»`,
    { guildId: guild.id, amount: value, bankGold },
  );
  return { ok: true, bankGold };
}

export function withdrawGuildGold(
  playerId: number,
  amount: number,
): { ok: true; bankGold: number } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  const guild = getGuildForPlayer(playerId);
  if (!guild) return { ok: false, error: 'Ты не в гильдии.' };
  if (guild.leaderPlayerId !== playerId) {
    return { ok: false, error: 'Только лидер может брать золото из казны.' };
  }
  const value = Math.trunc(amount);
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: 'Укажи сумму больше нуля.' };
  }
  if (guild.bankGold < value) {
    return { ok: false, error: `В казне только ${guild.bankGold} золота.` };
  }

  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE guilds SET bank_gold = bank_gold - ? WHERE id = ?').run(
      value,
      guild.id,
    );
    db.prepare('UPDATE characters SET gold = gold + ? WHERE player_id = ?').run(
      value,
      playerId,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Ошибка казны',
    };
  }

  const bankGold = guild.bankGold - value;
  logActivity(
    playerId,
    'guild_bank',
    `${character.name} взял(а) ${value} золота из казны «${guild.name}»`,
    { guildId: guild.id, amount: value, bankGold },
  );
  return { ok: true, bankGold };
}

/* ------------------------------------------------------------------ */
/* Рынок                                                               */
/* ------------------------------------------------------------------ */

export interface MarketListing {
  id: number;
  sellerPlayerId: number;
  sellerName: string;
  itemId: string;
  itemName: string;
  rarity: string;
  qty: number;
  price: number;
  total: number;
  createdAt: string;
}

const MARKET_SELECT = `
  SELECT m.id, m.seller_player_id, m.item_id, m.qty, m.price, m.created_at,
         COALESCE(c.name, '—') AS seller_name,
         it.name AS item_name, it.rarity
  FROM market_listings m
  JOIN items it ON it.id = m.item_id
  LEFT JOIN characters c ON c.player_id = m.seller_player_id
`;

export function listMarket(options: { search?: string; limit?: number } = {}): MarketListing[] {
  const search = options.search?.trim() ?? '';
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 20)));
  const rows = getDb()
    .prepare(
      `${MARKET_SELECT}
       WHERE m.status = 'active'
         AND (? = '' OR it.name LIKE ? OR m.item_id LIKE ?)
       ORDER BY m.id DESC
       LIMIT ?`,
    )
    .all(search, `%${search}%`, `%${search}%`, limit) as Array<{
    id: number;
    seller_player_id: number;
    item_id: string;
    qty: number;
    price: number;
    created_at: string;
    seller_name: string;
    item_name: string;
    rarity: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    sellerPlayerId: row.seller_player_id,
    sellerName: row.seller_name,
    itemId: row.item_id,
    itemName: row.item_name,
    rarity: row.rarity,
    qty: row.qty,
    price: row.price,
    total: row.qty * row.price,
    createdAt: row.created_at,
  }));
}

export function createListing(
  playerId: number,
  inventoryId: number,
  qty: number,
  pricePerUnit: number,
): { ok: true; listing: MarketListing } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  const quantity = Math.trunc(qty);
  const price = Math.trunc(pricePerUnit);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { ok: false, error: 'Количество должно быть больше нуля.' };
  }
  if (!Number.isFinite(price) || price <= 0 || price > 1_000_000_000) {
    return { ok: false, error: 'Цена должна быть больше нуля.' };
  }

  const row = getDb()
    .prepare(
      `SELECT i.id, i.item_id, i.qty FROM inventory i
       WHERE i.id = ? AND i.character_id = ?`,
    )
    .get(inventoryId, character.id) as
    | { id: number; item_id: string; qty: number }
    | undefined;
  if (!row) return { ok: false, error: 'Предмет не найден в сумке.' };
  if (row.qty < quantity) {
    return { ok: false, error: `У тебя только ${row.qty} шт.` };
  }

  const db = getDb();
  db.exec('BEGIN');
  try {
    if (row.qty === quantity) {
      db.prepare('DELETE FROM inventory WHERE id = ?').run(row.id);
    } else {
      db.prepare('UPDATE inventory SET qty = qty - ? WHERE id = ?').run(
        quantity,
        row.id,
      );
    }
    const info = db
      .prepare(
        `INSERT INTO market_listings
         (seller_player_id, item_id, qty, price, status, created_at)
         VALUES (?, ?, ?, ?, 'active', ?)`,
      )
      .run(playerId, row.item_id, quantity, price, nowIso());
    db.exec('COMMIT');

    const listing = listMarket({ limit: 100 }).find(
      (item) => item.id === Number(info.lastInsertRowid),
    );
    if (!listing) return { ok: false, error: 'Лот не сохранился.' };

    logActivity(
      playerId,
      'market_list',
      `${character.name} выставил(а) ${listing.itemName} ×${quantity} за ${price} за штуку`,
      { listingId: listing.id, itemId: row.item_id, qty: quantity, price },
    );
    return { ok: true, listing };
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Ошибка рынка',
    };
  }
}

export function buyListing(
  playerId: number,
  listingId: number,
): { ok: true; listing: MarketListing; tax: number } | { ok: false; error: string } {
  const buyer = getCharacter(playerId);
  if (!buyer) return { ok: false, error: 'Сначала создай персонажа' };

  const listing = listMarket({ limit: 100 }).find(
    (item) => item.id === listingId,
  );
  if (!listing) return { ok: false, error: 'Лот уже продан или снят.' };
  if (listing.sellerPlayerId === playerId) {
    return { ok: false, error: 'Это твой собственный лот.' };
  }
  if (buyer.gold < listing.total) {
    return {
      ok: false,
      error: `Нужно ${listing.total} золота. У тебя ${buyer.gold}.`,
    };
  }

  const settings = getGameSettings();
  const tax = Math.floor((listing.total * Math.max(0, settings.marketTaxPercent)) / 100);
  const payout = listing.total - tax;
  const db = getDb();
  const soldAt = nowIso();

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE characters SET gold = gold - ? WHERE player_id = ?`,
    ).run(listing.total, playerId);
    db.prepare(
      `UPDATE characters SET gold = gold + ? WHERE player_id = ?`,
    ).run(payout, listing.sellerPlayerId);
    grantItem(playerId, listing.itemId, listing.qty);

    db.prepare(
      `UPDATE market_listings
       SET status = 'sold', buyer_player_id = ?, sold_at = ?
       WHERE id = ? AND status = 'active'`,
    ).run(playerId, soldAt, listing.id);
    db.prepare(
      `INSERT INTO market_history
       (item_id, qty, price, tax, seller_player_id, buyer_player_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      listing.itemId,
      listing.qty,
      listing.price,
      tax,
      listing.sellerPlayerId,
      playerId,
      soldAt,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Ошибка покупки',
    };
  }

  logActivity(
    playerId,
    'market_buy',
    `${buyer.name} купил(а) ${listing.itemName} ×${listing.qty} за ${listing.total} золота`,
    { listingId, sellerPlayerId: listing.sellerPlayerId, total: listing.total, tax },
  );
  logActivity(
    listing.sellerPlayerId,
    'market_sell',
    `Продан лот ${listing.itemName} ×${listing.qty}. На счёт: ${payout} золота (налог ${tax})`,
    { listingId, buyerPlayerId: playerId, total: listing.total, tax },
  );
  return { ok: true, listing, tax };
}

export function cancelListing(
  playerId: number,
  listingId: number,
  asAdmin = false,
): { ok: true } | { ok: false; error: string } {
  const row = getDb()
    .prepare(
      `SELECT id, seller_player_id, item_id, qty, status
       FROM market_listings WHERE id = ?`,
    )
    .get(listingId) as
    | {
        id: number;
        seller_player_id: number;
        item_id: string;
        qty: number;
        status: string;
      }
    | undefined;
  if (!row) return { ok: false, error: 'Лот не найден.' };
  if (row.status !== 'active') return { ok: false, error: 'Лот уже закрыт.' };
  if (!asAdmin && row.seller_player_id !== playerId) {
    return { ok: false, error: 'Это не твой лот.' };
  }

  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE market_listings SET status = 'cancelled' WHERE id = ?").run(
      row.id,
    );
    grantItem(row.seller_player_id, row.item_id, row.qty);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Ошибка отмены лота',
    };
  }

  logActivity(
    row.seller_player_id,
    'market_cancel',
    asAdmin
      ? `Мастер снял лот #${row.id}, предметы возвращены`
      : `Лот #${row.id} снят, предметы возвращены`,
    { listingId: row.id },
  );
  return { ok: true };
}

export function getMarketStats(): { active: number; volume: number } {
  const active = getDb()
    .prepare("SELECT COUNT(*) AS value FROM market_listings WHERE status = 'active'")
    .get() as { value: number };
  const volume = getDb()
    .prepare('SELECT COALESCE(SUM(price * qty), 0) AS value FROM market_history')
    .get() as { value: number };
  return { active: active.value, volume: volume.value };
}

export function getWorldCounts(): {
  guilds: number;
  marketActive: number;
  marketVolume: number;
  battles: number;
} {
  const guilds = getDb()
    .prepare('SELECT COUNT(*) AS value FROM guilds')
    .get() as { value: number };
  const battles = getDb()
    .prepare('SELECT COUNT(*) AS value FROM battles')
    .get() as { value: number };
  const market = getMarketStats();
  return {
    guilds: guilds.value,
    marketActive: market.active,
    marketVolume: market.volume,
    battles: battles.value,
  };
}

/* ------------------------------------------------------------------ */
/* PvP                                                                 */
/* ------------------------------------------------------------------ */

export interface PvpRating {
  playerId: number;
  rating: number;
  wins: number;
  losses: number;
}

interface CombatStats {
  strength: number;
  agility: number;
  intellect: number;
  vitality: number;
  luck: number;
}

function getStats(characterId: number): CombatStats {
  const row = getDb()
    .prepare('SELECT * FROM character_stats WHERE character_id = ?')
    .get(characterId) as
    | {
        strength: number;
        agility: number;
        intellect: number;
        vitality: number;
        luck: number;
      }
    | undefined;
  return {
    strength: row?.strength ?? 5,
    agility: row?.agility ?? 5,
    intellect: row?.intellect ?? 5,
    vitality: row?.vitality ?? 5,
    luck: row?.luck ?? 5,
  };
}

export function getPvpRating(playerId: number): PvpRating {
  const row = getDb()
    .prepare('SELECT * FROM pvp_ratings WHERE player_id = ?')
    .get(playerId) as
    | { player_id: number; rating: number; wins: number; losses: number }
    | undefined;
  if (row) {
    return {
      playerId: row.player_id,
      rating: row.rating,
      wins: row.wins,
      losses: row.losses,
    };
  }
  getDb()
    .prepare(
      `INSERT INTO pvp_ratings (player_id, rating, wins, losses, updated_at)
       VALUES (?, 1000, 0, 0, ?)`,
    )
    .run(playerId, nowIso());
  return { playerId, rating: 1000, wins: 0, losses: 0 };
}

export interface PvpLeaderRow {
  playerId: number;
  name: string;
  level: number;
  rating: number;
  wins: number;
  losses: number;
  guildTag: string | null;
}

export function getPvpLeaderboard(limit = 10): PvpLeaderRow[] {
  const rows = getDb()
    .prepare(
      `SELECT r.player_id, r.rating, r.wins, r.losses,
              c.name, c.level,
              (SELECT g.tag FROM guild_members gm
                 JOIN guilds g ON g.id = gm.guild_id
                WHERE gm.player_id = r.player_id) AS guild_tag
       FROM pvp_ratings r
       JOIN characters c ON c.player_id = r.player_id
       JOIN players p ON p.id = r.player_id
       WHERE p.banned = 0
       ORDER BY r.rating DESC, r.wins DESC
       LIMIT ?`,
    )
    .all(Math.min(50, Math.max(1, limit))) as Array<{
    player_id: number;
    rating: number;
    wins: number;
    losses: number;
    name: string;
    level: number;
    guild_tag: string | null;
  }>;
  return rows.map((row) => ({
    playerId: row.player_id,
    name: row.name,
    level: row.level,
    rating: row.rating,
    wins: row.wins,
    losses: row.losses,
    guildTag: row.guild_tag,
  }));
}

/* ------------------------------------------------------------------ */
/* Бой                                                                 */
/* ------------------------------------------------------------------ */

function hashSeed(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

interface Fighter {
  playerId: number;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  stats: CombatStats;
  rating: number;
  guildTag: string | null;
}

export interface DuelEntry {
  round: number;
  actor: string;
  target: string;
  damage: number;
  crit: boolean;
  dodged: boolean;
  targetHp: number;
}

export interface DuelResult {
  battleId: number;
  winnerPlayerId: number;
  loserPlayerId: number;
  rounds: number;
  ratingWinner: number;
  ratingLoser: number;
  goldLost: number;
  entries: DuelEntry[];
}

function loadFighter(playerId: number): Fighter | null {
  const character = getCharacter(playerId);
  if (!character) return null;
  const guild = getGuildForPlayer(playerId);
  return {
    playerId,
    name: character.name,
    level: character.level,
    hp: character.hp,
    maxHp: character.maxHp,
    stats: getStats(character.id),
    rating: getPvpRating(playerId).rating,
    guildTag: guild?.tag ?? null,
  };
}

function attackPower(fighter: Fighter): number {
  return 6 + fighter.stats.strength * 1.6 + fighter.level * 1.4;
}

function defensePower(fighter: Fighter): number {
  return 2 + fighter.stats.vitality * 0.9 + fighter.level * 0.4;
}

export function duelPlayer(
  attackerId: number,
  defenderId: number,
):
  | { ok: true; result: DuelResult }
  | { ok: false; error: string; remainingMs?: number } {
  const settings = getGameSettings();
  if (!settings.pvpEnabled) {
    return { ok: false, error: 'PvP сейчас выключен мастерами мира.' };
  }
  if (attackerId === defenderId) {
    return { ok: false, error: 'Нельзя вызвать самого себя.' };
  }

  const attacker = loadFighter(attackerId);
  const defender = loadFighter(defenderId);
  if (!attacker || !defender) {
    return { ok: false, error: 'Один из бойцов не найден.' };
  }
  if (attacker.hp <= 0 || defender.hp <= 0) {
    return { ok: false, error: 'Раненый не может драться. Отдохни или полечись.' };
  }

  const location = getCharacterLocation(attackerId);
  if (!location) return { ok: false, error: 'Локация не найдена.' };
  if (!location.pvp) {
    return {
      ok: false,
      error: 'Здесь нельзя драться. Ищи арену, тракт, лес или руины.',
    };
  }
  const defenderLocation = getCharacterLocation(defenderId);
  if (defenderLocation?.id !== location.id) {
    return { ok: false, error: 'Противник не в этой локации.' };
  }
  if (Math.abs(attacker.level - defender.level) > 5) {
    return { ok: false, error: 'Разница уровней больше 5 — нечестный бой.' };
  }

  const remaining = cooldownRemainingMs(attackerId, 'duel');
  if (remaining > 0) {
    return {
      ok: false,
      error: `Ты ещё не восстановился: ${Math.ceil(remaining / 1000)} с.`,
      remainingMs: remaining,
    };
  }

  const battleCount = getDb()
    .prepare(
      `SELECT COUNT(*) AS value FROM battles
       WHERE (attacker_player_id = ? AND defender_player_id = ?)
          OR (attacker_player_id = ? AND defender_player_id = ?)`,
    )
    .get(attackerId, defenderId, defenderId, attackerId) as { value: number };

  const seed = hashSeed(`${attackerId}:${defenderId}:${battleCount.value}`);
  const random = mulberry32(seed);

  const first = attacker.stats.agility >= defender.stats.agility ? attacker : defender;
  const second = first === attacker ? defender : attacker;

  const entries: DuelEntry[] = [];
  let rounds = 0;

  while (attacker.hp > 0 && defender.hp > 0 && rounds < 12) {
    rounds += 1;
    for (const [actor, target] of [
      [first, second],
      [second, first],
    ] as Array<[Fighter, Fighter]>) {
      if (actor.hp <= 0 || target.hp <= 0) continue;

      const dodgeChance = Math.min(
        0.28,
        0.02 + target.stats.agility * 0.0035,
      );
      const dodged = random() < dodgeChance;
      if (dodged) {
        entries.push({
          round: rounds,
          actor: actor.name,
          target: target.name,
          damage: 0,
          crit: false,
          dodged: true,
          targetHp: target.hp,
        });
        continue;
      }

      const base = Math.max(
        1,
        attackPower(actor) - defensePower(target) + random() * 6,
      );
      const critChance = Math.min(0.35, 0.04 + actor.stats.luck * 0.005);
      const crit = random() < critChance;
      const damage = Math.max(1, Math.round(base * (crit ? 1.6 : 1)));
      target.hp = Math.max(0, target.hp - damage);
      entries.push({
        round: rounds,
        actor: actor.name,
        target: target.name,
        damage,
        crit,
        dodged: false,
        targetHp: target.hp,
      });
      if (target.hp <= 0) break;
    }
  }

  let winner: Fighter;
  let loser: Fighter;
  if (attacker.hp <= 0 && defender.hp > 0) {
    winner = defender;
    loser = attacker;
  } else if (defender.hp <= 0 && attacker.hp > 0) {
    winner = attacker;
    loser = defender;
  } else {
    const attackerRatio = attacker.hp / Math.max(1, attacker.maxHp);
    const defenderRatio = defender.hp / Math.max(1, defender.maxHp);
    if (attackerRatio >= defenderRatio) {
      winner = attacker;
      loser = defender;
    } else {
      winner = defender;
      loser = attacker;
    }
  }

  const winnerCharacter = getCharacter(winner.playerId)!;
  const loserCharacter = getCharacter(loser.playerId)!;
  const goldLost = Math.floor(Math.max(0, loserCharacter.gold) * 0.1);

  const attackerRating = getPvpRating(attackerId);
  const defenderRating = getPvpRating(defenderId);
  const ratingWinner = (winner === attacker ? attackerRating : defenderRating).rating;
  const ratingLoser = (loser === attacker ? attackerRating : defenderRating).rating;

  const db = getDb();
  const createdAt = nowIso();
  let battleId = 0;

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE pvp_ratings
       SET rating = MAX(0, rating + 25), wins = wins + 1, updated_at = ?
       WHERE player_id = ?`,
    ).run(createdAt, winner.playerId);
    db.prepare(
      `UPDATE pvp_ratings
       SET rating = MAX(0, rating - 15), losses = losses + 1, updated_at = ?
       WHERE player_id = ?`,
    ).run(createdAt, loser.playerId);

    db.prepare(
      'UPDATE characters SET hp = ? WHERE player_id = ?',
    ).run(Math.max(1, Math.min(winner.hp, winner.maxHp)), winner.playerId);

    db.prepare(
      `UPDATE characters
       SET hp = ?, gold = MAX(0, gold - ?), location_id = ?
       WHERE player_id = ?`,
    ).run(
      Math.max(1, Math.floor(loser.maxHp * 0.5)),
      goldLost,
      RESPAWN_LOCATION,
      loser.playerId,
    );

    const info = db
      .prepare(
        `INSERT INTO battles
         (attacker_player_id, defender_player_id, winner_player_id, rounds, log_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        attackerId,
        defenderId,
        winner.playerId,
        rounds,
        JSON.stringify({ seed, entries }),
        createdAt,
      );
    battleId = Number(info.lastInsertRowid);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Ошибка боя',
    };
  }

  startCooldown(attackerId, 'duel', settings.duelCooldownSeconds);
  grantXp(winner.playerId, 10);

  logActivity(
    winner.playerId,
    'pvp_win',
    `${winnerCharacter.name} победил(а) ${loserCharacter.name} на арене (${rounds} раундов)`,
    { battleId, loser: loser.playerId, rating: ratingWinner + 25, goldLost },
  );
  logActivity(
    loser.playerId,
    'pvp_loss',
    `${loserCharacter.name} проиграл(а) бой и очнулся(ась) в храме. Потеряно ${goldLost} золота`,
    { battleId, winner: winner.playerId, rating: ratingLoser - 15, goldLost },
  );

  return {
    ok: true,
    result: {
      battleId,
      winnerPlayerId: winner.playerId,
      loserPlayerId: loser.playerId,
      rounds,
      ratingWinner: ratingWinner + 25,
      ratingLoser: Math.max(0, ratingLoser - 15),
      goldLost,
      entries,
    },
  };
}

export interface BattleRow {
  id: number;
  attackerName: string;
  defenderName: string;
  winnerName: string;
  rounds: number;
  createdAt: string;
}

export function listRecentBattles(limit = 20): BattleRow[] {
  const rows = getDb()
    .prepare(
      `SELECT b.id, b.rounds, b.created_at,
              COALESCE(ac.name, '—') AS attacker_name,
              COALESCE(dc.name, '—') AS defender_name,
              COALESCE(wc.name, '—') AS winner_name
       FROM battles b
       LEFT JOIN characters ac ON ac.player_id = b.attacker_player_id
       LEFT JOIN characters dc ON dc.player_id = b.defender_player_id
       LEFT JOIN characters wc ON wc.player_id = b.winner_player_id
       ORDER BY b.id DESC
       LIMIT ?`,
    )
    .all(Math.min(100, Math.max(1, limit))) as Array<{
    id: number;
    rounds: number;
    created_at: string;
    attacker_name: string;
    defender_name: string;
    winner_name: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    attackerName: row.attacker_name,
    defenderName: row.defender_name,
    winnerName: row.winner_name,
    rounds: row.rounds,
    createdAt: row.created_at,
  }));
}

export function respawnPlayer(
  playerId: number,
): { ok: true; goldLost: number } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  const goldLost = Math.floor(Math.max(0, character.gold) * 0.1);
  getDb()
    .prepare(
      `UPDATE characters
       SET hp = MAX(1, CAST(max_hp * 0.5 AS INTEGER)),
           gold = MAX(0, gold - ?),
           location_id = ?
       WHERE player_id = ?`,
    )
    .run(goldLost, RESPAWN_LOCATION, playerId);
  logActivity(
    playerId,
    'respawn',
    `${character.name} очнулся(ась) в храме. Потеряно ${goldLost} золота`,
    { goldLost },
  );
  return { ok: true, goldLost };
}

export function getSocialOverview(): {
  locations: Array<Location & { online: number }>;
  chat: ChatMessage[];
  guilds: Guild[];
  market: MarketListing[];
  pvp: PvpLeaderRow[];
  battles: BattleRow[];
  marketStats: { active: number; volume: number };
} {
  const cutoff = new Date(Date.now() - ONLINE_WINDOW_MS).toISOString();
  const onlineRows = getDb()
    .prepare(
      `SELECT c.location_id, COUNT(*) AS value
       FROM characters c
       JOIN players p ON p.id = c.player_id
       WHERE p.last_seen_at >= ?
       GROUP BY c.location_id`,
    )
    .all(cutoff) as Array<{ location_id: string; value: number }>;
  const onlineByLocation = new Map(
    onlineRows.map((row) => [row.location_id, row.value]),
  );

  return {
    locations: listLocations().map((location) => ({
      ...location,
      online: onlineByLocation.get(location.id) ?? 0,
    })),
    chat: listChatMessages({ limit: 60 }),
    guilds: listGuilds(50),
    market: listMarket({ limit: 50 }),
    pvp: getPvpLeaderboard(20),
    battles: listRecentBattles(20),
    marketStats: getMarketStats(),
  };
}

export function getPlayerWorldSummary(playerId: number): {
  location: Location | null;
  guild: Guild | null;
  rating: PvpRating;
  here: PlayerHere[];
  premium: boolean;
} {
  return {
    location: getCharacterLocation(playerId),
    guild: getGuildForPlayer(playerId),
    rating: getPvpRating(playerId),
    here: getCharacterLocation(playerId)
      ? listPlayersHere(getCharacterLocation(playerId)!.id, playerId)
      : [],
    premium: isPremium(playerId),
  };
}

export function characterName(playerId: number): string {
  const character: GameCharacter | null = getCharacter(playerId);
  return character?.name ?? `Игрок ${playerId}`;
}

/* ------------------------------------------------------------------ */
/* Отдых и расходники                                                  */
/* ------------------------------------------------------------------ */

const CONSUMABLE_HEAL: Record<string, number> = {
  'potion/heal_small': 40,
};

export function isConsumableItem(itemId: string): boolean {
  return itemId in CONSUMABLE_HEAL;
}

export function restPlayer(
  playerId: number,
): { ok: true; restored: number } | { ok: false; error: string; remainingMs?: number } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };
  const location = getCharacterLocation(playerId);
  if (!location?.safe) {
    return {
      ok: false,
      error: 'Отдохнуть можно только в безопасном месте: площадь, храм, кузница или деревня.',
    };
  }
  if (character.hp >= character.maxHp) {
    return { ok: false, error: 'Ты и так в полном здравии.' };
  }
  const remaining = cooldownRemainingMs(playerId, 'rest');
  if (remaining > 0) {
    return {
      ok: false,
      error: `Нужно ещё ${Math.ceil(remaining / 1000)} с покоя.`,
      remainingMs: remaining,
    };
  }

  const restored = character.maxHp - character.hp;
  getDb()
    .prepare('UPDATE characters SET hp = max_hp WHERE player_id = ?')
    .run(playerId);
  startCooldown(playerId, 'rest', 60);
  logActivity(
    playerId,
    'rest',
    `${character.name} отдохнул(а) в «${location.name}» и восстановил(а) ${restored} HP`,
    { locationId: location.id, restored },
  );
  return { ok: true, restored };
}

export function useInventoryItem(
  playerId: number,
  inventoryId: number,
): { ok: true; itemName: string; healed: number; hp: number } | { ok: false; error: string } {
  const character = getCharacter(playerId);
  if (!character) return { ok: false, error: 'Сначала создай персонажа' };

  const row = getDb()
    .prepare(
      `SELECT i.id, i.item_id, i.qty, it.name
       FROM inventory i
       JOIN items it ON it.id = i.item_id
       WHERE i.id = ? AND i.character_id = ?`,
    )
    .get(inventoryId, character.id) as
    | { id: number; item_id: string; qty: number; name: string }
    | undefined;
  if (!row) return { ok: false, error: 'Предмет не найден в сумке.' };

  const healAmount = CONSUMABLE_HEAL[row.item_id];
  if (!healAmount) {
    return { ok: false, error: 'Этот предмет нельзя использовать.' };
  }
  if (character.hp >= character.maxHp) {
    return { ok: false, error: 'Здоровье уже полное.' };
  }

  const hp = Math.min(character.maxHp, character.hp + healAmount);
  const healed = hp - character.hp;
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE characters SET hp = ? WHERE player_id = ?').run(hp, playerId);
    if (row.qty <= 1) {
      db.prepare('DELETE FROM inventory WHERE id = ?').run(row.id);
    } else {
      db.prepare('UPDATE inventory SET qty = qty - 1 WHERE id = ?').run(row.id);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Не удалось использовать предмет',
    };
  }

  logActivity(
    playerId,
    'item_use',
    `${character.name} использовал(а) ${row.name} и восстановил(а) ${healed} HP`,
    { itemId: row.item_id, healed },
  );
  return { ok: true, itemName: row.name, healed, hp };
}
