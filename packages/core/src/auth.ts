import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { getDb } from './db';
import { nowIso } from './util';

export type AdminRole = 'superadmin' | 'admin' | 'moderator';

export interface Admin {
  id: number;
  username: string;
  role: AdminRole;
}

export interface SessionInfo {
  admin: Admin;
  csrf: string;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function adminCount(): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS count FROM admin_users')
    .get() as { count: number };
  return row.count;
}

export function createAdmin(
  username: string,
  password: string,
  role: AdminRole = 'superadmin',
): Admin {
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO admin_users (username, password_hash, role, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(username.trim(), hashPassword(password), role, nowIso());
  return {
    id: Number(info.lastInsertRowid),
    username: username.trim(),
    role,
  };
}

export function verifyAdmin(
  username: string,
  password: string,
): Admin | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, username, password_hash, role
       FROM admin_users WHERE username = ?`,
    )
    .get(username.trim()) as
    | { id: number; username: string; password_hash: string; role: AdminRole }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) return null;

  db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').run(
    nowIso(),
    row.id,
  );

  return { id: row.id, username: row.username, role: row.role };
}

export function createSession(adminId: number): {
  token: string;
  csrf: string;
  expiresAt: string;
} {
  const db = getDb();
  cleanupSessions();

  const token = randomBytes(32).toString('base64url');
  const csrf = randomBytes(24).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO admin_sessions (admin_id, token_hash, csrf, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(adminId, tokenHash, csrf, expiresAt, nowIso());

  return { token, csrf, expiresAt };
}

export function getSession(token: string): SessionInfo | null {
  if (!token) return null;
  const db = getDb();
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const row = db
    .prepare(
      `SELECT s.csrf, s.expires_at, u.id, u.username, u.role
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        csrf: string;
        expires_at: string;
        id: number;
        username: string;
        role: AdminRole;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    destroySession(token);
    return null;
  }

  return {
    admin: { id: row.id, username: row.username, role: row.role },
    csrf: row.csrf,
  };
}

export function destroySession(token: string): void {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  getDb().prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
}

export function cleanupSessions(): void {
  getDb().prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(nowIso());
}

export function writeAudit(
  adminId: number | null,
  action: string,
  targetType: string | null,
  targetId: string | number | null,
  details?: unknown,
): void {
  getDb()
    .prepare(
      `INSERT INTO audit_log (admin_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      adminId,
      action,
      targetType,
      targetId === null ? null : String(targetId),
      details === undefined ? null : JSON.stringify(details),
      nowIso(),
    );
}

export interface AuditRow {
  id: number;
  adminUsername: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
  createdAt: string;
}

export function listAudit(limit = 100): AuditRow[] {
  const rows = getDb()
    .prepare(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.details_json,
              a.created_at, u.username
       FROM audit_log a
       LEFT JOIN admin_users u ON u.id = a.admin_id
       ORDER BY a.id DESC
       LIMIT ?`,
    )
    .all(Math.min(500, Math.max(1, limit))) as Array<{
    id: number;
    action: string;
    target_type: string | null;
    target_id: string | null;
    details_json: string | null;
    created_at: string;
    username: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    adminUsername: row.username,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    details: row.details_json ? JSON.parse(row.details_json) : null,
    createdAt: row.created_at,
  }));
}
