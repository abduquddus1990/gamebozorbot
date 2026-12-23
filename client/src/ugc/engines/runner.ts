/* Yuguruvchi: qahramon o'zi yuguradi, bosish — sakrash (havoda yana bir marta). To'siqqa tegsa — yutqazadi. */
import { sfx } from '../../shared/audio';
import { mulberry32 } from '../../shared/rng';
import { telegram } from '../../shared/telegram';
import { t } from '../i18n';
import { deferred, emoji, hint, hud, loop, makeCanvas, sky, theme, type Engine } from './common';

export const runner: Engine = ({ el, cfg, level }) => {
  const L = cfg.levels[level] as { length: number; speed: number; obstacles: number; coins: number };
  const th = theme(cfg.theme);
  const done = deferred<{ win: boolean; score: number }>();
  const c = makeCanvas(el);
  const h = hud(el);
  const hideHint = hint(el, t('tap_jump'));
  const rnd = mulberry32(level * 7919 + 17);

  const unit = (): number => Math.min(c.w, c.h * 0.6) / 9; // o'lcham birligi
  const groundY = (): number => c.h * 0.78;
  const speed = 4.2 + L.speed * 0.9; // birlik/soniya
  const total = L.length; // soniya
  let time = 0;
  let dist = 0;
  let coins = 0;
  let y = 0; // yerdan balandlik (birlik)
  let vy = 0;
  let jumps = 0;
  let over = false;
  let nextObs = 2.5;
  let nextCoin = 1.5;
  const objs: { x: number; y: number; kind: 'o' | 'c'; dead?: boolean }[] = [];

  const jump = (): void => {
    hideHint();
    if (over || jumps >= 2) return;
    vy = jumps ? 9.5 : 11.5;
    jumps++;
    sfx.paddle();
  };
  const onDown = (e: PointerEvent): void => {
    e.preventDefault();
    if (lp.paused()) {
      lp.resume();
      return;
    }
    jump();
  };
  c.cv.addEventListener('pointerdown', onDown);

  const lp = loop((dt) => {
    if (over) return;
    time += dt;
    dist += speed * dt;
    vy -= 30 * dt;
    y += vy * dt;
    if (y <= 0) {
      y = 0;
      vy = 0;
      jumps = 0;
    }
    // yaratish (masofa bo'yicha, birliklarda)
    const gapObs = 9 - L.obstacles * 1.2 + rnd() * 4;
    if (dist > nextObs && time < total - 2) {
      objs.push({ x: dist + 12, y: 0, kind: 'o' });
      if (L.obstacles >= 4 && rnd() < 0.25) objs.push({ x: dist + 13, y: 0, kind: 'o' });
      nextObs = dist + gapObs;
    }
    if (L.coins > 0 && dist > nextCoin) {
      const air = rnd() < 0.5 ? 2.2 : 0.4;
      for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) objs.push({ x: dist + 13 + k * 1.1, y: air, kind: 'c' });
      nextCoin = dist + 12 - L.coins * 1.5 + rnd() * 4;
    }
    // to'qnashuv (qahramon x = dist + 2)
    const hx = dist + 2;
    for (const o of objs) {
      if (o.dead) continue;
      const dx = Math.abs(o.x - hx);
      if (o.kind === 'o' && dx < 0.62 && y < 0.8) {
        over = true;
        sfx.lifeLost();
        telegram.haptic('error');
        setTimeout(() => done.resolve({ win: false, score: Math.round(dist) + coins * 10 }), 700);
      } else if (o.kind === 'c' && dx < 0.7 && Math.abs(o.y - y) < 0.9) {
        o.dead = true;
        coins++;
        sfx.brick();
      }
    }
    for (let k = objs.length - 1; k >= 0; k--) if (objs[k].x < dist - 4 || objs[k].dead) objs.splice(k, 1);
    if (time >= total && !over) {
      over = true;
      sfx.win();
      telegram.haptic('success');
      setTimeout(() => done.resolve({ win: true, score: Math.round(dist) + coins * 10 + 200 }), 500);
    }
    draw();
  });

  function draw(): void {
    const { ctx, w } = c;
    const u = unit();
    const gy = groundY();
    sky(ctx, w, c.h, th);
    // bezak (sekin siljiydi)
    for (let k = 0; k < 5; k++) {
      const x = ((k * 211 - dist * u * 0.25) % (w + 120) + w + 120) % (w + 120) - 60;
      emoji(ctx, th.deco, x, c.h * (0.15 + (k % 3) * 0.1), u * 0.9);
    }
    ctx.fillStyle = th.ground;
    ctx.fillRect(0, gy, w, c.h - gy);
    ctx.fillStyle = '#0002';
    for (let k = 0; k < 12; k++) {
      const x = ((k * 70 - dist * u) % (w + 70) + w + 70) % (w + 70) - 35;
      ctx.fillRect(x, gy + 6, 30, 4);
    }
    const hx0 = u * 2;
    for (const o of objs) {
      const sx = hx0 + (o.x - dist - 2) * u + u * 2 - u * 2;
      emoji(ctx, o.kind === 'o' ? cfg.obstacle : cfg.coin, sx, gy - u * 0.5 - o.y * u, o.kind === 'o' ? u * 1.05 : u * 0.8);
    }
    const bob = y === 0 ? Math.sin(time * 18) * u * 0.05 : 0;
    emoji(ctx, cfg.hero, hx0, gy - u * 0.55 - y * u + bob, u * 1.15, true);
    // progress
    ctx.fillStyle = '#0003';
    ctx.fillRect(16, 12, w - 32, 6);
    ctx.fillStyle = th.accent;
    ctx.fillRect(16, 12, (w - 32) * Math.min(1, time / total), 6);
    h.set(`${cfg.coin} ${coins}`, `${Math.max(0, Math.ceil(total - time))}s`);
  }

  return {
    result: done.promise,
    destroy: () => {
      lp.stop();
      c.cv.removeEventListener('pointerdown', onDown);
      c.cv.remove();
      h.remove();
      hideHint();
    },
    pause: () => lp.pause(),
  };
};
