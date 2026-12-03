/* Katalog uchun yengil fayl: o'yin kodini yuklamasdan rekordni o'qiydi. */

export function minoraSummary(): string {
  try {
    const p = JSON.parse(localStorage.getItem('gh_minora_v1') || '{}') as { best?: number; floors?: number };
    return p.best ? `🏆 ${p.best.toLocaleString('ru')} · ${p.floors ?? 0} qavat` : 'Yangi o‘yin';
  } catch {
    return '';
  }
}
