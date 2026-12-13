/* Darajalarni avtomatik o'yinchi bilan tekshirish: npm run test:qizil */
import { World, T, Tile, BALL_R, type Input } from '../src/games/qizil-top/world';
import { LEVELS } from '../src/games/qizil-top/levels';

const DT = 1 / 120;
let failed = false;

for (const [i, lvl] of LEVELS.entries()) {
  const w = new World(lvl);
  w.lives = 99; // bot o'lsa ham davom etsin — darajani umuman o'tib bo'ladimi, shuni tekshiramiz
  let stuck = 0;
  let t = 0;
  let maxX = 0;
  while (t < 300 && w.state !== 'won' && w.state !== 'over') {
    const b = w.ball;
    const ring = w.rings.filter((r) => !r.taken).sort((a, c) => a.x - c.x)[0];
    const target = ring ?? w.exit;
    const dx = target.x - b.x;
    const dir = dx > 4 ? 1 : dx < -4 ? -1 : 0;
    const inp: Input = { left: dir < 0, right: dir > 0, jump: false };

    if (dir && Math.abs(b.vx) < 12) stuck += DT;
    else stuck = 0;
    const col = (px: number) => Math.floor(px / T);
    const row = Math.floor(b.y / T);
    const hazardAhead = [1, 2].some((k) => {
      const tt = w.tileAt(col(b.x + dir * (k * T + 4)), row);
      const below = w.tileAt(col(b.x + dir * (k * T + 4)), row + 1);
      return tt === Tile.SpikeUp || below === Tile.SpikeUp;
    });
    const enemyAhead = w.enemies.some((e) => (e.x - b.x) * dir > 0 && Math.abs(e.x - b.x) < 44 && Math.abs(e.y - b.y) < 26);
    const targetAbove = target.y < b.y - 10 && Math.abs(dx) < 36;
    if (stuck > 0.15 || hazardAhead || enemyAhead || targetAbove || b.inWater) inp.jump = true;

    w.step(DT, inp);
    t += DT;
    maxX = Math.max(maxX, b.x);
  }
  const ok = w.state === 'won';
  if (!ok) failed = true;
  console.log(
    `${ok ? '✅' : '❌'} ${i + 1}. ${lvl.name}: ${w.state}, vaqt ${t.toFixed(1)}s, o'limlar ${w.deaths}, ` +
      `halqalar ${w.rings.length - w.ringsLeft}/${w.rings.length}, ball ${w.score}` +
      (ok ? '' : `, eng uzoq x=${Math.round(maxX / T)} plitka, to'p (${Math.round(w.ball.x / T)},${Math.round(w.ball.y / T)})`),
  );
  void BALL_R;
}
process.exit(failed ? 1 : 0);
