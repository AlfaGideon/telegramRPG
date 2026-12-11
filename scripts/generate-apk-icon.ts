import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

// Если есть художественная иконка (icon-source.png) — не перезаписываем
// установленный вручную ic_launcher.png процедурной заглушкой.
if (existsSync(path.resolve(import.meta.dirname, '../android/icon-source.png'))) {
  process.exit(0);
}

const SIZE = 192;

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function inBlade(x: number, y: number): boolean {
  if (y >= 28 && y <= 128 && x >= 88 && x <= 104) return true;
  if (y >= 18 && y < 28) {
    const half = ((y - 18) / 10) * 16;
    return x >= 96 - half && x <= 96 + half;
  }
  return false;
}

function inCrossguard(x: number, y: number): boolean {
  return y >= 126 && y <= 136 && x >= 60 && x <= 132;
}

function inHandle(x: number, y: number): boolean {
  return y > 136 && y <= 166 && x >= 88 && x <= 104;
}

function inPommel(x: number, y: number): boolean {
  const dx = x - 96;
  const dy = y - 170;
  return dx * dx + dy * dy <= 81;
}

const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE);

for (let y = 0; y < SIZE; y += 1) {
  const row = y * (SIZE * 3 + 1);
  raw[row] = 0;
  for (let x = 0; x < SIZE; x += 1) {
    const t = y / SIZE;
    let r = 8 + t * 6;
    let g = 10 + t * 6;
    let b = 16 + t * 14;

    const glow = Math.max(0, 1 - Math.hypot(x - 96, y - 96) / 110) * 0.18;
    r += 30 * glow;
    g += 24 * glow;
    b += 8 * glow;

    if (inBlade(x, y) || inCrossguard(x, y) || inHandle(x, y) || inPommel(x, y)) {
      const gold = 1 - Math.abs(y - 96) / 200;
      r = 212 + 30 * gold;
      g = 162 + 40 * gold;
      b = 76 + 20 * gold;
      if (inBlade(x, y) && x > 90 && x < 102) {
        r += 18;
        g += 18;
        b += 12;
      }
    }

    const offset = row + 1 + x * 3;
    raw[offset] = clamp(r);
    raw[offset + 1] = clamp(g);
    raw[offset + 2] = clamp(b);
  }
}

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8;
header[9] = 2;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const output = path.resolve(
  import.meta.dirname,
  '../android/res/mipmap-xxxhdpi/ic_launcher.png',
);
mkdirSync(path.dirname(output), { recursive: true });
writeFileSync(output, png);
console.log(path.relative(path.resolve(import.meta.dirname, '..'), output));
