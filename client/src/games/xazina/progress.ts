import { Store } from '../../shared/storage';

export type BoosterId = 'hammer' | 'shuffle' | 'bomb' | 'wand';

export interface XazinaProgress {
  unlocked: number;
  stars: Record<string, number>;
  best: Record<string, number>;
  boosters: Record<BoosterId, number>;
  gift: string; // oxirgi kunlik sovg'a olingan sana
}

export const START_BOOSTERS: Record<BoosterId, number> = { hammer: 3, shuffle: 3, bomb: 3, wand: 2 };

export const progress = new Store<XazinaProgress>(
  'xazina',
  () => ({ unlocked: 1, stars: {}, best: {}, boosters: { ...START_BOOSTERS }, gift: '' }),
  (a, b) => {
    const out: XazinaProgress = {
      unlocked: Math.max(a.unlocked, b.unlocked),
      stars: { ...a.stars },
      best: { ...a.best },
      // Yordamchilar: telefon almashsa ham yo'qolmasin, lekin ikki marta qo'shilmasin — kattasi
      boosters: { ...START_BOOSTERS, ...a.boosters },
      gift: a.gift > b.gift ? a.gift : b.gift,
    };
    for (const [k, v] of Object.entries(b.stars ?? {})) out.stars[k] = Math.max(out.stars[k] ?? 0, v);
    for (const [k, v] of Object.entries(b.best ?? {})) out.best[k] = Math.max(out.best[k] ?? 0, v);
    for (const k of Object.keys(START_BOOSTERS) as BoosterId[]) out.boosters[k] = Math.max(out.boosters[k] ?? 0, b.boosters?.[k] ?? 0);
    return out;
  },
);

export function recordLevel(level: number, stars: number, score: number): { firstThree: boolean } {
  const p = progress.data;
  const k = String(level);
  const firstThree = stars === 3 && (p.stars[k] ?? 0) < 3;
  p.stars[k] = Math.max(p.stars[k] ?? 0, stars);
  p.best[k] = Math.max(p.best[k] ?? 0, score);
  if (stars > 0) p.unlocked = Math.max(p.unlocked, level + 1);
  progress.save();
  return { firstThree };
}
