/* Minora grafikasi — hammasi kod bilan chiziladi (rasm fayllarsiz). */

/** Koshin palitralari: asos, to'q, och, naqsh. */
export const PAL: [string, string, string, string][] = [
  ['#1fa8bb', '#0b5c70', '#8af0f2', '#ffffff'], // firuza
  ['#2c4fb8', '#142a72', '#86a6ff', '#ffd76e'], // lojuvard
  ['#e9a82c', '#9a5d10', '#ffe590', '#1d3f8f'], // oltin-sariq
  ['#d24a3c', '#7c1f16', '#ffa08c', '#fff1d0'], // qizil
  ['#2fa461', '#135c31', '#8ff0b2', '#ffffff'], // yashil
  ['#8150c2', '#43246e', '#cdaaff', '#ffd76e'], // binafsha
];
export const GOLD: [string, string, string, string] = ['#f6c843', '#a8701a', '#fff4b0', '#a8371a'];

/** Bitta qavat uchun takrorlanuvchi koshin "plitka" (kenglik = 1.5 × balandlik). */
export function tileCanvas(pal: number, gold: boolean, hPx: number): HTMLCanvasElement {
  const [base, dark, light, ink] = gold ? GOLD : PAL[pal];
  const h = Math.max(8, Math.round(hPx));
  const w = Math.round(h * 1.5);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, light);
  g.addColorStop(0.18, base);
  g.addColorStop(0.82, base);
  g.addColorStop(1, dark);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // sakkiz qirrali yulduz (girih)
  const cx = w / 2;
  const cy = h / 2;
  const r = h * 0.3;
  c.fillStyle = ink;
  c.globalAlpha = 0.9;
  for (const rot of [0, Math.PI / 4]) {
    c.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = rot + (k * Math.PI) / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (k) c.lineTo(px, py);
      else c.moveTo(px, py);
    }
    c.closePath();
    c.fill();
  }
  c.fillStyle = base;
  c.beginPath();
  c.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = ink;
  c.beginPath();
  c.arc(cx, cy, r * 0.18, 0, Math.PI * 2);
  c.fill();
  // chetlarda yarim rombchalar (qo'shni plitka bilan to'liq romb bo'ladi)
  c.globalAlpha = 0.75;
  c.fillStyle = dark;
  for (const ex of [0, w]) {
    c.beginPath();
    c.moveTo(ex, cy - r * 0.7);
    c.lineTo(ex + r * 0.45, cy);
    c.lineTo(ex, cy + r * 0.7);
    c.lineTo(ex - r * 0.45, cy);
    c.closePath();
    c.fill();
  }
  // chok chiziqlari
  c.globalAlpha = 0.35;
  c.fillStyle = dark;
  c.fillRect(0, 0, 1, h);
  c.globalAlpha = 0.6;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, w, Math.max(1, h * 0.07));
  c.globalAlpha = 1;
  return cv;
}

/** Osmon rangi qavatga qarab: kunduzgi shahar → bulutlar → stratosfera → koinot. */
const SKY: [number, string, string][] = [
  [0, '#4fc3ff', '#ffe2ae'],
  [22, '#3ba6f5', '#b6e6ff'],
  [50, '#2b56c4', '#78b2f5'],
  [80, '#1a1450', '#4a3a9c'],
  [110, '#040410', '#120d30'],
];

function hex(c: string): number[] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, k: number): string {
  const x = hex(a);
  const y = hex(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`;
}

export function skyColors(floor: number): [string, string] {
  for (let i = 0; i < SKY.length - 1; i++) {
    const [f0, t0, b0] = SKY[i];
    const [f1, t1, b1] = SKY[i + 1];
    if (floor <= f1) {
      const k = Math.max(0, (floor - f0) / (f1 - f0));
      return [mix(t0, t1, k), mix(b0, b1, k)];
    }
  }
  const last = SKY[SKY.length - 1];
  return [last[1], last[2]];
}

/** Samarqand silueti: gumbazlar, minoralar, peshtoqlar. Ikki qatlam (uzoq va yaqin). */
export function skylineCanvas(wPx: number, hPx: number, near: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(wPx));
  cv.height = Math.max(1, Math.round(hPx));
  const c = cv.getContext('2d')!;
  const u = wPx / 360;
  const H = hPx;
  const wall = near ? '#d9b27a' : '#8fb5d8';
  const wallDark = near ? '#a87e48' : '#7096bd';
  const dome = near ? '#20a9bd' : '#6fa0cc';
  const domeLight = near ? '#7fe6ee' : '#9fc4e6';
  c.fillStyle = wall;

  const rect = (x: number, w: number, h: number, col = wall) => {
    c.fillStyle = col;
    c.fillRect(x * u, H - h * u, w * u, h * u);
  };
  const domeAt = (cx: number, base: number, r: number) => {
    const g = c.createLinearGradient((cx - r) * u, 0, (cx + r) * u, 0);
    g.addColorStop(0, domeLight);
    g.addColorStop(0.5, dome);
    g.addColorStop(1, near ? '#0c6a7a' : '#5a86b0');
    c.fillStyle = g;
    c.beginPath();
    // qovurg'ali "qovun" gumbaz: biroz cho'zinchoq
    c.ellipse(cx * u, H - base * u, r * u, r * 1.15 * u, 0, Math.PI, 0);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)';
    c.lineWidth = Math.max(1, u * 0.8);
    for (let k = -2; k <= 2; k++) {
      c.beginPath();
      c.ellipse(cx * u, H - base * u, Math.abs(k) * r * 0.3 * u + 0.01, r * 1.15 * u, 0, Math.PI, 0);
      c.stroke();
    }
    rect(cx - 0.8, 1.6, base + r * 1.15 + 7, wallDark);
  };
  const minaret = (cx: number, h: number, w: number) => {
    const g = c.createLinearGradient((cx - w / 2) * u, 0, (cx + w / 2) * u, 0);
    g.addColorStop(0, near ? '#f0cf98' : '#a5c6e4');
    g.addColorStop(1, wallDark);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo((cx - w / 2) * u, H);
    c.lineTo((cx - w * 0.38) * u, H - h * u);
    c.lineTo((cx + w * 0.38) * u, H - h * u);
    c.lineTo((cx + w / 2) * u, H);
    c.fill();
    // firuza belbog'lar
    c.fillStyle = dome;
    for (const k of [0.45, 0.7, 0.9]) c.fillRect((cx - w * 0.45) * u, H - h * k * u, w * 0.9 * u, 2.2 * u);
    // tepasidagi ayvoncha
    rect(cx - w * 0.55, w * 1.1, h + 3, wallDark);
    c.fillStyle = dome;
    c.beginPath();
    c.ellipse(cx * u, H - (h + 3) * u, w * 0.45 * u, w * 0.6 * u, 0, Math.PI, 0);
    c.fill();
  };
  const portal = (x: number, w: number, h: number) => {
    rect(x, w, h);
    c.fillStyle = near ? '#1d5aa8' : '#6d97c4';
    const aw = w * 0.5;
    const ax = x + (w - aw) / 2;
    c.beginPath();
    c.moveTo(ax * u, H);
    c.lineTo(ax * u, H - h * 0.55 * u);
    c.quadraticCurveTo((ax + aw / 2) * u, H - h * 0.95 * u, (ax + aw) * u, H - h * 0.55 * u);
    c.lineTo((ax + aw) * u, H);
    c.fill();
    c.fillStyle = near ? '#f6d37a' : '#b9d3ec';
    c.fillRect(x * u, H - h * u, w * u, 2 * u);
  };

  if (near) {
    rect(0, 360, 14);
    portal(18, 70, 58);
    minaret(12, 92, 12);
    minaret(94, 92, 12);
    domeAt(132, 38, 20);
    rect(112, 40, 38);
    portal(230, 74, 62);
    minaret(224, 96, 12);
    minaret(310, 96, 12);
    domeAt(267, 62, 16);
    rect(160, 66, 26);
    domeAt(192, 26, 14);
    rect(318, 42, 30);
    domeAt(340, 30, 15);
  } else {
    rect(0, 360, 20);
    domeAt(40, 34, 18);
    rect(20, 40, 34);
    minaret(80, 110, 10);
    portal(100, 60, 70);
    domeAt(190, 48, 24);
    rect(166, 48, 48);
    minaret(250, 84, 9);
    domeAt(300, 40, 20);
    rect(280, 40, 40);
    minaret(346, 70, 9);
  }
  return cv;
}

/** Puxta bulut spraiti. */
export function cloudCanvas(wPx: number): HTMLCanvasElement {
  const w = Math.max(8, Math.round(wPx));
  const h = Math.round(w * 0.5);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  const blobs: [number, number, number][] = [
    [0.25, 0.62, 0.2],
    [0.45, 0.45, 0.27],
    [0.66, 0.52, 0.22],
    [0.8, 0.66, 0.15],
    [0.12, 0.72, 0.12],
  ];
  for (const [shade, dy] of [
    ['#c9dcf0', 0.06],
    ['#ffffff', 0],
  ] as const) {
    c.fillStyle = shade;
    for (const [x, y, r] of blobs) {
      c.beginPath();
      c.arc(x * w, (y + dy) * h, r * w * 0.75, 0, Math.PI * 2);
      c.fill();
    }
    c.fillRect(0.12 * w, (0.7 + dy) * h, 0.72 * w, 0.14 * h);
  }
  return cv;
}

/** Halqali sayyora. */
export function drawPlanet(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(-0.35);
  c.strokeStyle = 'rgba(255,214,150,0.7)';
  c.lineWidth = r * 0.16;
  c.beginPath();
  c.ellipse(0, 0, r * 1.9, r * 0.5, 0, Math.PI, Math.PI * 2);
  c.stroke();
  const g = c.createRadialGradient(-r * 0.4, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffd9a0');
  g.addColorStop(0.6, '#e08a4a');
  g.addColorStop(1, '#7a3a2a');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(122,58,42,0.35)';
  c.lineWidth = r * 0.1;
  for (const k of [-0.35, 0.1, 0.45]) {
    c.beginPath();
    c.ellipse(0, k * r, r * Math.sqrt(1 - k * k) * 0.98, r * 0.06, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.strokeStyle = 'rgba(255,214,150,0.8)';
  c.lineWidth = r * 0.16;
  c.beginPath();
  c.ellipse(0, 0, r * 1.9, r * 0.5, 0, 0, Math.PI);
  c.stroke();
  c.restore();
}

export function drawMoon(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.save();
  c.shadowColor = 'rgba(255,255,220,0.6)';
  c.shadowBlur = r;
  c.fillStyle = '#f4f0d8';
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;
  c.fillStyle = 'rgba(160,150,120,0.35)';
  for (const [dx, dy, rr] of [
    [-0.3, -0.2, 0.22],
    [0.25, 0.15, 0.16],
    [-0.05, 0.45, 0.12],
    [0.4, -0.35, 0.1],
  ]) {
    c.beginPath();
    c.arc(x + dx * r, y + dy * r, rr * r, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** Kichik raketa (koinotda uchib o'tadi). */
export function drawRocket(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(0.5);
  c.fillStyle = `rgba(255,${150 + Math.sin(t * 40) * 60},60,0.9)`;
  c.beginPath();
  c.moveTo(-s * 0.25, s * 0.9);
  c.lineTo(0, s * (1.5 + Math.sin(t * 30) * 0.2));
  c.lineTo(s * 0.25, s * 0.9);
  c.fill();
  c.fillStyle = '#e8eef8';
  c.beginPath();
  c.moveTo(0, -s);
  c.quadraticCurveTo(s * 0.45, -s * 0.3, s * 0.32, s * 0.9);
  c.lineTo(-s * 0.32, s * 0.9);
  c.quadraticCurveTo(-s * 0.45, -s * 0.3, 0, -s);
  c.fill();
  c.fillStyle = '#d8402e';
  c.beginPath();
  c.moveTo(-s * 0.32, s * 0.4);
  c.lineTo(-s * 0.6, s * 1);
  c.lineTo(-s * 0.3, s * 0.9);
  c.moveTo(s * 0.32, s * 0.4);
  c.lineTo(s * 0.6, s * 1);
  c.lineTo(s * 0.3, s * 0.9);
  c.fill();
  c.fillStyle = '#3aa7e0';
  c.beginPath();
  c.arc(0, -s * 0.2, s * 0.15, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

export function drawPlane(c: CanvasRenderingContext2D, x: number, y: number, s: number, dir: number): void {
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  c.strokeStyle = 'rgba(255,255,255,0.55)';
  c.lineWidth = s * 0.12;
  c.beginPath();
  c.moveTo(-s * 0.9, 0);
  c.lineTo(-s * 9, 0);
  c.stroke();
  c.fillStyle = '#f4f6fa';
  c.beginPath();
  c.ellipse(0, 0, s, s * 0.16, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#c8d0dc';
  c.beginPath();
  c.moveTo(-s * 0.1, 0);
  c.lineTo(-s * 0.45, s * 0.6);
  c.lineTo(-s * 0.25, s * 0.6);
  c.lineTo(s * 0.25, 0);
  c.fill();
  c.beginPath();
  c.moveTo(-s * 0.75, 0);
  c.lineTo(-s * 0.95, -s * 0.4);
  c.lineTo(-s * 0.8, -s * 0.4);
  c.lineTo(-s * 0.55, 0);
  c.fill();
  c.restore();
}

export function drawBird(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number): void {
  const f = Math.sin(t * 9) * 0.5;
  c.strokeStyle = 'rgba(30,40,70,0.75)';
  c.lineWidth = Math.max(1, s * 0.18);
  c.beginPath();
  c.moveTo(x - s, y - s * f);
  c.quadraticCurveTo(x - s * 0.4, y - s * 0.4 - s * f * 0.5, x, y);
  c.quadraticCurveTo(x + s * 0.4, y - s * 0.4 - s * f * 0.5, x + s, y - s * f);
  c.stroke();
}
