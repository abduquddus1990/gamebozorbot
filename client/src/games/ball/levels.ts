import { GRID_COLS, GRID_ROWS } from './config';
import { hashString, mulberry32 } from '../../shared/rng';

export const HP_METAL = 255;

export interface LevelDef {
  id: number; // 1..N, kunlik uchun 0
  name: string;
  pattern: PatternName;
  seed: number;
  palette: [string, string];
  hp2: number; // 2 zarbali g'isht ehtimoli
  hp3: number; // 3 zarbali g'isht ehtimoli
  metalBars: number; // sinmaydigan metall to'siqlar soni
  speed: number; // to'p tezligi (birlik/soniya)
  paddleW: number;
  par: number; // 3-yulduz uchun maqsad vaqt (soniya)
  png?: string; // ixtiyoriy: PNG rasmdan daraja (public/levels/...)
  daily?: string; // kunlik challenge sanasi
}

export interface BrickLayout {
  hp: Uint8Array; // 0 = bo'sh, 1..3 = jon, 255 = metall
  color: Uint32Array; // 0xRRGGBB asosiy rang
  breakable: number; // buzsa bo'ladigan g'ishtlar soni
}

type PatternName =
  | 'split'
  | 'diamond'
  | 'rings'
  | 'heart'
  | 'columns'
  | 'naqsh'
  | 'waves'
  | 'clouds'
  | 'pyramid'
  | 'checker';

const PATTERNS: { p: PatternName; name: string }[] = [
  { p: 'split', name: "Ikki qirg'oq" },
  { p: 'diamond', name: 'Olmos' },
  { p: 'rings', name: 'Halqalar' },
  { p: 'heart', name: 'Yurak' },
  { p: 'columns', name: 'Ustunlar' },
  { p: 'naqsh', name: 'Naqsh' },
  { p: 'waves', name: "To'lqin" },
  { p: 'clouds', name: 'Bulutlar' },
  { p: 'pyramid', name: 'Ehrom' },
  { p: 'checker', name: 'Shaxmat' },
];

const PALETTES: [string, string][] = [
  ['#6e6447', '#52704a'],
  ['#4a6a8c', '#8c5a4a'],
  ['#7a4f7a', '#4f7a74'],
  ['#8a7a3c', '#3c5a8a'],
  ['#8c4a5a', '#5a8c4a'],
  ['#4a5a8c', '#8c7a4a'],
  ['#3f7a6a', '#7a3f5a'],
  ['#6a6a7a', '#9a6a3a'],
];

export const LEVEL_COUNT = 30;

export function makeLevels(): LevelDef[] {
  const out: LevelDef[] = [];
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const pt = PATTERNS[(n - 1) % PATTERNS.length];
    const round = Math.floor((n - 1) / PATTERNS.length); // 0,1,2
    out.push({
      id: n,
      name: pt.name + (round ? ` ${round + 1}` : ''),
      pattern: pt.p,
      seed: n * 7919,
      palette: PALETTES[(n - 1) % PALETTES.length],
      // Ko'p zarbali g'ishtlar sekin oshadi: 30-darajada ~35% (avval ~70% edi)
      hp2: Math.min(0.25, 0.012 * Math.max(0, n - 5)),
      hp3: Math.min(0.1, 0.008 * Math.max(0, n - 15)),
      metalBars: n < 6 ? 0 : n < 14 ? 1 : n < 22 ? 2 : 3,
      speed: Math.round(230 + n * 4.5),
      paddleW: Math.round(Math.max(40, 64 - n * 0.8)),
      par: 100 + n * 4,
    });
  }
  return out;
}

export function makeDailyLevel(date: string): LevelDef {
  const seed = hashString('daily:' + date);
  const r = mulberry32(seed);
  const pt = PATTERNS[Math.floor(r() * PATTERNS.length)];
  return {
    id: 0,
    name: `Kunlik · ${date.slice(5)}`,
    pattern: pt.p,
    seed,
    palette: PALETTES[Math.floor(r() * PALETTES.length)],
    hp2: 0.12,
    hp3: 0.03,
    metalBars: 1 + Math.floor(r() * 2),
    speed: 300,
    paddleW: 52,
    par: 150,
    daily: date,
  };
}

// ---------------------------------------------------------------------------

function hex(c: string): number {
  return parseInt(c.slice(1), 16);
}

function shade(rgb: number, f: number): number {
  const r = Math.max(0, Math.min(255, ((rgb >> 16) & 255) * f));
  const g = Math.max(0, Math.min(255, ((rgb >> 8) & 255) * f));
  const b = Math.max(0, Math.min(255, (rgb & 255) * f));
  return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
}

const GOLD = 0xd9a52b;
const METAL = 0x8a8f98;

/** Kataklar: 0 bo'sh, 1 = A rang, 2 = B rang, 3 = metall, 4 = oltin (3 zarbali) */
function cellType(p: PatternName, c: number, r: number, rnd: () => number): number {
  const u = ((c + 0.5) / GRID_COLS) * 2 - 1;
  const v = ((r + 0.5) / GRID_ROWS) * 2 - 1;
  const mid = (GRID_COLS - 1) / 2;
  switch (p) {
    case 'split': {
      // Videodagi kabi: o'rtada vertikal kanal, ikki tomonda ikki rang
      if (Math.abs(c - mid) <= 1) {
        // Kanal o'rtasida ikkita oltin g'isht — "qopqoq"
        return Math.abs(r - GRID_ROWS * 0.47) < 1 ? 4 : 0;
      }
      return c < mid ? 1 : 2;
    }
    case 'diamond': {
      const d = Math.abs(u) + Math.abs(v) * 0.95;
      if (d > 1.02) return rnd() < 0.08 ? 2 : 0;
      if (Math.abs(c - mid) <= 1 && v > 0.55) return 0; // pastdan kirish yo'lagi
      return d < 0.5 ? 2 : 1;
    }
    case 'rings': {
      const d = Math.hypot(u, v * 1.05);
      if (d > 1.05) return 0;
      const band = Math.floor(d * 9);
      const ang = Math.atan2(v, u);
      // Har halqada kirish teshigi (har xil burchakda)
      const gapAng = band * 1.3 + Math.PI / 2;
      let da = Math.abs(ang - gapAng) % (Math.PI * 2);
      if (da > Math.PI) da = Math.PI * 2 - da;
      if (band % 2 === 1 && da < 0.18) return 0;
      return band % 2 === 0 ? 1 : 2;
    }
    case 'heart': {
      const x = u * 1.25;
      const y = -v * 1.25 + 0.25;
      const h = Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y;
      if (h <= 0) return 2;
      return r < GRID_ROWS * 0.9 ? 1 : 0;
    }
    case 'columns': {
      const w = Math.round(GRID_COLS / 8);
      const k = Math.floor(c / w);
      const inK = c % w;
      if (inK === 0 && k % 2 === 1) return 0; // kanallar
      return k % 2 === 0 ? 1 : 2;
    }
    case 'naqsh': {
      // 8 qirrali yulduz (o'zbek/islom naqshi motivi)
      const s = 0.62;
      const inSq = Math.max(Math.abs(u), Math.abs(v)) < s;
      const inRot = Math.max(Math.abs(u + v), Math.abs(u - v)) / Math.SQRT2 < s;
      const d = Math.hypot(u, v);
      if (inSq || inRot) return d < 0.3 ? 4 : d < 0.36 ? 0 : 2;
      const bx = Math.floor(c / 3);
      const by = Math.floor(r / 3);
      return (bx + by) % 2 === 0 ? 1 : 0;
    }
    case 'waves': {
      const y = v + 0.18 * Math.sin(u * 6);
      const band = Math.floor((y + 1.2) * 7);
      const f = (y + 1.2) * 7 - band;
      if (f < 0.12) return 0;
      return band % 2 === 0 ? 1 : 2;
    }
    case 'clouds': {
      const n =
        Math.sin(u * 5.1 + 1.3) * Math.cos(v * 4.3 - 0.7) +
        0.6 * Math.sin(u * 11.7 - v * 9.1) +
        0.35 * Math.cos(u * 17.3 + v * 13.9);
      if (n > 0.95) return 0;
      return n > 0 ? 1 : 2;
    }
    case 'pyramid': {
      const top = -0.95;
      const t = (v - top) / 1.9; // 0..1
      if (t < 0) return 0;
      if (Math.abs(u) <= t) return Math.floor(t * 12) % 2 === 0 ? 1 : 2;
      return rnd() < 0.5 ? 2 : 0;
    }
    case 'checker': {
      const bx = Math.floor(c / 4);
      const by = Math.floor(r / 4);
      return (bx + by) % 2 === 0 ? 1 : 2;
    }
  }
}

export function buildProcedural(def: LevelDef): BrickLayout {
  const N = GRID_COLS * GRID_ROWS;
  const hp = new Uint8Array(N);
  const color = new Uint32Array(N);
  const rnd = mulberry32(def.seed);
  const A = hex(def.palette[0]);
  const B = hex(def.palette[1]);

  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const i = r * GRID_COLS + c;
      const t = cellType(def.pattern, c, r, rnd);
      if (t === 0) continue;
      if (t === 3) {
        hp[i] = HP_METAL;
        color[i] = METAL;
        continue;
      }
      if (t === 4) {
        hp[i] = 3;
        color[i] = GOLD;
        continue;
      }
      const roll = rnd();
      hp[i] = roll < def.hp3 ? 3 : roll < def.hp3 + def.hp2 ? 2 : 1;
      // Har bir g'ishtga yengil "tekstura" — rang +-6%
      color[i] = shade(t === 1 ? A : B, 0.94 + rnd() * 0.12);
    }
  }

  addMetalBars(hp, color, def.metalBars, rnd);
  return finalize(hp, color);
}

/** Gorizontal metall to'siqlar — har birida 2-3 ta teshik (o'tish yo'li) qoldiriladi. */
function addMetalBars(hp: Uint8Array, color: Uint32Array, count: number, rnd: () => number): void {
  for (let b = 0; b < count; b++) {
    const row = Math.floor(GRID_ROWS * (0.25 + (0.5 * (b + 1)) / (count + 1)));
    const gaps: number[] = [];
    const gapCount = 2 + Math.floor(rnd() * 2);
    for (let g = 0; g < gapCount; g++) gaps.push(Math.floor(rnd() * (GRID_COLS - 8)) + 4);
    for (let c = 0; c < GRID_COLS; c++) {
      if (gaps.some((g) => Math.abs(c - g) < 2)) continue;
      const i = row * GRID_COLS + c;
      hp[i] = HP_METAL;
      color[i] = METAL;
    }
  }
}

function finalize(hp: Uint8Array, color: Uint32Array): BrickLayout {
  let breakable = 0;
  for (let i = 0; i < hp.length; i++) if (hp[i] > 0 && hp[i] !== HP_METAL) breakable++;
  return { hp, color, breakable };
}

/**
 * PNG rasmdan daraja: rasm to'r o'lchamiga (43x45) "nearest" bilan sig'diriladi.
 * Shaffof piksel = bo'sh, kulrang (#808080 atrofi) = metall, qolgani — o'sha rangdagi g'isht.
 * To'q piksellar (yorug'ligi past) 2-3 zarbali bo'ladi.
 */
export async function buildFromPng(def: LevelDef): Promise<BrickLayout> {
  const img = new Image();
  img.src = def.png!;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = GRID_COLS;
  cv.height = GRID_ROWS;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, GRID_COLS, GRID_ROWS);
  const px = ctx.getImageData(0, 0, GRID_COLS, GRID_ROWS).data;
  const N = GRID_COLS * GRID_ROWS;
  const hp = new Uint8Array(N);
  const color = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    const r = px[i * 4],
      g = px[i * 4 + 1],
      b = px[i * 4 + 2],
      a = px[i * 4 + 3];
    if (a < 128) continue;
    const isGray = Math.abs(r - g) < 8 && Math.abs(g - b) < 8 && r > 110 && r < 150;
    if (isGray) {
      hp[i] = HP_METAL;
      color[i] = METAL;
      continue;
    }
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    hp[i] = lum < 60 ? 3 : lum < 100 ? 2 : 1;
    color[i] = (r << 16) | (g << 8) | b;
  }
  return finalize(hp, color);
}

export function buildLayout(def: LevelDef): Promise<BrickLayout> {
  return def.png ? buildFromPng(def) : Promise.resolve(buildProcedural(def));
}
