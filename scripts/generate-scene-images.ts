import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

type RGB = [number, number, number];

interface Palette {
  top: RGB;
  bottom: RGB;
  glow: RGB;
  hill: RGB;
  moon: RGB;
}

const WIDTH = 1280;
const HEIGHT = 720;

const PALETTES: Record<string, Palette> = {
  awakening: {
    top: [10, 12, 26],
    bottom: [58, 44, 44],
    glow: [214, 152, 74],
    hill: [22, 20, 30],
    moon: [236, 208, 150],
  },
  letter: {
    top: [26, 12, 20],
    bottom: [92, 36, 34],
    glow: [226, 160, 94],
    hill: [30, 16, 22],
    moon: [240, 196, 132],
  },
  voice: {
    top: [8, 16, 20],
    bottom: [24, 58, 58],
    glow: [104, 196, 180],
    hill: [10, 24, 28],
    moon: [180, 230, 214],
  },
  square: {
    top: [16, 20, 32],
    bottom: [62, 64, 72],
    glow: [180, 150, 110],
    hill: [20, 22, 32],
    moon: [218, 214, 196],
  },
  temple: {
    top: [18, 10, 30],
    bottom: [56, 36, 68],
    glow: [214, 172, 96],
    hill: [22, 14, 34],
    moon: [240, 214, 150],
  },
  gate: {
    top: [14, 10, 12],
    bottom: [72, 22, 24],
    glow: [196, 74, 56],
    hill: [18, 12, 14],
    moon: [220, 120, 96],
  },
  chapter1: {
    top: [18, 28, 48],
    bottom: [120, 92, 62],
    glow: [244, 206, 132],
    hill: [26, 32, 42],
    moon: [248, 228, 176],
  },
  chapter1_fork: {
    top: [22, 18, 34],
    bottom: [86, 62, 52],
    glow: [232, 168, 96],
    hill: [28, 24, 34],
    moon: [240, 198, 140],
  },
  chapter1_forest: {
    top: [8, 22, 20],
    bottom: [26, 62, 44],
    glow: [110, 200, 148],
    hill: [10, 28, 24],
    moon: [180, 236, 198],
  },
  chapter1_ruins: {
    top: [16, 16, 18],
    bottom: [70, 58, 50],
    glow: [190, 132, 84],
    hill: [22, 20, 22],
    moon: [210, 190, 160],
  },
  chapter1_capital: {
    top: [16, 22, 40],
    bottom: [120, 96, 56],
    glow: [250, 214, 132],
    hill: [24, 28, 40],
    moon: [255, 236, 184],
  },
  chapter2: {
    top: [8, 14, 22],
    bottom: [28, 44, 58],
    glow: [86, 190, 220],
    hill: [12, 20, 28],
    moon: [140, 220, 236],
  },
  chapter2_depths: {
    top: [6, 18, 24],
    bottom: [24, 62, 70],
    glow: [80, 210, 200],
    hill: [8, 24, 30],
    moon: [120, 232, 220],
  },
  chapter2_altar: {
    top: [10, 8, 20],
    bottom: [52, 34, 68],
    glow: [190, 96, 220],
    hill: [16, 12, 26],
    moon: [226, 160, 244],
  },
  chapter2_choice: {
    top: [18, 10, 14],
    bottom: [92, 38, 30],
    glow: [240, 112, 72],
    hill: [26, 14, 18],
    moon: [255, 176, 120],
  },
  chapter3: {
    top: [12, 16, 34],
    bottom: [104, 58, 44],
    glow: [255, 158, 92],
    hill: [20, 22, 34],
    moon: [255, 210, 150],
  },
  chapter3_camp: {
    top: [14, 20, 30],
    bottom: [88, 82, 58],
    glow: [255, 196, 110],
    hill: [22, 28, 34],
    moon: [255, 224, 164],
  },
  chapter3_boss: {
    top: [14, 10, 22],
    bottom: [72, 40, 64],
    glow: [214, 108, 188],
    hill: [20, 14, 26],
    moon: [244, 178, 226],
  },
  chapter3_final: {
    top: [24, 30, 52],
    bottom: [196, 144, 88],
    glow: [255, 232, 168],
    hill: [32, 38, 50],
    moon: [255, 244, 200],
  },
  chapter3_end: {
    top: [30, 38, 56],
    bottom: [142, 132, 106],
    glow: [250, 226, 166],
    hill: [38, 44, 54],
    moon: [255, 240, 204],
  },
};

type Motif =
  | 'shrine'
  | 'letter'
  | 'voice'
  | 'square'
  | 'temple'
  | 'gate'
  | 'road'
  | 'fork'
  | 'forest'
  | 'ruins'
  | 'capital'
  | 'stairs'
  | 'depths'
  | 'altar'
  | 'rift'
  | 'siege'
  | 'camp'
  | 'boss'
  | 'dawn'
  | 'after';

const MOTIFS: Record<string, Motif> = {
  awakening: 'shrine',
  letter: 'letter',
  voice: 'voice',
  square: 'square',
  temple: 'temple',
  gate: 'gate',
  chapter1: 'road',
  chapter1_fork: 'fork',
  chapter1_forest: 'forest',
  chapter1_ruins: 'ruins',
  chapter1_capital: 'capital',
  chapter2: 'stairs',
  chapter2_depths: 'depths',
  chapter2_altar: 'altar',
  chapter2_choice: 'rift',
  chapter3: 'siege',
  chapter3_camp: 'camp',
  chapter3_boss: 'boss',
  chapter3_final: 'dawn',
  chapter3_end: 'after',
};

const INTERIORS = new Set([
  'awakening',
  'letter',
  'voice',
  'temple',
  'chapter2',
  'chapter2_depths',
  'chapter2_altar',
]);

/* ------------------------------------------------------------------ */
/* Пиксельный холст                                                    */
/* ------------------------------------------------------------------ */

const pixels = Buffer.alloc(WIDTH * HEIGHT * 3);

function clamp(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function shade(color: RGB, factor: number): RGB {
  return [color[0] * factor, color[1] * factor, color[2] * factor];
}

function pseudoRandom(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function blend(x: number, y: number, color: RGB, alpha = 1): void {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= WIDTH || py >= HEIGHT) return;
  const offset = (py * WIDTH + px) * 3;
  const a = Math.max(0, Math.min(1, alpha));
  pixels[offset] = clamp(pixels[offset] * (1 - a) + color[0] * a);
  pixels[offset + 1] = clamp(pixels[offset + 1] * (1 - a) + color[1] * a);
  pixels[offset + 2] = clamp(pixels[offset + 2] * (1 - a) + color[2] * a);
}

function glow(cx: number, cy: number, radius: number, color: RGB, strength: number): void {
  const r2 = radius * radius;
  for (let y = Math.max(0, cy - radius); y < Math.min(HEIGHT, cy + radius); y += 1) {
    for (let x = Math.max(0, cx - radius); x < Math.min(WIDTH, cx + radius); x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > radius) continue;
      const falloff = 1 - distance / radius;
      blend(x, y, color, falloff * falloff * strength);
    }
  }
}

function rectFill(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: RGB,
  alpha = 1,
): void {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(HEIGHT, y1); y += 1) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(WIDTH, x1); x += 1) {
      blend(x, y, color, alpha);
    }
  }
}

function ellipseFill(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: RGB,
  alpha = 1,
): void {
  for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(HEIGHT, cy + ry); y += 1) {
    for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(WIDTH, cx + rx); x += 1) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) blend(x, y, color, alpha);
    }
  }
}

function circleFill(cx: number, cy: number, radius: number, color: RGB, alpha = 1): void {
  ellipseFill(cx, cy, radius, radius, color, alpha);
}

function triangleFill(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  color: RGB,
  alpha = 1,
): void {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const maxX = Math.min(WIDTH, Math.ceil(Math.max(ax, bx, cx)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const maxY = Math.min(HEIGHT, Math.ceil(Math.max(ay, by, cy)));
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 0.001) return;
  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      const w0 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
      const w1 = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) / area;
      const w2 = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) / area;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) blend(x, y, color, alpha);
    }
  }
}

function line(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  color: RGB,
  alpha = 1,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    circleFill(x, y, width / 2, color, alpha);
  }
}

function arc(
  cx: number,
  cy: number,
  radius: number,
  from: number,
  to: number,
  width: number,
  color: RGB,
  alpha = 1,
): void {
  const steps = Math.max(12, Math.ceil(radius * Math.abs(to - from)));
  for (let i = 0; i <= steps; i += 1) {
    const angle = from + ((to - from) * i) / steps;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    circleFill(x, y, width / 2, color, alpha);
  }
}

/* ------------------------------------------------------------------ */
/* Небо и общий фон                                                    */
/* ------------------------------------------------------------------ */

function renderSky(palette: Palette, seed: number, interior: boolean): void {
  const moonX = WIDTH * (0.28 + pseudoRandom(seed) * 0.44);
  const moonY = HEIGHT * (0.18 + pseudoRandom(seed + 7) * 0.12);
  const moonRadius = 70 + pseudoRandom(seed + 3) * 30;

  for (let y = 0; y < HEIGHT; y += 1) {
    const vertical = y / HEIGHT;
    const horizon = 0.62 + Math.sin(y / 210 + seed) * 0.02;
    const t = Math.min(1, vertical / horizon);
    const base = mix(palette.top, palette.bottom, t * t);
    for (let x = 0; x < WIDTH; x += 1) {
      let color = base;
      const glowStrength =
        Math.max(0, 1 - Math.abs(vertical - horizon) / 0.18) * 0.3;
      color = mix(color, palette.glow, glowStrength);
      if (vertical < 0.45 && !interior && pseudoRandom(x * 0.37 + y * 1.91 + seed) > 0.9985) {
        color = mix(color, [255, 250, 235], 0.85);
      }
      const offset = (y * WIDTH + x) * 3;
      pixels[offset] = clamp(color[0]);
      pixels[offset + 1] = clamp(color[1]);
      pixels[offset + 2] = clamp(color[2]);
    }
  }

  if (!interior) {
    glow(moonX, moonY, moonRadius * 2.4, palette.glow, 0.24);
    circleFill(moonX, moonY, moonRadius, palette.moon, 0.92);
    circleFill(
      moonX - moonRadius * 0.25,
      moonY - moonRadius * 0.2,
      moonRadius * 0.15,
      mix(palette.moon, palette.glow, 0.3),
      0.35,
    );
  } else {
    // Сводчатый потолок для интерьеров.
    const ceiling = shade(palette.hill, 0.7);
    for (let x = 0; x < WIDTH; x += 1) {
      const arch =
        90 + Math.sin((x / WIDTH) * Math.PI) * 130 + Math.sin(x / 90) * 8;
      rectFill(x, 0, x + 1, arch, ceiling, 0.45);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Мотивы сцен                                                         */
/* ------------------------------------------------------------------ */

function motifShrine(p: Palette): void {
  const stone = shade(p.hill, 0.75);
  const dark = shade(p.hill, 0.45);
  glow(640, 570, 240, p.glow, 0.34);
  rectFill(220, 250, 300, 700, stone, 0.95);
  rectFill(980, 250, 1060, 700, stone, 0.95);
  rectFill(220, 230, 1060, 300, stone, 0.9);
  rectFill(260, 300, 1020, 330, dark, 0.5);
  rectFill(450, 530, 830, 545, stone, 0.9);
  rectFill(490, 545, 790, 640, dark, 0.9);
  for (let i = 0; i < 10; i += 1) {
    const angle = (i / 10) * Math.PI * 2;
    const radius = 160 + (i % 3) * 45;
    const x = 640 + Math.cos(angle) * radius;
    const y = 430 + Math.sin(angle) * radius * 0.55;
    glow(x, y, 16, p.glow, 0.5);
    circleFill(x, y, 3, [255, 246, 210], 0.85);
  }
  for (let i = 0; i < 30; i += 1) {
    const x = pseudoRandom(i * 3.1) * WIDTH;
    const y = 250 + pseudoRandom(i * 7.7) * 380;
    circleFill(x, y, 1.4, [250, 232, 190], 0.5);
  }
  // Разбитая плитка на полу.
  for (let i = 0; i < 9; i += 1) {
    const x = 320 + i * 75;
    line(x, 660, x + 42, 700, 2, dark, 0.35);
  }
}

function motifLetter(p: Palette): void {
  glow(640, 360, 320, p.glow, 0.28);
  const paper = mix(p.moon, [255, 250, 236], 0.45);
  const shadow = shade(p.hill, 0.6);
  // Тень и лист.
  rectFill(360, 220, 920, 260, shadow, 0.5);
  rectFill(390, 200, 890, 540, paper, 0.92);
  line(390, 200, 640, 380, 3, shade(paper, 0.72), 0.8);
  line(890, 200, 640, 380, 3, shade(paper, 0.72), 0.8);
  line(390, 540, 640, 400, 2, shade(paper, 0.75), 0.7);
  line(890, 540, 640, 400, 2, shade(paper, 0.75), 0.7);
  // Восковая печать.
  glow(640, 440, 90, p.glow, 0.45);
  circleFill(640, 440, 42, [142, 34, 38], 0.95);
  circleFill(640, 440, 28, [176, 52, 52], 0.9);
  line(628, 440, 652, 440, 4, [90, 16, 20], 0.8);
  line(640, 428, 640, 452, 4, [90, 16, 20], 0.8);
  // Пыль.
  for (let i = 0; i < 36; i += 1) {
    const x = pseudoRandom(i * 5.3) * WIDTH;
    const y = 120 + pseudoRandom(i * 9.1) * 520;
    circleFill(x, y, 1.6, [255, 236, 194], 0.4);
  }
}

function motifVoice(p: Palette): void {
  const robe = shade(p.hill, 0.35);
  glow(640, 330, 260, p.glow, 0.3);
  // Звуковые волны.
  for (let i = 1; i <= 4; i += 1) {
    arc(640, 330, 110 + i * 55, -Math.PI * 0.85, Math.PI * 0.85, 2, p.glow, 0.35 / i);
  }
  // Фигура в капюшоне.
  ellipseFill(640, 310, 74, 92, robe, 0.96);
  triangleFill(520, 720, 760, 720, 690, 380, robe, 0.96);
  triangleFill(520, 720, 760, 720, 590, 380, robe, 0.96);
  ellipseFill(640, 330, 48, 58, shade(p.glow, 0.5), 0.22);
  // Глаза.
  ellipseFill(616, 318, 9, 4, [240, 236, 214], 0.85);
  ellipseFill(664, 318, 9, 4, [240, 236, 214], 0.85);
  // Нижний туман.
  for (let i = 0; i < 6; i += 1) {
    ellipseFill(200 + i * 220, 650 + (i % 2) * 20, 260, 50, p.glow, 0.05);
  }
}

function motifSquare(p: Palette): void {
  const stone = shade(p.hill, 0.8);
  const dark = shade(p.hill, 0.5);
  glow(640, 620, 260, p.glow, 0.2);
  // Дома.
  for (let i = 0; i < 9; i += 1) {
    const x = i * 150 - 20;
    const height = 120 + pseudoRandom(i * 4.7) * 130;
    rectFill(x, 700 - height, x + 170, 720, stone, 0.9);
    triangleFill(x - 8, 700 - height, x + 85, 700 - height - 55, x + 178, 700 - height, dark, 0.9);
    for (let w = 0; w < 3; w += 1) {
      const wx = x + 30 + w * 45;
      const wy = 700 - height + 35 + (w % 2) * 34;
      if (pseudoRandom(i * 3 + w) > 0.35) {
        rectFill(wx, wy, wx + 12, wy + 16, p.glow, 0.55);
      }
    }
  }
  // Фонтан.
  ellipseFill(640, 640, 170, 34, dark, 0.95);
  ellipseFill(640, 632, 150, 24, p.glow, 0.12);
  rectFill(628, 520, 652, 640, stone, 0.95);
  ellipseFill(640, 520, 38, 14, stone, 0.95);
  ellipseFill(640, 512, 20, 8, p.glow, 0.35);
  line(640, 512, 640, 560, 3, p.glow, 0.4);
  // Фонари.
  glow(80, 470, 90, p.glow, 0.35);
  glow(1200, 470, 90, p.glow, 0.35);
  circleFill(80, 470, 6, [255, 230, 170], 0.9);
  circleFill(1200, 470, 6, [255, 230, 170], 0.9);
}

function motifTemple(p: Palette): void {
  const stone = shade(p.hill, 0.85);
  const dark = shade(p.hill, 0.45);
  glow(640, 520, 260, p.glow, 0.25);
  rectFill(260, 430, 1020, 720, stone, 0.96);
  triangleFill(240, 440, 640, 220, 1040, 440, stone, 0.96);
  triangleFill(280, 430, 640, 250, 1000, 430, dark, 0.35);
  for (let i = 0; i < 6; i += 1) {
    const x = 300 + i * 135;
    rectFill(x, 440, x + 46, 700, shade(stone, 0.86), 0.98);
    rectFill(x + 10, 460, x + 15, 690, p.glow, 0.12);
  }
  // Дверь.
  ellipseFill(640, 560, 92, 120, dark, 0.98);
  rectFill(548, 560, 732, 720, dark, 0.98);
  rectFill(560, 570, 720, 720, [14, 10, 18], 0.9);
  // Свечи.
  for (let i = 0; i < 7; i += 1) {
    const x = 320 + i * 105;
    glow(x, 676, 34, p.glow, 0.4);
    circleFill(x, 674, 3.5, [255, 238, 186], 0.9);
  }
  // Трещины.
  line(880, 300, 920, 430, 2, dark, 0.6);
  line(920, 430, 890, 500, 2, dark, 0.5);
}

function motifGate(p: Palette): void {
  const stone = shade(p.hill, 0.7);
  const dark = shade(p.hill, 0.4);
  glow(640, 520, 300, p.glow, 0.35);
  // Стены и башни.
  rectFill(80, 220, 420, 720, stone, 0.97);
  rectFill(860, 220, 1200, 720, stone, 0.97);
  rectFill(420, 430, 860, 720, stone, 0.9);
  for (let i = 0; i < 5; i += 1) {
    rectFill(90 + i * 66, 190, 130 + i * 66, 240, stone, 0.95);
    rectFill(870 + i * 66, 190, 910 + i * 66, 240, stone, 0.95);
  }
  // Арка ворот.
  ellipseFill(640, 520, 150, 170, dark, 0.98);
  rectFill(490, 520, 790, 720, dark, 0.98);
  // Решётка.
  for (let i = 0; i < 7; i += 1) {
    rectFill(515 + i * 40, 500, 521 + i * 40, 720, shade(p.glow, 0.5), 0.4);
  }
  line(500, 600, 780, 600, 4, shade(p.glow, 0.5), 0.35);
  line(500, 670, 780, 670, 4, shade(p.glow, 0.5), 0.3);
  // Окна башен.
  for (let i = 0; i < 3; i += 1) {
    rectFill(190, 300 + i * 90, 214, 340 + i * 90, p.glow, 0.5);
    rectFill(1070, 300 + i * 90, 1094, 340 + i * 90, p.glow, 0.5);
  }
  // Вороны.
  for (let i = 0; i < 5; i += 1) {
    const x = 200 + pseudoRandom(i * 6.1) * 880;
    const y = 120 + pseudoRandom(i * 2.9) * 120;
    line(x - 9, y, x, y - 6, 2, dark, 0.8);
    line(x, y - 6, x + 9, y, 2, dark, 0.8);
  }
}

function motifRoad(p: Palette): void {
  const dark = shade(p.hill, 0.5);
  const roadColor = mix(p.bottom, p.hill, 0.35);
  // Дорога в перспективе.
  triangleFill(380, 720, 900, 720, 640, 430, roadColor, 0.55);
  line(440, 720, 620, 440, 2, shade(p.glow, 0.8), 0.25);
  line(840, 720, 660, 440, 2, shade(p.glow, 0.8), 0.25);
  // Кресты вдоль дороги.
  for (const [x, scale] of [
    [250, 1.1],
    [1030, 1.1],
    [180, 0.75],
    [1110, 0.75],
  ] as Array<[number, number]>) {
    line(x, 720, x, 720 - 170 * scale, 8 * scale, dark, 0.95);
    line(x - 40 * scale, 640 - 80 * scale, x + 40 * scale, 640 - 80 * scale, 7 * scale, dark, 0.95);
  }
  // Вороны.
  for (let i = 0; i < 6; i += 1) {
    const x = 180 + pseudoRandom(i * 8.3) * 920;
    const y = 140 + pseudoRandom(i * 4.1) * 150;
    line(x - 8, y, x, y - 5, 2, dark, 0.8);
    line(x, y - 5, x + 8, y, 2, dark, 0.8);
  }
  // Обочина.
  for (let i = 0; i < 40; i += 1) {
    const x = pseudoRandom(i * 3.7) * WIDTH;
    const y = 640 + pseudoRandom(i * 5.9) * 80;
    line(x, y, x + 3, y - 12, 1.5, shade(p.glow, 0.7), 0.25);
  }
}

function motifFork(p: Palette): void {
  const dark = shade(p.hill, 0.45);
  const wood = mix(p.hill, [90, 62, 44], 0.55);
  // Столб.
  rectFill(624, 230, 656, 700, wood, 0.97);
  // Указатели.
  triangleFill(400, 300, 720, 300, 720, 380, wood, 0.97);
  triangleFill(400, 300, 400, 380, 340, 340, wood, 0.97);
  triangleFill(560, 430, 880, 430, 880, 510, wood, 0.97);
  triangleFill(880, 430, 880, 510, 940, 470, wood, 0.97);
  line(460, 340, 660, 340, 2, dark, 0.55);
  line(620, 470, 820, 470, 2, dark, 0.55);
  // Ворона на столбе.
  ellipseFill(640, 220, 30, 20, dark, 0.98);
  circleFill(666, 206, 12, dark, 0.98);
  triangleFill(676, 204, 706, 212, 676, 220, [120, 92, 60], 0.9);
  line(630, 238, 620, 262, 2, dark, 0.9);
  line(650, 238, 660, 262, 2, dark, 0.9);
  // Трава.
  for (let i = 0; i < 60; i += 1) {
    const x = pseudoRandom(i * 2.3) * WIDTH;
    const y = 660 + pseudoRandom(i * 6.7) * 60;
    line(x, y, x + 4, y - 16, 1.4, shade(p.glow, 0.65), 0.2);
  }
}

function motifForest(p: Palette): void {
  const trunk = shade(p.hill, 0.38);
  const leafy = shade(p.hill, 0.6);
  // Кроны.
  for (let i = 0; i < 14; i += 1) {
    const x = pseudoRandom(i * 4.9) * WIDTH;
    const y = 20 + pseudoRandom(i * 8.1) * 150;
    ellipseFill(x, y, 130, 80, leafy, 0.5);
  }
  // Стволы.
  for (let i = 0; i < 11; i += 1) {
    const x = 40 + i * 118 + pseudoRandom(i * 3.3) * 40;
    const width = 16 + pseudoRandom(i * 7.1) * 22;
    const top = 120 + pseudoRandom(i * 5.7) * 140;
    rectFill(x, top, x + width, 720, trunk, 0.96);
    line(x + width / 2, top + 60, x + width / 2 - 70, top + 20, 5, trunk, 0.85);
    line(x + width / 2, top + 130, x + width / 2 + 80, top + 70, 5, trunk, 0.8);
  }
  // Туман.
  for (let i = 0; i < 5; i += 1) {
    ellipseFill(150 + i * 260, 560 + (i % 2) * 40, 260, 46, p.glow, 0.06);
  }
  // Глаза волка.
  glow(520, 610, 60, p.glow, 0.5);
  glow(566, 610, 60, p.glow, 0.5);
  ellipseFill(520, 610, 7, 4, [210, 244, 190], 0.95);
  ellipseFill(566, 610, 7, 4, [210, 244, 190], 0.95);
  circleFill(520, 610, 2, [30, 40, 26], 0.9);
  circleFill(566, 610, 2, [30, 40, 26], 0.9);
  // Светлячки.
  for (let i = 0; i < 24; i += 1) {
    const x = pseudoRandom(i * 9.7) * WIDTH;
    const y = 300 + pseudoRandom(i * 4.3) * 340;
    circleFill(x, y, 1.6, [190, 240, 170], 0.5);
  }
}

function motifRuins(p: Palette): void {
  const stone = shade(p.hill, 0.62);
  const dark = shade(p.hill, 0.4);
  // Колонны.
  const heights = [260, 380, 210, 330, 180, 300];
  for (let i = 0; i < heights.length; i += 1) {
    const x = 170 + i * 170;
    const top = 700 - heights[i];
    rectFill(x, top, x + 62, 720, stone, 0.95);
    rectFill(x - 14, top - 18, x + 76, top, stone, 0.9);
    line(x + 20, top + 30, x + 34, top + 80, 2, dark, 0.5);
    line(x + 42, top + 10, x + 30, top + 60, 2, dark, 0.4);
  }
  // Обрушенная арка.
  arc(640, 520, 230, Math.PI * 1.05, Math.PI * 1.95, 26, stone, 0.8);
  arc(640, 520, 230, Math.PI * 1.25, Math.PI * 1.55, 26, shade(p.bottom, 0.6), 0.9);
  // Пепел.
  for (let i = 0; i < 55; i += 1) {
    const x = pseudoRandom(i * 3.9) * WIDTH;
    const y = 100 + pseudoRandom(i * 7.3) * 560;
    circleFill(x, y, 1.3 + pseudoRandom(i) * 1.3, [226, 214, 198], 0.35);
  }
  // Алтарь.
  rectFill(560, 620, 720, 660, dark, 0.9);
  glow(640, 620, 80, p.glow, 0.25);
}

function motifCapital(p: Palette): void {
  const stone = shade(p.hill, 0.7);
  const dark = shade(p.hill, 0.45);
  glow(640, 420, 340, p.glow, 0.25);
  // Стена.
  rectFill(0, 500, WIDTH, 720, stone, 0.97);
  for (let i = 0; i < 16; i += 1) {
    rectFill(i * 84, 470, i * 84 + 48, 510, stone, 0.95);
  }
  // Башни.
  rectFill(120, 260, 260, 720, stone, 0.98);
  rectFill(1020, 260, 1160, 720, stone, 0.98);
  triangleFill(100, 270, 190, 150, 280, 270, dark, 0.95);
  triangleFill(1000, 270, 1090, 150, 1180, 270, dark, 0.95);
  // Центральный шпиль.
  triangleFill(540, 500, 640, 130, 740, 500, stone, 0.98);
  circleFill(640, 120, 12, p.glow, 0.8);
  glow(640, 120, 70, p.glow, 0.4);
  // Окна.
  for (let i = 0; i < 10; i += 1) {
    const x = 40 + i * 125;
    rectFill(x, 560 + (i % 2) * 30, x + 14, 590 + (i % 2) * 30, p.glow, 0.5);
  }
  for (let i = 0; i < 4; i += 1) {
    rectFill(170, 330 + i * 70, 200, 360 + i * 70, p.glow, 0.45);
    rectFill(1080, 330 + i * 70, 1110, 360 + i * 70, p.glow, 0.45);
  }
  // Знамена.
  rectFill(190, 220, 196, 270, dark, 0.9);
  rectFill(196, 220, 240, 250, shade(p.glow, 0.45), 0.7);
  rectFill(1090, 220, 1096, 270, dark, 0.9);
  rectFill(1096, 220, 1140, 250, shade(p.glow, 0.45), 0.7);
}

function motifStairs(p: Palette): void {
  const stone = shade(p.hill, 0.62);
  const dark = shade(p.hill, 0.32);
  glow(640, 360, 260, p.glow, 0.2);
  // Боковые стены.
  triangleFill(0, 0, 360, 0, 240, 720, stone, 0.8);
  triangleFill(1280, 0, 920, 0, 1040, 720, stone, 0.8);
  // Ступени, уходящие вниз.
  for (let i = 0; i < 12; i += 1) {
    const y = 700 - i * 44;
    const half = 260 - i * 15;
    rectFill(640 - half, y, 640 + half, y + 34, i % 2 === 0 ? stone : shade(stone, 0.78), 0.95);
    line(640 - half, y, 640 + half, y, 2, dark, 0.5);
  }
  // Дверной проём внизу.
  ellipseFill(640, 250, 70, 100, [6, 10, 16], 0.95);
  // Факелы.
  for (const x of [330, 950]) {
    glow(x, 300, 110, p.glow, 0.4);
    circleFill(x, 300, 7, [255, 220, 150], 0.9);
    rectFill(x - 4, 300, x + 4, 340, dark, 0.9);
  }
  // Капли.
  for (let i = 0; i < 18; i += 1) {
    const x = 380 + pseudoRandom(i * 4.7) * 520;
    const y = 400 + pseudoRandom(i * 8.3) * 280;
    line(x, y, x, y + 10, 1.5, shade(p.glow, 0.6), 0.3);
  }
}

function motifDepths(p: Palette): void {
  const stone = shade(p.hill, 0.55);
  const water = mix(p.bottom, p.glow, 0.18);
  // Колонны.
  for (let i = 0; i < 5; i += 1) {
    const x = 80 + i * 280;
    rectFill(x, 180, x + 80, 620, stone, 0.92);
    rectFill(x - 18, 160, x + 98, 200, stone, 0.88);
    line(x + 20, 220, x + 30, 300, 2, shade(p.hill, 0.4), 0.5);
  }
  // Вода.
  rectFill(0, 560, WIDTH, 720, water, 0.55);
  for (let i = 0; i < 12; i += 1) {
    const y = 580 + i * 12;
    for (let x = 0; x < WIDTH; x += 6) {
      const wave = Math.sin(x / 45 + i * 1.7) * 2;
      blend(x, y + wave, p.glow, 0.12);
    }
  }
  // Маска вдалеке.
  ellipseFill(640, 360, 54, 76, [8, 10, 14], 0.9);
  ellipseFill(620, 342, 10, 4, p.glow, 0.8);
  ellipseFill(660, 342, 10, 4, p.glow, 0.8);
  glow(640, 360, 150, p.glow, 0.2);
  // Капли с потолка.
  for (let i = 0; i < 26; i += 1) {
    const x = pseudoRandom(i * 5.1) * WIDTH;
    const y = 60 + pseudoRandom(i * 9.9) * 420;
    line(x, y, x, y + 8, 1.4, shade(p.glow, 0.7), 0.3);
  }
}

function motifAltar(p: Palette): void {
  const dark = shade(p.hill, 0.3);
  glow(640, 320, 300, p.glow, 0.3);
  // Постамент.
  rectFill(470, 560, 810, 610, shade(p.hill, 0.6), 0.95);
  rectFill(500, 610, 780, 700, shade(p.hill, 0.45), 0.95);
  // Маска.
  ellipseFill(640, 320, 150, 200, [8, 6, 12], 0.97);
  ellipseFill(640, 320, 128, 176, [18, 12, 24], 0.9);
  ellipseFill(586, 288, 30, 14, [6, 4, 10], 0.9);
  ellipseFill(694, 288, 30, 14, [6, 4, 10], 0.9);
  glow(586, 288, 30, p.glow, 0.7);
  glow(694, 288, 30, p.glow, 0.7);
  ellipseFill(586, 288, 10, 4, p.moon, 0.9);
  ellipseFill(694, 288, 10, 4, p.moon, 0.9);
  // Трещины.
  line(640, 120, 630, 250, 3, p.glow, 0.5);
  line(630, 250, 660, 360, 2, p.glow, 0.4);
  line(520, 360, 590, 400, 2, p.glow, 0.35);
  line(760, 380, 700, 420, 2, p.glow, 0.35);
  // Свечи.
  for (const x of [420, 860]) {
    glow(x, 620, 80, p.glow, 0.4);
    circleFill(x, 618, 5, [255, 228, 170], 0.9);
    rectFill(x - 4, 620, x + 4, 660, dark, 0.9);
  }
  // Пепел.
  for (let i = 0; i < 28; i += 1) {
    const x = pseudoRandom(i * 2.9) * WIDTH;
    const y = 140 + pseudoRandom(i * 6.3) * 480;
    circleFill(x, y, 1.4, p.moon, 0.35);
  }
}

function motifRift(p: Palette): void {
  const dark = shade(p.hill, 0.25);
  glow(740, 360, 320, p.glow, 0.35);
  // Разлом.
  const points: Array<[number, number]> = [
    [780, 0],
    [720, 150],
    [790, 300],
    [710, 450],
    [760, 580],
    [700, 720],
  ];
  for (let i = 0; i < points.length - 1; i += 1) {
    line(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], 34, p.glow, 0.3);
    line(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], 16, p.glow, 0.5);
    line(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], 5, [255, 244, 220], 0.9);
  }
  // Трещины по земле.
  for (let i = 0; i < 8; i += 1) {
    const angle = Math.PI * (0.1 + pseudoRandom(i * 3.1) * 0.8);
    const x = 740 + Math.cos(angle) * (120 + i * 35);
    const y = 660 + Math.sin(angle) * 40;
    line(740, 660, x, y, 2, dark, 0.6);
  }
  // Искры.
  for (let i = 0; i < 50; i += 1) {
    const x = 700 + (pseudoRandom(i * 4.3) - 0.5) * 180;
    const y = pseudoRandom(i * 8.9) * 720;
    circleFill(x, y, 1 + pseudoRandom(i) * 2, p.moon, 0.5);
  }
}

function motifSiege(p: Palette): void {
  const stone = shade(p.hill, 0.55);
  const dark = shade(p.hill, 0.35);
  // Горящий город.
  for (let i = 0; i < 10; i += 1) {
    const x = i * 140 - 20;
    const height = 120 + pseudoRandom(i * 3.7) * 130;
    rectFill(x, 720 - height, x + 160, 720, stone, 0.9);
    triangleFill(x - 6, 720 - height, x + 80, 720 - height - 40, x + 166, 720 - height, dark, 0.9);
    glow(x + 70, 720 - height * 0.6, 90, p.glow, 0.18);
    for (let w = 0; w < 2; w += 1) {
      if (pseudoRandom(i * 5 + w) > 0.4) {
        rectFill(x + 30 + w * 70, 720 - height + 40, x + 44 + w * 70, 720 - height + 60, p.glow, 0.6);
      }
    }
  }
  // Грифон над городом.
  const bird = dark;
  ellipseFill(640, 230, 80, 46, bird, 0.95);
  triangleFill(600, 210, 260, 120, 560, 260, bird, 0.9);
  triangleFill(680, 210, 1020, 120, 720, 260, bird, 0.9);
  triangleFill(620, 260, 660, 260, 640, 320, bird, 0.9);
  circleFill(600, 210, 26, bird, 0.95);
  triangleFill(580, 204, 540, 214, 580, 224, bird, 0.9);
  glow(598, 208, 16, p.moon, 0.9);
  // Пепел.
  for (let i = 0; i < 45; i += 1) {
    const x = pseudoRandom(i * 2.7) * WIDTH;
    const y = pseudoRandom(i * 6.9) * 600;
    circleFill(x, y, 1.4, p.moon, 0.4);
  }
}

function motifCamp(p: Palette): void {
  const dark = shade(p.hill, 0.4);
  const fabric = mix(p.hill, p.bottom, 0.28);
  // Палатки.
  for (const [cx, base, width, height] of [
    [220, 700, 180, 160],
    [420, 690, 140, 120],
    [1060, 700, 190, 170],
    [880, 690, 150, 130],
  ] as Array<[number, number, number, number]>) {
    triangleFill(cx - width / 2, base, cx + width / 2, base, cx, base - height, fabric, 0.95);
    triangleFill(cx - 12, base, cx + 12, base, cx, base - height * 0.55, dark, 0.95);
  }
  // Костёр.
  glow(640, 640, 210, p.glow, 0.45);
  ellipseFill(640, 660, 70, 22, dark, 0.9);
  triangleFill(620, 660, 640, 580, 660, 660, [255, 176, 82], 0.9);
  triangleFill(626, 660, 640, 606, 654, 660, [255, 224, 150], 0.9);
  for (const [x, y] of [
    [560, 650],
    [710, 655],
    [600, 680],
    [680, 682],
  ] as Array<[number, number]>) {
    ellipseFill(x, y, 18, 44, dark, 0.95);
    circleFill(x, y - 46, 15, dark, 0.95);
  }
  // Искры.
  for (let i = 0; i < 30; i += 1) {
    const x = 620 + (pseudoRandom(i * 5.7) - 0.5) * 90;
    const y = 560 - pseudoRandom(i * 3.3) * 180;
    circleFill(x, y, 1.4, p.moon, 0.5);
  }
}

function motifBoss(p: Palette): void {
  const dark = shade(p.hill, 0.28);
  const glowColor = p.glow;
  glow(640, 260, 380, glowColor, 0.3);
  // Шпиль.
  triangleFill(520, 700, 760, 700, 640, 300, shade(p.hill, 0.55), 0.95);
  // Птица.
  ellipseFill(640, 240, 105, 70, dark, 0.98);
  triangleFill(600, 210, 180, 80, 520, 250, dark, 0.94);
  triangleFill(680, 210, 1100, 80, 760, 250, dark, 0.94);
  triangleFill(585, 240, 460, 320, 590, 300, dark, 0.9);
  triangleFill(695, 240, 820, 320, 690, 300, dark, 0.9);
  circleFill(640, 170, 46, dark, 0.98);
  triangleFill(600, 160, 540, 176, 600, 188, dark, 0.95);
  triangleFill(680, 160, 740, 176, 680, 188, dark, 0.95);
  // Глаза по телу.
  for (let i = 0; i < 12; i += 1) {
    const x = 590 + pseudoRandom(i * 4.1) * 100;
    const y = 210 + pseudoRandom(i * 7.7) * 90;
    glow(x, y, 14, glowColor, 0.7);
    circleFill(x, y, 3.5, [255, 236, 214], 0.9);
  }
  // Перья.
  for (let i = 0; i < 9; i += 1) {
    const t = i / 8;
    line(520, 250, 200 + t * 260, 90 + t * 80, 3, dark, 0.7);
    line(760, 250, 1080 - t * 260, 90 + t * 80, 3, dark, 0.7);
  }
  // Пепел.
  for (let i = 0; i < 40; i += 1) {
    const x = pseudoRandom(i * 3.7) * WIDTH;
    const y = pseudoRandom(i * 8.3) * 640;
    circleFill(x, y, 1.5, p.moon, 0.35);
  }
}

function motifDawn(p: Palette): void {
  // Солнце.
  glow(640, 470, 420, p.glow, 0.4);
  circleFill(640, 470, 120, p.moon, 0.92);
  circleFill(640, 470, 100, mix(p.moon, p.glow, 0.35), 0.9);
  // Лучи.
  for (let i = 0; i < 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2;
    line(
      640 + Math.cos(angle) * 140,
      470 + Math.sin(angle) * 140,
      640 + Math.cos(angle) * (220 + (i % 3) * 50),
      470 + Math.sin(angle) * (220 + (i % 3) * 50),
      3,
      p.glow,
      0.3,
    );
  }
  // Стена.
  rectFill(0, 560, WIDTH, 720, shade(p.hill, 0.45), 0.98);
  for (let i = 0; i < 15; i += 1) {
    rectFill(i * 90, 530, i * 90 + 50, 570, shade(p.hill, 0.5), 0.98);
  }
  // Фигура на стене.
  ellipseFill(640, 500, 18, 22, [18, 16, 22], 0.98);
  triangleFill(600, 560, 680, 560, 640, 500, [18, 16, 22], 0.98);
  // Птицы.
  for (let i = 0; i < 7; i += 1) {
    const x = 160 + pseudoRandom(i * 6.1) * 960;
    const y = 120 + pseudoRandom(i * 2.7) * 180;
    line(x - 10, y, x, y - 6, 2, shade(p.hill, 0.35), 0.7);
    line(x, y - 6, x + 10, y, 2, shade(p.hill, 0.35), 0.7);
  }
}

function motifAfter(p: Palette): void {
  const stone = shade(p.hill, 0.6);
  const dark = shade(p.hill, 0.35);
  // Спокойный город.
  for (let i = 0; i < 10; i += 1) {
    const x = i * 140 - 20;
    const height = 110 + pseudoRandom(i * 4.9) * 120;
    rectFill(x, 720 - height, x + 160, 720, stone, 0.9);
    triangleFill(x - 8, 720 - height, x + 80, 720 - height - 46, x + 168, 720 - height, dark, 0.9);
    for (let w = 0; w < 2; w += 1) {
      if (pseudoRandom(i * 7 + w) > 0.45) {
        rectFill(x + 28 + w * 72, 720 - height + 34, x + 42 + w * 72, 720 - height + 52, p.glow, 0.4);
      }
    }
  }
  // Круг на площади.
  ellipseFill(640, 640, 190, 44, shade(p.hill, 0.5), 0.5);
  arc(640, 640, 150, 0, Math.PI * 2, 3, p.glow, 0.5);
  glow(640, 630, 160, p.glow, 0.18);
  // Дождь.
  for (let i = 0; i < 90; i += 1) {
    const x = pseudoRandom(i * 3.3) * WIDTH;
    const y = pseudoRandom(i * 9.1) * HEIGHT;
    line(x, y, x - 5, y + 22, 1.2, [210, 224, 234], 0.18);
  }
  // Лужи.
  for (let i = 0; i < 10; i += 1) {
    const x = 80 + pseudoRandom(i * 5.9) * 1120;
    const y = 650 + pseudoRandom(i * 2.3) * 60;
    ellipseFill(x, y, 40, 6, p.glow, 0.1);
  }
}

/* ------------------------------------------------------------------ */
/* Сборка и запись PNG                                                 */
/* ------------------------------------------------------------------ */

function drawMotif(motif: Motif, palette: Palette): void {
  switch (motif) {
    case 'shrine':
      motifShrine(palette);
      break;
    case 'letter':
      motifLetter(palette);
      break;
    case 'voice':
      motifVoice(palette);
      break;
    case 'square':
      motifSquare(palette);
      break;
    case 'temple':
      motifTemple(palette);
      break;
    case 'gate':
      motifGate(palette);
      break;
    case 'road':
      motifRoad(palette);
      break;
    case 'fork':
      motifFork(palette);
      break;
    case 'forest':
      motifForest(palette);
      break;
    case 'ruins':
      motifRuins(palette);
      break;
    case 'capital':
      motifCapital(palette);
      break;
    case 'stairs':
      motifStairs(palette);
      break;
    case 'depths':
      motifDepths(palette);
      break;
    case 'altar':
      motifAltar(palette);
      break;
    case 'rift':
      motifRift(palette);
      break;
    case 'siege':
      motifSiege(palette);
      break;
    case 'camp':
      motifCamp(palette);
      break;
    case 'boss':
      motifBoss(palette);
      break;
    case 'dawn':
      motifDawn(palette);
      break;
    case 'after':
      motifAfter(palette);
      break;
  }
}

function vignette(): void {
  for (let y = 0; y < HEIGHT; y += 1) {
    const ny = (y / HEIGHT - 0.5) * 2;
    for (let x = 0; x < WIDTH; x += 1) {
      const nx = (x / WIDTH - 0.5) * 2;
      const strength = Math.max(0, 1 - (nx * nx + ny * ny) * 0.55);
      const factor = 0.62 + strength * 0.38;
      const offset = (y * WIDTH + x) * 3;
      pixels[offset] = clamp(pixels[offset] * factor);
      pixels[offset + 1] = clamp(pixels[offset + 1] * factor);
      pixels[offset + 2] = clamp(pixels[offset + 2] * factor);
    }
  }
}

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

function toPng(): Buffer {
  const raw = Buffer.alloc((WIDTH * 3 + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const rowStart = y * (WIDTH * 3 + 1);
    raw[rowStart] = 0;
    pixels.copy(raw, rowStart + 1, y * WIDTH * 3, (y + 1) * WIDTH * 3);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header[8] = 8;
  header[9] = 2;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const output = path.resolve(
  import.meta.dirname,
  '../assets/scenes/placeholder',
);
mkdirSync(output, { recursive: true });

let index = 0;
for (const [scene, palette] of Object.entries(PALETTES)) {
  pixels.fill(0);
  renderSky(palette, index * 13 + 5, INTERIORS.has(scene));
  drawMotif(MOTIFS[scene] ?? 'road', palette);
  vignette();
  writeFileSync(path.join(output, `${scene}.png`), toPng());
  index += 1;
  console.log(`assets/scenes/${scene}.png`);
}
