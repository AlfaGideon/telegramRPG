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

/**
 * Сцена -> иллюстрация из арт-пака.
 * Правило: картинка должна совпадать с текстом сцены (место, время суток,
 * ключевые объекты). Проверяется при ревью — не менять «на глазок».
 */
const SCENE_ART: Record<string, string> = {
  // Пролог: изба -> письмо -> незнакомец -> выгоревшая площадь -> заколоченный храм
  awakening: 'loc/village_house.png',
  letter: 'item/royal_letter.png',
  voice: 'char/stranger.png',
  square: 'loc/burned_square.png',
  temple: 'loc/boarded_temple.png',
  gate: 'loc/village_gate.png',
  // Глава 1: тракт -> развилка -> лес -> руины -> ворота столицы
  chapter1: 'loc/forest_trail.png',
  chapter1_fork: 'loc/fork_road.png',
  chapter1_forest: 'loc/forest_trail.png',
  chapter1_ruins: 'loc/rift_clearing.png',
  chapter1_capital: 'loc/capital_gate.png',
  // Глава 2: лестница -> затопленный зал -> алтарь/разлом
  chapter2: 'loc/tunnels.png',
  chapter2_depths: 'loc/flooded_hall.png',
  chapter2_altar: 'loc/rift_heart.png',
  chapter2_choice: 'loc/rift_clearing.png',
  // Глава 3: горящая столица -> сбор у храма -> Пепельный Хор -> рассвет
  chapter3: 'loc/capital_burning.png',
  chapter3_camp: 'loc/temple.png',
  chapter3_boss: 'boss/ash_choir.png',
  chapter3_final: 'loc/rift_clearing.png',
  chapter3_end: 'loc/town_square.png',
  // Сезон II: северный тракт -> приют -> след -> переправа -> двойник
  s2_road: 'loc/s2_road.png',
  s2_inn: 'loc/s2_inn.png',
  s2_trail: 'loc/s2_trail.png',
  s2_crossing: 'loc/river_bend.png',
  s2_mirror: 'char/s2_double.png',
  // Сезон II, вторая часть: край имени -> деревня/колодец -> колокольня -> рассвет
  s2_north: 'loc/s2_north.png',
  s2_village: 'loc/s2_village.png',
  s2_well: 'loc/s2_well.png',
  s2_tower: 'loc/s2_tower.png',
  s2_debt_end: 'loc/s2_debt_end.png',
};

/**
 * Локация -> картинка для экрана «🗺 Мир» (бот).
 * Имя файла: loc_<id, не-буквы -> _>.jpg — ту же трансформацию использует
 * locationImage() в менеджере бота.
 */
const LOCATION_ART: Record<string, string> = {
  'prologue/village': 'loc/village_gate.png',
  'eldoria/square': 'loc/town_square.png',
  'eldoria/temple': 'loc/boarded_temple.png',
  'eldoria/forge': 'loc/forge.png',
  'road/north': 'loc/s2_road.png',
  'forest/whisper': 'loc/forest_trail.png',
  'ruins/ash': 'loc/rift_clearing.png',
  'capital/gate': 'loc/capital_gate.png',
  arena: 'loc/training_yard.png',
  'dungeon/echo': 'loc/tunnels.png',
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

function buildOne(relative: string, targetName: string): number {
  const file = path.join(ART, relative);
  const source = PNG.sync.read(readFileSync(file));
  const scaled = downscale(source, MAX_WIDTH);
  const encoded = jpeg.encode(
    { width: scaled.width, height: scaled.height, data: scaled.data },
    QUALITY,
  );
  writeFileSync(path.join(OUT, targetName), encoded.data);
  console.log(
    `${targetName} <- ${relative} (${scaled.width}x${scaled.height}, ${Math.round(encoded.data.length / 1024)} КБ)`,
  );
  return encoded.data.length;
}

let total = 0;
for (const [scene, relative] of Object.entries(SCENE_ART)) {
  total += buildOne(relative, `${scene}.jpg`);
}
for (const [locationId, relative] of Object.entries(LOCATION_ART)) {
  const safe = locationId.replace(/[^a-z0-9]+/gi, '_');
  total += buildOne(relative, `loc_${safe}.jpg`);
}

console.log(
  `Готово: ${Object.keys(SCENE_ART).length} сцен + ${Object.keys(LOCATION_ART).length} локаций, ${(total / 1024 / 1024).toFixed(1)} МБ`,
);
