import type { GameMeta } from './types';
import { ballSummary } from './ball/meta';
import { blocksSummary } from './blocks/meta';
import { xazinaSummary } from './xazina/meta';
import { somsaSummary } from './somsa/meta';

/**
 * O'yinlar ro'yxati — katalog shu tartibda ko'rsatadi.
 * `load` dagi import() tufayli har bir o'yin alohida fayl bo'lib yig'iladi va faqat ochilganda yuklanadi.
 */
export const GAMES: GameMeta[] = [
  {
    id: 'ball',
    title: 'Ball ×3 Breakout',
    tagline: "Yuzlab to'p, devorlar va 8 xil bonus",
    icon: '⚪️',
    accent: '#f26b5b',
    load: () => import('./ball'),
    summary: ballSummary,
  },
  {
    id: 'blocks',
    title: 'Blok Puzzle',
    tagline: "8×8 maydon, qatorlarni to'ldir",
    icon: '🧩',
    accent: '#16b6d9',
    load: () => import('./blocks'),
    summary: blocksSummary,
  },
  {
    id: 'xazina',
    title: 'Samarqand Xazinasi',
    tagline: 'Registon va Buxoro — qimmatbaho toshlarni yig‘',
    icon: '💎',
    accent: '#d9a52b',
    load: () => import('./xazina'),
    summary: xazinaSummary,
  },
  {
    id: 'somsa',
    title: 'Chitir somsa',
    tagline: 'Bug‘doydan to‘y oshigacha — qozonga tashla, qo‘shib pishir',
    icon: '🥟',
    accent: '#e8913a',
    load: () => import('./somsa'),
    summary: somsaSummary,
  },
  {
    id: 'penalty',
    title: 'Penalti',
    tagline: 'Darvozabonni aldab gol ur',
    icon: '⚽️',
    accent: '#34c26a',
    soon: true,
  },
];

export const findGame = (id: string): GameMeta | undefined => GAMES.find((g) => g.id === id && !g.soon);
