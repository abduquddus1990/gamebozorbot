import type { GameMeta } from './types';
import { ballSummary } from './ball/meta';
import { xazinaSummary } from './xazina/meta';
import { minoraSummary } from './minora/meta';
import { penaltySummary } from './penalty/meta';
import { davlatSummary } from './davlat/meta';
import { bilyardSummary } from './bilyard/meta';
import { kamonchiSummary } from './kamonchi/meta';
import { nardSummary } from './nard/meta';
import { qizilSummary } from './qizil-top/meta';
import { shaxmatSummary } from './shaxmat/meta';
import { BALL_LOGO, QIZIL_LOGO, SHAXMAT_LOGO } from './logos';

/**
 * O'yinlar ro'yxati — katalog shu tartibda ko'rsatadi.
 * `load` dagi import() tufayli har bir o'yin alohida fayl bo'lib yig'iladi va faqat ochilganda yuklanadi.
 */
export const GAMES: GameMeta[] = [
  {
    id: 'davlat',
    title: 'Bu qaysi davlat?',
    tagline: 'Bayroq, xarita, poytaxt — 102 davlat',
    icon: '🌍',
    accent: '#7b5cff',
    load: () => import('./davlat'),
    summary: davlatSummary,
  },
  {
    id: 'shaxmat',
    title: 'Shaxmat',
    tagline: 'Bot (5 daraja) yoki do‘st bilan online',
    icon: '♞',
    logo: SHAXMAT_LOGO,
    accent: '#d9962b',
    load: () => import('./shaxmat'),
    summary: shaxmatSummary,
  },
  {
    id: 'bilyard',
    title: 'Bilyard 3D',
    tagline: 'Erkin piramida — bot yoki do‘st bilan online',
    icon: '🎱',
    accent: '#1f9a55',
    load: () => import('./bilyard'),
    summary: bilyardSummary,
  },
  {
    id: 'nard',
    title: 'Nard 3D',
    tagline: 'Uzun nard — bot yoki do‘st bilan online',
    icon: '🎲',
    accent: '#b5651d',
    load: () => import('./nard'),
    summary: nardSummary,
  },
  {
    id: 'kamonchi',
    title: 'Kamonchi 3D',
    tagline: 'Shamolni hisobla — 90 metrdan markazga ur',
    icon: '🏹',
    accent: '#c9762e',
    load: () => import('./kamonchi'),
    summary: kamonchiSummary,
  },
  {
    id: 'ball',
    title: 'Ball ×3 Breakout',
    tagline: "Yuzlab to'p, devorlar va 8 xil bonus",
    icon: '⚪️',
    logo: BALL_LOGO,
    accent: '#f26b5b',
    load: () => import('./ball'),
    summary: ballSummary,
  },
  {
    id: 'qizil',
    title: "Qizil To'p",
    tagline: '24 daraja: g‘or, suv osti, muz, vulqon',
    icon: '🔴',
    logo: QIZIL_LOGO,
    accent: '#e3241d',
    load: () => import('./qizil-top'),
    summary: qizilSummary,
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
];

/** Foydalanuvchilar yasagan o'yinlar: ?game=u_<id> (katalogda ko'rinmaydi). */
const HIDDEN: GameMeta[] = [
  { id: 'u', title: 'Gamebozor', tagline: '', icon: '🎮', accent: '#7b5cff', hidden: true, load: () => import('../ugc/player') },
];

export const findGame = (id: string): GameMeta | undefined => [...GAMES, ...HIDDEN].find((g) => g.id === id && !g.soon);
