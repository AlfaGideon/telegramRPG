import { EventEmitter } from 'node:events';
import { getDb } from './db';
import { nowIso, parseJson } from './util';

export interface ActivityEvent {
  id: number;
  playerId: number | null;
  playerName: string | null;
  type: string;
  message: string;
  createdAt: string;
  data?: unknown;
}

export const eventBus = new EventEmitter();
eventBus.setMaxListeners(200);

function playerName(playerId: number | null): string | null {
  if (playerId === null) return null;
  const row = getDb()
    .prepare(
      `SELECT COALESCE(c.name, p.username, p.display_name) AS name
       FROM players p
       LEFT JOIN characters c ON c.player_id = p.id
       WHERE p.id = ?`,
    )
    .get(playerId) as { name: string | null } | undefined;
  return row?.name ?? null;
}

export function logActivity(
  playerId: number | null,
  type: string,
  message: string,
  data?: unknown,
): ActivityEvent {
  const db = getDb();
  const createdAt = nowIso();
  const info = db
    .prepare(
      `INSERT INTO activity_log (player_id, type, message, data_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      playerId,
      type,
      message,
      data === undefined ? null : JSON.stringify(data),
      createdAt,
    );

  const event: ActivityEvent = {
    id: Number(info.lastInsertRowid),
    playerId,
    playerName: playerName(playerId),
    type,
    message,
    createdAt,
    data,
  };

  eventBus.emit('activity', event);
  return event;
}

export function listActivity(limit = 50): ActivityEvent[] {
  const rows = getDb()
    .prepare(
      `SELECT a.id, a.player_id, a.type, a.message, a.data_json, a.created_at,
              COALESCE(c.name, p.username, p.display_name) AS player_name
       FROM activity_log a
       LEFT JOIN players p ON p.id = a.player_id
       LEFT JOIN characters c ON c.player_id = p.id
       ORDER BY a.id DESC
       LIMIT ?`,
    )
    .all(limit) as Array<{
    id: number;
    player_id: number | null;
    type: string;
    message: string;
    data_json: string | null;
    created_at: string;
    player_name: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    playerId: row.player_id,
    playerName: row.player_name,
    type: row.type,
    message: row.message,
    createdAt: row.created_at,
    data: parseJson<unknown>(row.data_json, undefined),
  }));
}

export function listActivityForPlayer(
  playerId: number,
  limit = 20,
): ActivityEvent[] {
  const rows = getDb()
    .prepare(
      `SELECT a.id, a.player_id, a.type, a.message, a.data_json, a.created_at,
              COALESCE(c.name, p.username, p.display_name) AS player_name
       FROM activity_log a
       LEFT JOIN players p ON p.id = a.player_id
       LEFT JOIN characters c ON c.player_id = p.id
       WHERE a.player_id = ?
       ORDER BY a.id DESC
       LIMIT ?`,
    )
    .all(playerId, limit) as Array<{
    id: number;
    player_id: number | null;
    type: string;
    message: string;
    data_json: string | null;
    created_at: string;
    player_name: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    playerId: row.player_id,
    playerName: row.player_name,
    type: row.type,
    message: row.message,
    createdAt: row.created_at,
    data: parseJson<unknown>(row.data_json, undefined),
  }));
}
