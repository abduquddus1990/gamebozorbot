import { Store } from '../../shared/storage';

export interface ChessProgress {
  wins: number[]; // har bir bot darajasini yutganlar soni (5 ta)
  draws: number;
  losses: number;
}

export const progress = new Store<ChessProgress>(
  'shaxmat',
  () => ({ wins: [0, 0, 0, 0, 0], draws: 0, losses: 0 }),
  (a, b) => ({
    wins: [0, 1, 2, 3, 4].map((i) => Math.max(a.wins[i] ?? 0, b.wins?.[i] ?? 0)),
    draws: Math.max(a.draws, b.draws ?? 0),
    losses: Math.max(a.losses, b.losses ?? 0),
  }),
);

export function recordGame(level: number, res: 'win' | 'draw' | 'loss'): void {
  const p = progress.data;
  if (res === 'win') p.wins[level] = (p.wins[level] ?? 0) + 1;
  else if (res === 'draw') p.draws++;
  else p.losses++;
  progress.save();
}
