/* Penalti grafikasi — stadion, darvoza, o'yinchilar, to'p. Hammasi kod bilan, dunyo koordinatalarida (360×640). */
import { GOAL, POST_W, SPOT, WORLD_W, type Team } from './logic';
import { mulberry32 } from '../../shared/rng';

const PITCH_TOP = 252;

/** Statik fon: osmon, projektorlar, tribuna asosi, maydon va chiziqlar. */
export function sceneCanvas(wPx: number, hPx: number, scale: number, ox: number, oy: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = wPx;
  cv.height = hPx;
  const c = cv.getContext('2d')!;
  // ekran chetlari: tepasi osmon, pasti maysa
  const top = oy + PITCH_TOP * scale;
  const sky = c.createLinearGradient(0, 0, 0, top);
  sky.addColorStop(0, '#050c26');
  sky.addColorStop(1, '#1b2f6e');
  c.fillStyle = sky;
  c.fillRect(0, 0, wPx, top);
  c.fillStyle = '#2f9e44';
  c.fillRect(0, top, wPx, hPx - top);
  c.setTransform(scale, 0, 0, scale, ox, oy);
  const L = -ox / scale - 2;
  const R = (wPx - ox) / scale + 2;

  // projektorlar
  for (const x of [26, 334]) {
    c.fillStyle = '#39415e';
    c.fillRect(x - 2, 20, 4, 150);
    const g = c.createRadialGradient(x, 26, 2, x, 26, 70);
    g.addColorStop(0, 'rgba(255,255,235,0.9)');
    g.addColorStop(0.25, 'rgba(255,250,210,0.35)');
    g.addColorStop(1, 'rgba(255,250,210,0)');
    c.fillStyle = g;
    c.fillRect(x - 70, -44, 140, 140);
    c.fillStyle = '#e9edf5';
    c.fillRect(x - 15, 14, 30, 18);
    c.fillStyle = '#fffbe0';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) c.fillRect(x - 13 + i * 7, 16 + j * 8, 5, 6);
  }
  // tribunalar (ikki qavat)
  c.fillStyle = '#1b2242';
  c.beginPath();
  c.moveTo(L, 150);
  c.lineTo(L, 76);
  c.quadraticCurveTo(180, 56, R, 76);
  c.lineTo(R, 150);
  c.fill();
  c.fillStyle = '#252e57';
  c.fillRect(L, 148, R - L, 88);
  c.fillStyle = '#11162e';
  c.fillRect(L, 146, R - L, 5);
  // maysa: perspektiva yo'llari
  const N = 11;
  for (let k = 0; k < N; k++) {
    const y0 = PITCH_TOP + 400 * Math.pow(k / N, 1.6);
    const y1 = PITCH_TOP + 400 * Math.pow((k + 1) / N, 1.6);
    c.fillStyle = k % 2 ? '#2f9e44' : '#38b04f';
    c.fillRect(L, y0, R - L, y1 - y0 + 0.5);
  }
  const vg = c.createLinearGradient(0, PITCH_TOP, 0, 640);
  vg.addColorStop(0, 'rgba(0,20,0,0.35)');
  vg.addColorStop(0.4, 'rgba(0,0,0,0)');
  c.fillStyle = vg;
  c.fillRect(L, PITCH_TOP, R - L, 400);
  // chiziqlar
  c.strokeStyle = 'rgba(255,255,255,0.85)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(L, GOAL.GROUND);
  c.lineTo(R, GOAL.GROUND);
  // darvoza oldi maydoni
  c.moveTo(GOAL.L - 34, GOAL.GROUND);
  c.lineTo(GOAL.L - 44, GOAL.GROUND + 36);
  c.lineTo(GOAL.R + 44, GOAL.GROUND + 36);
  c.lineTo(GOAL.R + 34, GOAL.GROUND);
  // jarima maydoni
  c.moveTo(-30, GOAL.GROUND);
  c.lineTo(-80, 452);
  c.lineTo(440, 452);
  c.lineTo(390, GOAL.GROUND);
  c.stroke();
  // "D" yoyi
  c.save();
  c.beginPath();
  c.rect(L, 452, R - L, 200);
  c.clip();
  c.beginPath();
  c.ellipse(SPOT.x, SPOT.y - 10, 110, 70, 0, 0, Math.PI * 2);
  c.stroke();
  c.restore();
  // penalti nuqtasi
  c.fillStyle = '#fff';
  c.beginPath();
  c.ellipse(SPOT.x, SPOT.y + 6, 7, 3, 0, 0, Math.PI * 2);
  c.fill();
  return cv;
}

export interface Fan {
  x: number;
  y: number;
  c: string;
  ph: number;
}

/** Tribunadagi muxlislar: ikki jamoa rangi + aralash. */
export function makeCrowd(a: Team, b: Team, seed: number): Fan[] {
  const r = mulberry32(seed);
  const pal = [a.c1, a.c2, b.c1, b.c2, '#e8e8f0', '#ff5d5d', '#ffd23f', '#5ad1ff', '#9b7bff'];
  const out: Fan[] = [];
  for (let row = 0; row < 19; row++) {
    const y = 80 + row * 8 + (row > 8 ? 6 : 0);
    const off = row % 2 ? 3.5 : 0;
    for (let x = -60 + off; x < WORLD_W + 60; x += 7) {
      if (r() < 0.12) continue;
      // chap yarim — sening muxlislaring, o'ng yarim — raqibniki (aralash)
      const side = x < WORLD_W / 2 ? 0 : 2;
      const k = r();
      const col = k < 0.55 ? pal[side + (r() < 0.7 ? 0 : 1)] : pal[4 + Math.floor(r() * 5)];
      out.push({ x: x + (r() - 0.5) * 2, y, c: col, ph: r() * 6.28 });
    }
  }
  return out;
}

export function drawCrowd(c: CanvasRenderingContext2D, fans: Fan[], t: number, excite: number, flashes: boolean): void {
  for (const f of fans) {
    const j = excite > 0.02 ? Math.abs(Math.sin(t * 11 + f.ph)) * 4 * excite : Math.sin(t * 2 + f.ph) * 0.4;
    c.fillStyle = f.c;
    c.fillRect(f.x - 2.2, f.y - j, 4.4, 6);
    c.fillStyle = '#e8b991';
    c.fillRect(f.x - 1.5, f.y - 3.2 - j, 3, 3);
    // qo'llar ko'tarilgan (hayajon)
    if (excite > 0.4 && Math.sin(f.ph * 7) > 0.3) {
      c.fillStyle = f.c;
      c.fillRect(f.x - 3.2, f.y - 6 - j, 1.2, 4);
      c.fillRect(f.x + 2, f.y - 6 - j, 1.2, 4);
    }
  }
  if (flashes) {
    // telefon chaqnashlari
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i++) {
      const s = Math.floor(t * 9) * 31 + i * 97;
      const x = (s * 37) % 420 - 30;
      const y = 80 + ((s * 13) % 150);
      c.globalAlpha = 0.9;
      c.fillRect(x, y, 2.5, 2.5);
    }
    c.globalAlpha = 1;
  }
}

/** LED reklama taxtasi darvoza ortida. */
export function drawBoard(c: CanvasRenderingContext2D, t: number, goalFlash: number, L: number, R: number): void {
  const y = 236;
  c.fillStyle = '#0b0b12';
  c.fillRect(L, y, R - L, 16);
  c.save();
  c.beginPath();
  c.rect(L, y, R - L, 16);
  c.clip();
  c.font = '900 11px system-ui, sans-serif';
  c.textBaseline = 'middle';
  if (goalFlash > 0) {
    const on = Math.floor(t * 8) % 2 === 0;
    c.fillStyle = on ? '#ffd23f' : '#ff4d6d';
    c.textAlign = 'center';
    for (let x = L + 40; x < R; x += 110) c.fillText('GOOOL!', x, y + 8.5);
  } else {
    const msg = "O‘YIN MARKAZ  ⚽  PENALTI  ⚽  @GamebozorBot  ⚽  ";
    c.textAlign = 'left';
    const w = c.measureText(msg).width;
    let x = L - ((t * 40) % w);
    c.fillStyle = '#ff9a2e';
    for (; x < R; x += w) c.fillText(msg, x, y + 8.5);
  }
  c.restore();
}

/** Darvoza: orqa to'r (gol bo'lsa bo'rtadi), ustunlar. */
export function drawGoal(c: CanvasRenderingContext2D, bulge: { x: number; y: number; k: number } | null): void {
  const back = { L: GOAL.L + 16, R: GOAL.R - 16, TOP: GOAL.TOP + 10, GROUND: GOAL.GROUND - 24 };
  const disp = (x: number, y: number): [number, number] => {
    if (!bulge || bulge.k <= 0) return [x, y];
    const d = Math.hypot(x - bulge.x, (y - bulge.y) * 1.3);
    const w = Math.exp(-(d * d) / 900) * bulge.k;
    return [x + (180 - x) * 0.08 * w, y - 14 * w];
  };
  // soya
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.beginPath();
  c.moveTo(GOAL.L, GOAL.GROUND);
  c.lineTo(back.L, back.GROUND);
  c.lineTo(back.R, back.GROUND);
  c.lineTo(GOAL.R, GOAL.GROUND);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.42)';
  c.lineWidth = 0.8;
  // orqa panel to'ri
  const NX = 22;
  const NY = 8;
  const P = (i: number, j: number) => disp(back.L + ((back.R - back.L) * i) / NX, back.TOP + ((back.GROUND - back.TOP) * j) / NY);
  c.beginPath();
  for (let i = 0; i <= NX; i++) {
    for (let j = 0; j <= NY; j++) {
      const [x, y] = P(i, j);
      if (j) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
  }
  for (let j = 0; j <= NY; j++) {
    for (let i = 0; i <= NX; i++) {
      const [x, y] = P(i, j);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
  }
  // yon va tepa panellar
  for (let k = 0; k <= 6; k++) {
    const f = k / 6;
    c.moveTo(GOAL.L + (back.L - GOAL.L) * f, GOAL.TOP + (back.TOP - GOAL.TOP) * f);
    c.lineTo(GOAL.L + (back.L - GOAL.L) * f, GOAL.GROUND + (back.GROUND - GOAL.GROUND) * f);
    c.moveTo(GOAL.R + (back.R - GOAL.R) * f, GOAL.TOP + (back.TOP - GOAL.TOP) * f);
    c.lineTo(GOAL.R + (back.R - GOAL.R) * f, GOAL.GROUND + (back.GROUND - GOAL.GROUND) * f);
  }
  for (let i = 0; i <= NX; i++) {
    const [x, y] = P(i, 0);
    c.moveTo(GOAL.L + ((GOAL.R - GOAL.L) * i) / NX, GOAL.TOP);
    c.lineTo(x, y);
  }
  for (let j = 0; j <= NY; j++) {
    const yb = back.TOP + ((back.GROUND - back.TOP) * j) / NY;
    const yf = GOAL.TOP + ((GOAL.GROUND - GOAL.TOP) * j) / NY;
    c.moveTo(GOAL.L, yf);
    c.lineTo(back.L, yb);
    c.moveTo(GOAL.R, yf);
    c.lineTo(back.R, yb);
  }
  c.stroke();
}

export function drawPosts(c: CanvasRenderingContext2D, shake: number): void {
  const s = shake > 0 ? Math.sin(shake * 80) * shake * 2 : 0;
  const h = POST_W / 2;
  c.fillStyle = '#f4f6fb';
  c.fillRect(GOAL.L - h + s, GOAL.TOP - h, POST_W, GOAL.GROUND - GOAL.TOP + h);
  c.fillRect(GOAL.R - h + s, GOAL.TOP - h, POST_W, GOAL.GROUND - GOAL.TOP + h);
  c.fillRect(GOAL.L - h + s, GOAL.TOP - h, GOAL.R - GOAL.L + POST_W, POST_W);
  c.fillStyle = 'rgba(120,130,160,0.6)';
  c.fillRect(GOAL.L + h - 1.5 + s, GOAL.TOP + h, 1.5, GOAL.GROUND - GOAL.TOP - h);
  c.fillRect(GOAL.R + h - 1.5 + s, GOAL.TOP + h, 1.5, GOAL.GROUND - GOAL.TOP - h);
  c.fillRect(GOAL.L - h, GOAL.TOP + h - 1.5, GOAL.R - GOAL.L + POST_W, 1.5);
}

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
  c.fill();
}

/**
 * Darvozabon: markaz (x,y), burilish rot; mahalliy o'qda bosh tepada (−y), oyoqlar pastda.
 * Yarim balandlik ~37. Qo'lqoplar — yorqin.
 */
export function drawKeeper(c: CanvasRenderingContext2D, x: number, y: number, rot: number, team: Team, t: number, k: number): void {
  c.save();
  // soya yerda
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.beginPath();
  c.ellipse(x, GOAL.GROUND - 1, 20 + Math.abs(rot) * 14, 4, 0, 0, Math.PI * 2);
  c.fill();
  const idle = k < 0.01 ? Math.sin(t * 4) * 2.5 : 0;
  const hop = k < 0.01 ? Math.abs(Math.sin(t * 4)) * 1.5 : 0;
  c.translate(x + idle, y - hop);
  c.rotate(rot);
  const shirt = team.c2 === '#ffffff' ? '#ff8a1f' : team.c2;
  const spread = 1 + k * 0.35;
  // oyoqlar
  c.fillStyle = '#20232e';
  rr(c, -9, 16, 7, 21, 3);
  rr(c, 2, 16, 7, 21, 3);
  c.fillStyle = '#f4f4f4';
  rr(c, -9, 30, 7, 5, 2);
  rr(c, 2, 30, 7, 5, 2);
  // shorti
  c.fillStyle = '#1a1a24';
  rr(c, -10, 6, 20, 12, 3);
  // qo'llar
  c.strokeStyle = shirt;
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-8, -10);
  c.lineTo(-14 * spread, -30);
  c.moveTo(8, -10);
  c.lineTo(14 * spread, -30);
  c.stroke();
  // tana
  c.fillStyle = shirt;
  rr(c, -11, -14, 22, 22, 5);
  c.fillStyle = team.c1;
  c.fillRect(-11, -4, 22, 3);
  // bosh
  c.fillStyle = '#e8b991';
  c.beginPath();
  c.arc(0, -20, 6.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#2b1d14';
  c.beginPath();
  c.arc(0, -22, 6.5, Math.PI, 0);
  c.fill();
  // qo'lqoplar
  c.fillStyle = '#c6ff3d';
  c.strokeStyle = '#4a6b00';
  c.lineWidth = 1;
  for (const s of [-1, 1]) {
    c.beginPath();
    c.arc(s * 14 * spread, -33, 5.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  c.restore();
}

/** To'purar orqadan: run 0..1 (yugurish fazasi), kick 0..1 (oyoq siltash). */
export function drawShooter(c: CanvasRenderingContext2D, x: number, y: number, s: number, team: Team, run: number, kick: number): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath();
  c.ellipse(0, 2, 22, 6, 0, 0, Math.PI * 2);
  c.fill();
  const sw = Math.sin(run * Math.PI * 6) * 8;
  // oyoqlar
  c.fillStyle = '#e8b991';
  rr(c, -10 + sw * 0.3, -30, 8, 28, 3);
  const kx = 10 - sw * 0.3 + kick * 6;
  const ky = -30 - kick * 12;
  rr(c, kx - 4, ky, 8, 28 - kick * 8, 3);
  c.fillStyle = team.c2;
  rr(c, -11 + sw * 0.3, -14, 10, 10, 2);
  rr(c, kx - 5, ky + 16 - kick * 8, 10, 10, 2);
  c.fillStyle = '#222';
  rr(c, -11 + sw * 0.3, -4, 10, 5, 2);
  rr(c, kx - 5, ky + 24 - kick * 8, 10, 5, 2);
  // shorti
  c.fillStyle = team.c2;
  rr(c, -15, -44, 30, 17, 4);
  // futbolka
  c.fillStyle = team.c1;
  rr(c, -17, -80, 34, 40, 7);
  // qo'llar
  c.strokeStyle = team.c1;
  c.lineWidth = 8;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-15, -74);
  c.lineTo(-24 - sw * 0.4, -52);
  c.moveTo(15, -74);
  c.lineTo(24 + sw * 0.4 + kick * 6, -54 - kick * 6);
  c.stroke();
  c.fillStyle = '#e8b991';
  c.beginPath();
  c.arc(-24 - sw * 0.4, -50, 4, 0, Math.PI * 2);
  c.arc(24 + sw * 0.4 + kick * 6, -52 - kick * 6, 4, 0, Math.PI * 2);
  c.fill();
  // raqam
  c.fillStyle = team.c2 === team.c1 ? '#111' : team.c2;
  c.font = '900 20px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('10', 0, -60);
  // bosh (orqadan)
  c.fillStyle = '#e8b991';
  c.beginPath();
  c.arc(0, -88, 10, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#2b1d14';
  c.beginPath();
  c.arc(0, -90, 10, Math.PI * 0.85, Math.PI * 2.15);
  c.fill();
  c.restore();
}

/** Futbol to'pi: oq, qora beshburchaklar bilan, aylanadi. */
export function drawBall(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  c.save();
  c.translate(x, y);
  const g = c.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#e6e9f0');
  g.addColorStop(1, '#9aa3b5');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  c.clip();
  c.rotate(rot);
  c.fillStyle = '#1d1f2a';
  const pent = (px: number, py: number, pr: number) => {
    c.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const qx = px + Math.cos(a) * pr;
      const qy = py + Math.sin(a) * pr;
      if (i) c.lineTo(qx, qy);
      else c.moveTo(qx, qy);
    }
    c.closePath();
    c.fill();
  };
  pent(0, 0, r * 0.36);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + Math.PI / 5 + (i * 2 * Math.PI) / 5;
    pent(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.3);
  }
  c.restore();
}

/** Jamoa nishoni (HTML uchun): ikki rangli doira. */
export function badgeStyle(t: Team): string {
  return `background:linear-gradient(135deg, ${t.c1} 0 55%, ${t.c2} 55% 100%)`;
}
