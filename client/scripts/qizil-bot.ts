/* Qizil To'p avtomatik o'yinchisi (testlar va darajalar generatori uchun). Odamdan ancha "ahmoq": o'ta olsa — odam bemalol o'tadi. */
import { World, T, Tile, type Input, type LevelData } from '../src/games/qizil-top/world';

const DT = 1 / 120;

/** Ballistik uchish: o (−1/0/1) tugma bosib turilganda qayerga qo'nadi. */
function landing(w: World, x: number, y: number, vx: number, vy: number, o: number): { ok: boolean; x: number } {
  const dt = 1 / 60;
  for (let i = 0; i < 120; i++) {
    vx = Math.max(-96, Math.min(96, vx + o * 380 * dt));
    vy += 520 * dt;
    x += vx * dt;
    y += vy * dt;
    if (y > w.h * T) return { ok: false, x };
    const tx = Math.floor(x / T);
    const below = w.tileAt(tx, Math.floor((y + 6) / T));
    const at = w.tileAt(tx, Math.floor(y / T));
    if (at === Tile.Lava || below === Tile.Lava || below === Tile.SpikeUp || at === Tile.SpikeUp) return { ok: false, x };
    if (at === Tile.Water) return { ok: true, x };
    if (vy > 0 && solid(below)) {
      // chetiga emas, plitkaning o'rtasiga yaqin qo'nish xavfsizroq
      const fx = x / T - tx;
      const nb = w.tileAt(tx + (fx < 0.5 ? -1 : 1), Math.floor((y + 6) / T));
      return { ok: solid(nb) || (fx > 0.25 && fx < 0.75), x };
    }
    if (solid(at)) return { ok: true, x }; // devorga urildi — keyin pastga sirg'anadi
  }
  return { ok: true, x };
}

/** Dushman dt soniyadan keyin qayerda bo'ladi (World.updateEnemies bilan bir xil). */
function predict(e: { ax: number; ay: number; bx: number; by: number; t: number; dir: number; speed: number }, dt: number): [number, number] {
  const len = Math.hypot(e.bx - e.ax, e.by - e.ay);
  if (len < 1) return [e.ax, e.ay];
  let t = e.t + (e.dir * e.speed * dt) / len;
  // aks etish (oldinga-orqaga)
  t = ((t % 2) + 2) % 2;
  if (t > 1) t = 2 - t;
  return [e.ax + (e.bx - e.ax) * t, e.ay + (e.by - e.ay) * t];
}

function solid(t: Tile): boolean {
  return t === Tile.Brick || t === Tile.Ice || t === Tile.Spring || (t >= Tile.SlopeUpRight && t <= Tile.CeilLeft);
}

export interface BotRun {
  won: boolean;
  time: number;
  deaths: number;
  rings: number;
  ringsTotal: number;
  score: number;
  maxX: number;
  at: [number, number];
  deathSpots: Record<string, number>;
}

export function playLevel(lvl: LevelData, limit = 400, log?: (s: string) => void): BotRun {
  const w = new World(lvl);
  w.lives = 999; // o'lsa ham davom etsin — darajani umuman o'tib bo'ladimi, shuni tekshiramiz
  let stuck = 0;
  let t = 0;
  let maxX = 0;
  let wait = 0;
  const deathSpots: Record<string, number> = {};
  const col = (px: number) => Math.floor(px / T);
  // "chuqurlik": bu ustunda pastda turadigan joy yo'q (jarlik) yoki sirtda lava
  const pitAt = (cx: number, row: number) => {
    for (let y = row + 1; y < w.h; y++) {
      const tt = w.tileAt(cx, y);
      if (tt === Tile.Lava || tt === Tile.SpikeUp) return true;
      if (solid(tt) || tt === Tile.Water) return false;
    }
    return true;
  };
  while (t < limit && w.state !== 'won' && w.state !== 'over') {
    const b = w.ball;
    const ring = w.rings.filter((r) => !r.taken).sort((a, c) => a.x - c.x)[0];
    const target = ring ?? w.exit;
    const dx = target.x - b.x;
    let dir = dx > 4 ? 1 : dx < -4 ? -1 : 0;
    const row = Math.floor(b.y / T);
    if (wait > 0) {
      wait -= DT;
      dir = 0;
    }
    // dushmanlar: kelajakdagi holatini hisoblab, sakrash yoki yurish xavfsizmi — tekshiramiz
    const near = w.enemies.filter((e) => Math.abs(e.x - b.x) < 60 && Math.abs(e.y - b.y) < 80);
    const pathSafe = (jump: boolean, d: number) => {
      const vx0 = d ? d * Math.max(Math.abs(b.vx), jump ? 70 : 40) : 0;
      for (let tt = 0; tt <= 0.9; tt += 0.04) {
        const px = b.x + vx0 * tt;
        const py = jump ? b.y - (218 * tt - 260 * tt * tt) : b.y;
        if (jump && py > b.y + 2 && tt > 0.2) break; // qo'ndi
        for (const e of near) {
          const [ex, ey] = predict(e, tt);
          if (Math.hypot(px - ex, py - ey) < 15) return false;
        }
      }
      return true;
    };
    let enemyJump = false;
    let enemyBlock = false;
    if (near.length && b.grounded && dir) {
      if (!pathSafe(false, dir)) {
        if (pathSafe(true, dir)) enemyJump = true;
        else if (pathSafe(false, 0)) {
          dir = 0;
          enemyBlock = true;
        } else dir = -dir; // turgan joyimiz ham xavfli — orqaga
      }
    }
    // havoda: qayerga qo'nishimizni hisoblaymiz — xavfli bo'lsa tormoz beramiz yoki tezlashamiz
    if (!b.grounded && !b.inWater && (b.vy > 40 || b.vy < -90)) {
      const opts = dir ? [dir, 0, -dir] : [0, Math.sign(b.vx) || 1, -(Math.sign(b.vx) || 1)];
      const res = opts.map((o) => landing(w, b.x, b.y, b.vx, b.vy, o));
      const i = res.findIndex((r) => r.ok);
      if (i >= 0) dir = opts[i];
      else {
        // hech biri xavfsiz emas — eng yaqin qattiq joy tomonga
        const safeX = (lx: number) => {
          for (let k = 0; k < 6; k++)
            for (const sgn of [1, -1]) {
              const cx = Math.floor(lx / T) + sgn * k;
              if (!pitAt(cx, row)) return Math.abs(cx * T + T / 2 - lx);
            }
          return 999;
        };
        let best = 0;
        res.forEach((r, k) => {
          if (safeX(r.x) < safeX(res[best].x)) best = k;
        });
        dir = opts[best];
      }
    }
    const inp: Input = { left: dir < 0, right: dir > 0, jump: false };

    if (dir && Math.abs(b.vx) < 12 && w.state === 'play') stuck += DT;
    else stuck = 0;
    const ahead = (px: number) => col(b.x + dir * px);
    const hazardAhead =
      dir !== 0 &&
      [10, 18].some((px) => {
        const tt = w.tileAt(ahead(px), row);
        const below = w.tileAt(ahead(px), row + 1);
        return tt === Tile.SpikeUp || below === Tile.SpikeUp || below === Tile.Lava || tt === Tile.Lava;
      });
    const pitAhead = dir !== 0 && (b.grounded || b.vy > -60) && pitAt(ahead(9), row) && !pitAt(col(b.x), row);
    const targetAbove = target.y < b.y - 10 && Math.abs(dx) < 30;
    // oldinda batut bo'lsa — sakramaymiz, batut o'zi otadi
    const springAhead = dir !== 0 && [0, 8, 16, 24].some((px) => w.tileAt(ahead(px), row + 1) === Tile.Spring);
    const wantJump = stuck > 0.15 || (!springAhead && (hazardAhead || pitAhead)) || targetAbove || (b.inWater && target.y <= b.y + 8);
    if (enemyJump) inp.jump = true;
    else if (enemyBlock) inp.jump = false;
    else if (wantJump) {
      // sakrash kerak, lekin havoda dushmanga urilmaymizmi?
      if (!near.length || pathSafe(true, dir)) inp.jump = true;
      else if (b.grounded && (hazardAhead || pitAhead)) {
        inp.left = inp.right = false; // chetda kutamiz
      } else inp.jump = true;
    }

    const ev = w.step(DT, inp);
    if (log && Math.round(t * 120) % 3 === 0) log(`${t.toFixed(2)} x=${(b.x / T).toFixed(2)} y=${(b.y / T).toFixed(2)} vx=${b.vx.toFixed(0)} vy=${b.vy.toFixed(0)} g=${b.grounded ? 1 : 0} in=${inp.left ? 'L' : ''}${inp.right ? 'R' : ''}${inp.jump ? 'J' : ''} ${ev.join(',')}`);
    if (ev.includes('die')) {
      const k = `${col(b.x)},${Math.floor(b.y / T)}`;
      deathSpots[k] = (deathSpots[k] ?? 0) + 1;
    }
    t += DT;
    maxX = Math.max(maxX, b.x);
  }
  return {
    won: w.state === 'won',
    time: t,
    deaths: w.deaths,
    rings: w.rings.length - w.ringsLeft,
    ringsTotal: w.rings.length,
    score: w.score,
    maxX: Math.round(maxX / T),
    at: [Math.round(w.ball.x / T), Math.round(w.ball.y / T)],
    deathSpots,
  };
}
