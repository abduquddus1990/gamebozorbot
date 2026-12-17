/* Darajalarni avtomatik o'yinchi bilan tekshirish: npm run test:qizil */
import { LEVELS } from '../src/games/qizil-top/levels';
import { LEVEL_COUNT } from '../src/games/qizil-top/count';
import { playLevel } from './qizil-bot';

let failed = LEVELS.length !== LEVEL_COUNT;
if (failed) console.log(`❌ count.ts (${LEVEL_COUNT}) va levels.ts (${LEVELS.length}) mos emas`);
for (const [i, lvl] of LEVELS.entries()) {
  const r = playLevel(lvl, 300);
  if (!r.won || r.time > lvl.par) failed = true;
  console.log(
    `${r.won ? '✅' : '❌'} ${i + 1}. ${lvl.name}: vaqt ${r.time.toFixed(1)}s (par ${lvl.par}), o'limlar ${r.deaths}, ` +
      `halqalar ${r.rings}/${r.ringsTotal}, ball ${r.score}` + (r.won ? '' : `, to'p (${r.at[0]},${r.at[1]})`),
  );
}
process.exit(failed ? 1 : 0);
