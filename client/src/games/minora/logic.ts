/*
 * Minora — "siljuvchi blok" mantig'i (grafikasiz, sinov/simulyatsiya uchun ham ishlatiladi).
 * Blok chapdan-o'ngga siljiydi, bosilganda tushadi: pastdagi blokdan chiqib turgan qismi kesilib tushib ketadi.
 * Aniq tushsa — "Mukammal!": ketma-ket 3+ mukammal blokni kengaytiradi.
 */
import { hashString, mulberry32 } from '../../shared/rng';

export const W = 360; // dunyo kengligi
export const BH = 24; // bitta qavat balandligi
export const BASE_W = 200;
export const PERFECT_TOL = 7;
export const WIDEN = 10;
export const PALETTES = 6;

export interface Block {
  x: number; // chap cheti
  w: number;
  pal: number; // rang palitrasi
  gold: boolean;
}

export interface Moving extends Block {
  dir: 1 | -1;
  speed: number;
}

export type DropKind = 'perfect' | 'cut' | 'miss';

export interface DropResult {
  kind: DropKind;
  floor: number; // tushgan blokning qavati (1 dan)
  /** Kesilib tushgan bo'lak (yoki miss bo'lsa — butun blok). */
  piece: Block | null;
  gained: number;
  streak: number;
  widened: boolean;
}

export class Tower {
  blocks: Block[];
  cur: Moving;
  score = 0;
  streak = 0;
  bestStreak = 0;
  perfects = 0;
  over = false;
  time = 0; // ms
  private rnd: () => number;

  constructor(readonly mode: string, seed: number) {
    this.rnd = mulberry32(seed);
    this.blocks = [{ x: (W - BASE_W) / 2, w: BASE_W, pal: 0, gold: false }];
    this.cur = this.spawn();
  }

  static forMode(mode: string): Tower {
    const seed = mode.startsWith('daily:') ? hashString('minora:' + mode) : (Math.random() * 2 ** 32) >>> 0;
    return new Tower(mode, seed);
  }

  get floors(): number {
    return this.blocks.length - 1;
  }

  get top(): Block {
    return this.blocks[this.blocks.length - 1];
  }

  /** Tezlik qavat oshgan sari ortadi (birlik/soniya). */
  speedFor(floor: number): number {
    return Math.min(330, 120 + floor * 2.4) * (0.92 + this.rnd() * 0.16);
  }

  private spawn(): Moving {
    const n = this.blocks.length;
    const top = this.top;
    const dir: 1 | -1 = n % 2 ? 1 : -1;
    const gold = n > 5 && this.rnd() < 0.12;
    const x = dir === 1 ? -top.w * 0.35 : W - top.w * 0.65;
    return { x, w: top.w, pal: n % PALETTES, gold, dir, speed: this.speedFor(n) };
  }

  /** Markaz shu oraliqda yuradi va chetlarda qaytadi. */
  private bounds(w: number): [number, number] {
    return [-w * 0.35, W - w * 0.65];
  }

  step(dtMs: number): void {
    if (this.over) return;
    this.time += dtMs;
    const c = this.cur;
    c.x += c.dir * c.speed * (dtMs / 1000);
    const [lo, hi] = this.bounds(c.w);
    if (c.x < lo) {
      c.x = lo + (lo - c.x);
      c.dir = 1;
    } else if (c.x > hi) {
      c.x = hi - (c.x - hi);
      c.dir = -1;
    }
  }

  drop(): DropResult {
    const c = this.cur;
    const top = this.top;
    const floor = this.blocks.length;
    const left = Math.max(c.x, top.x);
    const right = Math.min(c.x + c.w, top.x + top.w);
    const overlap = right - left;
    if (overlap <= 0.5) {
      this.over = true;
      this.streak = 0;
      return { kind: 'miss', floor, piece: { x: c.x, w: c.w, pal: c.pal, gold: c.gold }, gained: 0, streak: 0, widened: false };
    }
    let kind: DropKind;
    let piece: Block | null = null;
    let placed: Block;
    let widened = false;
    if (Math.abs(c.x - top.x) <= PERFECT_TOL) {
      kind = 'perfect';
      this.streak++;
      this.perfects++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      let w = top.w;
      let x = top.x;
      if (this.streak >= 2 && w < BASE_W) {
        const add = Math.min(WIDEN, BASE_W - w);
        w += add;
        x = Math.max(0, Math.min(W - w, x - add / 2));
        widened = true;
      }
      placed = { x, w, pal: c.pal, gold: c.gold };
    } else {
      kind = 'cut';
      this.streak = 0;
      placed = { x: left, w: overlap, pal: c.pal, gold: c.gold };
      piece = c.x < top.x ? { x: c.x, w: top.x - c.x, pal: c.pal, gold: c.gold } : { x: right, w: c.x + c.w - right, pal: c.pal, gold: c.gold };
    }
    let gained = 10;
    if (kind === 'perfect') gained += 5 * Math.min(this.streak, 6) + (c.gold ? 50 : 0);
    this.score += gained;
    this.blocks.push(placed);
    this.cur = this.spawn();
    return { kind, floor, piece, gained, streak: this.streak, widened };
  }
}
