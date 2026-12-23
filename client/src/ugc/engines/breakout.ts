/* To'p-g'isht: barmoq bilan taxtachani sur, g'ishtlarni buz. 3 jon. Bonus: to'p ko'payadi / taxtacha kengayadi. */
import { sfx } from '../../shared/audio';
import { mulberry32 } from '../../shared/rng';
import { telegram } from '../../shared/telegram';
import { t } from '../i18n';
import { clamp, deferred, emoji, hint, hud, loop, makeCanvas, sky, theme, type Engine } from './common';

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  stuck: boolean;
}

export const breakout: Engine = ({ el, cfg, level }) => {
  const L = cfg.levels[level] as { pattern: string; rows: number; speed: number; bonus: number };
  const th = theme(cfg.theme);
  const done = deferred<{ win: boolean; score: number }>();
  const c = makeCanvas(el);
  const h = hud(el);
  const hideHint = hint(el, t('drag_paddle'));
  const rnd = mulberry32(level * 104729 + 3);
  const cols = 8;
  const COLORS = [th.accent, '#ffd166', '#06d6a0', '#118ab2', '#ef476f', '#8338ec', '#fb5607', '#3a86ff'];

  const bricks: { c: number; r: number; hp: number; bonus: boolean }[] = [];
  for (let r = 0; r < L.rows; r++)
    for (let k = 0; k < cols; k++) {
      let on = true;
      const mid = (cols - 1) / 2;
      if (L.pattern === 'pyramid') on = Math.abs(k - mid) <= r * 0.75 + 0.5;
      else if (L.pattern === 'checker') on = (k + r) % 2 === 0;
      else if (L.pattern === 'heart') {
        const x = ((k - mid) / mid) * 1.25;
        const y = 1.1 - (r / Math.max(1, L.rows - 1)) * 2.3;
        on = Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y <= 0;
      } else if (L.pattern === 'wave') on = Math.sin(k * 0.9 + r) > -0.4;
      else if (L.pattern === 'random') on = rnd() < 0.7;
      if (on) bricks.push({ c: k, r, hp: r < L.rows / 3 && L.speed >= 3 ? 2 : 1, bonus: rnd() < L.bonus * 0.04 });
    }
  const totalBricks = bricks.length || 1;

  let paddleX = 0.5; // 0..1
  let paddleW = 0.24;
  let lives = 3;
  let score = 0;
  let over = false;
  const balls: Ball[] = [];
  const drops: { x: number; y: number; kind: 'multi' | 'wide' }[] = [];
  const baseSpeed = 0.55 + L.speed * 0.09; // ekran balandligi/soniya

  const newBall = (): void => {
    balls.push({ x: paddleX, y: 0.86, vx: 0, vy: 0, stuck: true });
  };
  newBall();

  const launch = (): void => {
    for (const b of balls)
      if (b.stuck) {
        b.stuck = false;
        const a = -Math.PI / 2 + (rnd() - 0.5) * 0.8;
        b.vx = Math.cos(a) * baseSpeed;
        b.vy = Math.sin(a) * baseSpeed;
      }
  };
  const move = (e: PointerEvent): void => {
    e.preventDefault();
    const r = c.cv.getBoundingClientRect();
    paddleX = clamp((e.clientX - r.left) / r.width, paddleW / 2, 1 - paddleW / 2);
  };
  const down = (e: PointerEvent): void => {
    if (lp.paused()) {
      lp.resume();
      return;
    }
    hideHint();
    move(e);
    launch();
  };
  c.cv.addEventListener('pointerdown', down);
  c.cv.addEventListener('pointermove', move);

  const brickRect = (b: { c: number; r: number }): [number, number, number, number] => {
    const bw = 1 / cols;
    return [b.c * bw, 0.12 + b.r * 0.045, bw, 0.045];
  };

  const lp = loop((dt) => {
    if (over) return;
    const aspect = c.w / c.h;
    for (const b of balls) {
      if (b.stuck) {
        b.x = paddleX;
        continue;
      }
      // bir necha kichik qadam — tez to'p g'ishtdan o'tib ketmasin
      const steps = 3;
      for (let s = 0; s < steps; s++) {
        b.x += (b.vx * dt) / steps / aspect;
        b.y += (b.vy * dt) / steps;
        if (b.x < 0.01 || b.x > 0.99) {
          b.vx = -b.vx;
          b.x = clamp(b.x, 0.01, 0.99);
        }
        if (b.y < 0.06) {
          b.vy = Math.abs(b.vy);
        }
        if (b.vy > 0 && b.y > 0.875 && b.y < 0.9 && Math.abs(b.x - paddleX) < paddleW / 2 + 0.02) {
          const off = (b.x - paddleX) / (paddleW / 2);
          const sp = Math.hypot(b.vx, b.vy) * 1.01;
          const a = -Math.PI / 2 + off * 1.05;
          b.vx = Math.cos(a) * sp;
          b.vy = Math.sin(a) * sp;
          sfx.paddle();
        }
        for (const br of bricks) {
          if (br.hp <= 0) continue;
          const [x, y, w, hh] = brickRect(br);
          if (b.x > x && b.x < x + w && b.y > y && b.y < y + hh) {
            br.hp--;
            score += 10;
            sfx.brick();
            const fromSide = Math.min(b.x - x, x + w - b.x) * aspect < Math.min(b.y - y, y + hh - b.y);
            if (fromSide) b.vx = -b.vx;
            else b.vy = -b.vy;
            if (br.hp <= 0 && br.bonus) drops.push({ x: x + w / 2, y: y + hh, kind: rnd() < 0.5 ? 'multi' : 'wide' });
            break;
          }
        }
      }
    }
    for (let k = balls.length - 1; k >= 0; k--) if (balls[k].y > 1.02) balls.splice(k, 1);
    for (let k = drops.length - 1; k >= 0; k--) {
      const d = drops[k];
      d.y += 0.35 * dt;
      if (d.y > 0.86 && d.y < 0.92 && Math.abs(d.x - paddleX) < paddleW / 2) {
        sfx.powerup();
        if (d.kind === 'wide') paddleW = Math.min(0.42, paddleW + 0.08);
        else
          for (const b of balls.slice(0, 3))
            if (!b.stuck) balls.push({ x: b.x, y: b.y, vx: -b.vx, vy: b.vy, stuck: false }, { x: b.x, y: b.y, vx: b.vx * 0.7, vy: b.vy, stuck: false });
        drops.splice(k, 1);
      } else if (d.y > 1) drops.splice(k, 1);
    }
    if (!balls.length) {
      lives--;
      sfx.lifeLost();
      telegram.haptic('error');
      if (lives <= 0) {
        over = true;
        setTimeout(() => done.resolve({ win: false, score }), 600);
      } else newBall();
    }
    if (bricks.every((b) => b.hp <= 0)) {
      over = true;
      sfx.win();
      telegram.haptic('success');
      setTimeout(() => done.resolve({ win: true, score: score + lives * 100 }), 500);
    }
    draw();
  });

  function draw(): void {
    const { ctx, w, h: H } = c;
    sky(ctx, w, H, th);
    for (const br of bricks) {
      if (br.hp <= 0) continue;
      const [x, y, bw, bh] = brickRect(br);
      ctx.fillStyle = COLORS[br.r % COLORS.length];
      ctx.globalAlpha = br.hp > 1 ? 1 : 0.85;
      ctx.beginPath();
      ctx.roundRect(x * w + 2, y * H + 2, bw * w - 4, bh * H - 4, 5);
      ctx.fill();
      if (br.bonus) emoji(ctx, '✨', (x + bw / 2) * w, (y + bh / 2) * H, bh * H * 0.6);
    }
    ctx.globalAlpha = 1;
    for (const d of drops) emoji(ctx, d.kind === 'multi' ? '➕' : '↔️', d.x * w, d.y * H, 24);
    ctx.fillStyle = th.accent;
    ctx.beginPath();
    ctx.roundRect((paddleX - paddleW / 2) * w, 0.885 * H, paddleW * w, 12, 6);
    ctx.fill();
    const bs = Math.max(16, w * 0.045);
    for (const b of balls) emoji(ctx, cfg.ball, b.x * w, b.y * H - bs / 2 + 2, bs);
    const left = bricks.filter((b) => b.hp > 0).length;
    h.set(`${'❤️'.repeat(lives)}`, `${Math.round((1 - left / totalBricks) * 100)}% · ${score}`);
  }

  return {
    result: done.promise,
    destroy: () => {
      lp.stop();
      c.cv.remove();
      h.remove();
      hideHint();
    },
    pause: () => lp.pause(),
  };
};
