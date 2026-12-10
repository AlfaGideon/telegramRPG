import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

interface Palette {
  top: [number, number, number];
  bottom: [number, number, number];
  glow: [number, number, number];
  hill: [number, number, number];
  moon: [number, number, number];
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
};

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

function mix(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function pseudoRandom(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function render(palette: Palette, seed: number): Buffer {
  const raw = Buffer.alloc((WIDTH * 3 + 1) * HEIGHT);
  const moonX = WIDTH * (0.28 + pseudoRandom(seed) * 0.44);
  const moonY = HEIGHT * (0.2 + pseudoRandom(seed + 7) * 0.12);
  const moonRadius = 70 + pseudoRandom(seed + 3) * 40;

  for (let y = 0; y < HEIGHT; y += 1) {
    const rowStart = y * (WIDTH * 3 + 1);
    raw[rowStart] = 0;
    const vertical = y / HEIGHT;

    for (let x = 0; x < WIDTH; x += 1) {
      const horizon = 0.62 + Math.sin(x / 210 + seed) * 0.03;
      const t = Math.min(1, vertical / horizon);
      let color = mix(palette.top, palette.bottom, t * t);

      // Дальние холмы.
      const hillLine = horizon - 0.06 - Math.sin(x / 160 + seed * 2) * 0.035;
      if (vertical > hillLine) {
        color = mix(color, palette.hill, 0.82);
      }

      // Свечение у горизонта.
      const glowStrength = Math.max(
        0,
        1 - Math.abs(vertical - horizon) / 0.16,
      ) * 0.34;
      color = mix(color, palette.glow, glowStrength);

      // Луна.
      const dx = x - moonX;
      const dy = y - moonY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < moonRadius) {
        const edge = Math.min(1, (moonRadius - distance) / 18);
        color = mix(color, palette.moon, 0.9 * edge);
      } else if (distance < moonRadius * 2.2) {
        const halo = 1 - (distance - moonRadius) / (moonRadius * 1.2);
        if (halo > 0) color = mix(color, palette.glow, halo * 0.26);
      }

      // Звёзды в верхней трети.
      if (vertical < 0.45 && pseudoRandom(x * 0.37 + y * 1.91 + seed) > 0.9985) {
        color = mix(color, [255, 250, 235], 0.85);
      }

      // Мягкая виньетка.
      const nx = (x / WIDTH - 0.5) * 2;
      const ny = (y / HEIGHT - 0.5) * 2;
      const vignette = Math.max(0, 1 - (nx * nx + ny * ny) * 0.55);
      color = color.map((value) => value * (0.62 + vignette * 0.38)) as [
        number,
        number,
        number,
      ];

      const offset = rowStart + 1 + x * 3;
      raw[offset] = clamp(color[0]);
      raw[offset + 1] = clamp(color[1]);
      raw[offset + 2] = clamp(color[2]);
    }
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

const output = path.resolve(import.meta.dirname, '../assets/scenes');
mkdirSync(output, { recursive: true });

let index = 0;
for (const [scene, palette] of Object.entries(PALETTES)) {
  const file = path.join(output, `${scene}.png`);
  writeFileSync(file, render(palette, index * 13 + 5));
  index += 1;
  console.log(`assets/scenes/${scene}.png`);
}
