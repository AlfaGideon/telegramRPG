import { listActivity, listActivityForPlayer, logActivity } from './activity';
import { writeAudit } from './auth';
import { getDb } from './db';
import { nowIso, parseJson } from './util';

export interface PlayerListRow {
  id: number;
  telegramId: string;
  username: string | null;
  displayName: string | null;
  banned: boolean;
  banReason: string | null;
  createdAt: string;
  lastSeenAt: string;
  characterName: string | null;
  race: string | null;
  className: string | null;
  level: number | null;
  gold: number | null;
  locationId: string | null;
}

export interface PlayerUpdate {
  level?: number;
  xp?: number;
  gold?: number;
  locationId?: string;
  banned?: boolean;
  banReason?: string | null;
}

function mapPlayerRow(row: {
  id: number;
  telegram_id: string;
  username: string | null;
  display_name: string | null;
  banned: number;
  ban_reason: string | null;
  created_at: string;
  last_seen_at: string;
  character_name: string | null;
  race: string | null;
  class_name: string | null;
  level: number | null;
  gold: number | null;
  location_id: string | null;
}): PlayerListRow {
  return {
    id: row.id,
    telegramId: row.telegram_id,
    username: row.username,
    displayName: row.display_name,
    banned: row.banned === 1,
    banReason: row.ban_reason,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    characterName: row.character_name,
    race: row.race,
    className: row.class_name,
    level: row.level,
    gold: row.gold,
    locationId: row.location_id,
  };
}

const PLAYER_SELECT = `
  SELECT p.id, p.telegram_id, p.username, p.display_name, p.banned,
         p.ban_reason, p.created_at, p.last_seen_at,
         c.name AS character_name, c.race, c.class AS class_name,
         c.level, c.gold, c.location_id
  FROM players p
  LEFT JOIN characters c ON c.player_id = p.id
`;

export function listPlayers(search = '', limit = 100): PlayerListRow[] {
  const trimmed = search.trim();
  const term = `%${trimmed}%`;
  const rows = getDb()
    .prepare(
      `${PLAYER_SELECT}
       WHERE (? = '' OR p.username LIKE ? OR p.display_name LIKE ? OR c.name LIKE ?)
       ORDER BY p.last_seen_at DESC
       LIMIT ?`,
    )
    .all(trimmed, term, term, term, Math.min(500, Math.max(1, limit))) as Array<
    Parameters<typeof mapPlayerRow>[0]
  >;
  return rows.map(mapPlayerRow);
}

export function getPlayer(playerId: number): PlayerListRow | null {
  const row = getDb()
    .prepare(`${PLAYER_SELECT} WHERE p.id = ?`)
    .get(playerId) as Parameters<typeof mapPlayerRow>[0] | undefined;
  return row ? mapPlayerRow(row) : null;
}

export function getPlayerDetail(playerId: number) {
  const db = getDb();
  const player = getPlayer(playerId);
  if (!player) return null;

  const character = db
    .prepare('SELECT * FROM characters WHERE player_id = ?')
    .get(playerId) as
    | {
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
      }
    | undefined;

  const stats = character
    ? (db
        .prepare('SELECT * FROM character_stats WHERE character_id = ?')
        .get(character.id) as
        | {
            character_id: number;
            strength: number;
            agility: number;
            intellect: number;
            vitality: number;
            luck: number;
          }
        | undefined)
    : undefined;

  const flags = db
    .prepare(
      'SELECT key, value, updated_at FROM flags WHERE player_id = ? ORDER BY key',
    )
    .all(playerId) as Array<{ key: string; value: string; updated_at: string }>;

  const inventory = character
    ? (db
        .prepare(
          `SELECT i.id, i.item_id, i.qty, i.equipped,
                  it.name, it.rarity, it.description
           FROM inventory i
           JOIN items it ON it.id = i.item_id
           WHERE i.character_id = ?
           ORDER BY i.id`,
        )
        .all(character.id) as Array<{
        id: number;
        item_id: string;
        qty: number;
        equipped: number;
        name: string;
        rarity: string;
        description: string | null;
      }>)
    : [];

  return {
    player,
    character: character
      ? {
          id: character.id,
          name: character.name,
          race: character.race,
          className: character.class,
          level: character.level,
          xp: character.xp,
          gold: character.gold,
          locationId: character.location_id,
          hp: character.hp,
          maxHp: character.max_hp,
          createdAt: character.created_at,
        }
      : null,
    stats: stats
      ? {
          strength: stats.strength,
          agility: stats.agility,
          intellect: stats.intellect,
          vitality: stats.vitality,
          luck: stats.luck,
        }
      : null,
    flags: flags.map((flag) => ({
      key: flag.key,
      value: flag.value,
      updatedAt: flag.updated_at,
    })),
    inventory: inventory.map((item) => ({
      id: item.id,
      itemId: item.item_id,
      name: item.name,
      rarity: item.rarity,
      description: item.description,
      qty: item.qty,
      equipped: item.equipped === 1,
    })),
    activity: listActivityForPlayer(playerId, 25),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function updatePlayer(
  playerId: number,
  patch: PlayerUpdate,
  adminId: number,
): ReturnType<typeof getPlayerDetail> {
  const db = getDb();
  const before = getPlayerDetail(playerId);
  if (!before) return null;

  const changes: Record<string, unknown> = {};

  db.exec('BEGIN');
  try {
    if (before.character) {
      const level =
        patch.level === undefined
          ? before.character.level
          : clamp(patch.level, 1, 99);
      const xp =
        patch.xp === undefined ? before.character.xp : clamp(patch.xp, 0, 1e9);
      const gold =
        patch.gold === undefined
          ? before.character.gold
          : clamp(patch.gold, 0, 1e9);
      const locationId =
        patch.locationId === undefined
          ? before.character.locationId
          : String(patch.locationId).slice(0, 80);

      if (level !== before.character.level) changes.level = [before.character.level, level];
      if (xp !== before.character.xp) changes.xp = [before.character.xp, xp];
      if (gold !== before.character.gold) changes.gold = [before.character.gold, gold];
      if (locationId !== before.character.locationId)
        changes.locationId = [before.character.locationId, locationId];

      db.prepare(
        `UPDATE characters
         SET level = ?, xp = ?, gold = ?, location_id = ?
         WHERE player_id = ?`,
      ).run(level, xp, gold, locationId, playerId);
    }

    const banned =
      patch.banned === undefined ? before.player.banned : patch.banned;
    const banReason =
      patch.banReason === undefined
        ? null
        : patch.banReason === null
          ? null
          : String(patch.banReason).slice(0, 250);

    if (banned !== before.player.banned) changes.banned = [before.player.banned, banned];
    if (banReason !== null) changes.banReason = banReason;

    db.prepare('UPDATE players SET banned = ?, ban_reason = ? WHERE id = ?').run(
      banned ? 1 : 0,
      banned ? banReason : null,
      playerId,
    );

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  if (Object.keys(changes).length > 0) {
    writeAudit(adminId, 'player.update', 'player', playerId, { changes });
    logActivity(
      playerId,
      'admin_update',
      `Админ обновил профиль: ${Object.keys(changes).join(', ')}`,
      { changes },
    );
  }

  return getPlayerDetail(playerId);
}

export function getDashboard() {
  const db = getDb();
  const onlineCutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const todayStart = dayStart.toISOString();

  const count = (sql: string, ...params: Array<string | number>) => {
    const row = db.prepare(sql).get(...params) as { value: number };
    return row.value;
  };

  return {
    stats: {
      players: count('SELECT COUNT(*) AS value FROM players'),
      online: count(
        'SELECT COUNT(*) AS value FROM players WHERE last_seen_at >= ?',
        onlineCutoff,
      ),
      activeToday: count(
        'SELECT COUNT(*) AS value FROM players WHERE last_seen_at >= ?',
        todayStart,
      ),
      newToday: count(
        'SELECT COUNT(*) AS value FROM players WHERE created_at >= ?',
        todayStart,
      ),
      banned: count('SELECT COUNT(*) AS value FROM players WHERE banned = 1'),
      gold: count('SELECT COALESCE(SUM(gold), 0) AS value FROM characters'),
    },
    recent: listActivity(8),
  };
}

export function getWorldSummary() {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM world_state WHERE key = 'world_boss'")
    .get() as { value: string } | undefined;
  const onlineCutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const online = db
    .prepare('SELECT COUNT(*) AS value FROM players WHERE last_seen_at >= ?')
    .get(onlineCutoff) as { value: number };

  return {
    online: online.value,
    boss: row ? parseJson<unknown>(row.value, null) : null,
  };
}

export function touchPlayer(playerId: number): void {
  getDb()
    .prepare('UPDATE players SET last_seen_at = ? WHERE id = ?')
    .run(nowIso(), playerId);
}

export function listBroadcastRecipients(): Array<{
  id: number;
  telegramId: string;
}> {
  const rows = getDb()
    .prepare('SELECT id, telegram_id FROM players WHERE banned = 0 ORDER BY id')
    .all() as Array<{ id: number; telegram_id: string }>;
  return rows.map((row) => ({ id: row.id, telegramId: row.telegram_id }));
}

