/* Katalog uchun yengil fayl: o'yin kodini yuklamasdan progressni o'qiydi. */

export function davlatSummary(): string {
  try {
    const raw = localStorage.getItem('gh_davlat_v1');
    if (!raw) return 'Yangi o‘yin';
    const p = JSON.parse(raw) as { known?: string[]; stars?: Record<string, number> };
    const stars = Object.values(p.stars ?? {}).reduce((a, b) => a + b, 0);
    return `🌍 ${(p.known ?? []).length}/102 davlat · ⭐ ${stars}/12`;
  } catch {
    return '';
  }
}
