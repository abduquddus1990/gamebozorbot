import { Store } from '../../shared/storage';

export interface BlocksProgress {
  best: number; // cheksiz rejim rekordi
  games: number;
  daily: Record<string, number>; // sana -> o'sha kungi eng yaxshi natija (oxirgi 7 kun saqlanadi)
}

export const progress = new Store<BlocksProgress>(
  'blocks',
  () => ({ best: 0, games: 0, daily: {} }),
  (a, b) => {
    const daily = { ...a.daily };
    for (const [k, v] of Object.entries(b.daily ?? {})) daily[k] = Math.max(daily[k] ?? 0, v);
    return { best: Math.max(a.best, b.best), games: Math.max(a.games, b.games), daily: trim(daily) };
  },
);

function trim(d: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(d).sort(([x], [y]) => (x < y ? 1 : -1)).slice(0, 7));
}

/** day = null — cheksiz rejim. */
export function recordGame(day: string | null, score: number): void {
  const p = progress.data;
  p.games++;
  if (day) p.daily = trim({ ...p.daily, [day]: Math.max(p.daily[day] ?? 0, score) });
  else p.best = Math.max(p.best, score);
  progress.save();
}
