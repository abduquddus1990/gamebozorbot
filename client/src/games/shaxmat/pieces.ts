/* Shaxmat donalari — o'zimiz chizgan SVG (45×45). Rang gradientlari DEFS ichida, taxtaga bir marta qo'yiladi. */
import { BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK } from './logic';

export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="sxW" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f3ead8"/><stop offset="1" stop-color="#cdbb98"/></linearGradient>
  <linearGradient id="sxB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b5048"/><stop offset=".5" stop-color="#2c2622"/><stop offset="1" stop-color="#121010"/></linearGradient>
</defs></svg>`;

const BASE = '<path d="M10 36.5 Q10 34 13 34 H32 Q35 34 35 36.5 V39 Q35 41 33 41 H12 Q10 41 10 39 Z"/>';

const BODY: Record<number, string> = {
  [PAWN]: `<path d="M15.5 34 C15.5 28 18.5 24.5 20.5 22.5 H24.5 C26.5 24.5 29.5 28 29.5 34 Z"/>
    <path d="M16.5 22.5 Q22.5 19.5 28.5 22.5 Q22.5 25 16.5 22.5 Z"/>
    <circle cx="22.5" cy="14.5" r="6"/>`,
  [ROOK]: `<path d="M14 34 L15.5 19 H29.5 L31 34 Z"/>
    <path d="M12 19 V10.5 H16.2 V13.5 H20.4 V10.5 H24.6 V13.5 H28.8 V10.5 H33 V19 Z"/>
    <path d="M15.5 19 H29.5" fill="none"/><path d="M14.6 29 H30.4" fill="none"/>`,
  [BISHOP]: `<path d="M17.5 26 L15.5 34 H29.5 L27.5 26 Z"/>
    <path d="M22.5 8.5 C17 13 14.5 18 15.5 22.5 C16.5 26.5 28.5 26.5 29.5 22.5 C30.5 18 28 13 22.5 8.5 Z"/>
    <circle cx="22.5" cy="7" r="2.4"/>
    <path d="M25.5 13.5 L20.5 19.5" fill="none" stroke-width="1.8"/>
    <path d="M16.5 26 H28.5" fill="none"/>`,
  [KNIGHT]: `<path d="M13 34 H33 C33.5 26 32.5 19 28.5 13.5 C26.5 11 24 9.5 22 9 L21 5.5 L18.2 9.8 C15 12 12.5 15.5 10.5 21 C9.6 23.6 11.4 25.8 13.6 24.8 C15.4 24 17.2 23 19.2 21.6 C17.5 25.5 13.5 28.5 13 34 Z"/>
    <circle cx="17.2" cy="14.6" r="1.4" class="eye"/>
    <path d="M27 13 C30 18 31 25 30.5 32" fill="none" class="mane"/>
    <path d="M11.8 21.8 L13.4 21.3" fill="none"/>`,
  [QUEEN]: `<path d="M14 34 L16.5 25 H28.5 L31 34 Z"/>
    <path d="M12 14.5 L16.5 25 H28.5 L33 14.5 L28 19.5 L26 11.5 L22.5 18.5 L19 11.5 L17 19.5 Z"/>
    <circle cx="12" cy="13" r="2.2"/><circle cx="19" cy="10" r="2.2"/><circle cx="26" cy="10" r="2.2"/><circle cx="33" cy="13" r="2.2"/>
    <path d="M16.5 25 H28.5" fill="none"/><path d="M15.3 29.5 H29.7" fill="none"/>`,
  [KING]: `<path d="M14 34 L16.5 23 H28.5 L31 34 Z"/>
    <path d="M16 23 C13 17.5 17.5 13 22.5 16.5 C27.5 13 32 17.5 29 23 Z"/>
    <path d="M21.3 3.5 H23.7 V7 H27 V9.4 H23.7 V15 H21.3 V9.4 H18 V7 H21.3 Z"/>
    <path d="M16.5 23 H28.5" fill="none"/><path d="M15.3 29 H29.7" fill="none"/>`,
};

export function pieceSvg(type: number, color: number): string {
  const black = color === 1;
  const fill = black ? 'url(#sxB)' : 'url(#sxW)';
  const stroke = black ? '#0b0908' : '#3b2f22';
  const line = black ? '#d9cbb0' : '#3b2f22';
  return `<svg viewBox="0 0 45 45" class="pc"><g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" style="--ln:${line}">
    ${BODY[type]}${BASE}</g></svg>`;
}
