/*
 * Shaxmat qoidalari — DOM'siz sof mantiq (brauzer, Web Worker va Node testlarida ishlaydi).
 * To'liq qoidalar: rokirovka, o'tib olish (en passant), aylanish, shax/mat/pat,
 * 50 yurish, uch marta takrorlanish va kuch yetishmasligi (durang).
 *
 * Katak: sq = qator*8 + ustun, qator 0 = "1" (oqlar tomoni), ustun 0 = "a".
 * Dona: rang*8 + tur. Oq 1..6, qora 9..14, bo'sh 0.
 * Yurish — butun son: from | to<<6 | promo<<12 | flag<<15.
 */

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;
export const WHITE = 0;
export const BLACK = 1;

export const F_EP = 1;
export const F_CASTLE = 2;
export const F_DOUBLE = 4;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const colorOf = (p: number): number => p >> 3;
export const typeOf = (p: number): number => p & 7;
export const mFrom = (m: number): number => m & 63;
export const mTo = (m: number): number => (m >> 6) & 63;
export const mPromo = (m: number): number => (m >> 12) & 7;
export const mFlag = (m: number): number => m >> 15;
const mk = (from: number, to: number, promo = 0, flag = 0): number => from | (to << 6) | (promo << 12) | (flag << 15);

const fileOf = (sq: number) => sq & 7;
const rankOf = (sq: number) => sq >> 3;

// ---------------------------------------------------------------- oldindan hisoblangan jadvallar
function targets(deltas: [number, number][]): number[][] {
  const out: number[][] = [];
  for (let sq = 0; sq < 64; sq++) {
    const list: number[] = [];
    for (const [df, dr] of deltas) {
      const f = fileOf(sq) + df;
      const r = rankOf(sq) + dr;
      if (f >= 0 && f < 8 && r >= 0 && r < 8) list.push(r * 8 + f);
    }
    out.push(list);
  }
  return out;
}
const KNIGHT_T = targets([[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]);
const KING_T = targets([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]);
const ROOK_D: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_D: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
/** RAYS[sq][yo'nalish] — o'sha tomonga ketma-ket kataklar. 0..3 to'g'ri, 4..7 diagonal. */
const RAYS: number[][][] = [];
for (let sq = 0; sq < 64; sq++) {
  RAYS.push(
    [...ROOK_D, ...BISHOP_D].map(([df, dr]) => {
      const ray: number[] = [];
      let f = fileOf(sq) + df;
      let r = rankOf(sq) + dr;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        ray.push(r * 8 + f);
        f += df;
        r += dr;
      }
      return ray;
    }),
  );
}

// Rokirovka huquqlari: bit 1 oq qisqa, 2 oq uzun, 4 qora qisqa, 8 qora uzun.
// Katakdan dona ketsa yoki shu katakka urilsa — huquq o'chadi.
const CASTLE_MASK = new Array<number>(64).fill(15);
CASTLE_MASK[4] = 15 & ~3;
CASTLE_MASK[7] = 15 & ~1;
CASTLE_MASK[0] = 15 & ~2;
CASTLE_MASK[60] = 15 & ~12;
CASTLE_MASK[63] = 15 & ~4;
CASTLE_MASK[56] = 15 & ~8;

// ---------------------------------------------------------------- Zobrist xesh (takrorlanish va bot xotirasi uchun)
let seed = 0x9e3779b9;
const rnd32 = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed >>> 0;
};
const Z_PIECE: number[][] = Array.from({ length: 15 }, () => Array.from({ length: 64 }, rnd32));
const Z_CASTLE = Array.from({ length: 16 }, rnd32);
const Z_EP = Array.from({ length: 8 }, rnd32);
const Z_TURN = rnd32();

interface Undo {
  m: number;
  cap: number;
  castle: number;
  ep: number;
  half: number;
  hash: number;
}

export class Position {
  b = new Int8Array(64);
  turn = WHITE;
  castle = 0;
  ep = -1;
  half = 0;
  full = 1;
  kings = [4, 60];
  hash = 0;
  private stack: Undo[] = [];
  /** Har yurishdan keyingi xeshlar (takrorlanishni aniqlash uchun). */
  hist: number[] = [];

  constructor(fen = START_FEN) {
    this.load(fen);
  }

  load(fen: string): void {
    const [board, turn, castle, ep, half, full] = fen.trim().split(/\s+/);
    this.b.fill(0);
    let r = 7;
    let f = 0;
    for (const ch of board) {
      if (ch === '/') {
        r--;
        f = 0;
      } else if (ch >= '1' && ch <= '8') f += Number(ch);
      else {
        const t = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1;
        const c = ch === ch.toLowerCase() ? BLACK : WHITE;
        this.b[r * 8 + f] = c * 8 + t;
        if (t === KING) this.kings[c] = r * 8 + f;
        f++;
      }
    }
    this.turn = turn === 'b' ? BLACK : WHITE;
    this.castle =
      (castle.includes('K') ? 1 : 0) | (castle.includes('Q') ? 2 : 0) | (castle.includes('k') ? 4 : 0) | (castle.includes('q') ? 8 : 0);
    this.ep = ep && ep !== '-' ? sqIndex(ep) : -1;
    this.half = Number(half) || 0;
    this.full = Number(full) || 1;
    this.stack = [];
    this.hash = this.computeHash();
    this.hist = [this.hash];
  }

  fen(): string {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 8 + f];
        if (!p) {
          empty++;
          continue;
        }
        if (empty) s += empty;
        empty = 0;
        const ch = ' pnbrqk'[typeOf(p)];
        s += colorOf(p) === WHITE ? ch.toUpperCase() : ch;
      }
      if (empty) s += empty;
      if (r) s += '/';
    }
    const c = (this.castle & 1 ? 'K' : '') + (this.castle & 2 ? 'Q' : '') + (this.castle & 4 ? 'k' : '') + (this.castle & 8 ? 'q' : '');
    return `${s} ${this.turn ? 'b' : 'w'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
  }

  clone(): Position {
    const p = new Position(this.fen());
    p.hist = [...this.hist];
    return p;
  }

  private computeHash(): number {
    let h = 0;
    for (let sq = 0; sq < 64; sq++) if (this.b[sq]) h ^= Z_PIECE[this.b[sq]][sq];
    h ^= Z_CASTLE[this.castle];
    if (this.ep >= 0) h ^= Z_EP[fileOf(this.ep)];
    if (this.turn) h ^= Z_TURN;
    return h >>> 0;
  }

  // ---------------------------------------------------------------- hujum ostidami
  attacked(sq: number, by: number): boolean {
    const b = this.b;
    // piyodalar: oq piyoda pastdan (qator-1) uradi
    const pr = by === WHITE ? rankOf(sq) - 1 : rankOf(sq) + 1;
    if (pr >= 0 && pr < 8) {
      const pawn = by * 8 + PAWN;
      const f = fileOf(sq);
      if (f > 0 && b[pr * 8 + f - 1] === pawn) return true;
      if (f < 7 && b[pr * 8 + f + 1] === pawn) return true;
    }
    const kn = by * 8 + KNIGHT;
    for (const t of KNIGHT_T[sq]) if (b[t] === kn) return true;
    const kg = by * 8 + KING;
    for (const t of KING_T[sq]) if (b[t] === kg) return true;
    const rays = RAYS[sq];
    for (let d = 0; d < 8; d++) {
      const slider1 = by * 8 + (d < 4 ? ROOK : BISHOP);
      const queen = by * 8 + QUEEN;
      for (const t of rays[d]) {
        const p = b[t];
        if (!p) continue;
        if (p === slider1 || p === queen) return true;
        break;
      }
    }
    return false;
  }

  inCheck(side = this.turn): boolean {
    return this.attacked(this.kings[side], side ^ 1);
  }

  // ---------------------------------------------------------------- yurishlar
  /** Psevdo-qonuniy yurishlar (shohni shax ostida qoldirishi mumkin). capturesOnly — faqat urishlar (bot uchun). */
  pseudo(capturesOnly = false): number[] {
    const out: number[] = [];
    const b = this.b;
    const us = this.turn;
    const them = us ^ 1;
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p || colorOf(p) !== us) continue;
      const t = typeOf(p);
      if (t === PAWN) {
        const dir = us === WHITE ? 8 : -8;
        const startR = us === WHITE ? 1 : 6;
        const lastR = us === WHITE ? 7 : 0;
        const one = sq + dir;
        const f = fileOf(sq);
        const pushPromo = (to: number) => {
          if (rankOf(to) === lastR) for (const pr of [QUEEN, KNIGHT, ROOK, BISHOP]) out.push(mk(sq, to, pr));
          else out.push(mk(sq, to));
        };
        if (!b[one] && (!capturesOnly || rankOf(one) === lastR)) {
          pushPromo(one);
          if (!capturesOnly && rankOf(sq) === startR && !b[one + dir]) out.push(mk(sq, one + dir, 0, F_DOUBLE));
        }
        for (const df of [-1, 1]) {
          if (f + df < 0 || f + df > 7) continue;
          const to = one + df;
          if (b[to] && colorOf(b[to]) === them) pushPromo(to);
          else if (to === this.ep) out.push(mk(sq, to, 0, F_EP));
        }
      } else if (t === KNIGHT || t === KING) {
        for (const to of (t === KNIGHT ? KNIGHT_T : KING_T)[sq]) {
          const q = b[to];
          if (q ? colorOf(q) === them : !capturesOnly) out.push(mk(sq, to));
        }
        if (t === KING && !capturesOnly) this.castles(sq, out);
      } else {
        const d0 = t === BISHOP ? 4 : 0;
        const d1 = t === ROOK ? 4 : 8;
        const rays = RAYS[sq];
        for (let d = d0; d < d1; d++) {
          for (const to of rays[d]) {
            const q = b[to];
            if (!q) {
              if (!capturesOnly) out.push(mk(sq, to));
              continue;
            }
            if (colorOf(q) === them) out.push(mk(sq, to));
            break;
          }
        }
      }
    }
    return out;
  }

  private castles(sq: number, out: number[]): void {
    const us = this.turn;
    const base = us === WHITE ? 0 : 56;
    if (sq !== base + 4) return;
    const b = this.b;
    const them = us ^ 1;
    const kBit = us === WHITE ? 1 : 4;
    const qBit = us === WHITE ? 2 : 8;
    if (this.castle & (kBit | qBit) && this.attacked(sq, them)) return;
    if (this.castle & kBit && !b[base + 5] && !b[base + 6] && b[base + 7] === us * 8 + ROOK) {
      if (!this.attacked(base + 5, them) && !this.attacked(base + 6, them)) out.push(mk(sq, base + 6, 0, F_CASTLE));
    }
    if (this.castle & qBit && !b[base + 3] && !b[base + 2] && !b[base + 1] && b[base] === us * 8 + ROOK) {
      if (!this.attacked(base + 3, them) && !this.attacked(base + 2, them)) out.push(mk(sq, base + 2, 0, F_CASTLE));
    }
  }

  /** Qonuniy yurishlar. */
  legal(): number[] {
    const out: number[] = [];
    for (const m of this.pseudo()) {
      this.make(m);
      if (!this.inCheck(this.turn ^ 1)) out.push(m);
      this.unmake();
    }
    return out;
  }

  make(m: number): void {
    const b = this.b;
    const from = mFrom(m);
    const to = mTo(m);
    const flag = mFlag(m);
    const p = b[from];
    const us = this.turn;
    let cap = b[to];
    let h = this.hash;
    this.stack.push({ m, cap: 0, castle: this.castle, ep: this.ep, half: this.half, hash: h });

    h ^= Z_CASTLE[this.castle];
    if (this.ep >= 0) h ^= Z_EP[fileOf(this.ep)];

    if (flag & F_EP) {
      const capSq = to + (us === WHITE ? -8 : 8);
      cap = b[capSq];
      b[capSq] = 0;
      h ^= Z_PIECE[cap][capSq];
    } else if (cap) h ^= Z_PIECE[cap][to];
    this.stack[this.stack.length - 1].cap = cap;

    b[from] = 0;
    h ^= Z_PIECE[p][from];
    const promo = mPromo(m);
    const placed = promo ? us * 8 + promo : p;
    b[to] = placed;
    h ^= Z_PIECE[placed][to];

    if (flag & F_CASTLE) {
      const rFrom = to > from ? to + 1 : to - 2;
      const rTo = to > from ? to - 1 : to + 1;
      const rook = b[rFrom];
      b[rFrom] = 0;
      b[rTo] = rook;
      h ^= Z_PIECE[rook][rFrom] ^ Z_PIECE[rook][rTo];
    }
    if (typeOf(p) === KING) this.kings[us] = to;

    this.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    this.ep = flag & F_DOUBLE ? (from + to) >> 1 : -1;
    this.half = typeOf(p) === PAWN || cap ? 0 : this.half + 1;
    if (us === BLACK) this.full++;
    this.turn = us ^ 1;

    h ^= Z_CASTLE[this.castle];
    if (this.ep >= 0) h ^= Z_EP[fileOf(this.ep)];
    h ^= Z_TURN;
    this.hash = h >>> 0;
    this.hist.push(this.hash);
  }

  unmake(): void {
    const u = this.stack.pop()!;
    this.hist.pop();
    const b = this.b;
    const m = u.m;
    const from = mFrom(m);
    const to = mTo(m);
    const flag = mFlag(m);
    this.turn ^= 1;
    const us = this.turn;
    if (us === BLACK) this.full--;
    const moved = mPromo(m) ? us * 8 + PAWN : b[to];
    b[from] = moved;
    if (flag & F_EP) {
      b[to] = 0;
      b[to + (us === WHITE ? -8 : 8)] = u.cap;
    } else b[to] = u.cap;
    if (flag & F_CASTLE) {
      const rFrom = to > from ? to + 1 : to - 2;
      const rTo = to > from ? to - 1 : to + 1;
      b[rFrom] = b[rTo];
      b[rTo] = 0;
    }
    if (typeOf(moved) === KING) this.kings[us] = from;
    this.castle = u.castle;
    this.ep = u.ep;
    this.half = u.half;
    this.hash = u.hash;
  }

  /** Bo'sh yurish (bot uchun "null move"). */
  makeNull(): void {
    this.stack.push({ m: -1, cap: 0, castle: this.castle, ep: this.ep, half: this.half, hash: this.hash });
    let h = this.hash;
    if (this.ep >= 0) h ^= Z_EP[fileOf(this.ep)];
    this.ep = -1;
    this.turn ^= 1;
    h ^= Z_TURN;
    this.hash = h >>> 0;
    this.hist.push(this.hash);
  }

  unmakeNull(): void {
    const u = this.stack.pop()!;
    this.hist.pop();
    this.turn ^= 1;
    this.ep = u.ep;
    this.hash = u.hash;
  }

  /** Shu holat oldin ham bo'lganmi (n marta). Takrorlanish faqat oxirgi "half" yurish ichida bo'lishi mumkin. */
  repetitions(): number {
    const h = this.hash;
    let n = 0;
    const lim = Math.max(0, this.hist.length - 1 - this.half);
    for (let i = this.hist.length - 1; i >= lim; i -= 2) if (this.hist[i] === h) n++;
    return n;
  }

  insufficient(): boolean {
    let minor = 0;
    const bishopsColor: number[] = [];
    for (let sq = 0; sq < 64; sq++) {
      const t = typeOf(this.b[sq]);
      if (!t || t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      minor++;
      if (t === BISHOP) bishopsColor.push((fileOf(sq) + rankOf(sq)) & 1);
    }
    if (minor <= 1) return true;
    // faqat bir xil rangdagi fillar
    return bishopsColor.length === minor && bishopsColor.every((c) => c === bishopsColor[0]);
  }
}

export type Result = {
  winner: 0 | 1 | -1;
  reason: 'mate' | 'stalemate' | 'fifty' | 'repeat' | 'material' | 'resign' | 'timeout' | 'agreed';
};

/** c tomon (nazariy jihatdan) mat qila oladimi: faqat shoh yoki shoh + bitta yengil dona bo'lsa — yo'q. */
export function canMate(pos: Position, c: number): boolean {
  let minor = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.b[sq];
    if (!p || colorOf(p) !== c) continue;
    const t = typeOf(p);
    if (t === PAWN || t === ROOK || t === QUEEN) return true;
    if (t === BISHOP || t === KNIGHT) minor++;
  }
  return minor >= 2;
}

/** Vaqti tugagan o'yinchi yutqazadi; raqibi mat qila olmasa — durang (FIDE 6.9). */
export function timeoutResult(pos: Position, flagged: number): Result {
  const other = (1 - flagged) as 0 | 1;
  return { winner: canMate(pos, other) ? other : -1, reason: 'timeout' };
}

/** O'yin tugadimi: mat, pat, durang. Yo'q bo'lsa — null. */
export function result(pos: Position, legal = pos.legal()): Result | null {
  if (!legal.length) return pos.inCheck() ? { winner: (pos.turn ^ 1) as 0 | 1, reason: 'mate' } : { winner: -1, reason: 'stalemate' };
  if (pos.half >= 100) return { winner: -1, reason: 'fifty' };
  if (pos.repetitions() >= 3) return { winner: -1, reason: 'repeat' };
  if (pos.insufficient()) return { winner: -1, reason: 'material' };
  return null;
}

// ---------------------------------------------------------------- yozuv: "e2e4", "e7e8q" va SAN ("Nf3", "exd5", "O-O")
export const sqName = (sq: number): string => 'abcdefgh'[fileOf(sq)] + (rankOf(sq) + 1);
export const sqIndex = (s: string): number => (Number(s[1]) - 1) * 8 + 'abcdefgh'.indexOf(s[0]);

export function uci(m: number): string {
  return sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? ' pnbrqk'[mPromo(m)] : '');
}

export function fromUci(pos: Position, s: string): number | null {
  return pos.legal().find((m) => uci(m) === s) ?? null;
}

const SAN_LETTER = ['', '', 'N', 'B', 'R', 'Q', 'K'];

/** Yurishni SAN ko'rinishida (yurishdan OLDINGI holatda chaqiriladi). */
export function san(pos: Position, m: number, legal = pos.legal()): string {
  const from = mFrom(m);
  const to = mTo(m);
  const p = pos.b[from];
  const t = typeOf(p);
  let s: string;
  if (mFlag(m) & F_CASTLE) s = to > from ? 'O-O' : 'O-O-O';
  else {
    const capture = !!pos.b[to] || !!(mFlag(m) & F_EP);
    if (t === PAWN) {
      s = (capture ? 'abcdefgh'[fileOf(from)] + 'x' : '') + sqName(to);
      if (mPromo(m)) s += '=' + SAN_LETTER[mPromo(m)];
    } else {
      const rivals = legal.filter((o) => o !== m && mTo(o) === to && pos.b[mFrom(o)] === p);
      let dis = '';
      if (rivals.length) {
        const sameFile = rivals.some((o) => fileOf(mFrom(o)) === fileOf(from));
        const sameRank = rivals.some((o) => rankOf(mFrom(o)) === rankOf(from));
        if (!sameFile) dis = 'abcdefgh'[fileOf(from)];
        else if (!sameRank) dis = String(rankOf(from) + 1);
        else dis = sqName(from);
      }
      s = SAN_LETTER[t] + dis + (capture ? 'x' : '') + sqName(to);
    }
  }
  pos.make(m);
  const replies = pos.legal();
  if (pos.inCheck()) s += replies.length ? '+' : '#';
  pos.unmake();
  return s;
}

/** Boshlang'ich holatdan uci yurishlar ro'yxatini qo'llash (online o'yin holati shunday saqlanadi). */
export function replay(moves: string[], fen = START_FEN): { pos: Position; ok: boolean; sans: string[]; last: number | null } {
  const pos = new Position(fen);
  const sans: string[] = [];
  let last: number | null = null;
  for (const s of moves) {
    const legal = pos.legal();
    const m = legal.find((x) => uci(x) === s);
    if (m === undefined) return { pos, ok: false, sans, last };
    sans.push(san(pos, m, legal));
    pos.make(m);
    last = m;
  }
  return { pos, ok: true, sans, last };
}

export function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of pos.pseudo()) {
    pos.make(m);
    if (!pos.inCheck(pos.turn ^ 1)) n += depth === 1 ? 1 : perft(pos, depth - 1);
    pos.unmake();
  }
  return n;
}
