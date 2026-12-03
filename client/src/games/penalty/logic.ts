/*
 * Penalti — mantiq (grafikasiz): ligalar, zarba, darvozabon sakrashi, seriya qoidalari.
 * Koordinatalar — ekran dunyosi 360×640: darvoza tekisligi GOAL, to'p nuqtasi SPOT.
 */
import { hashString, mulberry32 } from '../../shared/rng';

export const WORLD_W = 360;
export const WORLD_H = 640;
export const GOAL = { L: 55, R: 305, TOP: 196, GROUND: 296 };
export const GOAL_CX = (GOAL.L + GOAL.R) / 2;
export const SPOT = { x: 180, y: 520 };
/** Sening darvozabonning sakrash davomiyligi (s). */
export const MY_DIVE = 0.46;
export const BALL_R_GOAL = 6; // to'p darvoza tekisligida (piksel)
export const POST_W = 5;

// Darvozabon: markaz (tik turganda), tana yarim uzunligi, qo'l "qamrovi"
export const KEEPER_HALF = 37;
export const KEEPER_REACH = 11;
export const KEEPER_STAND = { x: GOAL_CX, y: GOAL.GROUND - KEEPER_HALF - 2 };
const MAX_DX = 100;

export interface Team {
  name: string;
  c1: string; // futbolka
  c2: string; // shorti / naqsh
}

export interface League {
  name: string;
  icon: string;
  teams: Team[];
  /** Raqib darvozabon: to'g'ri o'qish ehtimoli, reaksiya (s), sakrash davomiyligi (s), xato (px). */
  keeper: { read: number; react: number; dur: number; err: number };
  /** Raqib to'purar: to'p uchish vaqti (s), qayrilish kuchi, xato ehtimoli, burchakka urish ehtimoli. */
  shooter: { T: number; curve: number; miss: number; corner: number };
}

export const ME: Team = { name: 'Sen', c1: '#ffffff', c2: '#1e88e5' };

export const LEAGUES: League[] = [
  {
    name: 'Mahalla ligasi',
    icon: '🏘',
    teams: [
      { name: 'Chilonzor', c1: '#e8392f', c2: '#ffffff' },
      { name: 'Yunusobod', c1: '#ffd23f', c2: '#1e4fb0' },
      { name: 'Sergeli', c1: '#20a35a', c2: '#ffffff' },
    ],
    keeper: { read: 0.15, react: 0.22, dur: 0.6, err: 40 },
    shooter: { T: 0.92, curve: 0.35, miss: 0.12, corner: 0.3 },
  },
  {
    name: 'Viloyat kubogi',
    icon: '🏟',
    teams: [
      { name: 'Samarqand', c1: '#7fd3ff', c2: '#1d3f8a' },
      { name: 'Farg‘ona', c1: '#f39a1e', c2: '#262626' },
      { name: 'Xorazm', c1: '#8a3fd1', c2: '#ffffff' },
    ],
    keeper: { read: 0.25, react: 0.18, dur: 0.54, err: 32 },
    shooter: { T: 0.82, curve: 0.5, miss: 0.1, corner: 0.42 },
  },
  {
    name: 'Superliga',
    icon: '🏆',
    teams: [
      { name: 'Namangan', c1: '#0f8a6a', c2: '#ffffff' },
      { name: 'Qarshi', c1: '#c0392b', c2: '#f4d03f' },
      { name: 'Toshkent', c1: '#18224d', c2: '#e8b923' },
    ],
    keeper: { read: 0.34, react: 0.15, dur: 0.48, err: 25 },
    shooter: { T: 0.72, curve: 0.65, miss: 0.08, corner: 0.52 },
  },
  {
    name: 'Jahon chempionati',
    icon: '🌍',
    teams: [
      { name: 'Yaponiya', c1: '#1b3a8c', c2: '#ffffff' },
      { name: 'Braziliya', c1: '#f7d417', c2: '#1a9c3e' },
      { name: 'Argentina', c1: '#8cc4ef', c2: '#ffffff' },
    ],
    keeper: { read: 0.44, react: 0.12, dur: 0.44, err: 20 },
    shooter: { T: 0.62, curve: 0.8, miss: 0.06, corner: 0.62 },
  },
];

export const MATCHES = LEAGUES.length * 3; // 12

export function leagueOf(level: number): League {
  return LEAGUES[Math.min(LEAGUES.length - 1, Math.floor((level - 1) / 3))];
}

export function opponentOf(level: number): Team {
  return leagueOf(level).teams[(level - 1) % 3];
}

export interface Shot {
  x: number; // nishon darvoza tekisligida
  y: number;
  T: number; // uchish vaqti, s
  curve: number; // -1..1
  power: number; // 0..1
}

export type Outcome = 'goal' | 'saved' | 'post' | 'over' | 'wide';

export interface Dive {
  x: number; // darvozabon markazining maqsadi
  y: number;
  start: number; // zarbadan keyin (s); manfiy — zarbadan oldin sakragan
  dur: number;
}

const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

export function clampDive(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(GOAL_CX - MAX_DX, Math.min(GOAL_CX + MAX_DX, x)),
    y: Math.max(GOAL.TOP + 6, Math.min(KEEPER_STAND.y, y)),
  };
}

/** Darvozabon holati zarbadan t soniya keyin: markaz va burilish burchagi. */
export function keeperPose(d: Dive | null, t: number): { x: number; y: number; rot: number; k: number } {
  if (!d) return { x: KEEPER_STAND.x, y: KEEPER_STAND.y, rot: 0, k: 0 };
  const k = ease((t - d.start) / d.dur);
  const dx = d.x - KEEPER_STAND.x;
  const low = d.y > GOAL.GROUND - 55;
  const rotT = Math.sign(dx) * Math.min(low ? 1.42 : 1.15, Math.abs(dx) / 62);
  return { x: KEEPER_STAND.x + dx * k, y: KEEPER_STAND.y + (d.y - KEEPER_STAND.y) * k, rot: rotT * k, k };
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const k = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - (ax + vx * k), py - (ay + vy * k));
}

/** To'p darvoza tekisligiga yetganda nima bo'ladi. */
export function resolve(s: Shot, d: Dive | null): Outcome {
  const r = BALL_R_GOAL;
  if (s.y < GOAL.TOP - r - POST_W / 2) return 'over';
  if (s.x < GOAL.L - r - POST_W / 2 || s.x > GOAL.R + r + POST_W / 2) return 'wide';
  // shtanga yoki to'sin
  if (Math.abs(s.x - GOAL.L) < r + POST_W / 2 || Math.abs(s.x - GOAL.R) < r + POST_W / 2 || Math.abs(s.y - GOAL.TOP) < r + POST_W / 2)
    return 'post';
  const p = keeperPose(d, s.T);
  const ax = p.x + Math.sin(p.rot) * KEEPER_HALF;
  const ay = p.y - Math.cos(p.rot) * KEEPER_HALF;
  const bx = p.x - Math.sin(p.rot) * KEEPER_HALF;
  const by = p.y + Math.cos(p.rot) * KEEPER_HALF;
  // qo'llar tomoni biroz uzunroq qamrab oladi
  const reach = KEEPER_REACH + r + (Math.hypot(s.x - ax, s.y - ay) < 20 ? 4 : 0);
  return segDist(s.x, s.y, ax, ay, bx, by) < reach ? 'saved' : 'goal';
}

/**
 * Barmoq surishidan zarba: oxirgi nuqta — nishon (qisqa surishda yo'nalish darvozagacha cho'ziladi),
 * tezlik — kuch (tez = to'p tezroq, lekin aniqligi kamroq), egrilik — qayrilma.
 */
export function shotFromSwipe(pts: { x: number; y: number; t: number }[], rnd: () => number): Shot | null {
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 40 || dy > -25) return null;
  // qisqa surish: yo'nalishni darvoza chizig'igacha cho'zamiz (past zarba)
  let tx = b.x;
  let ty = b.y;
  if (b.y > GOAL.GROUND - 8) {
    const k = (GOAL.GROUND - 8 - a.y) / dy;
    tx = a.x + dx * k;
    ty = GOAL.GROUND - 8;
  }
  // kuch: oxirgi ~120 ms dagi tezlik (dunyo px / ms)
  let j = pts.length - 1;
  while (j > 0 && b.t - pts[j - 1].t < 120) j--;
  const seg = pts[Math.max(0, j - 1)];
  const sp = Math.hypot(b.x - seg.x, b.y - seg.y) / Math.max(16, b.t - seg.t);
  const power = Math.max(0, Math.min(1, (sp - 0.35) / 1.6));
  // egrilik: yo'ldagi eng uzoq og'ish (chiziqdan), ishorasi bilan
  let dev = 0;
  for (const p of pts) {
    const v = ((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
    if (Math.abs(v) > Math.abs(dev)) dev = v;
  }
  const curve = Math.max(-1, Math.min(1, -dev / 38));
  // aniqlik: kuch oshgan sari tarqoqlik ortadi
  const sigma = 3 + 16 * power * power;
  const g = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
  return {
    x: tx + g() * sigma,
    y: ty + g() * sigma * 0.8,
    T: 0.98 - 0.5 * power,
    curve: Math.abs(curve) < 0.12 ? 0 : curve,
    power,
  };
}

/** Raqib darvozabon qaror qiladi (zarba paytida). */
export function aiDive(lg: League, s: Shot, rnd: () => number): Dive | null {
  const k = lg.keeper;
  const g = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
  const read = k.read * (1 - Math.abs(s.curve) * 0.45) * (1 - s.power * 0.25);
  const r = rnd();
  let tx: number;
  let ty: number;
  if (r < read) {
    tx = s.x + g() * k.err;
    ty = s.y + KEEPER_HALF * 0.3 + g() * k.err * 0.6;
  } else if (r < read + 0.1) {
    return { ...KEEPER_STAND, start: 0, dur: 1 }; // markazda qoladi
  } else {
    // taxmin: 6 zonadan biri
    const side = rnd() < 0.5 ? -1 : 1;
    tx = GOAL_CX + side * (55 + rnd() * 45);
    ty = rnd() < 0.55 ? GOAL.GROUND - 22 : GOAL.TOP + 30;
  }
  const c = clampDive(tx, ty);
  return { x: c.x, y: c.y, start: k.react + rnd() * 0.06, dur: k.dur };
}

/** Raqib to'purar zarbasi. */
export function aiShot(lg: League, rnd: () => number): Shot {
  const s = lg.shooter;
  const T = s.T * (0.92 + rnd() * 0.16);
  const curve = (rnd() * 2 - 1) * s.curve;
  if (rnd() < s.miss) {
    const m = rnd();
    if (m < 0.4) return { x: GOAL.L + rnd() * (GOAL.R - GOAL.L), y: GOAL.TOP - 18 - rnd() * 20, T, curve, power: 0.8 };
    if (m < 0.75) return { x: rnd() < 0.5 ? GOAL.L - 16 - rnd() * 18 : GOAL.R + 16 + rnd() * 18, y: GOAL.GROUND - 10 - rnd() * 60, T, curve, power: 0.8 };
    return { x: rnd() < 0.5 ? GOAL.L : GOAL.R, y: GOAL.GROUND - 15 - rnd() * 70, T, curve, power: 0.8 };
  }
  const side = rnd() < 0.5 ? -1 : 1;
  const corner = rnd() < s.corner;
  const hx = corner ? 0.72 + rnd() * 0.18 : rnd() * 0.75;
  const hy = corner ? (rnd() < 0.5 ? 0.12 + rnd() * 0.1 : 0.7 + rnd() * 0.15) : 0.1 + rnd() * 0.7;
  return {
    x: GOAL_CX + side * hx * ((GOAL.R - GOAL.L) / 2),
    y: GOAL.GROUND - hy * (GOAL.GROUND - GOAL.TOP),
    T,
    curve,
    power: 0.6,
  };
}

/** Gol "devyatka"ga (yuqori burchak) kirdimi. */
export function isTopCorner(s: Shot): boolean {
  return Math.abs(s.x - GOAL_CX) > (GOAL.R - GOAL.L) * 0.34 && s.y < GOAL.TOP + (GOAL.GROUND - GOAL.TOP) * 0.38;
}

export type Turn = 'shoot' | 'keep';

export interface KickPoints {
  gained: number;
  labels: string[];
}

/** Seriya: har raundda avval sen urasan, keyin darvozada turasan. 5 tadan, keyin "oltin gol". */
export class Match {
  me: boolean[] = [];
  them: boolean[] = [];
  score = 0;
  saves = 0;
  rnd: () => number;
  readonly league: League;
  readonly opp: Team;

  constructor(
    readonly level: number, // 1..12, kunlik = 0
    seed: number,
  ) {
    this.rnd = mulberry32(seed);
    if (level === 0) {
      const all = LEAGUES.flatMap((l) => l.teams);
      this.opp = all[Math.floor(this.rnd() * all.length)];
      this.league = { ...LEAGUES[2], name: 'Kunlik challenge', icon: '📅' };
    } else {
      this.league = leagueOf(level);
      this.opp = opponentOf(level);
    }
  }

  static forLevel(level: number, day?: string): Match {
    const seed = level === 0 ? hashString('penalty:' + day) : (Math.random() * 2 ** 32) >>> 0;
    return new Match(level, seed);
  }

  get turn(): Turn {
    return this.me.length > this.them.length ? 'keep' : 'shoot';
  }

  get goalsMe(): number {
    return this.me.filter(Boolean).length;
  }

  get goalsThem(): number {
    return this.them.filter(Boolean).length;
  }

  get suddenDeath(): boolean {
    return this.me.length > 5 || (this.me.length === 5 && this.them.length === 5);
  }

  /** null — davom etadi; true/false — g'alaba/mag'lubiyat. */
  get result(): boolean | null {
    const gm = this.goalsMe;
    const gt = this.goalsThem;
    const m = this.me.length;
    const t = this.them.length;
    if (m <= 5 && t <= 5 && !(m === 5 && t === 5)) {
      if (gm + (5 - m) < gt) return false;
      if (gt + (5 - t) < gm) return true;
      return null;
    }
    if (m === t && gm !== gt) return gm > gt;
    return null;
  }

  /** Sening zarbang natijasi. */
  recordShot(s: Shot, o: Outcome): KickPoints {
    const goal = o === 'goal';
    this.me.push(goal);
    const labels: string[] = [];
    let gained = 0;
    if (goal) {
      gained += 100;
      if (isTopCorner(s)) {
        gained += 100;
        labels.push('Devyatka! +100');
      }
      if (Math.abs(s.curve) >= 0.4) {
        gained += 50;
        labels.push('Qayrilma! +50');
      }
    }
    this.score += gained;
    return { gained, labels };
  }

  /** Raqib zarbasi natijasi (sen darvozabon). */
  recordSave(o: Outcome): KickPoints {
    this.them.push(o === 'goal');
    if (o === 'saved') {
      this.saves++;
      this.score += 150;
      return { gained: 150, labels: [] };
    }
    return { gained: 0, labels: [] };
  }

  /** Yakun: g'alaba bonusi va yulduzlar. */
  finish(): { won: boolean; stars: number; bonus: number } {
    const won = this.result === true;
    const regMe = this.me.slice(0, 5);
    const regThem = this.them.slice(0, 5);
    const missed = regMe.filter((g) => !g).length;
    const conceded = regThem.filter(Boolean).length;
    let stars = 0;
    if (won) {
      stars = 1;
      if (missed <= 1) stars = 2;
      if (missed <= 1 && conceded <= regThem.length - 2) stars = 3;
    }
    const bonus = won ? 500 + stars * 100 : 0;
    this.score += bonus;
    return { won, stars, bonus };
  }
}
