/*
 * Samarqand Xazinasi — grafika (rasm fayllarisiz, hammasi kod bilan chiziladi, bir marta keshlanadi).
 * Toshlar: har bir rang — alohida shakl (rangni ajrata olmaydiganlar ham taniydi).
 */
import { Sp } from './logic';

export const GEM_NAMES = ['Yoqut', 'Oltin', 'Zumrad', 'Lojuvard', 'Ametist', 'Firuza'];
const GEM_COLORS: [string, string, string][] = [
  // [och, asosiy, to'q]
  ['#ff8a8f', '#e0283f', '#7a0a1c'],
  ['#ffe48a', '#f5b623', '#8a5300'],
  ['#8af0a8', '#22b552', '#0a5a26'],
  ['#8ec5ff', '#2f7de8', '#0b2f7a'],
  ['#d9a8ff', '#9346e0', '#3e137a'],
  ['#8ff5ec', '#17bdb5', '#065a57'],
];
export const GEM_MAIN = GEM_COLORS.map((c) => c[1]);

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

function poly(c: Ctx, pts: [number, number][]): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

/** Shakl yo'li: markaz (0,0), radius r. */
function gemPath(c: Ctx, k: number, r: number): void {
  const reg = (n: number, rot: number, rx = r, ry = r) =>
    poly(
      c,
      Array.from({ length: n }, (_, i) => {
        const a = rot + (i * Math.PI * 2) / n;
        return [Math.cos(a) * rx, Math.sin(a) * ry] as [number, number];
      }),
    );
  switch (k) {
    case 0: // yoqut — olti qirra
      reg(6, Math.PI / 6, r * 0.98, r * 0.92);
      break;
    case 1: // oltin — romb
      poly(c, [
        [0, -r],
        [r * 0.86, 0],
        [0, r],
        [-r * 0.86, 0],
      ]);
      break;
    case 2: // zumrad — sakkiz qirra (zumrad kesimi)
      reg(8, Math.PI / 8, r * 0.95, r * 0.95);
      break;
    case 3: // lojuvard — tomchi
      c.beginPath();
      c.moveTo(0, -r);
      c.bezierCurveTo(r * 0.55, -r * 0.45, r * 0.92, r * 0.05, r * 0.82, r * 0.42);
      c.arc(0, r * 0.18, r * 0.82, 0.3, Math.PI - 0.3);
      c.bezierCurveTo(-r * 0.92, r * 0.05, -r * 0.55, -r * 0.45, 0, -r);
      c.closePath();
      break;
    case 4: // ametist — dumaloq kaboshon
      c.beginPath();
      c.arc(0, 0, r * 0.9, 0, Math.PI * 2);
      break;
    default: // firuza — uchburchak (yumaloq burchak o'rniga oddiy)
      poly(c, [
        [0, -r * 0.95],
        [r * 0.95, r * 0.75],
        [-r * 0.95, r * 0.75],
      ]);
  }
}

/** Bitta toshning keshlangan rasmi (size — piksel, DPR hisobga olingan). */
export function gemSprite(k: number, size: number): HTMLCanvasElement {
  const [cv, c] = canvas(size, size);
  const r = size * 0.4;
  const [light, main, dark] = GEM_COLORS[k];
  c.translate(size / 2, size / 2);
  // soya
  c.save();
  c.translate(size * 0.03, size * 0.05);
  gemPath(c, k, r);
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.fill();
  c.restore();
  // asosiy tana
  gemPath(c, k, r);
  const g = c.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, light);
  g.addColorStop(0.45, main);
  g.addColorStop(1, dark);
  c.fillStyle = g;
  c.fill();
  c.lineWidth = Math.max(1, size * 0.035);
  c.strokeStyle = dark;
  c.stroke();
  // ichki qirra (facet)
  c.save();
  c.scale(0.55, 0.55);
  gemPath(c, k, r);
  const g2 = c.createLinearGradient(-r, -r, r, r);
  g2.addColorStop(0, '#ffffffcc');
  g2.addColorStop(0.5, light + 'aa');
  g2.addColorStop(1, main);
  c.fillStyle = g2;
  c.globalAlpha = 0.55;
  c.fill();
  c.restore();
  // yaltirash
  c.globalAlpha = 0.85;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.ellipse(-r * 0.32, -r * 0.42, r * 0.22, r * 0.1, -0.6, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = 1;
  return cv;
}

/** Rang bombasi — "Samarqand yulduzi" (sakkiz burchakli girih yulduzi, kamalak). */
export function starSprite(size: number): HTMLCanvasElement {
  const [cv, c] = canvas(size, size);
  const r = size * 0.44;
  c.translate(size / 2, size / 2);
  const star = (rr: number) =>
    poly(
      c,
      Array.from({ length: 16 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 8;
        const q = i % 2 ? rr * 0.62 : rr;
        return [Math.cos(a) * q, Math.sin(a) * q] as [number, number];
      }),
    );
  const g = c.createConicGradient?.(0, 0, 0);
  if (g) {
    GEM_MAIN.concat(GEM_MAIN[0]).forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
    c.fillStyle = g;
  } else c.fillStyle = '#f5b623';
  star(r);
  c.fill();
  c.lineWidth = size * 0.04;
  c.strokeStyle = '#fff7d6';
  c.stroke();
  star(r * 0.5);
  c.fillStyle = '#fffbe8';
  c.fill();
  return cv;
}

/** Maxsus toshlar ustidagi belgi (Row/Col — oq yo'llar, Bomb — oltin halqa). */
export function drawSpecialOverlay(c: Ctx, s: Sp, x: number, y: number, size: number, t: number): void {
  const cx = x + size / 2;
  const cy = y + size / 2;
  if (s === Sp.Row || s === Sp.Col) {
    c.save();
    c.translate(cx, cy);
    if (s === Sp.Col) c.rotate(Math.PI / 2);
    c.globalAlpha = 0.9;
    c.fillStyle = '#ffffff';
    for (const off of [-0.12, 0.12]) c.fillRect(-size * 0.36, size * off - size * 0.035, size * 0.72, size * 0.07);
    // o'qlar
    c.beginPath();
    c.moveTo(-size * 0.46, 0);
    c.lineTo(-size * 0.34, -size * 0.1);
    c.lineTo(-size * 0.34, size * 0.1);
    c.moveTo(size * 0.46, 0);
    c.lineTo(size * 0.34, -size * 0.1);
    c.lineTo(size * 0.34, size * 0.1);
    c.fill();
    c.restore();
  } else if (s === Sp.Bomb) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    c.save();
    c.strokeStyle = `rgba(255, 210, 80, ${0.55 + pulse * 0.45})`;
    c.lineWidth = size * 0.07;
    c.shadowColor = '#ffcf4a';
    c.shadowBlur = size * 0.25;
    c.beginPath();
    c.arc(cx, cy, size * 0.42, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
}

/** Sandiq: 1 jon — yog'och, 2 jon — temir kamar va mixlar. */
export function crateSprite(hp: number, size: number): HTMLCanvasElement {
  const [cv, c] = canvas(size, size);
  const p = size * 0.08;
  const w = size - p * 2;
  const g = c.createLinearGradient(0, p, 0, size - p);
  g.addColorStop(0, '#b0783c');
  g.addColorStop(1, '#6e4520');
  c.fillStyle = g;
  c.fillRect(p, p, w, w);
  c.strokeStyle = '#3e260f';
  c.lineWidth = Math.max(1, size * 0.04);
  c.strokeRect(p, p, w, w);
  // taxtalar
  c.globalAlpha = 0.45;
  for (let k = 1; k < 3; k++) {
    c.beginPath();
    c.moveTo(p, p + (w * k) / 3);
    c.lineTo(size - p, p + (w * k) / 3);
    c.stroke();
  }
  c.globalAlpha = 1;
  // o'yma naqsh (romb)
  c.strokeStyle = '#e8c27a';
  c.lineWidth = Math.max(1, size * 0.03);
  poly(c, [
    [size / 2, p + w * 0.22],
    [size - p - w * 0.22, size / 2],
    [size / 2, size - p - w * 0.22],
    [p + w * 0.22, size / 2],
  ]);
  c.stroke();
  if (hp >= 2) {
    c.fillStyle = '#9aa3ad';
    c.fillRect(p, p + w * 0.08, w, w * 0.1);
    c.fillRect(p, size - p - w * 0.18, w, w * 0.1);
    c.fillStyle = '#f5d36a';
    for (const [x, y] of [
      [0.15, 0.13],
      [0.85, 0.13],
      [0.15, 0.87],
      [0.85, 0.87],
    ]) {
      c.beginPath();
      c.arc(p + w * x, p + w * y, size * 0.035, 0, Math.PI * 2);
      c.fill();
    }
  }
  return cv;
}

/** Zanjir: tosh ustida X shaklida halqalar. */
export function chainSprite(size: number): HTMLCanvasElement {
  const [cv, c] = canvas(size, size);
  c.strokeStyle = '#c8ccd4';
  c.lineWidth = Math.max(1.5, size * 0.06);
  c.shadowColor = '#000';
  c.shadowBlur = size * 0.06;
  const link = (x: number, y: number, a: number) => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.beginPath();
    c.ellipse(0, 0, size * 0.11, size * 0.065, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  };
  for (let k = 0; k < 5; k++) {
    const t = 0.12 + k * 0.19;
    link(size * t, size * t, Math.PI / 4 + (k % 2 ? Math.PI / 2 : 0));
    link(size * (1 - t), size * t, -Math.PI / 4 + (k % 2 ? Math.PI / 2 : 0));
  }
  return cv;
}

// ============================================================================ fon manzaralari

function sky(c: Ctx, w: number, h: number, top: string, mid: string, bottom: string): void {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

/** Qovurg'ali firuza gumbaz. */
function dome(c: Ctx, cx: number, base: number, r: number, hgt: number): void {
  const g = c.createLinearGradient(cx - r, 0, cx + r, 0);
  g.addColorStop(0, '#0f6f78');
  g.addColorStop(0.4, '#36c7c4');
  g.addColorStop(1, '#0b525b');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(cx - r, base);
  c.bezierCurveTo(cx - r, base - hgt * 0.9, cx - r * 0.2, base - hgt, cx, base - hgt * 1.08);
  c.bezierCurveTo(cx + r * 0.2, base - hgt, cx + r, base - hgt * 0.9, cx + r, base);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(0,40,45,0.35)';
  c.lineWidth = Math.max(1, r * 0.04);
  for (let k = -3; k <= 3; k++) {
    c.beginPath();
    c.moveTo(cx + (k / 4) * r, base);
    c.quadraticCurveTo(cx + (k / 4) * r * 0.9, base - hgt * 0.7, cx, base - hgt * 1.05);
    c.stroke();
  }
  // baraban
  c.fillStyle = '#2a8f9a';
  c.fillRect(cx - r * 0.95, base, r * 1.9, hgt * 0.22);
}

/** Peshtoq: to'rtburchak devor + uchli ravoq + naqsh hoshiya. */
function portal(c: Ctx, x: number, y: number, w: number, h: number, wall: string): void {
  c.fillStyle = wall;
  c.fillRect(x, y, w, h);
  // hoshiya (firuza-ko'k naqsh tasmasi)
  c.strokeStyle = '#1e7fa8';
  c.lineWidth = Math.max(2, w * 0.035);
  c.strokeRect(x + w * 0.05, y + h * 0.04, w * 0.9, h * 0.96);
  // uchli ravoq
  const ax = x + w * 0.2;
  const aw = w * 0.6;
  const ay = y + h * 0.22;
  c.fillStyle = '#1b1426';
  c.beginPath();
  c.moveTo(ax, y + h);
  c.lineTo(ax, ay + aw * 0.45);
  c.quadraticCurveTo(ax, ay, ax + aw / 2, ay - aw * 0.12);
  c.quadraticCurveTo(ax + aw, ay, ax + aw, ay + aw * 0.45);
  c.lineTo(ax + aw, y + h);
  c.closePath();
  c.fill();
  // ravoq ichidagi muqarnas yorug'i
  c.fillStyle = 'rgba(245,182,35,0.18)';
  c.fill();
  // naqsh nuqtalari
  c.fillStyle = '#f2e3b3';
  for (let k = 0; k < 7; k++) c.fillRect(x + w * 0.1 + (k * w * 0.8) / 6 - 1, y + h * 0.1, 2, 2);
}

function minaret(c: Ctx, cx: number, base: number, w: number, h: number, wall: string): void {
  c.fillStyle = wall;
  c.beginPath();
  c.moveTo(cx - w / 2, base);
  c.lineTo(cx - w * 0.38, base - h);
  c.lineTo(cx + w * 0.38, base - h);
  c.lineTo(cx + w / 2, base);
  c.closePath();
  c.fill();
  // tasma naqshlar
  c.fillStyle = '#1e7fa8';
  for (let k = 1; k < 5; k++) c.fillRect(cx - w * 0.45, base - (h * k) / 5, w * 0.9, Math.max(1.5, h * 0.015));
  // fonar va gumbazcha
  c.fillStyle = wall;
  c.fillRect(cx - w * 0.55, base - h - w * 0.35, w * 1.1, w * 0.35);
  dome(c, cx, base - h - w * 0.35, w * 0.42, w * 0.5);
}

/** Registon: uch madrasa (Ulug'bek, Sherdor, Tillakori) — stilizatsiya. */
function registon(c: Ctx, w: number, h: number): void {
  sky(c, w, h, '#2b1d4a', '#c8644a', '#f2b66b');
  // quyosh
  const sun = c.createRadialGradient(w * 0.72, h * 0.3, 0, w * 0.72, h * 0.3, w * 0.35);
  sun.addColorStop(0, 'rgba(255,230,160,0.9)');
  sun.addColorStop(1, 'rgba(255,230,160,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);
  const base = h * 0.62;
  const wall = '#c9935c';
  const wallDark = '#a97646';
  // yon madrasalar
  for (const side of [0, 1]) {
    const x0 = side ? w * 0.68 : w * 0.02;
    const bw = w * 0.3;
    c.fillStyle = wallDark;
    c.fillRect(x0, base - h * 0.17, bw, h * 0.17);
    portal(c, x0 + bw * 0.22, base - h * 0.26, bw * 0.56, h * 0.26, wall);
    minaret(c, x0 + bw * (side ? 0.92 : 0.08), base, w * 0.045, h * 0.34, wall);
    dome(c, x0 + bw * (side ? 0.12 : 0.88), base - h * 0.17, w * 0.06, h * 0.07);
  }
  // markaziy (Tillakori) — katta gumbaz bilan
  dome(c, w * 0.62, base - h * 0.2, w * 0.08, h * 0.09);
  c.fillStyle = wallDark;
  c.fillRect(w * 0.3, base - h * 0.2, w * 0.4, h * 0.2);
  portal(c, w * 0.38, base - h * 0.3, w * 0.24, h * 0.3, wall);
  // maydon
  const g = c.createLinearGradient(0, base, 0, h);
  g.addColorStop(0, '#8a6a4a');
  g.addColorStop(1, '#3d2c22');
  c.fillStyle = g;
  c.fillRect(0, base, w, h - base);
  c.strokeStyle = 'rgba(0,0,0,0.18)';
  c.lineWidth = 1;
  for (let k = 0; k < 12; k++) {
    c.beginPath();
    c.moveTo(w / 2 + (k - 6) * w * 0.02, base);
    c.lineTo(w / 2 + (k - 6) * w * 0.22, h);
    c.stroke();
  }
}

/** Buxoro: Kalon minorasi, Poi-Kalon gumbazi, savdo toqlari, ko'cha. */
function buxoro(c: Ctx, w: number, h: number): void {
  sky(c, w, h, '#16325e', '#4f86b8', '#e8c48d');
  const base = h * 0.64;
  const wall = '#c49a6c';
  const wallDark = '#9c7650';
  // uzoqdagi uylar
  c.fillStyle = '#b08a62';
  for (let k = 0; k < 9; k++) c.fillRect(k * w * 0.12 - w * 0.02, base - h * (0.06 + (k % 3) * 0.02), w * 0.11, h * 0.1);
  // Poi-Kalon gumbazi
  dome(c, w * 0.28, base - h * 0.14, w * 0.11, h * 0.1);
  c.fillStyle = wallDark;
  c.fillRect(w * 0.12, base - h * 0.14, w * 0.32, h * 0.14);
  portal(c, w * 0.18, base - h * 0.22, w * 0.2, h * 0.22, wall);
  // Kalon minorasi — baland, pastdan tepaga torayadi
  const mx = w * 0.66;
  const mh = h * 0.5;
  const mw = w * 0.1;
  const g = c.createLinearGradient(mx - mw / 2, 0, mx + mw / 2, 0);
  g.addColorStop(0, '#a77d52');
  g.addColorStop(0.5, '#d9ad7a');
  g.addColorStop(1, '#94693f');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(mx - mw / 2, base);
  c.lineTo(mx - mw * 0.32, base - mh);
  c.lineTo(mx + mw * 0.32, base - mh);
  c.lineTo(mx + mw / 2, base);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(80,50,25,0.35)';
  for (let k = 1; k < 9; k++) c.fillRect(mx - mw * 0.48, base - (mh * k) / 9, mw * 0.96, Math.max(1, h * 0.006));
  // fonar (ravoqli)
  c.fillStyle = '#d9ad7a';
  c.fillRect(mx - mw * 0.42, base - mh - h * 0.05, mw * 0.84, h * 0.05);
  c.fillStyle = '#3a2a1e';
  for (let k = 0; k < 4; k++) c.fillRect(mx - mw * 0.34 + k * mw * 0.2, base - mh - h * 0.04, mw * 0.1, h * 0.03);
  c.fillStyle = '#c49a6c';
  c.beginPath();
  c.arc(mx, base - mh - h * 0.05, mw * 0.3, Math.PI, 0);
  c.fill();
  // savdo toqi (gumbazcha qatori)
  for (let k = 0; k < 3; k++) dome(c, w * (0.8 + k * 0.08), base - h * 0.05, w * 0.035, h * 0.035);
  // ko'cha: tosh yo'l
  const gg = c.createLinearGradient(0, base, 0, h);
  gg.addColorStop(0, '#7d6a58');
  gg.addColorStop(1, '#2e261f');
  c.fillStyle = gg;
  c.fillRect(0, base, w, h - base);
  c.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = base + 6; y < h; y += 14) for (let x = (y / 14) % 2 ? 0 : 12; x < w; x += 24) c.fillRect(x, y, 18, 8);
  // ikki yonda devorlar (ko'cha)
  c.fillStyle = wall;
  c.beginPath();
  c.moveTo(0, h * 0.42);
  c.lineTo(w * 0.1, base);
  c.lineTo(w * 0.1, h);
  c.lineTo(0, h);
  c.fill();
  c.beginPath();
  c.moveTo(w, h * 0.42);
  c.lineTo(w * 0.9, base);
  c.lineTo(w * 0.9, h);
  c.lineTo(w, h);
  c.fill();
}

/**
 * Fon (o'lchamga mos), keshlangan.
 * horizon — binolar asosi shu balandlikda bo'ladi (o'yinda: maydonning tepa cheti, binolar maydon ustida ko'rinsin).
 */
export function sceneCanvas(theme: 0 | 1, w: number, h: number, horizon?: number): HTMLCanvasElement {
  const [cv, c] = canvas(w, h);
  const base = theme === 0 ? 0.62 : 0.64;
  const hs = horizon ? Math.min(h, Math.max(h * 0.25, horizon / base)) : h;
  if (theme === 0) registon(c, w, hs);
  else buxoro(c, w, hs);
  if (hs < h) {
    // binolar ostidagi maydon/ko'cha davomi
    c.fillStyle = theme === 0 ? '#3d2c22' : '#2e261f';
    c.fillRect(0, hs - 1, w, h - hs + 1);
  }
  // pastki qismni biroz qoraytiramiz — maydon yaxshi ko'rinsin
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(10,8,16,0.15)');
  g.addColorStop(1, 'rgba(10,8,16,0.55)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  return cv;
}

/** Katalog/menyu fonlari uchun: kichik JPEG (data URL). */
export function sceneDataUrl(theme: 0 | 1, w = 360, h = 640): string {
  return sceneCanvas(theme, w, h).toDataURL('image/jpeg', 0.8);
}

/** HUD uchun kichik belgilar (maqsadlar). */
export function iconUrl(kind: 'gem' | 'crate' | 'chain', k = 0, size = 64): string {
  if (kind === 'gem') return gemSprite(k, size).toDataURL();
  if (kind === 'crate') return crateSprite(1, size).toDataURL();
  const [cv, c] = canvas(size, size);
  c.drawImage(gemSprite(3, size), 0, 0);
  c.drawImage(chainSprite(size), 0, 0);
  return cv.toDataURL();
}
