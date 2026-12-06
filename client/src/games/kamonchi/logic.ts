/*
 * Kamonchi — ballistika, darajalar, ochko (grafikasiz).
 * Koordinatalar (metr): x — o'ngga, y — yuqoriga, z — oldinga MANFIY (nishon z = −dist). Kamonchi ko'zi (0, EYE, 0).
 */
import { hashString, mulberry32 } from '../../shared/rng';

export const EYE = 1.6;
export const SPEED = 72; // o'q tezligi (to'liq tortilganda), m/s
export const GRAV = 3.2; // o'yin og'irligi (haqiqiydan yumshoq — nishon ko'rinishda qoladi)
export const FACE_R = 0.61; // nishon yuzi radiusi (122 sm)
export const RING = FACE_R / 10;
export const CENTER_Y = 1.3; // nishon markazi balandligi

export interface Bonus {
  kind: 'qovun' | 'shar';
  x: number;
  y: number;
  r: number;
  color: string;
}

export interface Level {
  id: number; // 1..15, kunlik 0, duel −1
  dist: number;
  arrows: number;
  wind: number[]; // har bir o'q uchun shamol (m/s², + o'ngga)
  move: number; // nishon harakati amplitudasi (m)
  moveSpeed: number; // rad/s
  bonus: Bonus[];
  guide: boolean; // o'rgatuvchi: tushish nuqtasi ko'rsatiladi
  stars: [number, number, number];
}

const BALLOON = ['#ff4d6d', '#ffd23f', '#3ad4ff', '#7cff7a', '#b388ff'];

export function makeLevel(id: number, seed?: number): Level {
  const rnd = mulberry32(seed ?? id * 7919);
  if (id <= 0) {
    // kunlik (0) / duel (−1): o'rta qiyinlik, tasodifiy shamol
    const arrows = id === 0 ? 10 : 5;
    const dist = id === 0 ? 50 + Math.floor(rnd() * 25) : 45 + Math.floor(rnd() * 20);
    const wind = Array.from({ length: arrows }, () => Math.round((rnd() * 2 - 1) * 2.4 * 10) / 10);
    return { id, dist, arrows, wind, move: id === 0 ? 0.6 : 0, moveSpeed: 0.8, bonus: id === 0 ? bonusSet(rnd, 2) : [], guide: false, stars: [0, 0, 0] };
  }
  const t = (id - 1) / 14; // 0..1
  const dist = Math.round(18 + t * 72);
  const windMax = id <= 1 ? 0 : 0.4 + t * 2.8;
  const wind = Array.from({ length: 5 }, () => Math.round((rnd() * 2 - 1) * windMax * 10) / 10);
  const move = id >= 4 && id % 3 !== 2 ? 0.3 + t * 1.0 : 0;
  const bonus = id >= 5 && id % 2 === 1 ? bonusSet(rnd, id >= 11 ? 2 : 1) : [];
  return {
    id,
    dist,
    arrows: 5,
    wind,
    move,
    moveSpeed: 0.6 + t * 0.9,
    bonus,
    guide: id <= 3,
    stars: [Math.round(22 + t * 0), 34, 42],
  };
}

function bonusSet(rnd: () => number, n: number): Bonus[] {
  const out: Bonus[] = [];
  const slots = [
    [-1.6, 2.1],
    [1.6, 2.2],
    [-1.4, 0.6],
    [1.5, 0.7],
  ];
  for (let k = 0; k < n; k++) {
    const [x, y] = slots[Math.floor(rnd() * slots.length)];
    if (out.some((b) => b.x === x)) continue;
    const qovun = rnd() < 0.5;
    out.push(qovun ? { kind: 'qovun', x, y, r: 0.24, color: '#2f8f3a' } : { kind: 'shar', x, y: y + 0.3, r: 0.28, color: BALLOON[Math.floor(rnd() * BALLOON.length)] });
  }
  return out;
}

export const LEVELS = Array.from({ length: 15 }, (_, i) => makeLevel(i + 1));

export function dailyLevel(day: string): Level {
  return makeLevel(0, hashString('kamonchi:' + day));
}

export function duelLevel(roomId: string): Level {
  return makeLevel(-1, hashString('kamonchi-duel:' + roomId));
}

export interface Aim {
  yaw: number; // radian, + o'ngga
  pitch: number; // radian, + yuqoriga
  power: number; // 0..1 (kamon qanchalik tortilgan)
}

export function velocity(a: Aim): [number, number, number] {
  const v = SPEED * (0.45 + 0.55 * a.power);
  const cp = Math.cos(a.pitch);
  return [Math.sin(a.yaw) * cp * v, Math.sin(a.pitch) * v, -Math.cos(a.yaw) * cp * v];
}

/** Nishon markazining x o'rni t vaqtda (harakatlanuvchi nishon). */
export function targetX(lv: Level, t: number, phase = 0): number {
  return lv.move ? Math.sin(t * lv.moveSpeed + phase) * lv.move : 0;
}

export interface Flight {
  pts: [number, number, number][]; // traektoriya (har 1/60 s)
  hit: 'face' | 'bonus' | 'ground' | 'miss';
  x: number; // nishon tekisligidagi nuqta (nishon markaziga nisbatan — face uchun)
  y: number;
  t: number; // uchish vaqti
  score: number;
  bonusIdx: number;
  tx: number; // o'sha paytdagi nishon markazi x
}

/** O'qni uchirish. clock — o'q qo'yib yuborilgan paytdagi nishon vaqti (harakatlanuvchi nishon uchun). */
export function fly(lv: Level, a: Aim, wind: number, clock: number, phase = 0): Flight {
  let [vx, vy, vz] = velocity(a);
  let x = 0.18;
  let y = EYE - 0.1;
  let z = -0.5;
  const pts: [number, number, number][] = [[x, y, z]];
  const dt = 1 / 240;
  let t = 0;
  const plane = -lv.dist;
  while (t < 6) {
    const nz = z + vz * dt;
    if (nz <= plane) {
      // tekislikni kesib o'tdi — aniq nuqta
      const k = (plane - z) / (nz - z);
      x += vx * dt * k;
      y += vy * dt * k;
      t += dt * k;
      z = plane;
      pts.push([x, y, z]);
      const tx = targetX(lv, clock + t, phase);
      for (let i = 0; i < lv.bonus.length; i++) {
        const b = lv.bonus[i];
        if ((x - b.x) ** 2 + (y - b.y) ** 2 < (b.r + 0.03) ** 2) return { pts, hit: 'bonus', x, y, t, score: 15, bonusIdx: i, tx };
      }
      const dx = x - tx;
      const dy = y - CENTER_Y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= FACE_R) return { pts, hit: 'face', x: dx, y: dy, t, score: Math.max(1, 10 - Math.floor(d / RING)), bonusIdx: -1, tx };
      // nishondan o'tib ketdi — orqadagi pichan uyumiga yoki yerga
      return { pts: extend(pts, x, y, z, vx, vy, vz, wind), hit: 'miss', x, y, t, score: 0, bonusIdx: -1, tx };
    }
    vx += wind * dt;
    vy -= GRAV * dt;
    x += vx * dt;
    y += vy * dt;
    z = nz;
    t += dt;
    if (Math.round(t * 240) % 4 === 0) pts.push([x, y, z]);
    if (y <= 0.02) return { pts, hit: 'ground', x, y: 0, t, score: 0, bonusIdx: -1, tx: targetX(lv, clock + t, phase) };
  }
  return { pts, hit: 'miss', x, y, t, score: 0, bonusIdx: -1, tx: 0 };
}

function extend(pts: [number, number, number][], x: number, y: number, z: number, vx: number, vy: number, vz: number, wind: number): [number, number, number][] {
  const dt = 1 / 60;
  for (let k = 0; k < 20 && y > 0.02 && z > -400; k++) {
    vx += wind * dt;
    vy -= GRAV * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    pts.push([x, Math.max(0.02, y), z]);
  }
  return pts;
}

/** O'rgatuvchi: qayerga tushadi (nishon tekisligida, harakatsiz deb). */
export function predict(lv: Level, a: Aim, wind: number): { x: number; y: number } | null {
  const f = fly({ ...lv, bonus: [], move: 0 }, a, wind, 0);
  if (f.hit === 'ground') return null;
  // face — nishon markaziga nisbatan; miss — tekislikdagi mutlaq nuqta
  return f.hit === 'face' ? { x: f.x + f.tx, y: f.y + CENTER_Y } : { x: f.x, y: f.y };
}

export function starsFor(lv: Level, total: number): number {
  return total >= lv.stars[2] ? 3 : total >= lv.stars[1] ? 2 : total >= lv.stars[0] ? 1 : 0;
}

/** Nishonga olishning "sokin" nuqtasi: markazga to'g'ri qarab tursa. */
export function aimAtCenter(lv: Level): Aim {
  return { yaw: 0, pitch: Math.atan2(CENTER_Y - EYE, lv.dist), power: 1 };
}
