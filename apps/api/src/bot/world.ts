/**
 * Мир 10×10: биомы, проходы между ними, ориентиры (локации) и якоря квестов.
 *
 * Сюжет встроен в свободное перемещение: у текущего шага истории есть якорь
 * на карте (клетка `!`), игрок доходит до неё — и сцена разыгрывается.
 * Переходы между биомами возможны только по клеткам-проходам (`+`):
 * перевалы, броды, ворота — это и есть «интересные переходы».
 */

export interface WorldPos {
  x: number;
  y: number;
}

export const WORLD_SIZE = 10;
export const WORLD_START: WorldPos = { x: 4, y: 5 };

/** Строки карты: y=0 — север, x=0 — запад. Символы биомов: см. BIOMES. */
export const LAYOUT: string[] = [
  '******AA%%',
  '**YYYYAA%%',
  'YYYTTnnA%%',
  'YTTTTnnA##',
  '~TT..nXA##',
  '~T...nXX##',
  '~,,..nXX##',
  '~,,,.nXX##',
  '~,,,.nnX##',
  '~~~..nnX##',
];

export interface Biome {
  id: string;
  char: string;
  name: string;
  desc: string;
}

export const BIOMES: Record<string, Biome> = {
  '.': { id: 'meadow', char: '.', name: 'Поляна', desc: 'Травы по пояс, фиалки и дым костров. Деревня стоит здесь с незапамятных времён.' },
  T: { id: 'forest', char: 'T', name: 'Тихий лес', desc: 'Ветер в кронах задерживает шаг. Здесь слышно, как дышит кора.' },
  Y: { id: 'pines', char: 'Y', name: 'Сосновый бор', desc: 'Стойкие стволы и запах смолы. Северный тракт прорезывает бор насквозь.' },
  ',': { id: 'swamp', char: ',', name: 'Болото', desc: 'Кочки, туман и чьи-то глаза под водой. Проходи только тропами.' },
  n: { id: 'hills', char: 'n', name: 'Холмы', desc: 'Пологие склоны, откуда виден весь край — и куда не каждая тропа ведёт.' },
  A: { id: 'mountains', char: 'A', name: 'Горы', desc: 'Отвесные скалы и ветер. Живые тропы только в проходах.' },
  X: { id: 'darkwood', char: 'X', name: 'Тёмный лес', desc: 'Свет сюда приходит с трудом. Говорят, под корнями — ходы.' },
  '#': { id: 'capital', char: '#', name: 'Столица', desc: 'Стены, башни и стража. Город не спит и не прощает.' },
  '%': { id: 'ruins', char: '%', name: 'Руины', desc: 'Пепел, разбитая кладка и эхо чужих имён.' },
  '*': { id: 'snow', char: '*', name: 'Снежная пустошь', desc: 'Белое молчание до горизонта. Следы здесь не хранятся.' },
  '~': { id: 'coast', char: '~', name: 'Побережье', desc: 'Скалы, волны и соль на губах.' },
};

/**
 * Рёбра-проходы: переход между биомами разрешён только по этим рёбрам
 * (или внутри одного биома). Формат 'x1,y1|x2,y2'.
 */
export const PASS_EDGES: string[] = [
  '4,0|4,1', // Ветреный перевал: снег ↔ бор
  '1,2|1,3', // Еловая тропа: бор ↔ лес
  '1,5|2,5', // Опушка: лес ↔ поляна
  '0,4|1,4', // Скальная тропа: лес ↔ берег
  '2,6|3,6', // Козья тропа: болото ↔ поляна
  '3,7|4,7', // Брод: болото ↔ поляна
  '4,4|5,4', // Подъём на холмы: поляна ↔ холмы
  '4,7|5,7', // Овраг: поляна ↔ холмы
  '6,2|7,2', // Горный проход: холмы ↔ горы
  '7,2|8,2', // Развалы тракта: горы ↔ руины
  '5,5|6,5', // Врата тёмного леса: холмы ↔ тёмный лес
  '7,5|8,5', // Капитолийские ворота: тёмный лес ↔ столица
];

const PASS_NAMES: Record<string, string> = {
  '4,0|4,1': 'Ветреный перевал',
  '1,2|1,3': 'Еловая тропа',
  '1,5|2,5': 'Опушка',
  '0,4|1,4': 'Скальная тропа',
  '2,6|3,6': 'Козья тропа',
  '3,7|4,7': 'Брод',
  '4,4|5,4': 'Подъём на холмы',
  '4,7|5,7': 'Овраг',
  '6,2|7,2': 'Горный проход',
  '7,2|8,2': 'Развалы тракта',
  '5,5|6,5': 'Врата тёмного леса',
  '7,5|8,5': 'Капитолийские ворота',
};

/** Ориентиры: клетка → локация (старая система действий и «кто здесь»). */
export const LANDMARKS: Record<string, string> = {
  '4,5': 'prologue/village',
  '3,1': 'road/north',
  '2,4': 'forest/whisper',
  '9,4': 'eldoria/temple',
  '9,5': 'eldoria/square',
  '9,6': 'eldoria/forge',
  '8,6': 'arena',
  '9,1': 'ruins/ash',
  '7,7': 'dungeon/echo',
  '8,5': 'capital/gate',
};

export const LANDMARK_BY_LOCATION: Record<string, WorldPos> = Object.fromEntries(
  Object.entries(LANDMARKS).map(([cell, locId]) => {
    const [x, y] = cell.split(',').map(Number);
    return [locId, { x, y }];
  }),
);

/**
 * Якоря квестов: sceneId → клетка. Текущий шаг истории ждёт игрока
 * на своей клетке (`!` на карте) — сюжет разыгрывается по ходу исследования.
 */
export const SCENE_ANCHORS: Record<string, WorldPos> = {
  awakening: { x: 4, y: 5 },
  letter: { x: 4, y: 4 },
  voice: { x: 3, y: 5 },
  square: { x: 3, y: 4 },
  temple: { x: 3, y: 6 },
  gate: { x: 4, y: 3 },
  chapter1: { x: 3, y: 1 },
  chapter1_fork: { x: 4, y: 2 },
  chapter1_forest: { x: 1, y: 4 },
  chapter1_ruins: { x: 9, y: 1 },
  chapter1_capital: { x: 8, y: 4 },
  chapter2: { x: 7, y: 7 },
  chapter2_depths: { x: 6, y: 7 },
  chapter2_altar: { x: 6, y: 6 },
  chapter2_choice: { x: 8, y: 5 },
  chapter3: { x: 9, y: 3 },
  chapter3_camp: { x: 7, y: 8 },
  chapter3_boss: { x: 8, y: 6 },
  chapter3_final: { x: 9, y: 4 },
  chapter3_end: { x: 9, y: 5 },
  season2_open: { x: 2, y: 1 },
  season2_debt: { x: 4, y: 6 },
  season2_refuse: { x: 4, y: 9 },
  season2_hub: { x: 9, y: 5 },
  s2_road: { x: 4, y: 1 },
  s2_inn: { x: 3, y: 5 },
  s2_trail: { x: 1, y: 5 },
  s2_crossing: { x: 4, y: 7 },
  s2_mirror: { x: 8, y: 1 },
  s2_north: { x: 2, y: 0 },
  s2_village: { x: 4, y: 5 },
  s2_well: { x: 3, y: 6 },
  s2_tower: { x: 5, y: 3 },
  s2_debt_end: { x: 4, y: 5 },
};

export function cellKey(pos: WorldPos): string {
  return `${pos.x},${pos.y}`;
}

export function inBounds(pos: WorldPos): boolean {
  return (
    Number.isInteger(pos.x) &&
    Number.isInteger(pos.y) &&
    pos.x >= 0 &&
    pos.x < WORLD_SIZE &&
    pos.y >= 0 &&
    pos.y < WORLD_SIZE
  );
}

export function biomeCharAt(pos: WorldPos): string | null {
  if (!inBounds(pos)) return null;
  return LAYOUT[pos.y][pos.x] ?? null;
}

export function biomeAt(pos: WorldPos): Biome | null {
  const char = biomeCharAt(pos);
  return char ? (BIOMES[char] ?? null) : null;
}

function edgeKey(a: WorldPos, b: WorldPos): string {
  const ka = cellKey(a);
  const kb = cellKey(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

export function isPassEdge(a: WorldPos, b: WorldPos): boolean {
  return PASS_EDGES.includes(edgeKey(a, b));
}

const PASS_CELLS = new Set<string>();
for (const edge of PASS_EDGES) {
  const [a, b] = edge.split('|');
  PASS_CELLS.add(a);
  PASS_CELLS.add(b);
}

export function isPassCell(pos: WorldPos): boolean {
  return PASS_CELLS.has(cellKey(pos));
}

/** Название прохода для клетки (клетка может быть на стыке двух проходов). */
export function passNameAt(pos: WorldPos): string | null {
  const key = cellKey(pos);
  const names: string[] = [];
  for (const edge of PASS_EDGES) {
    const [a, b] = edge.split('|');
    if (a === key || b === key) names.push(PASS_NAMES[edge] ?? 'проход');
  }
  return names.length > 0 ? names.join(' / ') : null;
}

/** Можно ли шагнуть из `from` в `to`: тот же биом либо ребро-проход. */
export function canMove(from: WorldPos, to: WorldPos): boolean {
  if (!inBounds(to)) return false;
  const bf = biomeCharAt(from);
  const bt = biomeCharAt(to);
  if (bf === null || bt === null) return false;
  if (bf === bt) return true;
  return isPassEdge(from, to);
}

export const DIRECTIONS: Record<string, WorldPos> = {
  n: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
  e: { x: 1, y: 0 },
};

export const MAP_LEGEND = [
  '@ ты · ! квест · + проход',
  '. поляна  T лес  Y бор  , болото  n холмы',
  'A горы  X тёмный лес  # столица  % руины',
  '* снег  ~ берег',
].join('\n');

const DIRECTION_LABELS: Record<string, string> = {
  n: 'к северу',
  s: 'к югу',
  w: 'к западу',
  e: 'к востоку',
  ne: 'к северо-востоку',
  nw: 'к северо-западу',
  se: 'к юго-востоку',
  sw: 'к юго-западу',
};

function pluralKletka(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'клетка';
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return 'клетки';
  return 'клеток';
}

/** «1 клетка к северу», «5 клеток к юго-востоку» — для подсказок квеста. */
export function questDirection(from: WorldPos, to: WorldPos): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.abs(dx) + Math.abs(dy);
  if (dist === 0) return 'здесь же';
  const key = `${dy < 0 ? 'n' : dy > 0 ? 's' : ''}${dx > 0 ? 'e' : dx < 0 ? 'w' : ''}`;
  return `${dist} ${pluralKletka(dist)} ${DIRECTION_LABELS[key] ?? ''}`.trim();
}

/** Текст карты 10×10: @ — игрок, ! — якорь текущего квеста, + — проходы. */
export function mapText(player: WorldPos, quest: WorldPos | null): string {
  const questKey = quest ? cellKey(quest) : null;
  const playerKey = cellKey(player);
  const rows: string[] = [];
  for (let y = 0; y < WORLD_SIZE; y += 1) {
    let row = '';
    for (let x = 0; x < WORLD_SIZE; x += 1) {
      const key = `${x},${y}`;
      if (key === playerKey) row += '@';
      else if (key === questKey) row += '!';
      else if (PASS_CELLS.has(key)) row += '+';
      else row += LAYOUT[y][x];
    }
    rows.push(row);
  }
  return rows.join('\n');
}
