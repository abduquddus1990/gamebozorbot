/* Katalog uchun yengil fayl: o'yin kodini yuklamasdan progressni o'qiydi. */

export function xazinaSummary(): string {
  try {
    const raw = localStorage.getItem('gh_xazina_v1');
    if (!raw) return 'Yangi o‘yin';
    const p = JSON.parse(raw) as { unlocked?: number; stars?: Record<string, number> };
    const stars = Object.values(p.stars ?? {}).reduce((a, b) => a + b, 0);
    return `${Math.min(p.unlocked ?? 1, 30)}-daraja · ⭐ ${stars}/90`;
  } catch {
    return '';
  }
}
