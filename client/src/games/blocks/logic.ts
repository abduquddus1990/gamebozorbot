/*
 * Blok Puzzle — sof mantiq (DOM/canvas'siz): shakllar, maydon, ochko, saqlash.
 * Shu fayl alohida test qilinadi (tests: client/scripts/blocks-sim).
 */
import { hashString, mulberry32 } from '../../shared/rng';

export const SIZE = 8;

export interface Piece {
  id: string;
  cells: [number, number][]; // [x, y], chap-yuqori burchak (0,0) ga normallashtirilgan
  w: number;
  h: number;
  color: number; // palitra indeksi
}

/** Rang palitrasi (kataklar). Indeks maydonda saqlanadi: 0 = bo'sh, 1..N = rang. */
export const COLORS = ['#f26b5b', '#f5a524', '#9ccc2c', '#16b6d9', '#7c6cf2', '#e85aa8', '#2fc48d'];

// ------------------------------------------------------------------ shakllar

/** Shakl matn ko'rinishida: "#" = katak. Aylantirishlar avtomatik yasaladi. */
const BASE: { s: string; w: number; rot: boolean }[] = [
  { s: '#', w: 6, rot: false },
  { s: '##', w: 8, rot: true },
  { s: '###', w: 8, rot: true },
  { s: '####', w: 6, rot: true },
  { s: '#####', w: 3, rot: true },
  { s: '##\n##', w: 7, rot: false },
  { s: '###\n###\n###', w: 2, rot: false },
  { s: '##\n#.', w: 8, rot: true }, // 3 katakli burchak
  { s: '#.\n#.\n##', w: 5, rot: true }, // L
  { s: '.#\n.#\n##', w: 5, rot: true }, // J
  { s: '###\n.#.', w: 5, rot: true }, // T
  { s: '.##\n##.', w: 3, rot: true }, // S
  { s: '##.\n.##', w: 3, rot: true }, // Z
  { s: '#..\n#..\n###', w: 3, rot: true }, // katta burchak
];

function parse(s: string): [number, number][] {
  const out: [number, number][] = [];
  s.split('\n').forEach((line, y) => [...line].forEach((ch, x) => ch === '#' && out.push([x, y])));
  return out;
}

function normalize(cells: [number, number][]): [number, number][] {
  const mx = Math.min(...cells.map((c) => c[0]));
  const my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my] as [number, number]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

const rotate = (cells: [number, number][]): [number, number][] => normalize(cells.map(([x, y]) => [-y, x]));
const key = (cells: [number, number][]): string => cells.map((c) => c.join(',')).join(';');

interface Shape {
  id: string;
  cells: [number, number][];
  w: number;
  h: number;
  weight: number;
}

export const SHAPES: Shape[] = (() => {
  const out: Shape[] = [];
  const seen = new Set<string>();
  BASE.forEach((b, bi) => {
    let cells = normalize(parse(b.s));
    const variants: [number, number][][] = [];
    for (let r = 0; r < (b.rot ? 4 : 1); r++) {
      const k = key(cells);
      if (!seen.has(k)) {
        seen.add(k);
        variants.push(cells);
      }
      cells = rotate(cells);
    }
    // Og'irlik shakl turiga beriladi, aylantirishlar o'rtasida bo'linadi
    for (const [vi, c] of variants.entries()) {
      out.push({
        id: `${bi}.${vi}`,
        cells: c,
        w: Math.max(...c.map((p) => p[0])) + 1,
        h: Math.max(...c.map((p) => p[1])) + 1,
        weight: b.w / variants.length,
      });
    }
  });
  return out;
})();

const TOTAL_WEIGHT = SHAPES.reduce((a, s) => a + s.weight, 0);

function pickShape(r: number): Shape {
  let x = r * TOTAL_WEIGHT;
  for (const s of SHAPES) {
    x -= s.weight;
    if (x < 0) return s;
  }
  return SHAPES[SHAPES.length - 1];
}

// ------------------------------------------------------------------ maydon

export type Board = Uint8Array; // SIZE*SIZE, 0 = bo'sh

export function canPlace(board: Board, p: Piece, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x + p.w > SIZE || y + p.h > SIZE) return false;
  for (const [cx, cy] of p.cells) if (board[(y + cy) * SIZE + x + cx]) return false;
  return true;
}

export function fitsAnywhere(board: Board, p: Piece): boolean {
  for (let y = 0; y <= SIZE - p.h; y++) for (let x = 0; x <= SIZE - p.w; x++) if (canPlace(board, p, x, y)) return true;
  return false;
}

/** Qo'yilsa qaysi qator/ustunlar to'ladi (oldindan ko'rsatish uchun ham). */
export function linesAfter(board: Board, p: Piece, x: number, y: number): { rows: number[]; cols: number[] } {
  const b = board.slice();
  for (const [cx, cy] of p.cells) b[(y + cy) * SIZE + x + cx] = 1;
  const rows: number[] = [];
  const cols: number[] = [];
  for (let i = 0; i < SIZE; i++) {
    let r = true;
    let c = true;
    for (let j = 0; j < SIZE; j++) {
      if (!b[i * SIZE + j]) r = false;
      if (!b[j * SIZE + i]) c = false;
    }
    if (r) rows.push(i);
    if (c) cols.push(i);
  }
  return { rows, cols };
}

// ------------------------------------------------------------------ ochko

export const SCORE_CLEAN_BOARD = 300;
const COMBO_GRACE = 2; // shuncha yurish tozalashsiz o'tsa — kombo uziladi
const COMBO_MAX = 10;

/** k ta chiziq bir yurishda: 10, 30, 60, 100... × kombo (1, 1.5, 2 ...). */
export function clearScore(lines: number, combo: number): number {
  if (!lines) return 0;
  return Math.round(((10 * lines * (lines + 1)) / 2) * (1 + 0.5 * (Math.min(combo, COMBO_MAX) - 1)));
}

// ------------------------------------------------------------------ o'yin holati

export interface MoveResult {
  placed: number; // qo'yilgan kataklar
  rows: number[];
  cols: number[];
  cleared: number[]; // o'chgan kataklar indekslari
  gained: number;
  combo: number;
  cleanBoard: boolean;
  gameOver: boolean;
}

/** Saqlash uchun ixcham holat (localStorage). */
export interface Snapshot {
  v: 1;
  mode: string; // 'endless' | 'daily:YYYY-MM-DD'
  seed: number;
  rngState: number;
  board: number[];
  tray: (string | null)[]; // "shapeId/rang"
  score: number;
  combo: number;
  sinceClear: number;
  moves: number;
  lines: number;
  timeMs: number;
  over: boolean;
}

export class BlocksGame {
  board: Board = new Uint8Array(SIZE * SIZE);
  tray: (Piece | null)[] = [null, null, null];
  score = 0;
  combo = 0;
  moves = 0;
  lines = 0;
  timeMs = 0;
  over = false;
  private sinceClear = 0;
  private rngState: number;

  constructor(
    readonly mode: string,
    readonly seed: number,
  ) {
    this.rngState = seed >>> 0;
    this.refill();
  }

  static forMode(mode: string): BlocksGame {
    const seed = mode.startsWith('daily:') ? hashString('blocks:' + mode.slice(6)) : (Math.random() * 2 ** 32) >>> 0;
    return new BlocksGame(mode, seed);
  }

  /** Tasodifiy son: holati saqlanadi (o'yinni davom ettirganda ketma-ketlik buzilmasin). */
  private rnd(): number {
    const r = mulberry32(this.rngState)();
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    return r;
  }

  private makePiece(): Piece {
    const s = pickShape(this.rnd());
    return { id: s.id, cells: s.cells, w: s.w, h: s.h, color: 1 + Math.floor(this.rnd() * COLORS.length) };
  }

  /** 3 ta yangi shakl. Hech biri sig'masa — 3 martagacha qayta tashlanadi (arzon "o'lim" kamroq bo'lsin). */
  private refill(): void {
    for (let attempt = 0; attempt < 4; attempt++) {
      this.tray = [this.makePiece(), this.makePiece(), this.makePiece()];
      if (this.tray.some((p) => p && fitsAnywhere(this.board, p))) return;
    }
  }

  place(slot: number, x: number, y: number): MoveResult | null {
    const p = this.tray[slot];
    if (this.over || !p || !canPlace(this.board, p, x, y)) return null;

    for (const [cx, cy] of p.cells) this.board[(y + cy) * SIZE + x + cx] = p.color;
    this.tray[slot] = null;
    this.moves++;
    let gained = p.cells.length;

    const { rows, cols } = linesAfter(this.board, { ...p, cells: [] }, 0, 0);
    const clearedSet = new Set<number>();
    for (const r of rows) for (let j = 0; j < SIZE; j++) clearedSet.add(r * SIZE + j);
    for (const c of cols) for (let j = 0; j < SIZE; j++) clearedSet.add(j * SIZE + c);
    const n = rows.length + cols.length;

    if (n) {
      this.combo = this.sinceClear <= COMBO_GRACE ? this.combo + 1 : 1;
      this.sinceClear = 0;
      this.lines += n;
      for (const i of clearedSet) this.board[i] = 0;
      gained += clearScore(n, this.combo);
    } else {
      this.sinceClear++;
      if (this.sinceClear > COMBO_GRACE) this.combo = 0;
    }
    const cleanBoard = n > 0 && this.board.every((v) => v === 0);
    if (cleanBoard) gained += SCORE_CLEAN_BOARD;
    this.score += gained;

    if (this.tray.every((t) => t === null)) this.refill();
    this.over = !this.tray.some((t) => t && fitsAnywhere(this.board, t));

    return {
      placed: p.cells.length,
      rows,
      cols,
      cleared: [...clearedSet],
      gained,
      combo: n ? this.combo : 0,
      cleanBoard,
      gameOver: this.over,
    };
  }

  snapshot(): Snapshot {
    return {
      v: 1,
      mode: this.mode,
      seed: this.seed,
      rngState: this.rngState,
      board: [...this.board],
      tray: this.tray.map((p) => (p ? `${p.id}/${p.color}` : null)),
      score: this.score,
      combo: this.combo,
      sinceClear: this.sinceClear,
      moves: this.moves,
      lines: this.lines,
      timeMs: this.timeMs,
      over: this.over,
    };
  }

  static restore(s: Snapshot): BlocksGame | null {
    if (s?.v !== 1 || s.board?.length !== SIZE * SIZE) return null;
    const g = new BlocksGame(s.mode, s.seed);
    g.rngState = s.rngState >>> 0;
    g.board = Uint8Array.from(s.board);
    g.tray = s.tray.map((t) => {
      if (!t) return null;
      const [id, color] = t.split('/');
      const sh = SHAPES.find((x) => x.id === id);
      return sh ? { id, cells: sh.cells, w: sh.w, h: sh.h, color: Number(color) || 1 } : null;
    });
    Object.assign(g, {
      score: s.score | 0,
      combo: s.combo | 0,
      sinceClear: s.sinceClear | 0,
      moves: s.moves | 0,
      lines: s.lines | 0,
      timeMs: s.timeMs | 0,
      over: !!s.over,
    });
    if (g.tray.every((t) => t === null)) g.refill();
    return g;
  }
}
