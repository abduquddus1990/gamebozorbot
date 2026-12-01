import { Store } from '../../shared/storage';

export interface BallProgress {
  unlocked: number; // ochilgan eng katta daraja
  stars: Record<string, number>;
  best: Record<string, number>;
  quality: number; // 0 = eng yuqori grafika
}

export const STORE_NAME = 'ball';

export const progress = new Store<BallProgress>(
  STORE_NAME,
  () => ({ unlocked: 1, stars: {}, best: {}, quality: 0 }),
  (a, b) => {
    const out: BallProgress = { ...a, unlocked: Math.max(a.unlocked, b.unlocked), stars: { ...a.stars }, best: { ...a.best } };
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
