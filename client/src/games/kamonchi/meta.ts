/* Katalog uchun yengil fayl. */

export function kamonchiSummary(): string {
  try {
    if (localStorage.getItem('gh_kamonchi_room_v1')) return '👥 Duel davom etmoqda';
    const raw = localStorage.getItem('gh_kamonchi_v1');
    if (!raw) return 'Yangi o‘yin · 3D';
    const p = JSON.parse(raw) as { unlocked?: number; stars?: Record<string, number> };
    const stars = Object.values(p.stars ?? {}).reduce((a, b) => a + b, 0);
    return `${Math.min(p.unlocked ?? 1, 15)}-daraja · ⭐ ${stars}/45`;
  } catch {
    return '';
  }
}
