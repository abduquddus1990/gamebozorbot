/*
 * Chitir somsa — "qozonga tashlash" merge o'yini: mantiq va fizika (DOM/canvas'siz, alohida test qilinadi).
 * Doiralar fizikasi: tortishish, devor/tub, doira-doira to'qnashuv (pozitsiya bo'yicha tuzatish), qo'shilish.
 */
import { hashString, mulberry32 } from '../../shared/rng';

/** Zanjir: har bir pog'ona — o'z o'lchami (radius, dunyo birligida) va ochkosi. */
export const TIERS: { name: string; r: number; score: number }[] = [
  { name: 'Bug‘doy', r: 15, score: 1 },
  { name: 'Un', r: 19, score: 3 },
  { name: 'Xamir', r: 24, score: 6 },
  { name: 'Zuvala', r: 29, score: 10 },
  { name: 'Non', r: 35, score: 15 },
  { name: 'Patir', r: 41, score: 21 },
  { name: 'Somsa', r: 48, score: 28 },
  { name: 'Tandir somsa', r: 55, score: 36 },
  { name: 'Chitir somsa', r: 63, score: 45 },
  { name: 'Osh', r: 72, score: 55 },
  { name: 'To‘y oshi', r: 82, score: 66 },
];
export const TOP = TIERS.length - 1;
export const SCORE_TOP_MERGE = 500; // ikkita To'y oshi qo'shilsa

// Qozon (dunyo birliklarida). Ichki eni 340, tubi 560; DANGER — xavf chizig'i
export const WORLD_W = 360;
export const WORLD_H = 640;
export const POT_L = 10;
export const POT_R = 350;
export const POT_BOTTOM = 600;
export const DANGER_Y = 150;
export const DROP_Y = 92;
export const DANGER_MS = 2200; // xavf chizig'idan yuqorida shuncha turgan narsa — o'yin tugaydi

const GRAVITY = 1400;
const DAMP = 0.995;
// 60 Hz x 10 iteratsiya: uyum barqaror (botish ~20-40%), telefonga yengil (~0.5 mln juftlik/s)
const ITER = 10;
export const PHYSICS_DT = 1 / 60;
const COMBO_MAX_MULT = 3;
const MAX_ITEMS = 90;

export interface Item {
  id: number;
  t: number; // pog'ona
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number; // burilish burchagi (dumalash ko'rinishi)
  born: number; // yaratilgan vaqt (o'yin vaqti, ms) — "puf" animatsiyasi
  above: number; // xavf chizig'idan yuqorida qancha turdi (ms)
}

export interface MergeEvent {
  t: number; // yangi pog'ona (TOP+1 = ikki To'y oshi yo'qoldi)
  x: number;
  y: number;
  gained: number;
  combo: number;
  first: boolean; // shu o'yinda (yoki umuman) birinchi marta ochilgan pog'ona
}

export interface Snapshot {
  v: 1;
  mode: string;
  seed: number;
  rng: number;
  items: [number, number, number][]; // t, x, y
  score: number;
  next: number;
  cur: number;
  best: number; // eng katta ochilgan pog'ona
  timeMs: number;
  drops: number;
}

export class SomsaGame {
  items: Item[] = [];
  score = 0;
  cur: number; // qo'ldagi (tashlanadigan)
  next: number; // keyingisi
  best = 0;
  over = false;
  time = 0; // ms
  drops = 0;
  combo = 0;
  private comboT = 0;
  private nextId = 1;
  private rngState: number;
  private dropCooldown = 0;

  constructor(
    readonly mode: string,
    readonly seed: number,
  ) {
    this.rngState = seed >>> 0;
    this.cur = this.roll();
    this.next = this.roll();
  }

  static forMode(mode: string): SomsaGame {
    const seed = mode.startsWith('daily:') ? hashString('somsa:' + mode.slice(6)) : (Math.random() * 2 ** 32) >>> 0;
    return new SomsaGame(mode, seed);
  }

  private rnd(): number {
    const r = mulberry32(this.rngState)();
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    return r;
  }

  /** Tashlanadigan narsa: faqat birinchi 5 pog'onadan, kichiklari tez-tez. */
  private roll(): number {
    const w = [30, 26, 20, 14, 10];
    let x = this.rnd() * 100;
    for (let i = 0; i < w.length; i++) {
      x -= w[i];
      if (x < 0) return i;
    }
    return 0;
  }

  get canDrop(): boolean {
    return !this.over && this.dropCooldown <= 0 && this.items.length < MAX_ITEMS;
  }

  /** Qo'ldagi narsani x nuqtaga tashlash. */
  drop(x: number): Item | null {
    if (!this.canDrop) return null;
    const r = TIERS[this.cur].r;
    const it: Item = {
      id: this.nextId++,
      t: this.cur,
      x: Math.max(POT_L + r, Math.min(POT_R - r, x)),
      y: DROP_Y,
      vx: 0,
      vy: 120,
      a: 0,
      born: this.time,
      above: 0,
    };
    this.items.push(it);
    this.cur = this.next;
    this.next = this.roll();
    this.drops++;
    this.dropCooldown = 450;
    return it;
  }

  /** Bir qadam (dt soniya). Qaytaradi: shu qadamdagi qo'shilishlar. */
  step(dt: number, seen: Set<number>): MergeEvent[] {
    if (this.over) return [];
    const ms = dt * 1000;
    this.time += ms;
    this.dropCooldown -= ms;
    this.comboT -= ms;
    if (this.comboT <= 0) this.combo = 0;

    for (const it of this.items) {
      it.vy += GRAVITY * dt;
      it.vx *= DAMP;
      it.vy *= DAMP;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
    }

    const events: MergeEvent[] = [];
    for (let k = 0; k < ITER; k++) {
      // doira-doira
      const n = this.items.length;
      for (let i = 0; i < n; i++) {
        const a = this.items[i];
        if (a.t < 0) continue; // shu qadamda qo'shilib ketgan
        for (let j = i + 1; j < n; j++) {
          const b = this.items[j];
          if (b.t < 0 || a.t < 0) continue;
          const ra = TIERS[a.t].r;
          const rb = TIERS[b.t].r;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          const min = ra + rb;
          if (d2 >= min * min || d2 === 0) continue;
          const d = Math.sqrt(d2);
          // bir xil — qo'shiladi (yangi tushganlari bir zumda emas, biroz "o'tirib" olsin)
          if (a.t === b.t && this.time - a.born > 60 && this.time - b.born > 60) {
            events.push(this.merge(a, b, seen));
            continue;
          }
          const nx = dx / d;
          const ny = dy / d;
          const overlap = min - d;
          // og'irlik: kattasi kamroq suriladi
          // Teng taqsimlash: og'irlik bo'yicha taqsimlaganda kichik narsalar kattalar orasida
          // siqilib, ularning ichiga botib ketardi (sinovda ~100%); teng — ~20-40%.
          const ka = 0.5;
          const kb = 0.5;
          a.x -= nx * overlap * ka;
          a.y -= ny * overlap * ka;
          b.x += nx * overlap * kb;
          b.y += ny * overlap * kb;
          // tezlik: yaqinlashish komponentini so'ndiramiz (biroz sakrash bilan)
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) {
            const imp = -rv * 1.15;
            a.vx -= imp * nx * ka;
            a.vy -= imp * ny * ka;
            b.vx += imp * nx * kb;
            b.vy += imp * ny * kb;
          }
        }
      }
      // devor va tub — OXIRIDA: doiralar bir-birini itarib devorga kiritib qo'ymasin
      for (const it of this.items) {
        if (it.t < 0) continue;
        const r = TIERS[it.t].r;
        if (it.x - r < POT_L) {
          it.x = POT_L + r;
          if (it.vx < 0) it.vx *= -0.3;
        } else if (it.x + r > POT_R) {
          it.x = POT_R - r;
          if (it.vx > 0) it.vx *= -0.3;
        }
        if (it.y + r > POT_BOTTOM) {
          it.y = POT_BOTTOM - r;
          if (it.vy > 0) it.vy *= -0.2;
          it.vx *= 0.96; // tubda ishqalanish
        }
      }
      if (events.length) this.items = this.items.filter((x) => x.t >= 0);
    }

    // dumalash ko'rinishi; sekin harakatlanayotganini "uxlatamiz" — uyum titramasin
    for (const it of this.items) {
      it.a += (it.vx * dt) / TIERS[it.t].r;
      if (Math.abs(it.vx) < 12 && Math.abs(it.vy) < 25) {
        it.vx *= 0.8;
        it.vy *= 0.8;
      }
    }

    // xavf chizig'i: tinch turgan (tushib kelayotgan emas) narsa chiziqdan yuqorida uzoq tursa — tamom
    for (const it of this.items) {
      const r = TIERS[it.t].r;
      // faqat joylashuv: yangi tashlangan/qo'shilgan narsa 1.2 s "imtiyoz" oladi (tezlikka qaramaymiz — uyum titrasa ham tugaydi)
      if (this.time - it.born > 1200 && it.y - r < DANGER_Y) {
        it.above += ms;
        if (it.above > DANGER_MS) this.over = true;
      } else it.above = Math.max(0, it.above - ms * 2);
    }
    return events;
  }

  /** Eng xavfli narsa qancha turdi (0..1) — ekranda chiziq qizarishi uchun. */
  get danger(): number {
    let m = 0;
    for (const it of this.items) m = Math.max(m, it.above / DANGER_MS);
    return Math.min(1, m);
  }

  private merge(a: Item, b: Item, seen: Set<number>): MergeEvent {
    const t = a.t;
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    const vx = (a.vx + b.vx) / 2;
    const vy = Math.min(0, (a.vy + b.vy) / 2) - 80; // biroz yuqoriga "sakraydi"
    a.t = -1; // qadam oxirida ro'yxatdan olib tashlanadi
    b.t = -1;
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = 900;
    const mult = Math.min(COMBO_MAX_MULT, 1 + (this.combo - 1) * 0.5);
    if (t >= TOP) {
      // ikkita To'y oshi — ikkalasi ham yo'qoladi, katta bonus
      const gained = Math.round(SCORE_TOP_MERGE * mult);
      this.score += gained;
      return { t: TOP + 1, x, y, gained, combo: this.combo, first: false };
    }
    const nt = t + 1;
    this.items.push({ id: this.nextId++, t: nt, x, y, vx, vy, a: 0, born: this.time - 60, above: 0 });
    const gained = Math.round(TIERS[nt].score * mult);
    this.score += gained;
    const first = !seen.has(nt);
    seen.add(nt);
    if (nt > this.best) this.best = nt;
    return { t: nt, x, y, gained, combo: this.combo, first };
  }

  // ------------------------------------------------------------------ saqlash

  snapshot(): Snapshot {
    return {
      v: 1,
      mode: this.mode,
      seed: this.seed,
      rng: this.rngState,
      items: this.items.map((i) => [i.t, Math.round(i.x * 10) / 10, Math.round(i.y * 10) / 10]),
      score: this.score,
      next: this.next,
      cur: this.cur,
      best: this.best,
      timeMs: Math.round(this.time),
      drops: this.drops,
    };
  }

  static restore(s: Snapshot): SomsaGame | null {
    if (s?.v !== 1 || !Array.isArray(s.items)) return null;
    const g = new SomsaGame(s.mode, s.seed);
    g.rngState = s.rng >>> 0;
    g.items = s.items
      .filter(([t]) => t >= 0 && t <= TOP)
      .map(([t, x, y]) => ({ id: g.nextId++, t, x, y, vx: 0, vy: 0, a: 0, born: -10_000, above: 0 }));
    g.score = s.score | 0;
    g.next = s.next | 0;
    g.cur = s.cur | 0;
    g.best = s.best | 0;
    g.time = s.timeMs | 0;
    g.drops = s.drops | 0;
    return g;
  }
}
