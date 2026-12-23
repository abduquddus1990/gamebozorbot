/* Xazina labirinti: surib (yoki tugmalar bilan) yur, barcha xazinalarni vaqt tugaguncha yig'. Dushmanlarga tegma. */
import { sfx } from '../../shared/audio';
import { mulberry32 } from '../../shared/rng';
import { telegram } from '../../shared/telegram';
import { t } from '../i18n';
import { deferred, emoji, hint, hud, loop, makeCanvas, theme, type Engine } from './common';

export const maze: Engine = ({ el, cfg, level }) => {
  const L = cfg.levels[level] as { size: number; treasures: number; enemies: number; time: number; seed: number };
  const th = theme(cfg.theme);
  const done = deferred<{ win: boolean; score: number }>();
  const c = makeCanvas(el);
  const h = hud(el);
  const hideHint = hint(el, t('swipe_move'));
  const rnd = mulberry32(L.seed * 17 + level);
  const N = L.size | 1;

  // ---- labirint (chuqurlik bo'yicha qidiruv). 1 = devor
  const wall: Uint8Array[] = Array.from({ length: N }, () => new Uint8Array(N).fill(1));
  const stack: [number, number][] = [[1, 1]];
  wall[1][1] = 0;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const dirs = [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ].filter(([dx, dy]) => cx + dx > 0 && cx + dx < N - 1 && cy + dy > 0 && cy + dy < N - 1 && wall[cx + dx][cy + dy]);
    if (!dirs.length) {
      stack.pop();
      continue;
    }
    const [dx, dy] = dirs[Math.floor(rnd() * dirs.length)];
    wall[cx + dx / 2][cy + dy / 2] = 0;
    wall[cx + dx][cy + dy] = 0;
    stack.push([cx + dx, cy + dy]);
  }
  // biroz qo'shimcha yo'laklar — boshi berk ko'chalar kamroq bo'lsin
  for (let k = 0; k < N; k++) {
    const x = 1 + Math.floor(rnd() * (N - 2));
    const y = 1 + Math.floor(rnd() * (N - 2));
    if ((x + y) % 2 === 1) wall[x][y] = 0;
  }
  const free: [number, number][] = [];
  for (let x = 1; x < N - 1; x++) for (let y = 1; y < N - 1; y++) if (!wall[x][y] && x + y > 4) free.push([x, y]);
  const pick = (): [number, number] => free.splice(Math.floor(rnd() * free.length), 1)[0] ?? [N - 2, N - 2];
  const gems = Array.from({ length: Math.min(L.treasures, free.length) }, () => ({ p: pick(), got: false }));
  const foes = Array.from({ length: Math.min(L.enemies, free.length) }, () => {
    const q = pick();
    return { x: q[0], y: q[1], tx: q[0], ty: q[1], t: 0 };
  });

  const me = { x: 1, y: 1, tx: 1, ty: 1, t: 1 };
  let want: [number, number] | null = null;
  let left = L.time;
  let lives = 3;
  let inv = 0;
  let score = 0;
  let over = false;

  const canGo = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < N && y < N && !wall[x][y];

  // ---- boshqaruv: surish yoki tugmalar
  let sx = 0;
  let sy = 0;
  const down = (e: PointerEvent): void => {
    hideHint();
    if (lp.paused()) lp.resume();
    sx = e.clientX;
    sy = e.clientY;
  };
  const up = (e: PointerEvent): void => {
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.hypot(dx, dy) < 18) return;
    want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  };
  c.cv.addEventListener('pointerdown', down);
  c.cv.addEventListener('pointerup', up);
  const pad = document.createElement('div');
  pad.className = 'ugc-dpad';
  pad.innerHTML = '<button data-d="0,-1">▲</button><button data-d="-1,0">◀</button><button data-d="1,0">▶</button><button data-d="0,1">▼</button>';
  el.appendChild(pad);
  pad.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) =>
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      hideHint();
      if (lp.paused()) lp.resume();
      const [dx, dy] = b.dataset.d!.split(',').map(Number);
      want = [dx, dy];
    }),
  );
  const kb = (e: KeyboardEvent): void => {
    const m: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (m[e.key]) want = m[e.key];
  };
  window.addEventListener('keydown', kb);

  const lp = loop((dt) => {
    if (over) return draw();
    left -= dt;
    inv = Math.max(0, inv - dt);
    // qahramon katakdan katakka silliq yuradi
    me.t = Math.min(1, me.t + dt * 7);
    if (me.t >= 1) {
      me.x = me.tx;
      me.y = me.ty;
      if (want && canGo(me.x + want[0], me.y + want[1])) {
        me.tx = me.x + want[0];
        me.ty = me.y + want[1];
        me.t = 0;
      }
    }
    for (const g of gems)
      if (!g.got && g.p[0] === me.tx && g.p[1] === me.ty && me.t > 0.5) {
        g.got = true;
        score += 100;
        sfx.powerup();
        telegram.haptic('light');
      }
    for (const f of foes) {
      f.t = Math.min(1, f.t + dt * 3.2);
      if (f.t >= 1) {
        f.x = f.tx;
        f.y = f.ty;
        const opts = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].filter(([dx, dy]) => canGo(f.x + dx, f.y + dy));
        // ba'zan qahramon tomonga
        opts.sort((a, b) => (rnd() < 0.35 ? Math.hypot(f.x + a[0] - me.x, f.y + a[1] - me.y) - Math.hypot(f.x + b[0] - me.x, f.y + b[1] - me.y) : rnd() - 0.5));
        if (opts.length) {
          f.tx = f.x + opts[0][0];
          f.ty = f.y + opts[0][1];
          f.t = 0;
        }
      }
      const fx = f.x + (f.tx - f.x) * f.t;
      const fy = f.y + (f.ty - f.y) * f.t;
      const mx = me.x + (me.tx - me.x) * me.t;
      const my = me.y + (me.ty - me.y) * me.t;
      if (inv <= 0 && Math.hypot(fx - mx, fy - my) < 0.6) {
        lives--;
        inv = 1.5;
        sfx.lifeLost();
        telegram.haptic('error');
        if (lives <= 0) end(false);
      }
    }
    if (gems.every((g) => g.got)) end(true);
    else if (left <= 0) end(false);
    draw();
  });

  function end(win: boolean): void {
    if (over) return;
    over = true;
    if (win) {
      sfx.win();
      telegram.haptic('success');
    }
    setTimeout(() => done.resolve({ win, score: score + (win ? Math.round(left) * 5 + lives * 50 : 0) }), 600);
  }

  function draw(): void {
    const { ctx, w, h: H } = c;
    ctx.fillStyle = th.top;
    ctx.fillRect(0, 0, w, H);
    const area = Math.min(w - 16, H - 170);
    const cs = area / N;
    const ox = (w - area) / 2;
    const oy = 50;
    ctx.fillStyle = th.bottom;
    ctx.fillRect(ox, oy, area, area);
    ctx.fillStyle = th.ground;
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (wall[x][y]) ctx.fillRect(ox + x * cs, oy + y * cs, cs + 0.5, cs + 0.5);
    for (const g of gems) if (!g.got) emoji(ctx, cfg.treasure, ox + (g.p[0] + 0.5) * cs, oy + (g.p[1] + 0.5) * cs, cs * 0.8);
    for (const f of foes) emoji(ctx, cfg.enemy, ox + (f.x + (f.tx - f.x) * f.t + 0.5) * cs, oy + (f.y + (f.ty - f.y) * f.t + 0.5) * cs, cs * 0.85);
    if (!(inv > 0 && Math.floor(left * 10) % 2))
      emoji(ctx, cfg.hero, ox + (me.x + (me.tx - me.x) * me.t + 0.5) * cs, oy + (me.y + (me.ty - me.y) * me.t + 0.5) * cs, cs * 0.9);
    const got = gems.filter((g) => g.got).length;
    h.set(`${'❤️'.repeat(Math.max(0, lives))}  ${cfg.treasure} ${got}/${gems.length}`, `⏱ ${Math.max(0, Math.ceil(left))}`);
  }

  return {
    result: done.promise,
    destroy: () => {
      lp.stop();
      window.removeEventListener('keydown', kb);
      c.cv.remove();
      pad.remove();
      h.remove();
      hideHint();
    },
    pause: () => lp.pause(),
  };
};
