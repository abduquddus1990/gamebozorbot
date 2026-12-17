/* Shaxmat qoidalari testi (perft — ma'lum yurishlar soni) va bot tekshiruvi: npm run test:shaxmat */
import { Position, perft, replay, result, san, uci } from '../src/games/shaxmat/logic';
import { search, LEVELS } from '../src/games/shaxmat/ai';

let failed = false;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = got === want;
  if (!ok) failed = true;
  console.log(`${ok ? '✅' : '❌'} ${name}: ${got}${ok ? '' : ` (kutilgan ${want})`}`);
};

const cases: [string, number, number][] = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
];
for (const [fen, d, n] of cases) {
  const p = new Position(fen);
  const t = Date.now();
  const got = perft(p, d);
  check(`perft(${d}) ${fen.slice(0, 22)}… ${Date.now() - t}ms`, got, n);
  check('  fen qaytadi', p.fen(), fen);
}

// Mat, pat, SAN
const fool = replay(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
check('Ahmoq mati: SAN', fool.sans.join(' '), 'f3 e5 g4 Qh4#');
check('Ahmoq mati: natija', JSON.stringify(result(fool.pos)), '{"winner":1,"reason":"mate"}');
check('Pat', result(new Position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))?.reason, 'stalemate');
check('K+B vs K — kuch yetmaydi', result(new Position('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1'))?.reason, 'material');
const rep = replay(['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
check('Uch marta takrorlanish', result(rep.pos)?.reason, 'repeat');
const p2 = new Position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
check('Rokirovka SAN', p2.legal().map((m) => san(p2, m)).filter((s) => s.startsWith('O')).sort().join(','), 'O-O,O-O-O');

// Bot: 1 yurishda mat topadi (har darajada ham, 1-dan tashqari)
const mateIn1 = new Position('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
for (let lv = 2; lv < LEVELS.length; lv++) {
  const r = search(mateIn1.clone(), LEVELS[lv], () => 0.5);
  check(`Bot ${lv + 1}-daraja: 1 yurishda mat`, uci(r.move), 'd1d8');
}
// Bot tezligi: boshlang'ich holatda har daraja
for (let lv = 0; lv < LEVELS.length; lv++) {
  const t = Date.now();
  const r = search(new Position(), LEVELS[lv], Math.random);
  console.log(`   ${LEVELS[lv].name}: ${uci(r.move)} chuqurlik ${r.depth}, ${r.nodes} tugun, ${Date.now() - t}ms`);
}
// Bot o'zi bilan o'ynaydi: Usta vs Yangi — Usta yutishi kerak
{
  const pos = new Position();
  let res = null;
  let ply = 0;
  while (!(res = result(pos)) && ply < 300) {
    const lv = pos.turn === 0 ? LEVELS[4] : LEVELS[0];
    const r = search(pos.clone(), { ...lv, timeMs: Math.min(lv.timeMs, 300) }, Math.random);
    pos.make(r.move);
    ply++;
  }
  check(`Usta (oq) vs Yangi boshlovchi, ${ply} yarim yurish`, res?.winner, 0);
}
process.exit(failed ? 1 : 0);
