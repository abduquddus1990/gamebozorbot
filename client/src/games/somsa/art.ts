/*
 * Chitir somsa — grafika: 11 ta taom, mis qozon, choyxona foni. Hammasi kod bilan chiziladi va keshlanadi.
 * Har bir rasm o'z doirasi ichida (fizika doira bo'yicha), lekin shakli taomning o'ziga o'xshaydi.
 */

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h = w): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

function rgrad(c: Ctx, r: number, stops: [number, string][], ox = -0.3, oy = -0.35): CanvasGradient {
  const g = c.createRadialGradient(r * ox, r * oy, r * 0.05, 0, 0, r * 1.05);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
}

/** Barcha taomlar uchun asosiy rang (zarrachalar, yozuvlar). */
export const TIER_COLORS = ['#e0b040', '#f4efe4', '#f1d7a6', '#efcf98', '#d9953f', '#e5a64a', '#f0d39a', '#d98a2b', '#c8741c', '#e8913a', '#f2c14e'];

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Kunjut (somsa ustida). */
function sesame(c: Ctx, r: number, n: number, rnd: () => number, area = 0.6): void {
  c.fillStyle = '#fff4d6';
  for (let k = 0; k < n; k++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r * area;
    c.save();
    c.translate(Math.cos(a) * d, Math.sin(a) * d * 0.8 + r * 0.05);
    c.rotate(rnd() * Math.PI);
    c.beginPath();
    c.ellipse(0, 0, r * 0.05, r * 0.025, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

/** Uchburchak somsa shakli (yumaloq burchakli). */
function somsaPath(c: Ctx, r: number): void {
  const p = [
    [0, -r * 0.92],
    [r * 0.95, r * 0.62],
    [-r * 0.95, r * 0.62],
  ];
  const k = r * 0.22;
  c.beginPath();
  for (let i = 0; i < 3; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[(i + 1) % 3];
    const [xp, yp] = p[(i + 2) % 3];
    const d0 = Math.hypot(x0 - xp, y0 - yp);
    const sx = x0 + ((xp - x0) / d0) * k;
    const sy = y0 + ((yp - y0) / d0) * k;
    const d1 = Math.hypot(x1 - x0, y1 - y0);
    const ex = x0 + ((x1 - x0) / d1) * k;
    const ey = y0 + ((y1 - y0) / d1) * k;
    if (i === 0) c.moveTo(sx, sy);
    else c.lineTo(sx, sy);
    c.quadraticCurveTo(x0, y0, ex, ey);
  }
  c.closePath();
}

function drawTier(c: Ctx, t: number, r: number): void {
  const rnd = seeded(t * 977 + 13);
  switch (t) {
    case 0: {
      // Bug'doy: oltin boshoq
      c.fillStyle = rgrad(c, r, [
        [0, '#fff1b8'],
        [1, '#e8c25a'],
      ]);
      c.beginPath();
      c.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#9a6a12';
      c.lineWidth = r * 0.08;
      c.beginPath();
      c.moveTo(0, r * 0.8);
      c.lineTo(0, -r * 0.55);
      c.stroke();
      for (let k = 0; k < 5; k++) {
        for (const s of [-1, 1]) {
          c.save();
          c.translate(0, r * 0.45 - k * r * 0.22);
          c.rotate(s * 0.55);
          c.fillStyle = k % 2 ? '#c8902a' : '#d9a23a';
          c.beginPath();
          c.ellipse(s * r * 0.17, 0, r * 0.18, r * 0.09, 0, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
      }
      break;
    }
    case 1: {
      // Un: qopcha
      c.fillStyle = rgrad(c, r, [
        [0, '#ffffff'],
        [1, '#d8cfbf'],
      ]);
      c.beginPath();
      c.moveTo(-r * 0.75, -r * 0.55);
      c.quadraticCurveTo(0, -r * 0.8, r * 0.75, -r * 0.55);
      c.quadraticCurveTo(r * 0.98, r * 0.3, r * 0.7, r * 0.85);
      c.quadraticCurveTo(0, r * 1.0, -r * 0.7, r * 0.85);
      c.quadraticCurveTo(-r * 0.98, r * 0.3, -r * 0.75, -r * 0.55);
      c.fill();
      c.strokeStyle = '#a89a80';
      c.lineWidth = r * 0.06;
      c.stroke();
      c.fillStyle = '#a5402d';
      c.fillRect(-r * 0.72, -r * 0.62, r * 1.44, r * 0.12);
      c.fillStyle = '#6b4a2a';
      c.font = `900 ${r * 0.55}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('UN', 0, r * 0.2);
      break;
    }
    case 2: {
      // Xamir: yumshoq shar, un changi
      c.fillStyle = rgrad(c, r, [
        [0, '#fff7e6'],
        [0.7, '#f1d7a6'],
        [1, '#d9b47a'],
      ]);
      c.beginPath();
      c.ellipse(0, r * 0.05, r * 0.98, r * 0.9, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.7)';
      for (let k = 0; k < 14; k++) c.fillRect((rnd() - 0.5) * r * 1.2, (rnd() - 0.6) * r * 1.1, r * 0.06, r * 0.06);
      break;
    }
    case 3: {
      // Zuvala: uchta kichik xamir dumaloq
      for (const [x, y, s] of [
        [-0.42, 0.25, 0.55],
        [0.42, 0.25, 0.55],
        [0, -0.33, 0.58],
      ]) {
        c.save();
        c.translate(x * r, y * r);
        c.fillStyle = rgrad(c, r * s, [
          [0, '#fff4dc'],
          [1, '#dcb478'],
        ]);
        c.beginPath();
        c.arc(0, 0, r * s, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      break;
    }
    case 4: {
      // Non: o'zbek noni — qalin qirra, o'rtasi chekich naqsh
      c.fillStyle = rgrad(c, r, [
        [0, '#f0b765'],
        [0.75, '#c7782c'],
        [1, '#8a4a16'],
      ]);
      c.beginPath();
      c.arc(0, 0, r * 0.98, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e8c08a';
      c.beginPath();
      c.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#9a5a20';
      for (let k = 0; k < 3; k++) {
        for (let q = 0; q < 8 + k * 6; q++) {
          const a = (q / (8 + k * 6)) * Math.PI * 2;
          const d = r * (0.12 + k * 0.15);
          c.beginPath();
          c.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.035, 0, Math.PI * 2);
          c.fill();
        }
      }
      sesame(c, r, 18, rnd, 0.5);
      break;
    }
    case 5: {
      // Patir: qatlamli, yaltiroq
      for (let k = 0; k < 3; k++) {
        c.fillStyle = ['#a95f1c', '#d48a3a', '#efb862'][k];
        c.beginPath();
        c.ellipse(0, r * (0.12 - k * 0.08), r * (0.98 - k * 0.08), r * (0.86 - k * 0.1), 0, 0, Math.PI * 2);
        c.fill();
      }
      c.strokeStyle = 'rgba(120,60,10,0.5)';
      c.lineWidth = r * 0.04;
      for (let k = 1; k < 4; k++) {
        c.beginPath();
        c.ellipse(0, -r * 0.05, r * 0.2 * k, r * 0.16 * k, 0, 0, Math.PI * 2);
        c.stroke();
      }
      c.fillStyle = 'rgba(255,255,255,0.45)';
      c.beginPath();
      c.ellipse(-r * 0.35, -r * 0.4, r * 0.3, r * 0.1, -0.4, 0, Math.PI * 2);
      c.fill();
      break;
    }
    case 6:
    case 7:
    case 8: {
      // Somsa: 6 — xom, 7 — tandirdan chiqqan, 8 — chitir (to'q oltin, kunjut, yaltiroq)
      const cols = [
        ['#fff3d6', '#f0d39a', '#c9a066'],
        ['#ffd38a', '#e09a3e', '#9a5a18'],
        ['#ffcf6a', '#d87f1c', '#7a3a08'],
      ][t - 6];
      c.fillStyle = rgrad(c, r, [
        [0, cols[0]],
        [0.6, cols[1]],
        [1, cols[2]],
      ]);
      somsaPath(c, r);
      c.fill();
      c.strokeStyle = cols[2];
      c.lineWidth = r * 0.06;
      c.stroke();
      // chok (burama qirra)
      c.strokeStyle = 'rgba(90,40,5,0.35)';
      c.lineWidth = r * 0.05;
      for (let k = 0; k < 7; k++) {
        const x = -r * 0.55 + k * r * 0.18;
        c.beginPath();
        c.moveTo(x, r * 0.5);
        c.lineTo(x + r * 0.08, r * 0.36);
        c.stroke();
      }
      if (t >= 7) sesame(c, r, t === 8 ? 26 : 12, rnd, 0.45);
      if (t === 8) {
        c.fillStyle = 'rgba(255,255,255,0.6)';
        c.beginPath();
        c.ellipse(-r * 0.25, -r * 0.2, r * 0.22, r * 0.07, -0.9, 0, Math.PI * 2);
        c.fill();
      }
      break;
    }
    default: {
      // Osh (9) va To'y oshi (10): lagan, guruch tepalik, sabzi, go'sht; to'y oshida — bedana tuxum va zar hoshiya
      const big = t === 10;
      c.fillStyle = big ? '#f5d77a' : '#e8edf5';
      c.beginPath();
      c.arc(0, 0, r * 0.98, 0, Math.PI * 2);
      c.fill();
      // lagan naqshi (ko'k-oq chinni)
      c.strokeStyle = big ? '#b8860b' : '#2f62b8';
      c.lineWidth = r * 0.05;
      c.beginPath();
      c.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      c.stroke();
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        c.fillStyle = big ? '#c0392b' : '#2f62b8';
        c.beginPath();
        c.arc(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88, r * 0.045, 0, Math.PI * 2);
        c.fill();
      }
      // guruch tepalik
      c.fillStyle = rgrad(c, r * 0.72, [
        [0, '#fff3c4'],
        [1, '#e3a54a'],
      ]);
      c.beginPath();
      c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      c.fill();
      for (let k = 0; k < 40; k++) {
        const a = rnd() * Math.PI * 2;
        const d = Math.sqrt(rnd()) * r * 0.66;
        c.fillStyle = rnd() < 0.35 ? '#e8742a' : 'rgba(255,250,230,0.9)';
        c.save();
        c.translate(Math.cos(a) * d, Math.sin(a) * d);
        c.rotate(rnd() * Math.PI);
        c.fillRect(-r * 0.04, -r * 0.012, r * 0.08, r * 0.025);
        c.restore();
      }
      // go'sht bo'laklari
      c.fillStyle = '#7a3e1c';
      for (const [x, y] of [
        [-0.2, -0.15],
        [0.18, -0.05],
        [0, 0.2],
      ]) {
        c.beginPath();
        c.ellipse(x * r, y * r, r * 0.13, r * 0.09, 0.5, 0, Math.PI * 2);
        c.fill();
      }
      if (big) {
        // bedana tuxum va sarimsoq
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + 0.3;
          c.fillStyle = '#fffaf0';
          c.beginPath();
          c.ellipse(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.08, r * 0.06, a, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = '#f2b31a';
          c.beginPath();
          c.arc(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.03, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = '#f7f1e0';
        c.beginPath();
        c.arc(0, -r * 0.02, r * 0.11, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
}

/** Taom rasmi (keshlash chaqiruvchida). size — piksel diametri. */
export function tierSprite(t: number, size: number): HTMLCanvasElement {
  const pad = Math.ceil(size * 0.08);
  const [cv, c] = canvas(size + pad * 2);
  c.translate(pad + size / 2, pad + size / 2);
  const r = size / 2;
  // soya — taomning o'z shaklida (uchburchak somsa ortida dumaloq dog' qolmasin):
  // taomni alohida chizib, uni qora rangga bo'yab, siljitib qo'yamiz
  const [tmp, tc] = canvas(cv.width);
  tc.translate(pad + r, pad + r);
  drawTier(tc, t, r);
  const [sh, sc] = canvas(cv.width);
  sc.drawImage(tmp, 0, 0);
  sc.globalCompositeOperation = 'source-in';
  sc.fillStyle = 'rgba(0,0,0,0.3)';
  sc.fillRect(0, 0, sh.width, sh.height);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(sh, r * 0.06, r * 0.1);
  c.drawImage(tmp, 0, 0);
  return cv;
}

/** Sprite ichidagi chekka (tierSprite pad) — chizishda hisobga olinadi. */
export const SPRITE_PAD = 0.08;

// ============================================================================ fon va qozon

/** Choyxona: iliq devor, so'zana naqshi, pastda so'ri va tandir yorug'i. */
export function sceneCanvas(w: number, h: number): HTMLCanvasElement {
  const [cv, c] = canvas(w, h);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#5a2a1a');
  g.addColorStop(0.55, '#8a4422');
  g.addColorStop(1, '#2a140c');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // so'zana: katta qizil-oltin rozetkalar
  const rnd = seeded(7);
  for (let k = 0; k < 9; k++) {
    const x = (k % 3) * w * 0.38 + w * 0.12 + (rnd() - 0.5) * w * 0.08;
    const y = Math.floor(k / 3) * h * 0.26 + h * 0.12;
    const r = w * (0.09 + rnd() * 0.04);
    c.globalAlpha = 0.18;
    for (let q = 0; q < 3; q++) {
      c.fillStyle = ['#e8b04a', '#c0392b', '#f5d78a'][q];
      c.beginPath();
      for (let p = 0; p < 16; p++) {
        const a = (p / 16) * Math.PI * 2;
        const rr = r * (1 - q * 0.3) * (p % 2 ? 0.75 : 1);
        if (p) c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      c.closePath();
      c.fill();
    }
  }
  c.globalAlpha = 1;
  // pastdan tandir yorug'i
  const glow = c.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, h * 0.6);
  glow.addColorStop(0, 'rgba(255,150,60,0.45)');
  glow.addColorStop(1, 'rgba(255,150,60,0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, w, h);
  return cv;
}

/** Mis qozon: devorlar va tub (dunyo koordinatalarida chiziladi). */
export function drawPot(c: Ctx, L: number, R: number, top: number, bottom: number, danger: number, t: number): void {
  const wall = 12;
  const g = c.createLinearGradient(L - wall, 0, R + wall, 0);
  g.addColorStop(0, '#7a3e14');
  g.addColorStop(0.15, '#d98a3a');
  g.addColorStop(0.5, '#b86a24');
  g.addColorStop(0.85, '#e8a05a');
  g.addColorStop(1, '#6a3410');
  // ichki qism (qorong'i)
  c.fillStyle = 'rgba(20,10,6,0.55)';
  c.beginPath();
  c.moveTo(L, top);
  c.lineTo(L, bottom - 30);
  c.quadraticCurveTo(L, bottom, L + 30, bottom);
  c.lineTo(R - 30, bottom);
  c.quadraticCurveTo(R, bottom, R, bottom - 30);
  c.lineTo(R, top);
  c.closePath();
  c.fill();
  // devorlar
  c.strokeStyle = g;
  c.lineWidth = wall;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(L - wall / 2, top);
  c.lineTo(L - wall / 2, bottom - 30);
  c.quadraticCurveTo(L - wall / 2, bottom + wall / 2, L + 30, bottom + wall / 2);
  c.lineTo(R - 30, bottom + wall / 2);
  c.quadraticCurveTo(R + wall / 2, bottom + wall / 2, R + wall / 2, bottom - 30);
  c.lineTo(R + wall / 2, top);
  c.stroke();
  // qulfaklar (tutqichlar)
  c.lineWidth = 6;
  c.strokeStyle = '#8a4a1a';
  for (const x of [L - wall, R + wall]) {
    c.beginPath();
    c.arc(x, top + 40, 14, x < (L + R) / 2 ? Math.PI * 0.5 : -Math.PI * 0.5, x < (L + R) / 2 ? Math.PI * 1.5 : Math.PI * 0.5);
    c.stroke();
  }
  // xavf chizig'i
  const pulse = danger > 0 ? 0.5 + 0.5 * Math.sin(t * 14) : 0;
  c.setLineDash([10, 8]);
  c.lineWidth = 2.5;
  c.strokeStyle = danger > 0 ? `rgba(255,${80 - danger * 60},${60 - danger * 40},${0.6 + pulse * 0.4})` : 'rgba(255,230,200,0.28)';
  c.beginPath();
  c.moveTo(L + 4, top);
  c.lineTo(R - 4, top);
  c.stroke();
  c.setLineDash([]);
}
