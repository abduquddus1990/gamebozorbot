/*
 * Katalog kartochkalari uchun o'zimiz chizgan SVG logolar (emoji o'rniga).
 * Har biri 64×64 viewBox, kartochkadagi .gicon ichiga to'liq sig'adi.
 */

/** Piksel-art: har belgi — palitradagi rang, '.' — shaffof. */
function pixelSvg(rows: string[], pal: Record<string, string>, bg: string): string {
  const n = rows.length;
  let rects = '';
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (pal[ch]) rects += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${pal[ch]}"/>`;
    }),
  );
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-hidden="true">${bg}${rects}</svg>`;
}

/** Ball ×3 Breakout: rangli g'ishtlar, uchta to'p izi bilan va platforma. */
export const BALL_LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="lgB0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1f5c"/><stop offset="1" stop-color="#120d2b"/></linearGradient>
    <linearGradient id="lgB1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff8a5b"/><stop offset="1" stop-color="#f2416b"/></linearGradient>
    <linearGradient id="lgB2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".55"/></linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#lgB0)"/>
  <g>
    <rect x="6" y="8" width="16" height="7" rx="2" fill="#ff5d73"/><rect x="24" y="8" width="16" height="7" rx="2" fill="#ffb627"/><rect x="42" y="8" width="16" height="7" rx="2" fill="#3ddc97"/>
    <rect x="6" y="17" width="16" height="7" rx="2" fill="#4cc9f0"/><rect x="42" y="17" width="16" height="7" rx="2" fill="#b388ff"/>
    <rect x="15" y="26" width="16" height="7" rx="2" fill="#ffd166"/>
    <rect x="6" y="8" width="52" height="2" rx="1" fill="#fff" opacity=".25"/>
  </g>
  <g fill="#ffe08a"><rect x="27" y="19" width="3" height="3" transform="rotate(20 28 20)"/><rect x="35" y="22" width="2.5" height="2.5"/><rect x="31" y="15" width="2" height="2"/></g>
  <path d="M46 46 L35 26" stroke="url(#lgB2)" stroke-width="4" stroke-linecap="round"/>
  <path d="M25 44 L33 28" stroke="url(#lgB2)" stroke-width="4" stroke-linecap="round"/>
  <path d="M40 50 L48 36" stroke="url(#lgB2)" stroke-width="4" stroke-linecap="round"/>
  <circle cx="35" cy="26" r="4" fill="#fff"/><circle cx="33" cy="28" r="3.4" fill="#fff"/><circle cx="48" cy="36" r="3.4" fill="#fff"/>
  <rect x="17" y="51" width="32" height="6" rx="3" fill="url(#lgB1)"/>
  <rect x="20" y="52" width="26" height="1.6" rx=".8" fill="#fff" opacity=".45"/>
</svg>`;

/** Qizil To'p: retro piksel-art — g'isht pol, qizil to'p va oltin halqa. */
export const QIZIL_LOGO = pixelSvg(
  [
    '................',
    '................',
    '...........gg...',
    '..........g..g..',
    '....rrrr..g..g..',
    '...rwwrrr.G..g..',
    '..rrwrrrrrG..G..',
    '..rrrrrrrrG..G..',
    '..rrrrrrrdG..G..',
    '..rrrrrrdd.GG...',
    '...rrrrdd.......',
    '....dddd........',
    'bbbbbbbbbbbbbbbb',
    'BmBBBmBBBmBBBmBB',
    'BBBmBBBmBBBmBBBm',
    'mmmmmmmmmmmmmmmm',
  ],
  { r: '#ff2e24', d: '#a3120c', w: '#ffd9d3', g: '#ffd24a', G: '#b8860b', b: '#ff7a45', B: '#d2481f', m: '#7a2410' },
  '<defs><linearGradient id="lgQ0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ab8f5"/><stop offset="1" stop-color="#bfe6ff"/></linearGradient></defs><rect width="16" height="16" fill="url(#lgQ0)"/>',
);

/** Shaxmat: oltin ot (o'zimiz chizgan) va katakli taxta. */
export const SHAXMAT_LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="lgS0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe7a3"/><stop offset="1" stop-color="#d9962b"/></linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="#2b2118"/>
  <g opacity=".9">
    ${[0, 1, 2, 3, 4, 5, 6, 7]
      .map((i) => [0, 1, 2, 3, 4, 5, 6, 7].map((j) => ((i + j) % 2 ? `<rect x="${j * 8}" y="${i * 8}" width="8" height="8" fill="#4a3826"/>` : '')).join(''))
      .join('')}
  </g>
  <path d="M20 54 h26 l-2-6 h-22 z" fill="url(#lgS0)" stroke="#5a3a10" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M23 48 C22 40 27 36 31 33 C27 33 23 35 19 37 C16 35 16 31 19 29 L30 17 L31 12 L35 16 C43 19 47 28 45 48 Z" fill="url(#lgS0)" stroke="#5a3a10" stroke-width="1.5" stroke-linejoin="round"/>
  <circle cx="31" cy="23" r="1.8" fill="#5a3a10"/>
  <path d="M38 20 C42 26 43 34 42 46" stroke="#fff" stroke-opacity=".5" stroke-width="2" fill="none" stroke-linecap="round"/>
</svg>`;
