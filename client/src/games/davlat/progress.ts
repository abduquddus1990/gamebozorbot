import { Store } from '../../shared/storage';

export interface DavlatProgress {
  unlocked: number; // ochiq hudud (1..4)
  stars: Record<string, number>;
  best: Record<string, number>;
  daily: Record<string, number>;
  known: string[]; // to'g'ri topilgan davlatlar (kolleksiya)
}

export const progress = new Store<DavlatProgress>(
  'davlat',
  () => ({ unlocked: 1, stars: {}, best: {}, daily: {}, known: [] }),
  (a, b) => {
    const out: DavlatProgress = { unlocked: Math.max(a.unlocked, b.unlocked ?? 1), stars: { ...a.stars }, best: { ...a.best }, daily: { ...a.daily }, known: [...new Set([...(a.known ?? []), ...(b.known ?? [])])] };
    for (const [k, v] of Object.entries(b.stars ?? {})) out.stars[k] = Math.max(out.stars[k] ?? 0, v);
    for (const [k, v] of Object.entries(b.best ?? {})) out.best[k] = Math.max(out.best[k] ?? 0, v);
    for (const [k, v] of Object.entries(b.daily ?? {})) out.daily[k] = Math.max(out.daily[k] ?? 0, v);
    out.daily = trim(out.daily);
    return out;
  },
);

function trim(d: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(d).sort(([x], [y]) => (x < y ? 1 : -1)).slice(0, 7));
}

export function recordRun(level: number, day: string | null, stars: number, score: number, known: string[]): boolean {
  const p = progress.data;
  p.known = [...new Set([...p.known, ...known])];
  let record: boolean;
  if (day) {
    record = score > (p.daily[day] ?? 0);
    p.daily = trim({ ...p.daily, [day]: Math.max(p.daily[day] ?? 0, score) });
  } else {
    const k = String(level);
    record = score > (p.best[k] ?? 0);
    p.stars[k] = Math.max(p.stars[k] ?? 0, stars);
    p.best[k] = Math.max(p.best[k] ?? 0, score);
    if (stars > 0) p.unlocked = Math.max(p.unlocked, level + 1);
  }
  progress.save();
  return record;
}
