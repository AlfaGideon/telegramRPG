import { hashPassword, type AdminRole } from './auth';
import { logActivity } from './activity';
import { getDb } from './db';
import { getSetting, setSetting } from './settings';
import { nowIso, parseJson } from './util';

/* ------------------------------------------------------------------ */
/* Администраторы                                                      */
/* ------------------------------------------------------------------ */

export interface AdminRow {
  id: number;
  username: string;
  role: AdminRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export function listAdmins(): AdminRow[] {
  const rows = getDb()
    .prepare(
      `SELECT id, username, role, created_at, last_login_at
       FROM admin_users ORDER BY id`,
    )
    .all() as Array<{
    id: number;
    username: string;
    role: AdminRole;
    created_at: string;
    last_login_at: string | null;
  }>;
  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  }));
}

export function updateAdminAccount(
  id: number,
  patch: { role?: AdminRole; password?: string },
): boolean {
  const db = getDb();
  const fields: string[] = [];
  const values: Array<string | number> = [];

  if (patch.role) {
    fields.push('role = ?');
    values.push(patch.role);
  }
  if (patch.password) {
    fields.push('password_hash = ?');
    values.push(hashPassword(patch.password));
  }
  if (fields.length === 0) return false;

  values.push(id);
  const info = db
    .prepare(`UPDATE admin_users SET ${fields.join(', ')} WHERE id = ?`)
    .run(...values);
  return info.changes > 0;
}

export function countSuperadmins(): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS value FROM admin_users WHERE role = 'superadmin'")
    .get() as { value: number };
  return row.value;
}

export function deleteAdminAccount(id: number): boolean {
  const info = getDb().prepare('DELETE FROM admin_users WHERE id = ?').run(id);
  return info.changes > 0;
}

/* ------------------------------------------------------------------ */
/* Предметы                                                            */
/* ------------------------------------------------------------------ */

export interface ItemRow {
  id: string;
  name: string;
  rarity: string;
  description: string | null;
}

export function listItems(): ItemRow[] {
  return getDb()
    .prepare('SELECT id, name, rarity, description FROM items ORDER BY id')
    .all() as unknown as ItemRow[];
}

export function upsertItem(item: {
  id: string;
  name: string;
  rarity: string;
  description?: string | null;
}): void {
  getDb()
    .prepare(
      `INSERT INTO items (id, name, rarity, description)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         rarity = excluded.rarity,
         description = excluded.description`,
    )
    .run(item.id.trim(), item.name.trim(), item.rarity, item.description ?? null);
}

export function deleteItem(id: string): boolean {
  try {
    const info = getDb().prepare('DELETE FROM items WHERE id = ?').run(id);
    return info.changes > 0;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Мир: босс и события                                                 */
/* ------------------------------------------------------------------ */

export interface WorldBoss {
  name: string;
  hp: number;
  maxHp: number;
  spawnedAt: string;
  note?: string;
}

export function getWorldBoss(): WorldBoss | null {
  const row = getDb()
    .prepare("SELECT value FROM world_state WHERE key = 'world_boss'")
    .get() as { value: string } | undefined;
  if (!row) return null;
  return parseJson<WorldBoss | null>(row.value, null);
}

export function spawnWorldBoss(input: {
  name: string;
  hp: number;
  maxHp: number;
  note?: string;
}): WorldBoss {
  const boss: WorldBoss = {
    name: input.name.trim().slice(0, 80) || 'Безымянный ужас',
    hp: Math.max(1, Math.trunc(input.hp)),
    maxHp: Math.max(1, Math.trunc(input.maxHp)),
    spawnedAt: nowIso(),
    note: input.note?.trim().slice(0, 300) || undefined,
  };
  if (boss.hp > boss.maxHp) boss.hp = boss.maxHp;
  getDb()
    .prepare(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ('world_boss', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .run(JSON.stringify(boss), nowIso());
  logActivity(null, 'world_boss', `Пробуждён мировой босс: ${boss.name}`);
  return boss;
}

export function damageWorldBoss(amount: number): WorldBoss | null {
  const boss = getWorldBoss();
  if (!boss) return null;
  const next: WorldBoss = {
    ...boss,
    hp: Math.max(0, boss.hp - Math.max(0, Math.trunc(amount))),
  };
  getDb()
    .prepare(
      `UPDATE world_state SET value = ?, updated_at = ?
       WHERE key = 'world_boss'`,
    )
    .run(JSON.stringify(next), nowIso());
  return next;
}

export function endWorldBoss(): boolean {
  const boss = getWorldBoss();
  const info = getDb()
    .prepare("DELETE FROM world_state WHERE key = 'world_boss'")
    .run();
  if (boss) {
    logActivity(null, 'world_boss_end', `Мировой босс ${boss.name} повержен`);
  }
  return info.changes > 0;
}

export interface WorldEventRow {
  id: number;
  title: string;
  message: string;
  kind: string;
  createdAt: string;
}

export function listWorldEvents(limit = 30): WorldEventRow[] {
  const rows = getDb()
    .prepare(
      `SELECT id, title, message, kind, created_at
       FROM world_events ORDER BY id DESC LIMIT ?`,
    )
    .all(Math.min(200, Math.max(1, limit))) as Array<{
    id: number;
    title: string;
    message: string;
    kind: string;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    message: row.message,
    kind: row.kind,
    createdAt: row.created_at,
  }));
}

export function createWorldEvent(input: {
  title: string;
  message: string;
  kind?: string;
}): WorldEventRow {
  const createdAt = nowIso();
  const title = input.title.trim().slice(0, 100);
  const message = input.message.trim().slice(0, 1000);
  const kind = (input.kind ?? 'event').trim().slice(0, 30) || 'event';
  const info = getDb()
    .prepare(
      `INSERT INTO world_events (title, message, kind, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(title, message, kind, createdAt);
  logActivity(null, 'world_event', `${title}: ${message}`);
  return {
    id: Number(info.lastInsertRowid),
    title,
    message,
    kind,
    createdAt,
  };
}

export function deleteWorldEvent(id: number): boolean {
  const info = getDb().prepare('DELETE FROM world_events WHERE id = ?').run(id);
  return info.changes > 0;
}

/* ------------------------------------------------------------------ */
/* Настройки игры                                                      */
/* ------------------------------------------------------------------ */

export interface GameSettings {
  worldName: string;
  maintenance: boolean;
  maintenanceMessage: string;
  registrationOpen: boolean;
  startingGold: number;
  xpRate: number;
  pvpEnabled: boolean;
  chatEnabled: boolean;
  premiumEnabled: boolean;
  premiumStars: number;
  premiumDays: number;
  premiumDailyGold: number;
  donationUrl: string;
  guildCreateGold: number;
  marketTaxPercent: number;
  duelCooldownSeconds: number;
}

const GAME_SETTINGS_KEY = 'game_settings';

const DEFAULT_SETTINGS: GameSettings = {
  worldName: 'Эльдория',
  maintenance: false,
  maintenanceMessage: 'Мир замер. Мастера чинят реальность. Загляни чуть позже.',
  registrationOpen: true,
  startingGold: 50,
  xpRate: 1,
  pvpEnabled: true,
  chatEnabled: true,
  premiumEnabled: true,
  premiumStars: 150,
  premiumDays: 30,
  premiumDailyGold: 25,
  donationUrl: '',
  guildCreateGold: 500,
  marketTaxPercent: 5,
  duelCooldownSeconds: 60,
};

export function getGameSettings(): GameSettings {
  const raw = getSetting(GAME_SETTINGS_KEY);
  const parsed = raw ? parseJson<Partial<GameSettings>>(raw, {}) : {};
  return { ...DEFAULT_SETTINGS, ...parsed };
}

export function saveGameSettings(patch: Partial<GameSettings>): GameSettings {
  const next = { ...getGameSettings(), ...patch };
  setSetting(GAME_SETTINGS_KEY, JSON.stringify(next));
  return next;
}

/* ------------------------------------------------------------------ */
/* Аналитика                                                           */
/* ------------------------------------------------------------------ */

export interface ActivityPoint {
  hour: string;
  count: number;
}

export function getActivityChart(hours = 24): ActivityPoint[] {
  const db = getDb();
  const since = new Date(Date.now() - (hours - 1) * 60 * 60 * 1000);
  since.setMinutes(0, 0, 0);
  const rows = db
    .prepare(
      `SELECT strftime('%Y-%m-%dT%H:00:00Z', created_at) AS hour,
              COUNT(*) AS count
       FROM activity_log
       WHERE created_at >= ?
       GROUP BY hour
       ORDER BY hour`,
    )
    .all(since.toISOString()) as Array<{ hour: string; count: number }>;
  const byHour = new Map(rows.map((row) => [row.hour, row.count]));

  const points: ActivityPoint[] = [];
  for (let index = 0; index < hours; index += 1) {
    const time = new Date(since.getTime() + index * 60 * 60 * 1000);
    const key = time.toISOString().slice(0, 13) + ':00:00Z';
    points.push({ hour: key, count: byHour.get(key) ?? 0 });
  }
  return points;
}

export interface TopPlayerRow {
  id: number;
  name: string;
  className: string;
  race: string;
  level: number;
  xp: number;
  gold: number;
}

export function getTopPlayers(limit = 5): TopPlayerRow[] {
  return getDb()
    .prepare(
      `SELECT p.id, c.name, c.class AS className, c.race, c.level, c.xp, c.gold
       FROM characters c
       JOIN players p ON p.id = c.player_id
       WHERE p.banned = 0
       ORDER BY c.level DESC, c.xp DESC, c.gold DESC
       LIMIT ?`,
    )
    .all(Math.min(50, Math.max(1, limit))) as unknown as TopPlayerRow[];
}

export interface LocationStat {
  locationId: string;
  players: number;
  online: number;
}

export function getLocationStats(): LocationStat[] {
  const onlineCutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  return getDb()
    .prepare(
      `SELECT c.location_id AS locationId,
              COUNT(*) AS players,
              SUM(CASE WHEN p.last_seen_at >= ? THEN 1 ELSE 0 END) AS online
       FROM characters c
       JOIN players p ON p.id = c.player_id
       GROUP BY c.location_id
       ORDER BY players DESC
       LIMIT 12`,
    )
    .all(onlineCutoff) as unknown as LocationStat[];
}
