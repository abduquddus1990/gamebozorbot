/* Katalog uchun yengil fayl. */

export function bilyardSummary(): string {
  try {
    const room = localStorage.getItem('gh_bilyard_room_v1');
    if (room) return '👥 Online o‘yin davom etmoqda';
    const p = JSON.parse(localStorage.getItem('gh_bilyard_v1') || '{}') as { wins?: number[] };
    const w = (p.wins ?? []).reduce((a, b) => a + b, 0);
    return w ? `🏆 Botni ${w} marta yutding` : 'Yangi o‘yin · 3D';
  } catch {
    return '';
  }
}
