/* Katalog uchun yengil fayl: o'yin kodini yuklamasdan holatni ko'rsatadi. */

export function shaxmatSummary(): string {
  try {
    if (localStorage.getItem('gh_shaxmat_room_v1')) return '👥 Online o‘yin davom etmoqda';
    if (localStorage.getItem('gh_shaxmat_save_v1')) return '▶ Bot bilan o‘yin saqlangan';
    const p = JSON.parse(localStorage.getItem('gh_shaxmat_v1') || '{}') as { wins?: number[] };
    const w = (p.wins ?? []).reduce((a, b) => a + b, 0);
    return w ? `🏆 Botni ${w} marta yutding` : 'Yangi o‘yin';
  } catch {
    return '';
  }
}
