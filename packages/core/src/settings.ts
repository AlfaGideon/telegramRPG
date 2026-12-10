import { decryptSecret, encryptSecret } from './crypto';
import { getDb } from './db';
import { nowIso } from './util';

const TOKEN_KEY = 'bot_token';
const AUTOSTART_KEY = 'bot_autostart';

export function getSetting(key: string): string | null {
  const row = getDb()
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .run(key, value, nowIso());
}

export function deleteSetting(key: string): void {
  getDb().prepare('DELETE FROM app_settings WHERE key = ?').run(key);
}

export function getBotToken(): string | null {
  const encrypted = getSetting(TOKEN_KEY);
  if (!encrypted) return null;
  try {
    return decryptSecret(encrypted);
  } catch {
    return null;
  }
}

export function saveBotToken(token: string): void {
  setSetting(TOKEN_KEY, encryptSecret(token.trim()));
}

export function clearBotToken(): void {
  deleteSetting(TOKEN_KEY);
}

export function isAutostart(): boolean {
  return getSetting(AUTOSTART_KEY) === '1';
}

export function setAutostart(enabled: boolean): void {
  setSetting(AUTOSTART_KEY, enabled ? '1' : '0');
}
