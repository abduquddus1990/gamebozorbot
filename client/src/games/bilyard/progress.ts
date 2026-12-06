import { Store } from '../../shared/storage';

export interface BilyardProgress {
  wins: [number, number, number]; // botlarni yutganlar soni (Oson, O'rta, Usta)
}

export const progress = new Store<BilyardProgress>(
  'bilyard',
  () => ({ wins: [0, 0, 0] }),
  (a, b) => ({ wins: [0, 1, 2].map((i) => Math.max(a.wins[i] ?? 0, b.wins?.[i] ?? 0)) as [number, number, number] }),
);

export function recordWin(level: number): void {
  progress.data.wins[level]++;
  progress.save();
}
