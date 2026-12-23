/* Platformer: ◀ ▶ yurish, ⤒ sakrash. Chuqurlik, platformalar, dushmanlar (ustidan sakrab yo'q qilinadi), tangalar, bayroq.
 * Dunyo AI bergan parametrlardan (length, gaps, enemies, coins, platforms, seed) deterministik yasaladi. */
import { sfx } from '../../shared/audio';
import { mulberry32 } from '../../shared/rng';
import { telegram } from '../../shared/telegram';
import { clamp, deferred, emoji, hud, loop, makeCanvas, sky, theme, type Engine } from './common';

const ROWS = 12;
const GROUND = 10; // shu qatordan pastga yer

export const platformer: Engine = ({ el, cfg, level }) => {
  const L = cfg.levels[level] as { length: number; gaps: number; enemies: number; coins: number; platforms: number; seed: number };
  const th = theme(cfg.theme);
  const done = deferred<{ win: boolean; score: number }>();
  const c = makeCanvas(el);
  const h = hud(el);
  const rnd = mulberry32(L.seed * 31 + level);
  const W = L.length;

  // ---- dunyoni yasash
  const solid: Uint8Array[] = Array.from({ length: W }, () => new Uint8Array(ROWS));
  const coins: { x: number; y: number; got?: boolean }[] = [];
  const enemies: { x: number; y: number; min: number; max: number; dir: number; dead?: boolean }[] = [];
  for (let x = 0; x < W; x++) for (let y = GROUND; y < ROWS; y++) solid[x][y] = 1;
  let x = 6;
  while (x < W - 8) {
    const r = rnd();
    if (r < L.gaps * 0.035) {
      const gw = 2 + Math.floor(rnd() * (L.gaps >= 4 ? 3 : 2));
      for (let k = 0; k < gw && x + k < W - 7; k++) for (let y = GROUND; y < ROWS; y++) solid[x + k][y] = 0;
      if (rnd() < 0.6) coins.push({ x: x + gw / 2, y: GROUND - 3 });
      x += gw + 2;
      continue;
    }
    if (r < L.gaps * 0.035 + L.platforms * 0.05) {
      const pw = 3 + Math.floor(rnd() * 3);
      const py = GROUND - 3 - Math.floor(rnd() * 2);
      for (let k = 0; k < pw && x + k < W - 7; k++) {
        solid[x + k][py] = 1;
        if (L.coins && rnd() < 0.5 + L.coins * 0.08) coins.push({ x: x + k + 0.5, y: py - 1 });
      }
      x += pw + 1;
      continue;
    }
    if (L.enemies && rnd() < L.enemies * 0.04) {
      enemies.push({ x: x + 0.5, y: GROUND - 1, min: x - 1.5, max: x + 2.5, dir: rnd() < 0.5 ? -1 : 1 });
      x += 4;
      continue;
    }
    if (L.coins && rnd() < L.coins * 0.07) coins.push({ x: x + 0.5, y: GROUND - 1 - (rnd() < 0.4 ? 2 : 0) });
    x++;
  }
  const goalX = W - 4;

  // ---- o'yinchi
  const p = { x: 2, y: GROUND - 1, vx: 0, vy: 0, onGround: false, face: 1 };
  let lives = 3;
  let score = 0;
  let inv = 0; // tegib ketgandan keyin qisqa daxlsizlik
  let over = false;
  let time = 0;
  let checkpoint = 2;
  const keys = { l: false, r: false, j: false };
  let jumpBuffered = 0;

  const isSolid = (tx: number, ty: number): boolean => tx >= 0 && tx < W && ty >= 0 && ty < ROWS && solid[tx][ty] === 1;
  const PW = 0.76;
  const PH = 0.9;

  function collide(axis: 'x' | 'y'): void {
    const x0 = Math.floor(p.x);
    const x1 = Math.floor(p.x + PW - 0.001);
    const y0 = Math.floor(p.y);
    const y1 = Math.floor(p.y + PH - 0.001);
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        if (!isSolid(tx, ty)) continue;
        if (axis === 'x') {
          if (p.vx > 0) p.x = tx - PW;
          else if (p.vx < 0) p.x = tx + 1;
          p.vx = 0;
        } else {
          if (p.vy > 0) {
            p.y = ty - PH;
            p.onGround = true;
          } else if (p.vy < 0) p.y = ty + 1;
          p.vy = 0;
        }
      }
  }

  function hurt(): void {
    if (inv > 0 || over) return;
    lives--;
    sfx.lifeLost();
    telegram.haptic('error');
    if (lives <= 0) {
      over = true;
      setTimeout(() => done.resolve({ win: false, score }), 700);
      return;
    }
    inv = 1.6;
    p.x = checkpoint;
    p.y = GROUND - 3;
    p.vx = p.vy = 0;
  }

  const lp = loop((dt) => {
    if (over) return draw();
    time += dt;
    inv = Math.max(0, inv - dt);
    jumpBuffered = Math.max(0, jumpBuffered - dt);
    const target = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    if (target) p.face = target;
    p.vx += (target * 6.5 - p.vx) * Math.min(1, dt * 12);
    if (jumpBuffered > 0 && p.onGround) {
      p.vy = -13.2;
      p.onGround = false;
      jumpBuffered = 0;
      sfx.paddle();
    }
    if (!keys.j && p.vy < -4) p.vy += 30 * dt; // tugma qo'yib yuborilsa — pastroq sakrash
    p.vy = Math.min(18, p.vy + 32 * dt);
    p.x += p.vx * dt;
    p.x = clamp(p.x, 0, W - 1);
    collide('x');
    p.onGround = false;
    p.y += p.vy * dt;
    collide('y');
    if (p.y > ROWS + 1) hurt();
    if (p.x > checkpoint + 25 && p.onGround) checkpoint = Math.floor(p.x);

    for (const co of coins)
      if (!co.got && Math.abs(co.x - (p.x + PW / 2)) < 0.7 && Math.abs(co.y + 0.5 - (p.y + PH / 2)) < 0.8) {
        co.got = true;
        score += 20;
        sfx.brick();
      }
    for (const e of enemies) {
      if (e.dead) continue;
      e.x += e.dir * 1.6 * dt;
      if (e.x < e.min || e.x > e.max || !isSolid(Math.floor(e.x + e.dir * 0.5), GROUND)) e.dir = -e.dir;
      const dx = Math.abs(e.x - (p.x + PW / 2));
      const dy = e.y + 0.5 - (p.y + PH / 2);
      if (dx < 0.75 && Math.abs(dy) < 0.85) {
        if (p.vy > 2 && dy > 0.2) {
          e.dead = true;
          p.vy = -9;
          score += 50;
          sfx.powerup();
        } else hurt();
      }
    }
    if (p.x + PW > goalX && !over) {
      over = true;
      sfx.win();
      telegram.haptic('success');
      setTimeout(() => done.resolve({ win: true, score: score + 300 + lives * 100 + Math.max(0, Math.round(200 - time)) }), 600);
    }
    draw();
  });

  function draw(): void {
    const { ctx, w, h: H } = c;
    const u = H / ROWS;
    const camX = clamp(p.x * u - w * 0.35, 0, W * u - w);
    sky(ctx, w, H, th);
    for (let k = 0; k < 8; k++) {
      const bx = ((k * 260 - camX * 0.3) % (w + 200) + w + 200) % (w + 200) - 100;
      emoji(ctx, th.deco, bx, u * (1.2 + (k % 3) * 1.1), u * 1.1);
    }
    const x0 = Math.max(0, Math.floor(camX / u) - 1);
    const x1 = Math.min(W - 1, Math.ceil((camX + w) / u) + 1);
    for (let tx = x0; tx <= x1; tx++)
      for (let ty = 0; ty < ROWS; ty++) {
        if (!solid[tx][ty]) continue;
        const sx = tx * u - camX;
        const sy = ty * u;
        const top = !isSolid(tx, ty - 1);
        ctx.fillStyle = th.ground;
        ctx.fillRect(sx, sy, u + 0.5, u + 0.5);
        if (top) {
          ctx.fillStyle = '#ffffff40';
          ctx.fillRect(sx, sy, u + 0.5, u * 0.18);
        }
        ctx.fillStyle = '#0000001a';
        ctx.fillRect(sx, sy + u - 2, u, 2);
      }
    for (const co of coins) if (!co.got) emoji(ctx, cfg.coin, co.x * u - camX, (co.y + 0.5) * u + Math.sin(time * 4 + co.x) * 3, u * 0.7);
    for (const e of enemies) if (!e.dead) emoji(ctx, cfg.enemy, e.x * u - camX, (e.y + 0.5) * u, u * 0.95, e.dir > 0);
    emoji(ctx, cfg.goal, (goalX + 0.5) * u - camX, (GROUND - 1) * u + u * 0.4, u * 1.4);
    if (!(inv > 0 && Math.floor(time * 10) % 2)) emoji(ctx, cfg.hero, (p.x + PW / 2) * u - camX, (p.y + PH / 2) * u, u * 1.05, p.face > 0);
    h.set(`${'❤️'.repeat(Math.max(0, lives))}`, `${cfg.coin} ${coins.filter((q) => q.got).length} · ⭐ ${score}`);
  }

  // ---- boshqaruv tugmalari
  const pad = document.createElement('div');
  pad.className = 'ugc-pad';
  pad.innerHTML = '<div><button data-k="l">◀</button><button data-k="r">▶</button></div><button data-k="j" class="jump">⤒</button>';
  el.appendChild(pad);
  const press = (k: string, on: boolean): void => {
    if (lp.paused()) lp.resume();
    if (k === 'l') keys.l = on;
    if (k === 'r') keys.r = on;
    if (k === 'j') {
      keys.j = on;
      if (on) jumpBuffered = 0.15;
    }
  };
  pad.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => {
    const k = b.dataset.k!;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        /* sun'iy hodisa */
      }
      press(k, true);
    });
    const up = (): void => press(k, false);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
  });
  const kb = (e: KeyboardEvent): void => {
    const on = e.type === 'keydown';
    if (e.key === 'ArrowLeft') press('l', on);
    else if (e.key === 'ArrowRight') press('r', on);
    else if (e.key === 'ArrowUp' || e.key === ' ') press('j', on);
  };
  window.addEventListener('keydown', kb);
  window.addEventListener('keyup', kb);

  return {
    result: done.promise,
    destroy: () => {
      lp.stop();
      window.removeEventListener('keydown', kb);
      window.removeEventListener('keyup', kb);
      c.cv.remove();
      pad.remove();
      h.remove();
    },
    pause: () => {
      lp.pause();
      keys.l = keys.r = keys.j = false;
    },
  };
};
