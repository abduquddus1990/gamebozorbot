import { Store } from '../../shared/storage';

export interface MinoraProgress {
  best: number; // cheksiz rejim rekordi (ochko)
  floors: number; // eng baland minora (qavat)
  games: number;
  daily: Record<string, number>; // sana -> eng yaxshi (oxirgi 7 kun)
}

export const progress = new Store<MinoraProgress>(
  'minora',
  () => ({ best: 0, floors: 0, games: 0, daily: {} }),
  (a, b) => {
    const daily = { ...a.daily };
    for (const [k, v] of Object.entries(b.daily ?? {})) daily[k] = Math.max(daily[k] ?? 0, v);
    return {
      best: Math.max(a.best, b.best ?? 0),
      floors: Math.max(a.floors, b.floors ?? 0),
      games: Math.max(a.games, b.games ?? 0),
      daily: trim(daily),
    };
  },
);

function trim(d: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(d).sort(([x], [y]) => (x < y ? 1 : -1)).slice(0, 7));
}

export function recordGame(day: string | null, score: number, floors: number): void {
  const p = progress.data;
  p.games++;
  p.floors = Math.max(p.floors, floors);
  if (day) p.daily = trim({ ...p.daily, [day]: Math.max(p.daily[day] ?? 0, score) });
  else p.best = Math.max(p.best, score);
  progress.save();
}
