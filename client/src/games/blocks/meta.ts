/* Katalog uchun yengil fayl: o'yin kodini yuklamasdan rekord va saqlangan o'yinni o'qiydi. */

export function blocksSummary(): string {
  try {
    const save = JSON.parse(localStorage.getItem('gh_blocks_save_v1') || '{}') as { endless?: { score?: number; over?: boolean } };
    if (save.endless && !save.endless.over) return `▶ Davom etish · ${(save.endless.score ?? 0).toLocaleString('ru')}`;
    const p = JSON.parse(localStorage.getItem('gh_blocks_v1') || '{}') as { best?: number };
    return p.best ? `🏆 Rekord: ${p.best.toLocaleString('ru')}` : 'Yangi o‘yin';
  } catch {
    return '';
  }
}
