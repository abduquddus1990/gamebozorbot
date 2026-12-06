/* Katalog uchun yengil fayl. */

export function nardSummary(): string {
  try {
    if (localStorage.getItem('gh_nard_room_v1')) return '👥 Online o‘yin davom etmoqda';
    const p = JSON.parse(localStorage.getItem('gh_nard_v1') || '{}') as { wins?: number[] };
    const w = (p.wins ?? []).reduce((a, b) => a + b, 0);
    return w ? `🏆 Botni ${w} marta yutding` : 'Yangi o‘yin · 3D';
  } catch {
    return '';
  }
}
