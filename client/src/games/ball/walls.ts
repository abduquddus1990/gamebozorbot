/*
 * Devor to'siqlar: to'p urilsa ham buzilmaydi. G'ishtlarning OLDIDA (taxta tomonda) turadi —
 * to'p g'ishtga yetish uchun ularni aylanib yoki teshikdan o'tishi kerak.
 * Har bir shaklda albatta o'tish joylari (teshiklar) qoldiriladi.
 *
 * Koordinatalar to'r kataklarida: c = 0..GRID_COLS-1, r = 0..GRID_ROWS-1.
 */
import { GRID_COLS, GRID_ROWS } from './config';

export type WallShape =
  | 'bar'
  | 'v'
  | 'arch'
  | 'funnel'
  | 'pillars'
  | 'zigzag'
  | 'fort'
  | 'stairs'
  | 'studs'
  | 'cross'
  | 'wave'
  | 'brickwall'
  | 'ring';

export interface WallDef {
  shape: WallShape;
  row: number; // asos qatori (shakl shu atrofda chiziladi)
  thick: 1 | 2; // qalinlik
  mirror: boolean; // chap-o'ng almashtirilgan
  material: number; // MATERIALS indeksi
}

export const WALL_SHAPES: { shape: WallShape; name: string }[] = [
  { shape: 'bar', name: 'Devor' },
  { shape: 'v', name: 'Qanot' },
  { shape: 'arch', name: 'Ravoq' },
  { shape: 'funnel', name: 'Voronka' },
  { shape: 'pillars', name: 'Ustunlar' },
  { shape: 'zigzag', name: 'Zigzag' },
  { shape: 'fort', name: 'Qo‘rg‘on' },
  { shape: 'stairs', name: 'Zinapoya' },
  { shape: 'studs', name: 'Mixlar' },
  { shape: 'cross', name: 'Xoch' },
  { shape: 'wave', name: 'To‘lqin' },
  { shape: 'brickwall', name: 'Qal‘a devori' },
  { shape: 'ring', name: 'Halqa' },
];

/** Materiallar: asosiy rang (Bricks.ts o'zi yorug'/soya qo'shadi). */
export const MATERIALS: { name: string; color: number }[] = [
  { name: 'po‘lat', color: 0x8a8f98 },
  { name: 'bronza', color: 0xa8743a },
  { name: 'tosh', color: 0x6b6f7a },
  { name: 'firuza koshin', color: 0x2a9aa6 },
  { name: 'qora temir', color: 0x4a4f5c },
];

const MID = (GRID_COLS - 1) / 2;

/** Shu katak devormi. */
function isWall(w: WallDef, c0: number, r: number): boolean {
  const c = w.mirror ? GRID_COLS - 1 - c0 : c0;
  const u = c - MID; // markazdan
  const au = Math.abs(u);
  const R = w.row;
  const t = w.thick;
  const near = (target: number) => r >= target && r < target + t;
  switch (w.shape) {
    case 'bar': {
      // 3 ta teshik: chap, o'rta, o'ng
      const gap = [4, Math.round(MID), GRID_COLS - 5].some((g) => Math.abs(c - g) <= 1);
      return !gap && near(R);
    }
    case 'v':
      // markaz pastda, qanotlar yuqoriga ko'tariladi; o'rtada teshik
      return au >= 2 && near(R - Math.floor(au / 2));
    case 'arch': {
      // yarim aylana — markazdagi g'ishtlarni pastdan to'sadi, yonlardan kirish mumkin
      const rad = GRID_COLS * 0.32;
      const dy = R - r;
      const d = Math.hypot(u, dy * 1.1);
      return dy >= 0 && d >= rad - 0.5 && d < rad + 0.5 + (t - 1) * 0.9;
    }
    case 'funnel':
      // ikki qiya devor yonlardan markazga tushadi, o'rtada teshik
      return au >= 2 && near(R + Math.floor((MID - au) / 2) - 3);
    case 'pillars':
      // tik ustunlar pastki qismda
      return c % 5 === 2 && r >= R - 3 && r <= R + t;
    case 'zigzag': {
      const k = c % 6;
      const off = k < 3 ? k : 5 - k;
      return c % 9 !== 4 && near(R - off);
    }
    case 'fort': {
      // markazdagi to'rtburchak ramka, pastda va yuqorida darvoza
      const x0 = Math.round(MID - GRID_COLS * 0.28);
      const x1 = Math.round(MID + GRID_COLS * 0.28);
      const y0 = R - 6;
      const y1 = R;
      const door = au <= 1;
      const onH = (r === y0 || r === y1 || (t > 1 && (r === y0 + 1 || r === y1 - 1))) && c >= x0 && c <= x1;
      const onV = (c === x0 || c === x1) && r >= y0 && r <= y1;
      return (onH && !door) || onV;
    }
    case 'stairs': {
      // chapdan o'ngga ko'tariladigan zinapoya, har pog'ona orasida teshik
      const step = Math.floor(c / 5);
      return c % 5 !== 4 && near(R - step);
    }
    case 'studs':
      // tarqoq mixlar: ikki qator, shaxmat tartibida
      return (r === R && c % 4 === 1) || (r === R - 3 && c % 4 === 3) || (t > 1 && r === R - 6 && c % 4 === 1);
    case 'cross': {
      // markazda katta xoch, yonlarda kichiklari
      const big = (au <= 0.5 + (t - 1) && r >= R - 5 && r <= R) || (r === R - 3 && au <= 4);
      const small = [4, GRID_COLS - 5].some((x) => (c === x && r >= R - 2 && r <= R) || (r === R - 1 && Math.abs(c - x) <= 1));
      return big || small;
    }
    case 'wave': {
      const y = R - Math.round(1.6 * Math.sin(c * 0.55));
      return c % 8 !== 3 && near(y);
    }
    case 'brickwall':
      // ikki qator, siljigan bo'laklar (g'isht terimi kabi), oralarida teshik
      return (r === R && c % 8 < 5) || (r === R - 3 && (c + 4) % 8 < 5) || (t > 1 && r === R - 6 && c % 8 < 5);
    case 'ring': {
      // markaz atrofida halqa, 4 ta teshik bilan
      const rad = 5;
      const d = Math.hypot(u, (r - (R - 5)) * 1.0);
      const ang = Math.atan2(r - (R - 5), u);
      const gap = [0, Math.PI / 2, Math.PI, -Math.PI / 2].some((a) => Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a))) < 0.28);
      return !gap && d >= rad - 0.5 && d < rad + 0.5 + (t - 1) * 0.9;
    }
  }
}

/** Devorlarni to'rga qo'yadi (o'sha kataklardagi g'ishtlar o'rniga). */
export function applyWalls(walls: WallDef[], put: (i: number, color: number) => void): void {
  for (const w of walls) {
    const color = MATERIALS[w.material % MATERIALS.length].color;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) if (isWall(w, c, r)) put(r * GRID_COLS + c, color);
    }
  }
}

/**
 * Daraja n uchun devorlar: 1-3 da yo'q; keyin har darajada boshqa shakl/material/joy.
 * Qiyinlik oshgan sari: qalinroq (2 qator), 22-darajadan keyin — ikkita shakl birga.
 */
export function wallsForLevel(n: number): WallDef[] {
  if (n < 4) return [];
  const k = n - 4; // 0..26
  const shapeIdx = (k * 5) % WALL_SHAPES.length; // 5 va 13 o'zaro tub — 13 ta shakl ketma-ket takrorlanmaydi
  const base = Math.round(GRID_ROWS * 0.82);
  const out: WallDef[] = [
    {
      shape: WALL_SHAPES[shapeIdx].shape,
      row: base - (k % 3),
      thick: n >= 14 ? 2 : 1,
      mirror: k % 2 === 1,
      material: k % MATERIALS.length,
    },
  ];
  if (n >= 22) {
    const second = WALL_SHAPES[(shapeIdx + 6) % WALL_SHAPES.length].shape;
    out.push({ shape: second, row: Math.round(GRID_ROWS * 0.5), thick: 1, mirror: k % 2 === 0, material: (k + 2) % MATERIALS.length });
  }
  return out;
}

export function wallsName(walls: WallDef[]): string {
  return walls.map((w) => WALL_SHAPES.find((s) => s.shape === w.shape)!.name).join(' + ');
}
