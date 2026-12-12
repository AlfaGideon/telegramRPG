/**
 * Биомный мир: каждый биом — отдельная сетка 10×10, игрок ходит по клеткам
 * (внутри биома) и переходит между биомами через проходы «+» на ребрах.
 *
 * Топология биомов задана соседями по сторонам света (мета-карта4×3):
 *
 *   снег    горы    руины   столица
 *   бор     холмы   тёмный  лес
 *   берег   болото  поляна  море*
 *
 * Сюжет встроен в перемещение: у текущего шага истории есть якорь-клетка
 * (`!` на карте текущего биома) — дошёл, сцена разыгрывается на месте.
 */

export interface BiomePos {
  biome: string;
  x: number;
  y: number;
}

export type Dir = 'n' | 's' | 'w' | 'e';

export const WORLD_SIZE = 10;
export const WORLD_START: BiomePos = { biome: 'meadow', x: 5, y: 5 };

export interface BiomeDef {
  id: string;
  char: string;
  name: string;
  desc: string;
  /** Сосед по стороне света; 'sea' — море (непроходимо); undefined — край мира. */
  neighbors: Partial<Record<Dir, string>>;
}

export const BIOMES: Record<string, BiomeDef> = {
  snow: {
    id: 'snow', char: '*', name: 'Снежная пустошь',
    desc: 'Белое молчание до горизонта. Следы здесь не хранятся.',
    neighbors: { s: 'pines', e: 'mountains' },
  },
  mountains: {
    id: 'mountains', char: 'A', name: 'Горы',
    desc: 'Отвесные скалы и ветер. Живые тропы только в проходах.',
    neighbors: { w: 'snow', s: 'hills', e: 'ruins' },
  },
  ruins: {
    id: 'ruins', char: '%', name: 'Руины',
    desc: 'Пепел, разбитая кладка и эхо чужих имён.',
    neighbors: { w: 'mountains', s: 'darkwood', e: 'capital' },
  },
  capital: {
    id: 'capital', char: '#', name: 'Столица',
    desc: 'Стены, башни и стража. Город не спит и не прощает.',
    neighbors: { w: 'ruins', s: 'forest' },
  },
  pines: {
    id: 'pines', char: 'Y', name: 'Сосновый бор',
    desc: 'Стойкие стволы и запах смолы. Северный тракт прорезывает бор насквозь.',
    neighbors: { n: 'snow', e: 'hills', s: 'coast' },
  },
  hills: {
    id: 'hills', char: 'n', name: 'Холмы',
    desc: 'Пологие склоны, откуда виден весь край — и куда не каждая тропа ведёт.',
    neighbors: { n: 'mountains', w: 'pines', e: 'darkwood', s: 'swamp' },
  },
  darkwood: {
    id: 'darkwood', char: 'X', name: 'Тёмный лес',
    desc: 'Свет сюда приходит с трудом. Говорят, под корнями — ходы.',
    neighbors: { n: 'ruins', w: 'hills', e: 'forest', s: 'meadow' },
  },
  forest: {
    id: 'forest', char: 'T', name: 'Тихий лес',
    desc: 'Ветер в кронах задерживает шаг. Здесь слышно, как дышит кора.',
    neighbors: { n: 'capital', w: 'darkwood', s: 'sea' },
  },
  coast: {
    id: 'coast', char: '~', name: 'Побережье',
    desc: 'Скалы, волны и соль на губах.',
    neighbors: { n: 'pines', e: 'swamp', w: 'sea', s: 'sea' },
  },
  swamp: {
    id: 'swamp', char: ',', name: 'Болото',
    desc: 'Кочки, туман и чьи-то глаза под водой. Проходи только тропами.',
    neighbors: { n: 'hills', w: 'coast', e: 'meadow' },
  },
  meadow: {
    id: 'meadow', char: '.', name: 'Поляна',
    desc: 'Травы по пояс, фиалки и дым костров. Деревня стоит здесь с незапамятных времён.',
    neighbors: { n: 'darkwood', w: 'swamp', e: 'sea' },
  },
};

/* ------------------------------------------------------------------ */
/* Проходы между биомами: по одной тропе на ребро, в обе стороны.      */
/* ------------------------------------------------------------------ */

interface PassSeed {
  biome: string;
  dir: Dir;
  at: number;
  to: string;
  name: string;
}

const PASS_SEEDS: PassSeed[] = [
  { biome: 'snow', dir: 's', at: 2, to: 'pines', name: 'Ветреный перевал' },
  { biome: 'snow', dir: 'e', at: 4, to: 'mountains', name: 'Ледяной проход' },
  { biome: 'mountains', dir: 'e', at: 6, to: 'ruins', name: 'Тропа к руинам' },
  { biome: 'mountains', dir: 's', at: 5, to: 'hills', name: 'Горный проход' },
  { biome: 'ruins', dir: 'e', at: 5, to: 'capital', name: 'Старый тракт' },
  { biome: 'ruins', dir: 's', at: 2, to: 'darkwood', name: 'Пепельная тропа' },
  { biome: 'capital', dir: 's', at: 5, to: 'forest', name: 'Капитолийские ворота' },
  { biome: 'pines', dir: 'e', at: 7, to: 'hills', name: 'Еловая тропа' },
  { biome: 'pines', dir: 's', at: 8, to: 'coast', name: 'Скальная тропа' },
  { biome: 'hills', dir: 'e', at: 3, to: 'darkwood', name: 'Врата тёмного леса' },
  { biome: 'hills', dir: 's', at: 6, to: 'swamp', name: 'Брод' },
  { biome: 'darkwood', dir: 'e', at: 6, to: 'forest', name: 'Корневой ход' },
  { biome: 'darkwood', dir: 's', at: 5, to: 'meadow', name: 'Опушка' },
  { biome: 'swamp', dir: 'e', at: 4, to: 'meadow', name: 'Козья тропа' },
  { biome: 'coast', dir: 'e', at: 4, to: 'swamp', name: 'Тропа по кочкам' },
];

const OPPOSITE: Record<Dir, Dir> = { n: 's', s: 'n', w: 'e', e: 'w' };

interface PassRule {
  biome: string;
  dir: Dir;
  at: number;
  to: string;
  name: string;
}

const PASS_RULES: PassRule[] = [];
for (const seed of PASS_SEEDS) {
  PASS_RULES.push(seed);
  PASS_RULES.push({
    biome: seed.to,
    dir: OPPOSITE[seed.dir],
    at: seed.at,
    to: seed.biome,
    name: seed.name,
  });
}

function findPassRule(biome: string, dir: Dir, at: number): PassRule | null {
  return PASS_RULES.find((r) => r.biome === biome && r.dir === dir && r.at === at) ?? null;
}

/** Клетки-проходы биома: cellKey → название прохода (для «+» на карте). */
export function passCellsForBiome(biome: string): Map<string, string> {
  const cells = new Map<string, string>();
  for (const rule of PASS_RULES) {
    if (rule.biome !== biome) continue;
    const pos =
      rule.dir === 'n' ? { x: rule.at, y: 0 } :
      rule.dir === 's' ? { x: rule.at, y: WORLD_SIZE - 1 } :
      rule.dir === 'w' ? { x: 0, y: rule.at } :
      { x: WORLD_SIZE - 1, y: rule.at };
    cells.set(cellKey(pos), rule.name);
  }
  return cells;
}

/* ------------------------------------------------------------------ */
/* Ориентиры (локации) и якоря квестов — в координатах биомов          */
/* ------------------------------------------------------------------ */

/** posKey → locationId. */
export const LANDMARKS: Record<string, string> = {
  'meadow:5,5': 'prologue/village',
  'pines:3,3': 'road/north',
  'forest:4,4': 'forest/whisper',
  'capital:7,3': 'eldoria/temple',
  'capital:5,5': 'eldoria/square',
  'capital:3,5': 'eldoria/forge',
  'capital:4,7': 'arena',
  'capital:5,9': 'capital/gate',
  'ruins:4,5': 'ruins/ash',
  'darkwood:5,5': 'dungeon/echo',
};

export const LANDMARK_BY_LOCATION: Record<string, BiomePos> = Object.fromEntries(
  Object.entries(LANDMARKS).map(([key, locId]) => {
    const [biome, cell] = key.split(':');
    const [x, y] = cell.split(',').map(Number);
    return [locId, { biome, x, y }];
  }),
);

/** Якоря квестов: sceneId → клетка в биоме (клетка «!» на карте). */
export const SCENE_ANCHORS: Record<string, BiomePos> = {
  awakening: { biome: 'meadow', x: 5, y: 5 },
  letter: { biome: 'meadow', x: 5, y: 4 },
  voice: { biome: 'meadow', x: 4, y: 5 },
  square: { biome: 'meadow', x: 4, y: 4 },
  temple: { biome: 'meadow', x: 6, y: 5 },
  gate: { biome: 'meadow', x: 5, y: 6 },
  chapter1: { biome: 'pines', x: 3, y: 3 },
  chapter1_fork: { biome: 'forest', x: 5, y: 5 },
  chapter1_forest: { biome: 'forest', x: 4, y: 4 },
  chapter1_ruins: { biome: 'ruins', x: 4, y: 5 },
  chapter1_capital: { biome: 'capital', x: 5, y: 6 },
  chapter2: { biome: 'darkwood', x: 5, y: 5 },
  chapter2_depths: { biome: 'darkwood', x: 4, y: 6 },
  chapter2_altar: { biome: 'darkwood', x: 6, y: 4 },
  chapter2_choice: { biome: 'capital', x: 5, y: 8 },
  chapter3: { biome: 'capital', x: 6, y: 5 },
  chapter3_camp: { biome: 'hills', x: 4, y: 7 },
  chapter3_boss: { biome: 'capital', x: 4, y: 7 },
  chapter3_final: { biome: 'capital', x: 7, y: 3 },
  chapter3_end: { biome: 'capital', x: 5, y: 5 },
  season2_open: { biome: 'pines', x: 2, y: 2 },
  season2_debt: { biome: 'meadow', x: 4, y: 6 },
  season2_refuse: { biome: 'meadow', x: 5, y: 7 },
  season2_hub: { biome: 'capital', x: 5, y: 5 },
  s2_road: { biome: 'pines', x: 4, y: 2 },
  s2_inn: { biome: 'meadow', x: 6, y: 4 },
  s2_trail: { biome: 'forest', x: 1, y: 5 },
  s2_crossing: { biome: 'swamp', x: 5, y: 5 },
  s2_mirror: { biome: 'ruins', x: 6, y: 4 },
  s2_north: { biome: 'snow', x: 5, y: 5 },
  s2_village: { biome: 'meadow', x: 5, y: 5 },
  s2_well: { biome: 'meadow', x: 6, y: 6 },
  s2_tower: { biome: 'hills', x: 7, y: 3 },
  s2_debt_end: { biome: 'meadow', x: 5, y: 5 },
};

/* ------------------------------------------------------------------ */
/* Геометрия и движение                                                */
/* ------------------------------------------------------------------ */

export function cellKey(pos: { x: number; y: number }): string {
  return `${pos.x},${pos.y}`;
}

export function posKey(pos: BiomePos): string {
  return `${pos.biome}:${cellKey(pos)}`;
}

export function inBounds(pos: { x: number; y: number }): boolean {
  return (
    Number.isInteger(pos.x) &&
    Number.isInteger(pos.y) &&
    pos.x >= 0 &&
    pos.x < WORLD_SIZE &&
    pos.y >= 0 &&
    pos.y < WORLD_SIZE
  );
}

export function isValidPos(pos: BiomePos): boolean {
  return Boolean(BIOMES[pos.biome]) && inBounds(pos);
}

export function biomeAt(pos: BiomePos): BiomeDef | null {
  return BIOMES[pos.biome] ?? null;
}

export function biomeName(id: string): string {
  return BIOMES[id]?.name ?? id;
}

export const DIRECTIONS: Record<Dir, { x: number; y: number }> = {
  n: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
  e: { x: 1, y: 0 },
};

export type StepResult =
  | { ok: true; to: BiomePos; crossing: boolean; pass?: string }
  | { ok: false; reason: 'world_edge' | 'sea' | 'pass_required' };

/**
 * Шаг из `from` в сторону `dir`: внутри биома — по клетке, за ребро —
 * только через проход «+» (в соседний биом, на зеркальную клетку ребра).
 */
export function step(from: BiomePos, dir: Dir): StepResult {
  const delta = DIRECTIONS[dir];
  const to = { biome: from.biome, x: from.x + delta.x, y: from.y + delta.y };
  if (inBounds(to)) return { ok: true, to, crossing: false };

  const def = BIOMES[from.biome];
  if (!def) return { ok: false, reason: 'world_edge' };
  const neighbor = def.neighbors[dir];
  if (!neighbor) return { ok: false, reason: 'world_edge' };
  if (neighbor === 'sea') return { ok: false, reason: 'sea' };

  const edgeIndex = dir === 'n' || dir === 's' ? from.x : from.y;
  const rule = findPassRule(from.biome, dir, edgeIndex);
  if (!rule) return { ok: false, reason: 'pass_required' };

  const arrive: BiomePos = {
    biome: neighbor,
    x: dir === 'w' ? WORLD_SIZE - 1 : dir === 'e' ? 0 : from.x,
    y: dir === 'n' ? WORLD_SIZE - 1 : dir === 's' ? 0 : from.y,
  };
  return { ok: true, to: arrive, crossing: true, pass: rule.name };
}

/* ------------------------------------------------------------------ */
/* Карта и подсказки квеста                                            */
/* ------------------------------------------------------------------ */

export const MAP_LEGEND = [
  '@ ты · ! квест · + проход · $ ориентир',
  '. поляна  T лес  Y бор  , болото  n холмы',
  'A горы  X тёмный лес  # столица  % руины',
  '* снег  ~ берег',
].join('\n');

const LANDMARK_CELLS: Record<string, Set<string>> = (() => {
  const map: Record<string, Set<string>> = {};
  for (const key of Object.keys(LANDMARKS)) {
    const [biome, cell] = key.split(':');
    (map[biome] ??= new Set()).add(cell);
  }
  return map;
})();

/** Текст карты текущего биома10×10: @ — игрок, ! — квест, + — проходы, $ — ориентир. */
export function mapText(pos: BiomePos, quest: BiomePos | null): string {
  const def = BIOMES[pos.biome];
  const base = def ? def.char : '?';
  const passes = passCellsForBiome(pos.biome);
  const landmarks = LANDMARK_CELLS[pos.biome] ?? new Set<string>();
  const questHere =
    quest && quest.biome === pos.biome ? cellKey(quest) : null;
  const rows: string[] = [];
  for (let y = 0; y < WORLD_SIZE; y += 1) {
    let row = '';
    for (let x = 0; x < WORLD_SIZE; x += 1) {
      const key = `${x},${y}`;
      if (key === cellKey(pos)) row += '@';
      else if (key === questHere) row += '!';
      else if (passes.has(key)) row += '+';
      else if (landmarks.has(key)) row += '$';
      else row += base;
    }
    rows.push(row);
  }
  return rows.join('\n');
}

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

/** «1 клетка к северу» — расстояние внутри одного биома. */
export function questDirection(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.abs(dx) + Math.abs(dy);
  if (dist === 0) return 'здесь же';
  const key = `${dy < 0 ? 'n' : dy > 0 ? 's' : ''}${dx > 0 ? 'e' : dx < 0 ? 'w' : ''}`;
  return `${dist} ${pluralKletka(dist)} ${DIRECTION_LABELS[key] ?? ''}`.trim();
}

/** Подсказка по квесту: внутри биома — направление, иначе — целевой биом и проход. */
export function questHint(from: BiomePos, to: BiomePos): string {
  if (from.biome !== to.biome) {
    return `в биоме «${biomeName(to.biome)}» — иди к проходу (+) на ребре карты`;
  }
  const dir = questDirection(from, to);
  return dir === 'здесь же' ? 'здесь же' : `${dir} — иди к клетке !`;
}
