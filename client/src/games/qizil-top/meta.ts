/* Katalog uchun yengil fayl: o'yin kodini yuklamasdan progressni o'qiydi. */
import { LEVEL_COUNT } from './count';

export function qizilSummary(): string {
  try {
    const raw = localStorage.getItem('gh_qizil_v1');
    if (!raw) return 'Yangi o‘yin · retro';
    const p = JSON.parse(raw) as { unlocked?: number; stars?: Record<string, number> };
    const stars = Object.values(p.stars ?? {}).reduce((a, b) => a + b, 0);
    return `${Math.min(p.unlocked ?? 1, LEVEL_COUNT)}-daraja · ⭐ ${stars}/${LEVEL_COUNT * 3}`;
  } catch {
    return '';
  }
}
