import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './db';

const KEY_PATH = path.join(DATA_DIR, 'master.key');
const ALGORITHM = 'aes-256-gcm';
let cachedKey: Buffer | null = null;

function masterKey(): Buffer {
  if (cachedKey) return cachedKey;

  if (existsSync(KEY_PATH)) {
    const key = readFileSync(KEY_PATH);
    if (key.length !== 32) {
      throw new Error('master.key повреждён: ожидается 32 байта');
    }
    cachedKey = key;
    return key;
  }

  mkdirSync(DATA_DIR, { recursive: true });
  const key = randomBytes(32);
  writeFileSync(KEY_PATH, key, { mode: 0o600 });
  cachedKey = key;
  return key;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, masterKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

export function decryptSecret(payload: string): string {
  const buffer = Buffer.from(payload, 'base64');
  if (buffer.length < 29) throw new Error('Некорректный зашифрованный токен');
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const encrypted = buffer.subarray(28);
  const decipher = createDecipheriv(ALGORITHM, masterKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]).toString('utf8');
}
