import { listActivityForPlayer, logActivity } from './activity';
import { getGameSettings } from './admin';
import { getDb } from './db';
import { getPlayer, getPlayerDetail, touchPlayer } from './players';
import { nowIso } from './util';

export interface TelegramProfile {
  id: number | string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

export interface GameCharacter {
  id: number;
  playerId: number;
  name: string;
  race: string;
  className: string;
  level: number;
  xp: number;
  gold: number;
  locationId: string;
  hp: number;
  maxHp: number;
  createdAt: string;
}

export interface RaceOption {
  id: string;
  name: string;
  blurb: string;
  bonus: [number, number, number, number, number];
}

export interface ClassOption {
  id: string;
  name: string;
  blurb: string;
  bonus: [number, number, number, number, number];
}

export const RACES: RaceOption[] = [
  {
    id: 'human',
    name: 'Человек',
    blurb: 'Гибкие и упрямые. Нигде не лучшие, но везде свои.',
    bonus: [1, 1, 1, 1, 1],
  },
  {
    id: 'elf',
    name: 'Эльф',
    blurb: 'Видят то, что скрыто, и стреляют раньше, чем ты моргнёшь.',
    bonus: [0, 2, 2, 0, 1],
  },
  {
    id: 'dwarf',
    name: 'Дварф',
    blurb: 'Камень под ногами и молот в руках. Переживут многих.',
    bonus: [1, 0, 0, 3, 0],
  },
  {
    id: 'beastkin',
    name: 'Зверолюд',
    blurb: 'Чутьё зверя и ярость, которую лучше не будить.',
    bonus: [2, 2, 0, 0, 0],
  },
];

export const CLASSES: ClassOption[] = [
  {
    id: 'knight',
    name: 'Рыцарь',
    blurb: 'Щит для слабых и меч для тех, кто не слушает.',
    bonus: [3, 0, 0, 2, 0],
  },
  {
    id: 'mage',
    name: 'Маг',
    blurb: 'Знает цену слову. Особенно если слово — заклинание.',
    bonus: [0, 0, 4, 0, 1],
  },
  {
    id: 'rogue',
    name: 'Разбойник',
    blurb: 'Не все двери нужно открывать ключом.',
    bonus: [0, 3, 0, 0, 2],
  },
  {
    id: 'priest',
    name: 'Жрец',
    blurb: 'Свет не всегда добрый. Но он всегда рядом.',
    bonus: [0, 0, 3, 2, 0],
  },
];

export function raceById(id: string): RaceOption | null {
  return RACES.find((race) => race.id === id) ?? null;
}

export function classById(id: string): ClassOption | null {
  return CLASSES.find((item) => item.id === id) ?? null;
}

function mapCharacter(row: {
  id: number;
  player_id: number;
  name: string;
  race: string;
  class: string;
  level: number;
  xp: number;
  gold: number;
  location_id: string;
  hp: number;
  max_hp: number;
  created_at: string;
}): GameCharacter {
  return {
    id: row.id,
    playerId: row.player_id,
    name: row.name,
    race: row.race,
    className: row.class,
    level: row.level,
    xp: row.xp,
    gold: row.gold,
    locationId: row.location_id,
    hp: row.hp,
    maxHp: row.max_hp,
    createdAt: row.created_at,
  };
}

export function getCharacter(playerId: number): GameCharacter | null {
  const row = getDb()
    .prepare('SELECT * FROM characters WHERE player_id = ?')
    .get(playerId) as Parameters<typeof mapCharacter>[0] | undefined;
  return row ? mapCharacter(row) : null;
}

export function getPlayerByTelegramId(telegramId: string | number) {
  const row = getDb()
    .prepare('SELECT id FROM players WHERE telegram_id = ?')
    .get(String(telegramId)) as { id: number } | undefined;
  return row ? getPlayerDetail(row.id) : null;
}

export function ensureTelegramPlayer(profile: TelegramProfile): {
  playerId: number;
  created: boolean;
  banned: boolean;
  character: GameCharacter | null;
} {
  const db = getDb();
  const telegramId = String(profile.id);
  const username = profile.username?.trim() || null;
  const displayName =
    [profile.firstName?.trim(), profile.lastName?.trim()]
      .filter(Boolean)
      .join(' ') ||
    username ||
    `Игрок ${telegramId}`;
  const now = nowIso();

  const existing = db
    .prepare('SELECT id, banned FROM players WHERE telegram_id = ?')
    .get(telegramId) as { id: number; banned: number } | undefined;

  if (!existing) {
    const info = db
      .prepare(
        `INSERT INTO players (telegram_id, username, display_name, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(telegramId, username, displayName, now, now);
    const playerId = Number(info.lastInsertRowid);
    logActivity(playerId, 'player_join', `${displayName} впервые вошёл в мир`);
    return {
      playerId,
      created: true,
      banned: false,
      character: null,
    };
  }

  db.prepare(
    `UPDATE players
     SET username = COALESCE(?, username),
         display_name = ?,
         last_seen_at = ?
     WHERE id = ?`,
  ).run(username, displayName, now, existing.id);

  return {
    playerId: existing.id,
    created: false,
    banned: existing.banned === 1,
    character: getCharacter(existing.id),
  };
}

export function touchTelegramPlayer(telegramId: string | number): void {
  const row = getDb()
    .prepare('SELECT id FROM players WHERE telegram_id = ?')
    .get(String(telegramId)) as { id: number } | undefined;
  if (row) touchPlayer(row.id);
}

export function createCharacter(
  playerId: number,
  options: { name: string; raceId: string; classId: string },
): GameCharacter | null {
  const db = getDb();
  const existing = getCharacter(playerId);
  if (existing) return existing;

  const player = getPlayer(playerId);
  if (!player) return null;

  const race = raceById(options.raceId);
  const klass = classById(options.classId);
  if (!race || !klass) return null;

  const name = options.name.trim().slice(0, 24) || player.displayName || 'Странник';
  const stats = race.bonus.map((bonus, index) => 5 + bonus + klass.bonus[index]);
  const maxHp = 90 + stats[3] * 5;
  const startingGold = Math.max(0, getGameSettings().startingGold);
  const createdAt = nowIso();

  db.exec('BEGIN');
  try {
    const info = db
      .prepare(
        `INSERT INTO characters
         (player_id, name, race, class, level, xp, gold, location_id, hp, max_hp, created_at)
         VALUES (?, ?, ?, ?, 1, 0, ?, 'prologue/village', ?, ?, ?)`,
      )
      .run(playerId, name, race.name, klass.name, startingGold, maxHp, maxHp, createdAt);
    const characterId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO character_stats
       (character_id, strength, agility, intellect, vitality, luck)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(characterId, ...stats);

    const starterItems: Array<[string, number, number]> = [
      ['weapon/rusty_sword', 1, 0],
      ['potion/heal_small', 2, 0],
    ];
    for (const [itemId, qty, equipped] of starterItems) {
      db.prepare(
        `INSERT INTO inventory (character_id, item_id, qty, equipped)
         VALUES (?, ?, ?, ?)`,
      ).run(characterId, itemId, qty, equipped);
    }

    const flags: Array<[string, string]> = [
      ['race_id', race.id],
      ['class_id', klass.id],
      ['prologue_step', 'awakening'],
      ['chapter', 'prologue'],
    ];
    for (const [key, value] of flags) {
      db.prepare(
        `INSERT OR REPLACE INTO flags (player_id, key, value, updated_at)
         VALUES (?, ?, ?, ?)`,
      ).run(playerId, key, value, createdAt);
    }

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  logActivity(
    playerId,
    'character_create',
    `${name} — ${race.name}-${klass.name.toLowerCase()} — вступил(а) в мир`,
    { race: race.id, class: klass.id },
  );

  return getCharacter(playerId);
}

export function getFlag(playerId: number, key: string): string | null {
  const row = getDb()
    .prepare('SELECT value FROM flags WHERE player_id = ? AND key = ?')
    .get(playerId, key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setFlag(playerId: number, key: string, value: string): void {
  getDb()
    .prepare(
      `INSERT INTO flags (player_id, key, value, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(player_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .run(playerId, key, value, nowIso());
}

export function deleteFlag(playerId: number, key: string): void {
  getDb()
    .prepare('DELETE FROM flags WHERE player_id = ? AND key = ?')
    .run(playerId, key);
}

export function grantGold(playerId: number, amount: number): number {
  const db = getDb();
  const character = getCharacter(playerId);
  if (!character) return 0;
  const next = Math.max(0, Math.min(1_000_000_000, character.gold + Math.trunc(amount)));
  db.prepare('UPDATE characters SET gold = ? WHERE player_id = ?').run(
    next,
    playerId,
  );
  return next;
}

export function grantXp(playerId: number, amount: number): number {
  const db = getDb();
  const character = getCharacter(playerId);
  if (!character) return 0;
  const next = Math.max(0, Math.min(1_000_000_000, character.xp + Math.trunc(amount)));
  const level = Math.max(character.level, 1 + Math.floor(next / 1000));
  db.prepare('UPDATE characters SET xp = ?, level = ? WHERE player_id = ?').run(
    next,
    Math.min(99, level),
    playerId,
  );
  return next;
}

export function healPlayer(playerId: number): boolean {
  const character = getCharacter(playerId);
  if (!character) return false;
  getDb()
    .prepare('UPDATE characters SET hp = max_hp WHERE player_id = ?')
    .run(playerId);
  return true;
}

export function teleportPlayer(playerId: number, locationId: string): boolean {
  const character = getCharacter(playerId);
  if (!character) return false;
  getDb()
    .prepare('UPDATE characters SET location_id = ? WHERE player_id = ?')
    .run(locationId.slice(0, 80), playerId);
  return true;
}

export function grantItem(
  playerId: number,
  itemId: string,
  qty = 1,
): boolean {
  const db = getDb();
  const character = getCharacter(playerId);
  if (!character) return false;
  const item = db
    .prepare('SELECT id FROM items WHERE id = ?')
    .get(itemId) as { id: string } | undefined;
  if (!item) return false;

  const amount = Math.max(1, Math.min(999, Math.trunc(qty)));
  const existing = db
    .prepare(
      'SELECT id, qty FROM inventory WHERE character_id = ? AND item_id = ? AND equipped = 0 LIMIT 1',
    )
    .get(character.id, itemId) as { id: number; qty: number } | undefined;

  if (existing) {
    db.prepare('UPDATE inventory SET qty = ? WHERE id = ?').run(
      Math.min(9999, existing.qty + amount),
      existing.id,
    );
  } else {
    db.prepare(
      'INSERT INTO inventory (character_id, item_id, qty, equipped) VALUES (?, ?, ?, 0)',
    ).run(character.id, itemId, amount);
  }
  return true;
}

export function setPremium(
  playerId: number,
  enabled: boolean,
  until: string | null = null,
): void {
  getDb()
    .prepare('UPDATE players SET premium = ?, premium_until = ? WHERE id = ?')
    .run(enabled ? 1 : 0, enabled ? until : null, playerId);
}

export function setNotes(playerId: number, notes: string | null): void {
  getDb()
    .prepare('UPDATE players SET notes = ? WHERE id = ?')
    .run(notes === null ? null : notes.slice(0, 1000), playerId);
}

export function setBanStatus(
  playerId: number,
  banned: boolean,
  reason: string | null = null,
): void {
  getDb()
    .prepare('UPDATE players SET banned = ?, ban_reason = ? WHERE id = ?')
    .run(banned ? 1 : 0, banned ? reason : null, playerId);
}

export function resetProgress(playerId: number): boolean {
  const db = getDb();
  const character = getCharacter(playerId);
  if (!character) return false;
  db.prepare('DELETE FROM flags WHERE player_id = ? AND key NOT IN (?, ?)').run(
    playerId,
    'race_id',
    'class_id',
  );
  const startingGold = Math.max(0, getGameSettings().startingGold);
  db.prepare(
    `UPDATE characters
     SET level = 1, xp = 0, gold = ?, hp = max_hp, location_id = 'prologue/village'
     WHERE player_id = ?`,
  ).run(startingGold, playerId);
  setFlag(playerId, 'prologue_step', 'awakening');
  setFlag(playerId, 'chapter', 'prologue');
  return true;
}

export function deletePlayer(playerId: number): boolean {
  const info = getDb().prepare('DELETE FROM players WHERE id = ?').run(playerId);
  return info.changes > 0;
}

export function purgeDemoPlayers(): number {
  const db = getDb();
  const rows = db
    .prepare("SELECT id FROM players WHERE telegram_id LIKE 'demo:%'")
    .all() as Array<{ id: number }>;
  if (rows.length === 0) return 0;
  const info = db
    .prepare("DELETE FROM players WHERE telegram_id LIKE 'demo:%'")
    .run();
  return Number(info.changes);
}

export function getPlayerProgress(playerId: number) {
  const character = getCharacter(playerId);
  if (!character) return null;
  const flags = getDb()
    .prepare('SELECT key, value, updated_at FROM flags WHERE player_id = ? ORDER BY key')
    .all(playerId) as Array<{ key: string; value: string; updated_at: string }>;
  return {
    character,
    flags: flags.map((flag) => ({
      key: flag.key,
      value: flag.value,
      updatedAt: flag.updated_at,
    })),
    activity: listActivityForPlayer(playerId, 10),
  };
}
