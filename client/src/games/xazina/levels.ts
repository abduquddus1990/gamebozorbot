/*
 * Samarqand Xazinasi — darajalar.
 * Maydon shakllari me'morchilikdan: peshtoq (Registon), gumbaz, minora (Kalon), ikki minora...
 * Qoida: har bir ustunda o'ynaladigan kataklar uzluksiz bo'lishi kerak (tepadan yangi tosh tushishi uchun).
 */
import { hashString, mulberry32 } from '../../shared/rng';
import { H, W, type LevelDef } from './logic';

export const LEVEL_COUNT = 30;

/** 0 — Registon, 1 — Buxoro ko'chalari */
export const THEMES = ['Registon', 'Buxoro ko‘chalari'] as const;

const SHAPES: { name: string; rows: string[] }[] = [
  { name: 'Maydon', rows: Array(9).fill('ooooooooo') },
  {
    name: 'Peshtoq',
    rows: ['..ooooo..', '.ooooooo.', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo'],
  },
  {
    name: 'Gumbaz',
    rows: ['...ooo...', '..ooooo..', '.ooooooo.', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo'],
  },
  {
    name: 'Ikki minora',
    rows: ['oo.....oo', 'oo.....oo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo'],
  },
  {
    name: 'Olmos',
    rows: ['..ooooo..', '.ooooooo.', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', '.ooooooo.', '..ooooo..'],
  },
  {
    name: 'Darvoza',
    rows: ['ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooo...ooo', 'ooo...ooo'],
  },
  {
    name: 'Minora',
    rows: ['...ooo...', '...ooo...', '.ooooooo.', '.ooooooo.', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo'],
  },
  {
    name: 'Ravoq',
    rows: ['.ooooooo.', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', 'ooooooooo', '.ooooooo.'],
  },
];

/** Yurishlar soni: botda sinab sozlangan koeffitsient (scripts: xazina-sim). */
export const MOVES_FACTOR = 1;

type Kind = 'gems' | 'crates' | 'chains';

function build(n: number, theme: 0 | 1, rnd: () => number, kind: Kind, shapeIdx: number, d: number, colors: number): Omit<LevelDef, 'id' | 'name'> {
  const shape = SHAPES[shapeIdx];
  const map = shape.rows.map((r) => r.split(''));
  const gems: [number, number][] = [];
  const pickColors = (k: number) => {
    const cs = Array.from({ length: colors }, (_, i) => i);
    for (let i = cs.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [cs[i], cs[j]] = [cs[j], cs[i]];
    }
    return cs.slice(0, k);
  };
  let moves = 0;

  if (kind === 'gems') {
    const k = d < 0.3 ? 2 : 3;
    const need = Math.round(18 + d * 9);
    for (const c of pickColors(k)) gems.push([c, need]);
    moves = 14 + k * 2 + Math.round(d * 5);
  } else if (kind === 'crates') {
    // Pastki qatorlarda sandiqlar (rasmdagidek), qiyinlashgan sari ko'proq va 2 jonli
    const rowsN = d < 0.45 ? 1 : 2;
    let count = 0;
    for (let y = H - 1; y >= 0 && rowsN > H - 1 - y; y--) {
      for (let x = 0; x < W; x++) {
        if (map[y][x] !== 'o') continue;
        map[y][x] = rnd() < 0.1 + d * 0.25 ? 'C' : 'c';
        count++;
      }
    }
    for (const c of pickColors(1)) gems.push([c, Math.round(8 + d * 8)]);
    moves = 16 + Math.round(count * 1.1) + Math.round(d * 4);
  } else {
    // Zanjirlar o'rta qismda tarqoq
    const k = Math.round(5 + d * 11);
    let placed = 0;
    for (let guard = 0; guard < 400 && placed < k; guard++) {
      const x = Math.floor(rnd() * W);
      const y = 2 + Math.floor(rnd() * (H - 3));
      if (map[y][x] === 'o') {
        map[y][x] = 'z';
        placed++;
      }
    }
    for (const c of pickColors(1)) gems.push([c, Math.round(10 + d * 10)]);
    moves = 16 + Math.round(placed * 1.1) + Math.round(d * 4);
  }
  void n;
  return { theme, map: map.map((r) => r.join('')), colors, moves: Math.round(moves * MOVES_FACTOR), gems };
}

export function makeLevels(): LevelDef[] {
  const out: LevelDef[] = [];
  const kinds: Kind[] = ['gems', 'crates', 'gems', 'chains'];
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const rnd = mulberry32(n * 104729);
    const d = (n - 1) / (LEVEL_COUNT - 1);
    const theme: 0 | 1 = n <= 15 ? 0 : 1;
    const kind = n <= 2 ? 'gems' : kinds[(n - 1) % kinds.length];
    const shapeIdx = n === 1 ? 0 : (n * 3) % SHAPES.length;
    const colors = n <= 9 ? 5 : 6;
    out.push({ id: n, name: `${n}-daraja · ${SHAPES[shapeIdx].name}`, ...build(n, theme, rnd, kind, shapeIdx, d, colors) });
  }
  return out;
}

export function makeDailyLevel(date: string): LevelDef {
  const rnd = mulberry32(hashString('xazina:' + date));
  const kinds: Kind[] = ['gems', 'crates', 'chains'];
  const kind = kinds[Math.floor(rnd() * kinds.length)];
  const shapeIdx = Math.floor(rnd() * SHAPES.length);
  const theme: 0 | 1 = rnd() < 0.5 ? 0 : 1;
  return { id: 0, name: `Kunlik · ${date.slice(5)}`, daily: date, ...build(0, theme, rnd, kind, shapeIdx, 0.5, 6) };
}

/** Kunlik va oddiy darajalar uchun boshlang'ich tasodif. Kunlik — hamma uchun bir xil maydon. */
export function levelSeed(def: LevelDef): number {
  return def.daily ? hashString('xazina-board:' + def.daily) : (Math.random() * 2 ** 32) >>> 0;
}
