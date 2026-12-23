/* Minora: blok chapga-o'ngga suzadi, bosganda tushadi; chetdan chiqqan qismi kesiladi. Maqsad — N blok. */
import { sfx } from '../../shared/audio';
import { telegram } from '../../shared/telegram';
import { t } from '../i18n';
import { deferred, emoji, hint, hud, loop, makeCanvas, sky, theme, type Engine } from './common';

export const tower: Engine = ({ el, cfg, level }) => {
  const L = cfg.levels[level] as { target: number; speed: number; width: number };
  const th = theme(cfg.theme);
  const done = deferred<{ win: boolean; score: number }>();
  const c = makeCanvas(el);
  const h = hud(el);
  const hideHint = hint(el, t('tap_drop'));
  const COLORS = [th.accent, '#ffd166', '#06d6a0', '#118ab2', '#ef476f', '#8338ec'];

  const stack: { x: number; w: number }[] = [{ x: 0.5 - L.width / 200, w: L.width / 100 }]; // 0..1 kenglikda
  let cur = { x: 0, w: stack[0].w, dir: 1 };
  let score = 0;
  let over = false;
  let camera = 0;
  let perfect = 0;
  const falling: { x: number; w: number; y: number; vy: number; col: string }[] = [];
  const speed = (): number => 0.35 + L.speed * 0.1 + stack.length * 0.006;

  const drop = (): void => {
    hideHint();
    if (over) return;
    const top = stack[stack.length - 1];
    const left = Math.max(cur.x, top.x);
    const right = Math.min(cur.x + cur.w, top.x + top.w);
    const w = right - left;
    if (w <= 0.004) {
      over = true;
      falling.push({ x: cur.x, w: cur.w, y: stack.length, vy: 0, col: COLORS[stack.length % COLORS.length] });
      sfx.lifeLost();
      telegram.haptic('error');
      setTimeout(() => done.resolve({ win: false, score }), 900);
      return;
    }
    let nx = left;
    let nw = w;
    if (Math.abs(cur.x - top.x) < 0.012) {
      // aniq tushdi — kesilmaydi, ketma-ket bo'lsa biroz kengayadi
      nx = top.x;
      nw = Math.min(L.width / 100, top.w + (perfect >= 2 ? 0.02 : 0));
      perfect++;
      score += 20;
      sfx.powerup();
    } else {
      perfect = 0;
      const cutX = cur.x < top.x ? cur.x : right;
      falling.push({ x: cutX, w: cur.w - w, y: stack.length, vy: 0, col: COLORS[stack.length % COLORS.length] });
      sfx.paddle();
    }
    stack.push({ x: nx, w: nw });
    score += 10;
    telegram.haptic('light');
    if (stack.length - 1 >= L.target) {
      over = true;
      sfx.win();
      telegram.haptic('success');
      setTimeout(() => done.resolve({ win: true, score: score + 100 }), 600);
      return;
    }
    cur = { x: cur.dir > 0 ? -nw : 1, w: nw, dir: cur.dir > 0 ? 1 : -1 };
  };
  const onDown = (e: PointerEvent): void => {
    e.preventDefault();
    if (lp.paused()) {
      lp.resume();
      return;
    }
    drop();
  };
  c.cv.addEventListener('pointerdown', onDown);
  cur.x = -cur.w;

  const lp = loop((dt) => {
    if (!over) {
      cur.x += cur.dir * speed() * dt;
      if (cur.x > 1) cur.dir = -1;
      if (cur.x + cur.w < 0) cur.dir = 1;
    }
    for (const f of falling) {
      f.vy += 9 * dt;
      f.y -= f.vy * dt;
    }
    const want = Math.max(0, stack.length - 7);
    camera += (want - camera) * Math.min(1, dt * 4);
    draw();
  });

  function draw(): void {
    const { ctx, w, h: H } = c;
    sky(ctx, w, H, th);
    const bh = Math.min(34, H / 16);
    const base = H * 0.88;
    const yOf = (i: number): number => base - (i - camera) * bh;
    for (let k = 0; k < 4; k++) emoji(ctx, th.deco, (k * 0.29 + 0.1) * w, H * 0.12 + ((k * 37) % 60) + camera * bh * 0.3, 28);
    ctx.fillStyle = th.ground;
    ctx.fillRect(0, yOf(0) + bh, w, H);
    stack.forEach((s, i) => {
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.beginPath();
      ctx.roundRect(s.x * w, yOf(i), s.w * w, bh - 2, 4);
      ctx.fill();
    });
    for (const f of falling) {
      ctx.fillStyle = f.col;
      ctx.globalAlpha = 0.7;
      ctx.fillRect(f.x * w, yOf(f.y), f.w * w, bh - 2);
    }
    ctx.globalAlpha = 1;
    if (!over) {
      ctx.fillStyle = COLORS[stack.length % COLORS.length];
      ctx.beginPath();
      ctx.roundRect(cur.x * w, yOf(stack.length), cur.w * w, bh - 2, 4);
      ctx.fill();
    }
    h.set(`🏗 ${stack.length - 1} / ${L.target}`, `⭐ ${score}`);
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
