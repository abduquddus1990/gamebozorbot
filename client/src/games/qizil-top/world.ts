/*
 * Qizil To'p — o'yin mantiqi. DOM va grafikasiz: brauzerda ham, Node'da (testlarda) ham ishlaydi.
 * Dunyo 16x16 pikselli plitkalardan iborat, to'p — aylana, fizika o'zimizniki (kutubxonasiz).
 */

export const T = 16;

export const enum Tile {
  Empty = 0,
  Brick = 1,
  SlopeUpRight = 2, // "/"  — o'ngga ko'tariladigan qiyalik (pastki-o'ng uchburchak)
  SlopeUpLeft = 3, //  "\\" — chapga ko'tariladigan qiyalik (pastki-chap uchburchak)
  CeilRight = 4, //    "7"  — shiftdagi qiyalik (yuqori-o'ng uchburchak)
  CeilLeft = 5, //     "F"  — shiftdagi qiyalik (yuqori-chap uchburchak)
  Water = 6, //        "~"
  SpikeUp = 7, //      "^"
  SpikeDown = 8, //    "v"
  Ice = 9, //          "I"  — sirpanchiq muz (qattiq)
  Spring = 10, //      "J"  — batut: ustiga tushgan to'pni baland otadi
  Lava = 11, //        "="  — lava: tegsa yonadi
}

/** Olamlar: rang, fon va effektlar shu bo'yicha tanlanadi. */
export type Theme = 'city' | 'cave' | 'sea' | 'garden' | 'ice' | 'volcano';

export interface Input {
  left: boolean;
  right: boolean;
  jump: boolean;
}

export interface Ring {
  x: number;
  y: number;
  taken: boolean;
}
export interface Pickup {
  kind: 'check' | 'life';
  x: number;
  y: number;
  used: boolean;
}
export interface Enemy {
  x: number;
  y: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  t: number; // 0..1 yo'lning qayeri
  dir: 1 | -1;
  speed: number; // piksel/soniya
}

export type GameEvent =
  | 'jump'
  | 'bounce'
  | 'spring'
  | 'ring'
  | 'check'
  | 'life'
  | 'die'
  | 'respawn'
  | 'open'
  | 'win'
  | 'over';

// ---------------------------------------------------------------- sozlamalar
const G = 520; // tortishish
const MOVE_ACC = 560;
const AIR_ACC = 380;
const MAX_VX = 96;
const FRICTION = 340;
const JUMP_V = 218; // sakrash balandligi ~ 2.8 plitka
const WATER_G = -200; // suvda to'p yuqoriga qalqiydi
const WATER_DRAG = 0.985;
const WATER_MAX_VY = 85;
const SWIM_V = 120;
const BOUNCE_MIN = 75; // shundan tez urilsa — sakrab qaytadi
const RESTITUTION = 0.32;
const DEAD_TIME = 0.9;
const SPRING_V = 335; // batut: ~6,5 plitka balandlik
const ICE_FRICTION = 45;
const ICE_ACC = 300;
export const BALL_R = 6;
export const MAX_LIVES = 5;

export const SCORE_RING = 500;
export const SCORE_CHECK = 100;
export const SCORE_LIFE = 200;
export const SCORE_FINISH = 1000;

// Plitka shakllari (plitka ichidagi koordinatalarda, soat strelkasi bo'yicha)
const SQUARE: [number, number][] = [
  [0, 0],
  [T, 0],
  [T, T],
  [0, T],
];
const SHAPES: Record<number, [number, number][]> = {
  [Tile.Brick]: SQUARE,
  [Tile.Ice]: SQUARE,
  [Tile.Spring]: SQUARE,
  [Tile.SlopeUpRight]: [
    [T, 0],
    [T, T],
    [0, T],
  ],
  [Tile.SlopeUpLeft]: [
    [0, 0],
    [T, T],
    [0, T],
  ],
  [Tile.CeilRight]: [
    [0, 0],
    [T, 0],
    [T, T],
  ],
  [Tile.CeilLeft]: [
    [0, 0],
    [T, 0],
    [0, T],
  ],
};

const CHAR_TILE: Record<string, Tile> = {
  '#': Tile.Brick,
  '/': Tile.SlopeUpRight,
  '\\': Tile.SlopeUpLeft,
  '7': Tile.CeilRight,
  F: Tile.CeilLeft,
  I: Tile.Ice,
  J: Tile.Spring,
  '=': Tile.Lava,
  '~': Tile.Water,
  '^': Tile.SpikeUp,
  v: Tile.SpikeDown,
};

export interface LevelData {
  name: string;
  par: number; // maqsad vaqt (soniya) — vaqt bonusi uchun
  map: string[];
  theme?: Theme;
  /** Dushman tezligi (piksel/soniya) va yo'li (plitka, har tomonga). */
  enemySpeed?: number;
  enemyRange?: number;
}

export class World {
  readonly w: number;
  readonly h: number;
  readonly tiles: Uint8Array;
  readonly rings: Ring[] = [];
  readonly pickups: Pickup[] = [];
  readonly enemies: Enemy[] = [];
  exit = { x: 0, y: 0 };

  ball = { x: 0, y: 0, vx: 0, vy: 0, grounded: false, inWater: false, spin: 0 };
  respawn = { x: 0, y: 0 };
  lives = 3;
  score = 0;
  time = 0;
  deaths = 0;
  state: 'play' | 'dead' | 'won' | 'over' = 'play';
  deadT = 0;
  exitOpen = false;
  private swimCd = 0;
  /** Yerdan uzilganiga necha soniya ("coyote time": chetdan tushib ketayotganda ham sakrash mumkin). */
  private airT = 0;

  constructor(readonly level: LevelData) {
    const rows = level.map;
    this.h = rows.length;
    this.w = Math.max(...rows.map((r) => r.length));
    this.tiles = new Uint8Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const ch = rows[y][x] ?? '.';
        const cx = x * T + T / 2;
        const cy = y * T + T / 2;
        if (ch in CHAR_TILE) this.tiles[y * this.w + x] = CHAR_TILE[ch];
        else if (ch !== '.' && this.waterAround(x, y)) this.tiles[y * this.w + x] = Tile.Water;
        if (ch in CHAR_TILE) continue;
        if (ch === 'S') {
          this.respawn = { x: cx, y: y * T + T - BALL_R };
        } else if (ch === 'O') this.rings.push({ x: cx, y: cy, taken: false });
        else if (ch === 'C') this.pickups.push({ kind: 'check', x: cx, y: cy, used: false });
        else if (ch === 'L') this.pickups.push({ kind: 'life', x: cx, y: cy, used: false });
        else if (ch === 'E') this.exit = { x: cx, y: cy };
        else if (ch === 'H' || ch === 'V') this.enemies.push(this.makeEnemy(x, y, ch === 'H'));
      }
    }
    this.placeBall();
    this.exitOpen = this.rings.length === 0;
  }

  private makeEnemy(tx: number, ty: number, horizontal: boolean): Enemy {
    // Dushman bo'sh joy bo'ylab ko'pi bilan 3 plitka har tomonga yuradi
    const free = (x: number, y: number) => {
      const t = this.rawTile(x, y);
      return t === Tile.Empty || t === Tile.Water;
    };
    let a = 0;
    let b = 0;
    const range = this.level.enemyRange ?? 3;
    for (let k = 1; k <= range; k++) {
      if (!free(horizontal ? tx - k : tx, horizontal ? ty : ty - k)) break;
      a = k;
    }
    for (let k = 1; k <= range; k++) {
      if (!free(horizontal ? tx + k : tx, horizontal ? ty : ty + k)) break;
      b = k;
    }
    const cx = tx * T + T / 2;
    const cy = ty * T + T / 2;
    return {
      x: cx,
      y: cy,
      ax: horizontal ? cx - a * T : cx,
      ay: horizontal ? cy : cy - a * T,
      bx: horizontal ? cx + b * T : cx,
      by: horizontal ? cy : cy + b * T,
      t: a / Math.max(1, a + b),
      dir: 1,
      speed: this.level.enemySpeed ?? 34,
    };
  }

  /** Suv ichiga qo'yilgan ob'ekt (halqa, dushman) — o'sha katak ham suv bo'ladi. */
  private waterAround(x: number, y: number): boolean {
    const at = (dx: number, dy: number) => this.level.map[y + dy]?.[x + dx] === '~';
    return (at(-1, 0) && at(1, 0)) || (at(0, -1) && at(0, 1)) || (at(-1, 0) && at(0, 1)) || (at(1, 0) && at(0, 1));
  }

  /** Xaritadan to'g'ridan-to'g'ri o'qish (konstruktor ichida ham ishlaydi). */
  private rawTile(x: number, y: number): Tile {
    const row = this.level.map[y];
    if (!row) return Tile.Brick;
    const ch = row[x];
    if (ch === undefined) return Tile.Brick;
    return CHAR_TILE[ch] ?? Tile.Empty;
  }

  tileAt(x: number, y: number): Tile {
    if (x < 0 || x >= this.w || y < 0) return Tile.Brick;
    if (y >= this.h) return Tile.Empty; // pastda — jarlik
    return this.tiles[y * this.w + x] as Tile;
  }

  private placeBall(): void {
    const b = this.ball;
    b.x = this.respawn.x;
    b.y = this.respawn.y;
    b.vx = b.vy = 0;
    b.grounded = false;
    this.airT = 1;
  }

  // ================================================================ qadam
  step(dt: number, input: Input): GameEvent[] {
    const ev: GameEvent[] = [];
    this.updateEnemies(dt);

    if (this.state === 'dead') {
      this.deadT -= dt;
      if (this.deadT <= 0) {
        if (this.lives <= 0) {
          this.state = 'over';
          ev.push('over');
        } else {
          this.state = 'play';
          this.placeBall();
          ev.push('respawn');
        }
      }
      return ev;
    }
    if (this.state !== 'play') return ev;

    this.time += dt;
    const b = this.ball;
    const r = BALL_R;
    b.inWater = this.tileAt(Math.floor(b.x / T), Math.floor(b.y / T)) === Tile.Water;

    // --- gorizontal harakat (muz ustida sekin tezlashadi va deyarli to'xtamaydi)
    const onIce = b.grounded && this.tileAt(Math.floor(b.x / T), Math.floor((b.y + r + 2) / T)) === Tile.Ice;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir) {
      b.vx += dir * (onIce ? ICE_ACC : b.grounded ? MOVE_ACC : AIR_ACC) * dt;
    } else if (b.grounded) {
      const f = (onIce ? ICE_FRICTION : FRICTION) * dt;
      b.vx = Math.abs(b.vx) <= f ? 0 : b.vx - Math.sign(b.vx) * f;
    }
    b.vx = Math.max(-MAX_VX, Math.min(MAX_VX, b.vx));

    // --- vertikal: tortishish / suvda qalqish
    if (b.inWater) {
      b.vy += WATER_G * dt;
      b.vy = Math.max(-WATER_MAX_VY, Math.min(WATER_MAX_VY, b.vy));
      b.vx *= WATER_DRAG;
      this.swimCd -= dt;
    } else {
      b.vy += G * dt;
    }

    // --- sakrash (tugma bosilgan paytda bir marta)
    // Suv yuzasida qalqib turgan to'p ham sakray oladi (suvdan chiqish uchun)
    const onSurface =
      !b.inWater && this.tileAt(Math.floor(b.x / T), Math.floor((b.y + BALL_R + 3) / T)) === Tile.Water;
    const canJump = b.grounded || (this.airT < 0.12 && b.vy > -60);
    if (input.jump && (canJump || onSurface) && !b.inWater) {
      b.vy = onSurface && !b.grounded ? -JUMP_V * 0.92 : -JUMP_V;
      b.grounded = false;
      this.airT = 1;
      ev.push('jump');
    } else if (input.jump && b.inWater && this.swimCd <= 0) {
      b.vy = -SWIM_V;
      this.swimCd = 0.25;
      ev.push('jump');
    }

    // --- harakat + to'qnashuv
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.grounded = false;
    for (let iter = 0; iter < 3; iter++) {
      if (!this.collide(ev)) break;
    }
    if (b.grounded) this.airT = 0;
    else this.airT += dt;
    b.spin += (b.vx * dt) / r;

    // --- xavflar va ob'ektlar
    if (b.y - r > this.h * T + 8) return this.die(ev);
    if (this.hitSpike() || this.hitEnemy()) return this.die(ev);

    for (const ring of this.rings) {
      if (!ring.taken && Math.abs(b.x - ring.x) < 8 && Math.abs(b.y - ring.y) < 12) {
        ring.taken = true;
        this.score += SCORE_RING;
        ev.push('ring');
        if (!this.exitOpen && this.rings.every((q) => q.taken)) {
          this.exitOpen = true;
          ev.push('open');
        }
      }
    }
    for (const p of this.pickups) {
      if (p.used || Math.hypot(b.x - p.x, b.y - p.y) > r + 6) continue;
      if (p.kind === 'check') {
        p.used = true;
        this.respawn = { x: p.x, y: p.y };
        this.score += SCORE_CHECK;
        ev.push('check');
      } else if (this.lives < MAX_LIVES) {
        p.used = true;
        this.lives++;
        this.score += SCORE_LIFE;
        ev.push('life');
      }
    }
    if (this.exitOpen && Math.abs(b.x - this.exit.x) < 8 && Math.abs(b.y - this.exit.y) < 12) {
      this.state = 'won';
      this.score += SCORE_FINISH + this.lives * 300 + Math.max(0, Math.round(this.level.par - this.time)) * 10;
      ev.push('win');
    }
    return ev;
  }

  /** Aylana va plitkalar to'qnashuvi. Qaytaradi: biror narsaga tekkanmi. */
  private collide(ev: GameEvent[]): boolean {
    const b = this.ball;
    const r = BALL_R;
    let hit = false;
    const x0 = Math.floor((b.x - r) / T);
    const x1 = Math.floor((b.x + r) / T);
    const y0 = Math.floor((b.y - r) / T);
    const y1 = Math.floor((b.y + r) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const tile = this.tileAt(tx, ty);
        const shape = SHAPES[tile];
        if (!shape) continue;
        const ox = tx * T;
        const oy = ty * T;
        const res = pushOut(b.x - ox, b.y - oy, r, shape);
        if (!res) continue;
        hit = true;
        const [nx, ny, depth] = res;
        b.x += nx * depth;
        b.y += ny * depth;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          const k = -vn > BOUNCE_MIN && ny < -0.5 ? 1 + RESTITUTION : 1;
          if (k > 1) ev.push('bounce');
          b.vx -= k * vn * nx;
          b.vy -= k * vn * ny;
        }
        if (ny < -0.55) {
          if (tile === Tile.Spring) {
            b.vy = -SPRING_V;
            ev.push('spring');
          } else b.grounded = true;
        }
      }
    }
    return hit;
  }

  private hitSpike(): boolean {
    const b = this.ball;
    const r = BALL_R - 1;
    const x0 = Math.floor((b.x - r) / T);
    const x1 = Math.floor((b.x + r) / T);
    const y0 = Math.floor((b.y - r) / T);
    const y1 = Math.floor((b.y + r) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const t = this.tileAt(tx, ty);
        if (t === Tile.Lava) {
          // lava sirti plitkaning yuqori qismidan biroz pastda
          if (b.y + r > ty * T + 4 && b.x + r > tx * T + 1 && b.x - r < tx * T + T - 1) return true;
          continue;
        }
        if (t !== Tile.SpikeUp && t !== Tile.SpikeDown) continue;
        // Tikanning xavfli qismi — plitkaning yarmi
        const bx0 = tx * T + 2;
        const bx1 = tx * T + T - 2;
        const by0 = t === Tile.SpikeUp ? ty * T + 7 : ty * T;
        const by1 = t === Tile.SpikeUp ? ty * T + T : ty * T + 9;
        const cx = Math.max(bx0, Math.min(b.x, bx1));
        const cy = Math.max(by0, Math.min(b.y, by1));
        if ((b.x - cx) ** 2 + (b.y - cy) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  private hitEnemy(): boolean {
    const b = this.ball;
    return this.enemies.some((e) => Math.hypot(b.x - e.x, b.y - e.y) < BALL_R + 5);
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      const len = Math.hypot(e.bx - e.ax, e.by - e.ay);
      if (len < 1) continue;
      e.t += (e.dir * e.speed * dt) / len;
      if (e.t >= 1) {
        e.t = 1;
        e.dir = -1;
      } else if (e.t <= 0) {
        e.t = 0;
        e.dir = 1;
      }
      e.x = e.ax + (e.bx - e.ax) * e.t;
      e.y = e.ay + (e.by - e.ay) * e.t;
    }
  }

  private die(ev: GameEvent[]): GameEvent[] {
    this.state = 'dead';
    this.deadT = DEAD_TIME;
    this.lives--;
    this.deaths++;
    ev.push('die');
    return ev;
  }

  get ringsLeft(): number {
    return this.rings.filter((r) => !r.taken).length;
  }

  stars(): number {
    if (this.state !== 'won') return 0;
    return this.deaths === 0 ? 3 : this.deaths <= 2 ? 2 : 1;
  }
}

/**
 * Aylanani qavariq ko'pburchakdan itarib chiqarish.
 * Qaytaradi [nx, ny, chuqurlik] yoki null (tegmagan bo'lsa).
 */
function pushOut(px: number, py: number, r: number, poly: [number, number][]): [number, number, number] | null {
  let inside = true;
  let bestD2 = Infinity;
  let cx = 0;
  let cy = 0;
  let minEdge = Infinity;
  let enx = 0;
  let eny = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % n];
    const ex = bx - ax;
    const ey = by - ay;
    const len = Math.hypot(ex, ey);
    // tashqi normal (soat strelkasi bo'yicha aylanish, y pastga)
    const nx = ey / len;
    const ny = -ex / len;
    const dist = (px - ax) * nx + (py - ay) * ny;
    if (dist > 0) inside = false;
    if (-dist < minEdge) {
      minEdge = -dist;
      enx = nx;
      eny = ny;
    }
    let t = ((px - ax) * ex + (py - ay) * ey) / (len * len);
    t = Math.max(0, Math.min(1, t));
    const qx = ax + ex * t;
    const qy = ay + ey * t;
    const d2 = (px - qx) ** 2 + (py - qy) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      cx = qx;
      cy = qy;
    }
  }
  if (inside) return [enx, eny, minEdge + r];
  if (bestD2 >= r * r) return null;
  const d = Math.sqrt(bestD2) || 0.0001;
  return [(px - cx) / d, (py - cy) / d, r - d];
}
