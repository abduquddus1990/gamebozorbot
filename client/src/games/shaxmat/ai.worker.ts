/* Bot alohida oqimda o'ylaydi — ekran qotib qolmaydi. */
import { replay, uci } from './logic';
import { LEVELS, search } from './ai';

self.onmessage = (e: MessageEvent<{ id: number; moves: string[]; level: number }>) => {
  const { id, moves, level } = e.data;
  const { pos } = replay(moves);
  const r = search(pos, LEVELS[level], Math.random);
  (self as unknown as Worker).postMessage({ id, move: r.move ? uci(r.move) : '' });
};
