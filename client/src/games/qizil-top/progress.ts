import { Store } from '../../shared/storage';

export interface QtProgress {
  unlocked: number;
  stars: Record<string, number>;
  best: Record<string, number>;
}

export const progress = new Store<QtProgress>(
  'qizil',
  () => ({ unlocked: 1, stars: {}, best: {} }),
  (a, b) => {
    const out: QtProgress = { unlocked: Math.max(a.unlocked, b.unlocked), stars: { ...a.stars }, best: { ...a.best } };
    for (const [k, v] of Object.entries(b.stars)) out.stars[k] = Math.max(out.stars[k] ?? 0, v);
    for (const [k, v] of Object.entries(b.best)) out.best[k] = Math.max(out.best[k] ?? 0, v);
    return out;
  },
);

export function recordResult(level: number, stars: number, score: number): void {
  const p = progress.data;
  const k = String(level);
  p.stars[k] = Math.max(p.stars[k] ?? 0, stars);
  p.best[k] = Math.max(p.best[k] ?? 0, score);
  if (stars > 0) p.unlocked = Math.max(p.unlocked, level + 1);
  progress.save();
}
