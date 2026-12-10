import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

/**
 * Собирает арт сцен из арт-пака `packages/content/art` в лёгкие JPEG
 * `assets/scenes/<scene>.jpg`, которые бот отправляет игрокам.
 *
 * Запуск: pnpm assets:art
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const ART = path.join(ROOT, 'packages/content/art');
const OUT = path.join(ROOT, 'assets/scenes');

/** Сцена -> иллюстрация из арт-пака. */
const SCENE_ART: Record<string, string> = {
  awakening: 'loc/tavern.png',
  letter: 'loc/guild_hall.png',
  voice: 'char/envoy.png',
  square: 'loc/town_square.png',
  temple: 'loc/temple.png',
  gate: 'loc/village_gate.png',
  chapter1: 'loc/river_bend.png',
  chapter1_fork: 'loc/watchtower.png',
  chapter1_forest: 'loc/forest_trail.png',
  chapter1_ruins: 'loc/rift_clearing.png',
  chapter1_capital: 'loc/training_yard.png',
  chapter2: 'loc/tunnels.png',
  chapter2_depths: 'loc/tunnels.png',
  chapter2_altar: 'loc/rift_heart.png',
  chapter2_choice: 'loc/rift_clearing.png',
  chapter3: 'loc/walls_night.png',
  chapter3_camp: 'loc/smuggler_camp.png',
  chapter3_boss: 'boss/rift_devourer.png',
  chapter3_final: 'loc/watchtower.png',
  chapter3_end: 'loc/town_square.png',
};

const MAX_WIDTH = 1280;
const QUALITY = 86;

function downscale(
  source: PNG,
  maxWidth: number,
): { width: number; height: number; data: Buffer } {
  if (source.width <= maxWidth) {
    return { width: source.width, height: source.height, data: source.data };
  }

  const scale = maxWidth / source.width;
  const width = Math.round(source.width * scale);
  const height = Math.round(source.height * scale);
  const data = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(source.height - 1, Math.floor(y / scale));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(source.width - 1, Math.floor(x / scale));
      const from = (sy * source.width + sx) * 4;
      const to = (y * width + x) * 4;
      data[to] = source.data[from];
      data[to + 1] = source.data[from + 1];
      data[to + 2] = source.data[from + 2];
      data[to + 3] = 255;
    }
  }

  return { width, height, data };
}

mkdirSync(OUT, { recursive: true });

let total = 0;
for (const [scene, relative] of Object.entries(SCENE_ART)) {
  const file = path.join(ART, relative);
  const source = PNG.sync.read(readFileSync(file));
  const scaled = downscale(source, MAX_WIDTH);
  const encoded = jpeg.encode(
    { width: scaled.width, height: scaled.height, data: scaled.data },
    QUALITY,
  );
  const target = path.join(OUT, `${scene}.jpg`);
  writeFileSync(target, encoded.data);
  total += encoded.data.length;
  console.log(
    `${scene}.jpg <- ${relative} (${scaled.width}x${scaled.height}, ${Math.round(encoded.data.length / 1024)} КБ)`,
  );
}

console.log(`Готово: ${Object.keys(SCENE_ART).length} сцен, ${(total / 1024 / 1024).toFixed(1)} МБ`);
