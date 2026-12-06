/*
 * Bilyard ("Erkin piramida") — fizika, qoidalar va bot. Grafikasiz.
 *
 * Birlik: shar radiusi R = 1. Stol ichki maydoni: x ∈ [0, W], y ∈ [0, L] (uzun o'q — y).
 * DETERMINIZM: qadam funksiyalarida faqat + − × ÷ va sqrt — Android (V8) va iPhone (JSC)
 * bir xil zarbadan aynan bir xil natija oladi. Shu tufayli online o'yinda raqib zarbasi
 * mahalliy qayta hisoblanadi (yo'nalish burchak emas, vektor bo'lib yuboriladi).
 */

export const R = 1;
export const W = 26;
export const L = 52;
export const DT = 1 / 240;
const DECEL = 8.5; // dumalash ishqalanishi (R/s²)
const BALL_E = 0.95; // shar-shar urilish tiklanishi
const RAIL_E = 0.72; // bort
const STOP_V = 0.04;
export const MIN_SPEED = 6;
export const MAX_SPEED = 62;
export const WIN_SCORE = 8;
export const KITCHEN_Y = L * 0.25; // "uy": biton qo'yiladigan zona (pastki chorak)
export const FOOT = { x: W / 2, y: L * 0.72 };

// Luzalar: tushish markazi va qamrov radiusi; bort tirqishi (jag'lar)
const CG = 2.5; // burchak luzasi tirqishi (bort bo'ylab)
const MG = 1.85; // o'rta luza yarim tirqishi
export const POCKETS: { x: number; y: number; r: number }[] = [
  { x: -0.35, y: -0.35, r: 1.75 },
  { x: W + 0.35, y: -0.35, r: 1.75 },
  { x: -0.9, y: L / 2, r: 1.6 },
  { x: W + 0.9, y: L / 2, r: 1.6 },
  { x: -0.35, y: L + 0.35, r: 1.75 },
  { x: W + 0.35, y: L + 0.35, r: 1.75 },
];
/** Jag'lar — bort uchlari (nuqta to'siqlar). */
const JAWS: [number, number][] = [
  [0, CG], [CG, 0], [W - CG, 0], [W, CG],
  [0, L - CG], [CG, L], [W - CG, L], [W, L - CG],
  [0, L / 2 - MG], [0, L / 2 + MG], [W, L / 2 - MG], [W, L / 2 + MG],
];

export interface Ball {
  id: number; // 0 — biton (urish shari), 1..15
  x: number;
  y: number;
  vx: number;
  vy: number;
  on: boolean; // stolda
}

export interface Shot {
  dx: number; // birlik vektor
  dy: number;
  power: number; // 0..1
}

export interface ShotResult {
  firstHit: number; // birinchi tekkan shar (-1 — hech biri)
  potted: number[]; // tushgan sharlar (0 — biton ham bo'lishi mumkin)
  steps: number;
  /** Ixtiyoriy: tovush uchun hodisalar [tur, kuch] — 1 shar, 2 bort, 3 luza. */
  ev?: number[];
}

export type Packed = number[]; // [id, x, y, on(1/0)] × n — online/saqlash uchun

export function rack(): Ball[] {
  const balls: Ball[] = [{ id: 0, x: W / 2, y: L * 0.2, vx: 0, vy: 0, on: true }];
  let id = 1;
  const dy = Math.sqrt(3) * R + 0.004; // zich uchburchak, ozgina bo'shliq
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k <= row; k++) {
      balls.push({ id: id++, x: FOOT.x + (k - row / 2) * (2 * R + 0.004), y: FOOT.y + row * dy, vx: 0, vy: 0, on: true });
    }
  }
  return balls;
}

export const pack = (b: Ball[]): Packed => b.flatMap((q) => [q.id, q.x, q.y, q.on ? 1 : 0]);

export function unpack(p: Packed): Ball[] {
  const out: Ball[] = [];
  for (let i = 0; i + 3 < p.length; i += 4) out.push({ id: p[i], x: p[i + 1], y: p[i + 2], vx: 0, vy: 0, on: p[i + 3] === 1 });
  return out;
}

export const clone = (b: Ball[]): Ball[] => b.map((q) => ({ ...q }));

/** Zarbani boshlash: bitonga tezlik beradi. */
export function strike(balls: Ball[], s: Shot): void {
  const cue = balls[0];
  const sp = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * s.power;
  cue.vx = s.dx * sp;
  cue.vy = s.dy * sp;
}

/**
 * Bitta fizika qadami. Qaytaradi: hali harakat bormi.
 * res — natija yig'iladi (birinchi tegish, tushganlar).
 */
export function step(balls: Ball[], res: ShotResult): boolean {
  let moving = false;
  const n = balls.length;
  // 1) harakat + ishqalanish
  for (let i = 0; i < n; i++) {
    const b = balls[i];
    if (!b.on) continue;
    const v2 = b.vx * b.vx + b.vy * b.vy;
    if (v2 === 0) continue;
    const v = Math.sqrt(v2);
    const nv = v - DECEL * DT;
    if (nv <= STOP_V) {
      b.vx = 0;
      b.vy = 0;
      continue;
    }
    const k = nv / v;
    b.vx *= k;
    b.vy *= k;
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    moving = true;
  }
  // 2) shar-shar
  for (let i = 0; i < n; i++) {
    const a = balls[i];
    if (!a.on) continue;
    for (let j = i + 1; j < n; j++) {
      const b = balls[j];
      if (!b.on) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // ajratish
      const push = (2 * R - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel > 0) {
        const imp = ((1 + BALL_E) / 2) * rel;
        a.vx -= imp * nx;
        a.vy -= imp * ny;
        b.vx += imp * nx;
        b.vy += imp * ny;
        if (res.ev) res.ev.push(1, rel);
        if (res.firstHit < 0) {
          if (a.id === 0) res.firstHit = b.id;
          else if (b.id === 0) res.firstHit = a.id;
        }
      }
    }
  }
  // 3) bortlar, jag'lar, luzalar
  for (let i = 0; i < n; i++) {
    const b = balls[i];
    if (!b.on) continue;
    // luza
    for (const p of POCKETS) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) {
        pot(b, res);
        break;
      }
    }
    if (!b.on) continue;
    // stoldan chiqib ketdi (faqat tirqish orqali mumkin) — luzaga tushdi
    if (b.x < -0.8 || b.x > W + 0.8 || b.y < -0.8 || b.y > L + 0.8) {
      pot(b, res);
      continue;
    }
    // jag'lar
    for (const [jx, jy] of JAWS) {
      const dx = b.x - jx;
      const dy = b.y - jy;
      const d2 = dx * dx + dy * dy;
      if (d2 < R * R && d2 > 0) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        b.x = jx + nx * R;
        b.y = jy + ny * R;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= (1 + RAIL_E) * vn * nx;
          b.vy -= (1 + RAIL_E) * vn * ny;
        }
      }
    }
    // to'g'ri bortlar (tirqishlardan tashqari)
    const inCornerY = b.y < CG || b.y > L - CG;
    const inMidY = b.y > L / 2 - MG && b.y < L / 2 + MG;
    const inCornerX = b.x < CG || b.x > W - CG;
    if (!inCornerY && !inMidY) {
      if (b.x < R) {
        b.x = R;
        if (b.vx < 0) {
          if (res.ev) res.ev.push(2, -b.vx);
          b.vx = -b.vx * RAIL_E;
        }
      } else if (b.x > W - R) {
        b.x = W - R;
        if (b.vx > 0) {
          if (res.ev) res.ev.push(2, b.vx);
          b.vx = -b.vx * RAIL_E;
        }
      }
    }
    if (!inCornerX) {
      if (b.y < R) {
        b.y = R;
        if (b.vy < 0) {
          if (res.ev) res.ev.push(2, -b.vy);
          b.vy = -b.vy * RAIL_E;
        }
      } else if (b.y > L - R) {
        b.y = L - R;
        if (b.vy > 0) {
          if (res.ev) res.ev.push(2, b.vy);
          b.vy = -b.vy * RAIL_E;
        }
      }
    }
  }
  res.steps++;
  return moving;
}

function pot(b: Ball, res: ShotResult): void {
  b.on = false;
  b.vx = 0;
  b.vy = 0;
  res.potted.push(b.id);
  if (res.ev) res.ev.push(3, b.id);
}

/** Zarbani oxirigacha hisoblash (bot va online uchun). */
export function simulate(balls: Ball[], s: Shot, maxSteps = 240 * 25): ShotResult {
  const res: ShotResult = { firstHit: -1, potted: [], steps: 0 };
  strike(balls, s);
  while (step(balls, res) && res.steps < maxSteps);
  if (res.steps >= maxSteps) for (const b of balls) (b.vx = 0), (b.vy = 0);
  return res;
}

/** Bo'sh joy: (x,y) ga shar qo'yish mumkinmi. */
export function freeSpot(balls: Ball[], x: number, y: number, skip = -1): boolean {
  if (x < R || x > W - R || y < R || y > L - R) return false;
  for (const b of balls) if (b.on && b.id !== skip && (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) < 4.04 * R * R) return false;
  return true;
}

/** Jarima shari yoki tushgan bitonni qaytarish: nuqtaga yaqin bo'sh joy. */
export function placeNear(balls: Ball[], x: number, y: number, skip = -1): { x: number; y: number } {
  for (let r = 0; r < 30; r += 0.5) {
    for (let k = 0; k < 16; k++) {
      // burchaksiz: kvadrat atrofida aylanib qidiramiz (determinizm uchun trig yo'q)
      const t = k / 16;
      const px = x + r * (t < 0.25 ? -1 + 8 * t : t < 0.5 ? 1 : t < 0.75 ? 1 - 8 * (t - 0.5) : -1);
      const py = y + r * (t < 0.25 ? -1 : t < 0.5 ? -1 + 8 * (t - 0.25) : t < 0.75 ? 1 : 1 - 8 * (t - 0.75));
      if (freeSpot(balls, px, py, skip)) return { x: px, y: py };
    }
  }
  return { x, y };
}

// ======================================================================= qoidalar

export interface Game {
  balls: Ball[];
  score: [number, number];
  turn: 0 | 1;
  hand: boolean; // navbatdagi o'yinchi bitonni "uy"ga qo'ya oladi
  shots: [number, number];
  winner: -1 | 0 | 1;
  pottedBy: [number[], number[]];
}

export function newGame(): Game {
  return { balls: rack(), score: [0, 0], turn: 0, hand: true, shots: [0, 0], winner: -1, pottedBy: [[], []] };
}

export interface Verdict {
  foul: '' | 'miss' | 'cue';
  gained: number;
  again: boolean; // shu o'yinchi yana uradi
  penalty: number; // jarima uchun qaytarilgan shar (0 — yo'q)
}

/** Zarbadan keyin qoidalarni qo'llash (balls allaqachon zarbadan keyingi holatda). */
export function applyRules(g: Game, res: ShotResult): Verdict {
  const p = g.turn;
  g.shots[p]++;
  const objects = res.potted.filter((id) => id !== 0);
  const cueIn = res.potted.includes(0);
  let foul: Verdict['foul'] = '';
  if (res.firstHit < 0) foul = 'miss';
  if (cueIn) foul = 'cue';
  // tushgan sharlar baribir hisoblanadi (erkin piramida) — faqat jarima bo'lmasa
  let gained = 0;
  let penalty = 0;
  if (!foul) {
    gained = objects.length;
    g.score[p] += gained;
    g.pottedBy[p].push(...objects);
  } else {
    // jarimada tushganlar stolga qaytadi, ustiga bitta o'z sharing ham qaytadi
    const back = [...objects];
    if (g.pottedBy[p].length) {
      penalty = g.pottedBy[p].pop()!;
      g.score[p]--;
      back.push(penalty);
    }
    for (const id of back) {
      const b = g.balls.find((q) => q.id === id)!;
      const s = placeNear(g.balls, FOOT.x, FOOT.y, id);
      b.x = s.x;
      b.y = s.y;
      b.on = true;
    }
  }
  if (cueIn) {
    const c = g.balls[0];
    const s = placeNear(g.balls, W / 2, L * 0.2, 0);
    c.x = s.x;
    c.y = s.y;
    c.on = true;
  }
  const again = !foul && gained > 0;
  if (g.score[p] >= WIN_SCORE) g.winner = p;
  else if (!g.balls.some((b) => b.id !== 0 && b.on)) g.winner = g.score[0] >= g.score[1] ? 0 : 1;
  if (!again) g.turn = (1 - p) as 0 | 1;
  g.hand = !!foul;
  return { foul, gained, again, penalty };
}

// ======================================================================= bot

export interface BotLevel {
  name: string;
  noise: number; // yo'nalish xatosi (radian, o'rtacha)
  pick: number; // eng yaxshi variantni tanlash ehtimoli
}

export const BOTS: BotLevel[] = [
  { name: 'Oson', noise: 0.085, pick: 0.45 },
  { name: 'O‘rta', noise: 0.045, pick: 0.7 },
  { name: 'Usta', noise: 0.02, pick: 0.9 },
];

/** Bot zarbasini tanlaydi. rnd — tasodif. Ichida trig bor — natija vektor bo'lib chiqadi (determinizm shart emas). */
export function botShot(g: Game, lvl: BotLevel, rnd: () => number): Shot {
  const cue = g.balls[0];
  type Cand = { dx: number; dy: number; h: number };
  const cands: Cand[] = [];
  for (const b of g.balls) {
    if (!b.on || b.id === 0) continue;
    for (const p of POCKETS) {
      let px = p.x - b.x;
      let py = p.y - b.y;
      const pl = Math.hypot(px, py);
      px /= pl;
      py /= pl;
      const gx = b.x - px * 2 * R;
      const gy = b.y - py * 2 * R;
      let dx = gx - cue.x;
      let dy = gy - cue.y;
      const dl = Math.hypot(dx, dy);
      if (dl < 0.5) continue;
      dx /= dl;
      dy /= dl;
      const cut = dx * px + dy * py; // 1 — to'g'ri, 0 — 90°
      if (cut < 0.25) continue;
      cands.push({ dx, dy, h: cut * 3 - dl / 40 - pl / 60 + (clearPath(g.balls, cue, gx, gy, b.id) ? 1 : -2) });
    }
  }
  cands.sort((a, b) => b.h - a.h);
  let best: { s: Shot; v: number } | null = null;
  for (const c of cands.slice(0, 14)) {
    for (const power of [0.32, 0.55, 0.8]) {
      const s = { dx: c.dx, dy: c.dy, power };
      const tb = clone(g.balls);
      const res = simulate(tb, s, 240 * 12);
      const objs = res.potted.filter((id) => id !== 0).length;
      let v = objs * 10 - (res.potted.includes(0) ? 14 : 0) - (res.firstHit < 0 ? 8 : 0) + c.h * 0.5 - power;
      if (objs && !res.potted.includes(0)) v += nextChance(tb) * 2;
      if (!best || v > best.v) best = { s, v };
    }
  }
  let s: Shot;
  if (!best || rnd() > lvl.pick) {
    // xavfsiz zarba: eng yaqin sharga o'rtacha kuch bilan
    let near = g.balls.find((b) => b.on && b.id !== 0)!;
    for (const b of g.balls) if (b.on && b.id !== 0 && Math.hypot(b.x - cue.x, b.y - cue.y) < Math.hypot(near.x - cue.x, near.y - cue.y)) near = b;
    const l = Math.hypot(near.x - cue.x, near.y - cue.y) || 1;
    s = best && rnd() < 0.5 ? best.s : { dx: (near.x - cue.x) / l, dy: (near.y - cue.y) / l, power: 0.5 };
  } else s = best.s;
  // inson kabi xato
  const e = (rnd() + rnd() + rnd() - 1.5) * lvl.noise * 1.4;
  const cs = Math.cos(e);
  const sn = Math.sin(e);
  return { dx: s.dx * cs - s.dy * sn, dy: s.dx * sn + s.dy * cs, power: Math.min(1, Math.max(0, s.power + (rnd() - 0.5) * 0.08)) };
}

function clearPath(balls: Ball[], from: Ball, tx: number, ty: number, ignore: number): boolean {
  const dx = tx - from.x;
  const dy = ty - from.y;
  const l2 = dx * dx + dy * dy;
  for (const b of balls) {
    if (!b.on || b.id === 0 || b.id === ignore) continue;
    const t = Math.max(0, Math.min(1, ((b.x - from.x) * dx + (b.y - from.y) * dy) / l2));
    const cx = from.x + dx * t - b.x;
    const cy = from.y + dy * t - b.y;
    if (cx * cx + cy * cy < 4 * R * R) return false;
  }
  return true;
}

/** Keyingi zarba uchun qulay holat bormi (taxminiy). */
function nextChance(balls: Ball[]): number {
  const cue = balls[0];
  if (!cue.on) return 0;
  let best = 0;
  for (const b of balls) {
    if (!b.on || b.id === 0) continue;
    for (const p of POCKETS) {
      const px = p.x - b.x;
      const py = p.y - b.y;
      const pl = Math.hypot(px, py);
      const cx = b.x - cue.x;
      const cy = b.y - cue.y;
      const cl = Math.hypot(cx, cy);
      const cut = (cx * px + cy * py) / (pl * cl);
      best = Math.max(best, cut - cl / 60);
    }
  }
  return best;
}

/** Nishon chizig'i: biton yo'nalishda birinchi nimaga tegadi. */
export function aimTrace(balls: Ball[], dx: number, dy: number): { x: number; y: number; hit: Ball | null } {
  const cue = balls[0];
  let best = Infinity;
  let hit: Ball | null = null;
  for (const b of balls) {
    if (!b.on || b.id === 0) continue;
    const ox = b.x - cue.x;
    const oy = b.y - cue.y;
    const t = ox * dx + oy * dy;
    if (t <= 0) continue;
    const perp2 = ox * ox + oy * oy - t * t;
    if (perp2 >= 4 * R * R) continue;
    const tt = t - Math.sqrt(4 * R * R - perp2);
    if (tt < best) {
      best = tt;
      hit = b;
    }
  }
  // bort
  const tx = dx > 0 ? (W - R - cue.x) / dx : dx < 0 ? (R - cue.x) / dx : Infinity;
  const ty = dy > 0 ? (L - R - cue.y) / dy : dy < 0 ? (R - cue.y) / dy : Infinity;
  const tr = Math.min(tx, ty);
  if (tr < best) return { x: cue.x + dx * tr, y: cue.y + dy * tr, hit: null };
  return { x: cue.x + dx * best, y: cue.y + dy * best, hit };
}
