/*
 * Shaxmat boti: alfa-beta (negamaks) + chuqurlashib boruvchi qidiruv, xotira jadvali (TT),
 * urishlar bo'yicha "tinchlantirish" (quiescence), killer yurishlar, null-move.
 * Daraja = chuqurlik, vaqt va "shovqin" (kuchsiz botlar ataylab xato qiladi).
 */
import { BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK, WHITE, Position, colorOf, mFlag, mFrom, mPromo, mTo, typeOf, F_EP } from './logic';

export interface BotLevel {
  name: string;
  depth: number;
  timeMs: number;
  /** Ildiz yurishlarga qo'shiladigan tasodifiy baho (santipeshka). */
  noise: number;
  /** Butunlay tasodifiy yurish ehtimoli. */
  blunder: number;
  quiesce: boolean;
}

export const LEVELS: BotLevel[] = [
  { name: 'Yangi boshlovchi', depth: 1, timeMs: 250, noise: 260, blunder: 0.22, quiesce: false },
  { name: 'Havaskor', depth: 2, timeMs: 450, noise: 90, blunder: 0.06, quiesce: true },
  { name: 'O‘rta', depth: 3, timeMs: 800, noise: 30, blunder: 0.01, quiesce: true },
  { name: 'Kuchli', depth: 5, timeMs: 1300, noise: 8, blunder: 0, quiesce: true },
  { name: 'Usta', depth: 14, timeMs: 2600, noise: 0, blunder: 0, quiesce: true },
];

const VAL = [0, 100, 320, 330, 500, 900, 0];
const MATE = 30000;
const INF = 32000;

// Dona-katak jadvallari (oqlar uchun, a8..h8 birinchi qator — o'qish oson bo'lsin deb)
// prettier-ignore
const PST: Record<number, number[]> = {
  [PAWN]: [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 22, 22,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0],
  [KNIGHT]: [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50],
  [BISHOP]: [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20],
  [ROOK]: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0],
  [QUEEN]: [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20],
  [KING]: [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20],
};
// prettier-ignore
const KING_END = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50];

/** Jadval indeksi: oq uchun katakni aks ettiramiz (jadval 8-qatordan boshlanadi). */
const pstIdx = (sq: number, color: number) => (color === WHITE ? (7 - (sq >> 3)) * 8 + (sq & 7) : sq);

/** Baho — yuruvchi tomon nuqtai nazaridan. */
export function evaluate(pos: Position): number {
  const b = pos.b;
  let mg = 0;
  let kingMg = 0;
  let kingEg = 0;
  let nonPawn = 0;
  let bishops0 = 0;
  let bishops1 = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p) continue;
    const t = typeOf(p);
    const c = colorOf(p);
    const s = c === WHITE ? 1 : -1;
    const i = pstIdx(sq, c);
    if (t === KING) {
      kingMg += s * PST[KING][i];
      kingEg += s * KING_END[i];
      continue;
    }
    if (t !== PAWN) nonPawn += VAL[t];
    if (t === BISHOP) c === WHITE ? bishops0++ : bishops1++;
    mg += s * (VAL[t] + PST[t][i]);
  }
  // endshpilda shoh markazga chiqsin
  const phase = Math.min(1, nonPawn / 3200);
  let score = mg + Math.round(kingMg * phase + kingEg * (1 - phase));
  if (bishops0 >= 2) score += 30;
  if (bishops1 >= 2) score -= 30;
  return pos.turn === WHITE ? score : -score;
}

// ---------------------------------------------------------------- xotira jadvali
const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS;
const ttKey = new Uint32Array(TT_SIZE);
const ttMove = new Int32Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Int8Array(TT_SIZE); // 1 aniq, 2 pastki chegara, 3 yuqori chegara

class Abort extends Error {}

export interface SearchResult {
  move: number;
  score: number;
  depth: number;
  nodes: number;
}

export function search(pos: Position, lv: BotLevel, rand: () => number): SearchResult {
  const roots = pos.legal();
  if (!roots.length) return { move: 0, score: 0, depth: 0, nodes: 0 };
  if (roots.length === 1) return { move: roots[0], score: 0, depth: 0, nodes: 0 };
  if (lv.blunder && rand() < lv.blunder) return { move: roots[Math.floor(rand() * roots.length)], score: 0, depth: 0, nodes: 0 };

  const deadline = Date.now() + lv.timeMs;
  let nodes = 0;
  const killers: number[][] = Array.from({ length: 64 }, () => [0, 0]);
  const history = new Int32Array(64 * 64);
  ttKey.fill(0);

  const tick = () => {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) throw new Abort();
  };

  const scoreMove = (m: number, ttm: number, ply: number): number => {
    if (m === ttm) return 1e9;
    const victim = mFlag(m) & F_EP ? PAWN : typeOf(pos.b[mTo(m)]);
    if (victim) return 1e8 + VAL[victim] * 10 - VAL[typeOf(pos.b[mFrom(m)])] / 10;
    if (mPromo(m)) return 9e7 + VAL[mPromo(m)];
    const k = killers[ply];
    if (k && (m === k[0] || m === k[1])) return 8e7;
    return history[m & 4095];
  };

  const order = (moves: number[], ttm: number, ply: number): number[] => {
    const sc = moves.map((m) => scoreMove(m, ttm, ply));
    const idx = moves.map((_, i) => i).sort((a, c) => sc[c] - sc[a]);
    return idx.map((i) => moves[i]);
  };

  const quiesce = (alpha: number, beta: number, ply: number): number => {
    tick();
    const stand = evaluate(pos);
    if (!lv.quiesce || ply > 40) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of order(pos.pseudo(true), 0, 63)) {
      pos.make(m);
      if (pos.inCheck(pos.turn ^ 1)) {
        pos.unmake();
        continue;
      }
      const s = -quiesce(-beta, -alpha, ply + 1);
      pos.unmake();
      if (s >= beta) return s;
      if (s > alpha) alpha = s;
    }
    return alpha;
  };

  const negamax = (depth: number, alpha: number, beta: number, ply: number, allowNull: boolean): number => {
    tick();
    if (ply > 0 && (pos.half >= 100 || pos.repetitions() >= 2)) return 0;
    const inCheck = pos.inCheck();
    if (inCheck) depth++; // shaxda chuqurroq qaraymiz
    if (depth <= 0) return quiesce(alpha, beta, ply);

    const slot = pos.hash & (TT_SIZE - 1);
    let ttm = 0;
    if (ttKey[slot] === pos.hash) {
      ttm = ttMove[slot];
      if (ttDepth[slot] >= depth && ply > 0) {
        const s = ttScore[slot];
        const f = ttFlag[slot];
        if (f === 1 || (f === 2 && s >= beta) || (f === 3 && s <= alpha)) return s;
      }
    }

    // Null-move: navbatni o'tkazib yuborsak ham raqib yaxshilanmasa — kesamiz
    if (allowNull && !inCheck && depth >= 3 && ply > 0 && hasPieces(pos) && evaluate(pos) >= beta) {
      pos.makeNull();
      const s = -negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
      pos.unmakeNull();
      if (s >= beta) return beta;
    }

    const a0 = alpha;
    let best = -INF;
    let bestMove = 0;
    let legal = 0;
    for (const m of order(pos.pseudo(), ttm, ply)) {
      pos.make(m);
      if (pos.inCheck(pos.turn ^ 1)) {
        pos.unmake();
        continue;
      }
      legal++;
      let s: number;
      if (legal === 1) s = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        s = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && s < beta) s = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (s > best) {
        best = s;
        bestMove = m;
      }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (!pos.b[mTo(m)] && ply < 64) {
          const k = killers[ply];
          if (k[0] !== m) {
            k[1] = k[0];
            k[0] = m;
          }
          history[m & 4095] += depth * depth;
        }
        break;
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;
    ttKey[slot] = pos.hash;
    ttMove[slot] = bestMove;
    ttScore[slot] = best;
    ttDepth[slot] = depth;
    ttFlag[slot] = best <= a0 ? 3 : best >= beta ? 2 : 1;
    return best;
  };

  // ---- ildiz: chuqurlashib boruvchi qidiruv
  let ranked = roots.map((m) => ({ m, s: 0 }));
  let doneDepth = 0;
  const exact = lv.noise > 0; // kuchsiz botlar uchun har bir yurishning aniq bahosi kerak
  for (let d = 1; d <= lv.depth; d++) {
    try {
      const next: { m: number; s: number }[] = [];
      let alpha = -INF;
      for (const { m } of ranked) {
        pos.make(m);
        const s = -negamax(d - 1, -INF, exact ? INF : -alpha, 1, true);
        pos.unmake();
        next.push({ m, s });
        if (s > alpha) alpha = s;
      }
      // barqaror tartib: eng yaxshisi oldinda
      ranked = next.sort((a, c) => c.s - a.s);
      doneDepth = d;
      if (Math.abs(ranked[0].s) > MATE - 100) break; // mat topildi
      if (Date.now() > deadline - lv.timeMs * 0.45 && d >= 2) break; // keyingi chuqurlikka vaqt yetmaydi
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      break;
    }
  }

  let pick = ranked[0];
  if (lv.noise > 0) {
    let bestV = -Infinity;
    for (const r of ranked) {
      // matni hech qachon o'tkazib yubormaymiz (yutuq/mag'lubiyat aniq bo'lsa shovqin qo'shilmaydi)
      const v = Math.abs(r.s) > MATE - 100 ? r.s : r.s + (rand() * 2 - 1) * lv.noise;
      if (v > bestV) {
        bestV = v;
        pick = r;
      }
    }
  }
  return { move: pick.m, score: pick.s, depth: doneDepth, nodes };
}

function hasPieces(pos: Position): boolean {
  const us = pos.turn;
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.b[sq];
    if (p && colorOf(p) === us) {
      const t = typeOf(p);
      if (t !== PAWN && t !== KING) return true;
    }
  }
  return false;
}
