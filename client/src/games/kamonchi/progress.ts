import { Store } from '../../shared/storage';

export interface KamonchiProgress {
  unlocked: number;
  stars: Record<string, number>;
  best: Record<string, number>;
  daily: Record<string, number>;
}

export const progress = new Store<KamonchiProgress>(
  'kamonchi',
  () => ({ unlocked: 1, stars: {}, best: {}, daily: {} }),
  (a, b) => {
    const out: KamonchiProgress = { unlocked: Math.max(a.unlocked, b.unlocked ?? 1), stars: { ...a.stars }, best: { ...a.best }, daily: { ...a.daily } };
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

/** Natijani saqlash; true — rekord. day berilsa — kunlik. */
export function recordLevel(level: number, stars: number, score: number, day?: string): boolean {
  const p = progress.data;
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
