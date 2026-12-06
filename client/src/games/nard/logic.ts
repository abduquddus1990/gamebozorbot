/*
 * Uzun nard — qoidalar, yurishlar generatori va bot (grafikasiz).
 *
 * Doska: 24 nuqta (mutlaq 0..23). Har o'yinchining o'z yo'li 0..23:
 *   0-o'yinchi (oq): mutlaq = yo'l;          bosh — 0, uy — yo'l 18..23.
 *   1-o'yinchi (qora): mutlaq = (yo'l+12)%24; bosh — 12.
 * Ikkalasi bir yo'nalishda yuradi. Raqib turgan nuqtaga tushib bo'lmaydi (urish yo'q).
 * Bir yurishda boshdan faqat bitta dona (birinchi yurishda 6-6, 4-4, 3-3 — ikkita).
 * Raqibning oldida birorta ham donasi bo'lmagan 6 talik to'siq qurish mumkin emas.
 */

export const N = 24;
export const CHECKERS = 15;
export const OFF = 24; // yo'l bo'yicha "chiqarildi"

export interface Pos {
  /** pts[abs] = donalar soni: + oq (0), − qora (1). */
  pts: number[];
  off: [number, number];
  turn: 0 | 1;
  first: [boolean, boolean]; // o'yinchining birinchi yurishimi (bosh istisnosi uchun)
}

export interface Move {
  from: number; // yo'l indeksi (o'yinchi yo'li)
  to: number; // yo'l indeksi yoki OFF
  die: number;
}

export const absOf = (p: 0 | 1, path: number): number => (p === 0 ? path : (path + 12) % N);
export const pathOf = (p: 0 | 1, abs: number): number => (p === 0 ? abs : (abs + 12) % N);

export function initial(): Pos {
  const pts = new Array(N).fill(0);
  pts[0] = CHECKERS;
  pts[12] = -CHECKERS;
  return { pts, off: [0, 0], turn: 0, first: [true, true] };
}

export const clonePos = (s: Pos): Pos => ({ pts: [...s.pts], off: [...s.off], turn: s.turn, first: [...s.first] });

/** O'yinchining donalari soni mutlaq nuqtada (manfiy emas). */
export function mine(s: Pos, p: 0 | 1, abs: number): number {
  const v = s.pts[abs];
  return p === 0 ? Math.max(0, v) : Math.max(0, -v);
}

function theirs(s: Pos, p: 0 | 1, abs: number): number {
  return mine(s, (1 - p) as 0 | 1, abs);
}

function allHome(s: Pos, p: 0 | 1): boolean {
  let n = s.off[p];
  for (let path = 18; path < N; path++) n += mine(s, p, absOf(p, path));
  return n === CHECKERS;
}

/** 6 talik to'siq tekshiruvi: p o'yinchi qurgan blok oldida raqib donasi bo'lmasa — taqiqlangan. */
function illegalPrime(s: Pos, p: 0 | 1): boolean {
  const q = (1 - p) as 0 | 1;
  let run = 0;
  for (let abs = 0; abs < N * 2; abs++) {
    const a = abs % N;
    if (mine(s, p, a) > 0) {
      run++;
      if (run >= 6) {
        // blok oxiri a; raqib yo'lida blokdan keyin (oldinda) donasi bormi
        const endPath = pathOf(q, a);
        let ahead = false;
        for (let path = endPath + 1; path < N; path++) if (mine(s, q, absOf(q, path)) > 0) ahead = true;
        if (s.off[q] > 0) ahead = true;
        if (!ahead) return true;
      }
    } else run = 0;
    if (abs >= N && run === 0) break;
  }
  return false;
}

/** Boshdan nechta dona olish mumkin: birinchi yurishda 6-6, 4-4, 3-3 bo'lsa — 2, aks holda 1. */
export function headLimit(s: Pos, dice: [number, number]): number {
  return s.first[s.turn] && dice[0] === dice[1] && (dice[0] === 6 || dice[0] === 4 || dice[0] === 3) ? 2 : 1;
}

function canMove(s: Pos, p: 0 | 1, from: number, die: number, headUsed: number, limit: number): Move | null {
  const fa = absOf(p, from);
  if (mine(s, p, fa) === 0) return null;
  if (from === 0 && headUsed >= limit) return null;
  const to = from + die;
  if (to < N) {
    if (theirs(s, p, absOf(p, to)) > 0) return null;
    return { from, to, die };
  }
  // chiqarish
  if (!allHome(s, p)) return null;
  if (to === N) return { from, to: OFF, die };
  // katta zar: orqaroqda (yo'l bo'yicha kichikroq, uyda) dona bo'lmasa
  for (let path = 18; path < from; path++) if (mine(s, p, absOf(p, path)) > 0) return null;
  return { from, to: OFF, die };
}

export function apply(s: Pos, p: 0 | 1, m: Move): Pos {
  const n = clonePos(s);
  const sign = p === 0 ? 1 : -1;
  n.pts[absOf(p, m.from)] -= sign;
  if (m.to === OFF) n.off[p]++;
  else n.pts[absOf(p, m.to)] += sign;
  return n;
}

export interface Seq {
  moves: Move[];
  end: Pos;
}

/**
 * Barcha ruxsat etilgan to'liq yurishlar (maksimal zar ishlatilgan, bitta bo'lsa — kattasi).
 * Natija pozitsiyalari bo'yicha takrorlar olib tashlanadi.
 */
export function legalSeqs(s: Pos, dice: [number, number]): Seq[] {
  const p = s.turn;
  const dbl = dice[0] === dice[1];
  const orders: number[][] = dbl ? [[dice[0], dice[0], dice[0], dice[0]]] : [[dice[0], dice[1]], [dice[1], dice[0]]];
  const out = new Map<string, Seq>();
  const limit = headLimit(s, dice);
  let best = 0;
  let bestDie = 0;
  const dfs = (cur: Pos, rest: number[], moves: Move[], headUsed: number) => {
    let any = false;
    if (rest.length) {
      const die = rest[0];
      const tried = new Set<number>();
      for (let from = 0; from < N; from++) {
        if (tried.has(from)) continue;
        const m = canMove(cur, p, from, die, headUsed, limit);
        if (!m) continue;
        const nx = apply(cur, p, m);
        if (illegalPrime(nx, p)) continue;
        tried.add(from);
        any = true;
        dfs(nx, rest.slice(1), [...moves, m], headUsed + (from === 0 ? 1 : 0));
      }
    }
    if (!any) {
      const used = moves.length;
      const maxDie = used ? Math.max(...moves.map((m) => m.die)) : 0;
      if (used > best || (used === best && maxDie > bestDie)) {
        best = used;
        bestDie = maxDie;
        out.clear();
      }
      if (used === best && maxDie === bestDie) {
        const key = cur.pts.join(',') + '|' + cur.off.join(',');
        if (!out.has(key)) out.set(key, { moves, end: cur });
      }
    }
  };
  for (const o of orders) dfs(s, o, [], 0);
  return [...out.values()];
}

/** Yurish tugadi: navbat almashadi. */
export function endTurn(s: Pos): Pos {
  const n = clonePos(s);
  n.first[s.turn] = false;
  n.turn = (1 - s.turn) as 0 | 1;
  return n;
}

export function winner(s: Pos): -1 | 0 | 1 {
  return s.off[0] === CHECKERS ? 0 : s.off[1] === CHECKERS ? 1 : -1;
}

/** Mars: g'olib hammasini chiqardi, yutqazgan birorta ham chiqarmagan. */
export const isMars = (s: Pos, w: 0 | 1): boolean => s.off[(1 - w) as 0 | 1] === 0;

/** Pip: chiqishgacha qolgan qadamlar yig'indisi. */
export function pips(s: Pos, p: 0 | 1): number {
  let t = 0;
  for (let path = 0; path < N; path++) t += mine(s, p, absOf(p, path)) * (N - path);
  return t;
}

// ======================================================================= bot

export interface BotLevel {
  name: string;
  noise: number;
  top: number; // eng yaxshi nechta variantdan tasodifiy tanlaydi
}

export const BOTS: BotLevel[] = [
  { name: 'Oson', noise: 22, top: 4 },
  { name: 'O‘rta', noise: 8, top: 2 },
  { name: 'Usta', noise: 0, top: 1 },
];

/** Pozitsiya bahosi p o'yinchi uchun (katta — yaxshi). */
export function evaluate(s: Pos, p: 0 | 1): number {
  const q = (1 - p) as 0 | 1;
  let v = (pips(s, q) - pips(s, p)) * 1.0;
  v += s.off[p] * 6 - s.off[q] * 6;
  // boshda ko'p dona — yomon (rivojlanmagan)
  v -= Math.max(0, mine(s, p, absOf(p, 0)) - 1) * 1.6;
  // raqib yo'lidagi to'siqlar (o'z nuqtalari) — yaxshi, ayniqsa ketma-ket
  let run = 0;
  for (let path = 0; path < N; path++) {
    const a = absOf(p, path);
    const c = mine(s, p, a);
    if (c > 0) {
      run++;
      // raqibning birinchi yarmidagi (uning boshiga yaqin) nuqtalar — kuchli to'siq
      const qp = pathOf(q, a);
      v += qp < 12 ? 1.4 : 0.6;
      v += Math.min(run, 5) * 0.8;
      if (c > 4) v -= (c - 4) * 0.6; // bir joyga uyib tashlash
    } else run = 0;
  }
  // uyga yaqin olib kelish
  for (let path = 12; path < N; path++) v += mine(s, p, absOf(p, path)) * 0.15;
  return v;
}

export function botPick(s: Pos, dice: [number, number], lvl: BotLevel, rnd: () => number): Seq | null {
  const seqs = legalSeqs(s, dice);
  if (!seqs.length || !seqs[0].moves.length) return null;
  const p = s.turn;
  const scored = seqs.map((q) => ({ q, v: evaluate(q.end, p) + (rnd() - 0.5) * lvl.noise }));
  scored.sort((a, b) => b.v - a.v);
  const k = Math.min(scored.length, lvl.top);
  return scored[Math.floor(rnd() * k)].q;
}

export function roll(rnd: () => number): [number, number] {
  return [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)];
}

// ======================================================================= interfeys uchun: qadamma-qadam

/** Shu holatdan qolgan zarlar bilan ko'pi bilan nechta yurish qilish mumkin (va eng katta ishlatilgan zar). */
function maxUsable(s: Pos, p: 0 | 1, rest: number[], headUsed: number, depthLimit: number, limit: number): [number, number] {
  if (!rest.length || depthLimit === 0) return [0, 0];
  let best: [number, number] = [0, 0];
  const seen = new Set<number>();
  for (let i = 0; i < rest.length; i++) {
    const die = rest[i];
    if (seen.has(die)) continue;
    seen.add(die);
    const others = [...rest.slice(0, i), ...rest.slice(i + 1)];
    for (let from = 0; from < N; from++) {
      const m = canMove(s, p, from, die, headUsed, limit);
      if (!m) continue;
      const nx = apply(s, p, m);
      if (illegalPrime(nx, p)) continue;
      const [c, d] = maxUsable(nx, p, others, headUsed + (from === 0 ? 1 : 0), depthLimit - 1, limit);
      const cand: [number, number] = [c + 1, Math.max(die, d)];
      if (cand[0] > best[0] || (cand[0] === best[0] && cand[1] > best[1])) best = cand;
      if (best[0] === rest.length && best[1] === Math.max(...rest)) return best;
    }
  }
  return best;
}

export interface TurnPlan {
  need: number; // jami nechta yurish bo'lishi kerak
  needDie: number; // bitta yurish bo'lsa — qaysi zar (katta)
  limit: number; // boshdan olish chegarasi
}

export function planTurn(s: Pos, dice: [number, number]): TurnPlan {
  const rest = dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [...dice];
  const limit = headLimit(s, dice);
  const [need, needDie] = maxUsable(s, s.turn, rest, 0, 4, limit);
  return { need, needDie, limit };
}

/** Hozirgi holatda qilish mumkin bo'lgan keyingi yurishlar (to'liq yurish maksimal bo'lib qolishi sharti bilan). */
export function nextMoves(s: Pos, rest: number[], headUsed: number, doneCount: number, plan: TurnPlan): Move[] {
  const p = s.turn;
  const left = plan.need - doneCount;
  if (left <= 0) return [];
  const out: Move[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rest.length; i++) {
    const die = rest[i];
    if (plan.need === 1 && die !== plan.needDie) continue;
    const others = [...rest.slice(0, i), ...rest.slice(i + 1)];
    for (let from = 0; from < N; from++) {
      const m = canMove(s, p, from, die, headUsed, plan.limit);
      if (!m) continue;
      const key = `${m.from}>${m.to}:${die}`;
      if (seen.has(key)) continue;
      const nx = apply(s, p, m);
      if (illegalPrime(nx, p)) continue;
      const [c] = maxUsable(nx, p, others, headUsed + (from === 0 ? 1 : 0), left - 1, plan.limit);
      if (c + 1 >= left) {
        seen.add(key);
        out.push(m);
      }
    }
  }
  return out;
}

export function restDice(dice: [number, number]): number[] {
  return dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [...dice];
}
