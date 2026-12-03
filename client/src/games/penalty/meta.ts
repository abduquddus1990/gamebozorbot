/* Katalog uchun yengil fayl: o'yin kodini yuklamasdan progressni o'qiydi. */

export function penaltySummary(): string {
  try {
    const raw = localStorage.getItem('gh_penalty_v1');
    if (!raw) return 'Yangi o‘yin';
    const p = JSON.parse(raw) as { unlocked?: number; stars?: Record<string, number> };
    const stars = Object.values(p.stars ?? {}).reduce((a, b) => a + b, 0);
    const lg = ['Mahalla', 'Viloyat', 'Superliga', 'Jahon'][Math.min(3, Math.floor((Math.min(p.unlocked ?? 1, 12) - 1) / 3))];
    return `${lg} · ⭐ ${stars}/36`;
  } catch {
    return '';
  }
}
