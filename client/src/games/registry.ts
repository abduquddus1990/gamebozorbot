import type { GameMeta } from './types';
import { ballSummary } from './ball/meta';
import { blocksSummary } from './blocks/meta';
import { xazinaSummary } from './xazina/meta';
import { minoraSummary } from './minora/meta';
import { penaltySummary } from './penalty/meta';
import { davlatSummary } from './davlat/meta';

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
    id: 'minora',
    title: 'Minora',
    tagline: 'Shahardan koinotgacha — blokma-blok qur',
    icon: '🏗',
    accent: '#2c8fe0',
    load: () => import('./minora'),
    summary: minoraSummary,
  },
  {
    id: 'penalty',
    title: 'Penalti',
    tagline: 'Zarba ham, seyv ham — Jahon chempionatigacha',
    icon: '⚽️',
    accent: '#34c26a',
    load: () => import('./penalty'),
    summary: penaltySummary,
  },
  {
    id: 'davlat',
    title: 'Bu qaysi davlat?',
    tagline: 'Bayroq, xarita, poytaxt — 102 davlat',
    icon: '🌍',
    accent: '#7b5cff',
    load: () => import('./davlat'),
    summary: davlatSummary,
  },
];

export const findGame = (id: string): GameMeta | undefined => GAMES.find((g) => g.id === id && !g.soon);
