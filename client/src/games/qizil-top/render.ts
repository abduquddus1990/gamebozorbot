/*
 * Qizil To'p — chizish (Canvas 2D). Ekran 192x144 piksel, CSS bilan "pixelated" kattalashtiriladi:
 * retro ko'rinish + har qanday telefonda juda tez.
 * Barcha grafika kodda chiziladi (o'zimizning piksel-art), tashqi rasm fayllari yo'q.
 */
import { BALL_R, T, Tile, type World } from './world';

export const SW = 192;
export const SH = 144;
const HUD_H = 16;
const PH = SH - HUD_H; // o'yin maydoni balandligi

const C = {
  sky: '#9fd3f7',
  skyLow: '#c6e8fb',
  dome: '#8cc3e8',
  brick: '#c4421f',
  brickHi: '#e5693f',
  mortar: '#7d2711',
  steel: '#9aa3ad',
  steelHi: '#e4e9ee',
  steelDk: '#59616b',
  water: 'rgba(28, 92, 196, 0.55)',
  waterTop: '#d8f0ff',
  ball: '#e3241d',
  ballDk: '#8f100c',
  gold: '#f2b632',
  goldDk: '#a8700e',
  hud: '#1434a4',
  hudHi: '#3d63d8',
};

// ---------------------------------------------------------------- 3x5 piksel raqamlar (HUD uchun)
const DIGITS = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001010010010',
  '111101111101111',
  '111101111001111',
];

function drawDigits(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, s: number, color: string) {
  ctx.fillStyle = color;
  for (let i = 0; i < text.length; i++) {
    const g = DIGITS[text.charCodeAt(i) - 48];
    if (!g) continue;
    for (let p = 0; p < 15; p++) {
      if (g[p] === '1') ctx.fillRect(x + i * 4 * s + (p % 3) * s, y + Math.floor(p / 3) * s, s, s);
    }
  }
}

// ---------------------------------------------------------------- plitkalar
function brickPattern(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.fillStyle = C.brick;
  ctx.fillRect(ox, oy, T, T);
  ctx.fillStyle = C.brickHi;
  ctx.fillRect(ox, oy, T, 1);
  ctx.fillRect(ox, oy + 8, T, 1);
  ctx.fillStyle = C.mortar;
  ctx.fillRect(ox, oy + 7, T, 1);
  ctx.fillRect(ox, oy + 15, T, 1);
  ctx.fillRect(ox + 7, oy, 1, 7); // yuqori qatordagi g'ishtlar oralig'i
  ctx.fillRect(ox + 15, oy, 1, 7);
  ctx.fillRect(ox + 3, oy + 8, 1, 7); // pastki qator — siljigan
  ctx.fillRect(ox + 11, oy + 8, 1, 7);
}

function triPath(ctx: CanvasRenderingContext2D, ox: number, oy: number, t: Tile) {
  ctx.beginPath();
  if (t === Tile.SlopeUpRight) {
    ctx.moveTo(ox + T, oy);
    ctx.lineTo(ox + T, oy + T);
    ctx.lineTo(ox, oy + T);
  } else if (t === Tile.SlopeUpLeft) {
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + T, oy + T);
    ctx.lineTo(ox, oy + T);
  } else if (t === Tile.CeilRight) {
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + T, oy);
    ctx.lineTo(ox + T, oy + T);
  } else {
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + T, oy);
    ctx.lineTo(ox, oy + T);
  }
  ctx.closePath();
}

function spikes(ctx: CanvasRenderingContext2D, ox: number, oy: number, up: boolean) {
  for (let k = 0; k < 2; k++) {
    const x = ox + k * 8;
    ctx.beginPath();
    if (up) {
      ctx.moveTo(x, oy + T);
      ctx.lineTo(x + 4, oy + 6);
      ctx.lineTo(x + 8, oy + T);
    } else {
      ctx.moveTo(x, oy);
      ctx.lineTo(x + 4, oy + 10);
      ctx.lineTo(x + 8, oy);
    }
    ctx.closePath();
    ctx.fillStyle = C.steel;
    ctx.fill();
    ctx.fillStyle = C.steelHi;
    ctx.fillRect(x + 3, up ? oy + 8 : oy + 2, 1, 5);
    ctx.fillStyle = C.steelDk;
    ctx.fillRect(x, up ? oy + T - 1 : oy, 8, 1);
  }
}

/** Statik qatlamlar: bir marta chiziladi, keyin har kadrda faqat kerakli bo'lagi ko'chiriladi. */
export class Layers {
  solid: HTMLCanvasElement;
  water: HTMLCanvasElement;
  bg: HTMLCanvasElement;

  constructor(w: World) {
    const W = w.w * T;
    const H = w.h * T;
    this.solid = canvas(W, H);
    this.water = canvas(W, H);
    this.bg = canvas(W, H);
    const s = this.solid.getContext('2d')!;
    const wa = this.water.getContext('2d')!;
    const bg = this.bg.getContext('2d')!;

    // Fon: osmon + uzoqdagi gumbaz va minoralar silueti (parallaks uchun alohida qatlam)
    const grad = bg.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, C.sky);
    grad.addColorStop(1, C.skyLow);
    bg.fillStyle = grad;
    bg.fillRect(0, 0, W, H);
    bg.fillStyle = C.dome;
    for (let x = 0; x < W; x += 150) {
      const by = H - 8;
      bg.fillRect(x + 10, by - 34, 40, 34);
      bg.beginPath();
      bg.arc(x + 30, by - 34, 20, Math.PI, 0);
      bg.fill();
      bg.fillRect(x + 60, by - 60, 8, 60); // minora
      bg.fillRect(x + 58, by - 62, 12, 4);
      bg.fillRect(x + 90, by - 22, 46, 22);
      bg.beginPath();
      bg.arc(x + 113, by - 22, 13, Math.PI, 0);
      bg.fill();
    }

    for (let ty = 0; ty < w.h; ty++) {
      for (let tx = 0; tx < w.w; tx++) {
        const t = w.tiles[ty * w.w + tx] as Tile;
        const ox = tx * T;
        const oy = ty * T;
        if (t === Tile.Brick) brickPattern(s, ox, oy);
        else if (t >= Tile.SlopeUpRight && t <= Tile.CeilLeft) {
          s.save();
          triPath(s, ox, oy, t);
          s.clip();
          brickPattern(s, ox, oy);
          s.restore();
          s.strokeStyle = C.mortar;
          s.lineWidth = 1;
          triPath(s, ox + 0.5, oy + 0.5, t);
          s.stroke();
        } else if (t === Tile.SpikeUp || t === Tile.SpikeDown) {
          spikes(s, ox, oy, t === Tile.SpikeUp);
          // suv tubidagi tikan — atrofi ham suv bilan qoplanadi
          if (w.tileAt(tx - 1, ty) === Tile.Water || w.tileAt(tx + 1, ty) === Tile.Water) {
            wa.fillStyle = C.water;
            wa.fillRect(ox, oy, T, T);
          }
        } else if (t === Tile.Water) {
          wa.fillStyle = C.water;
          wa.fillRect(ox, oy, T, T);
          if (w.tileAt(tx, ty - 1) !== Tile.Water) {
            wa.fillStyle = C.waterTop;
            for (let k = 0; k < T; k += 4) wa.fillRect(ox + k, oy, 2, 1);
          }
        }
      }
    }
  }
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ---------------------------------------------------------------- dinamik ob'ektlar

function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, spin: number) {
  const r = BALL_R;
  ctx.fillStyle = C.ballDk;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.ball;
  ctx.beginPath();
  ctx.arc(x - 0.5, y - 0.5, r - 1, 0, Math.PI * 2);
  ctx.fill();
  // aylanayotganini ko'rsatuvchi chiziqcha
  ctx.fillStyle = C.ballDk;
  ctx.fillRect(Math.round(x + Math.cos(spin) * 3) - 1, Math.round(y + Math.sin(spin) * 3) - 1, 2, 2);
  ctx.fillStyle = '#ffd6d0';
  ctx.fillRect(x - 3, y - 4, 2, 2);
}

function drawRing(ctx: CanvasRenderingContext2D, x: number, y: number, taken: boolean, half: 'back' | 'front') {
  ctx.strokeStyle = taken ? '#8b94a0' : half === 'back' ? C.goldDk : C.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  // Halqa yon tomondan ko'rinadi: ellips. Orqa yarmi to'pdan oldin, oldi yarmi to'pdan keyin chiziladi
  ctx.ellipse(x, y, 3, 8, 0, half === 'back' ? -Math.PI / 2 : Math.PI / 2, half === 'back' ? Math.PI / 2 : (Math.PI * 3) / 2);
  ctx.stroke();
}

function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, used: boolean, t: number) {
  ctx.fillStyle = '#5b4632';
  ctx.fillRect(x - 4, y - 7, 1, 15);
  const wave = used ? Math.round(Math.sin(t * 8)) : 0;
  ctx.fillStyle = used ? '#2fbf62' : '#f5f5f5';
  ctx.beginPath();
  ctx.moveTo(x - 3, y - 7);
  ctx.lineTo(x + 6, y - 4 + wave);
  ctx.lineTo(x - 3, y - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(x - 6, y + 7, 5, 1);
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const b = Math.round(Math.sin(t * 4));
  ctx.fillStyle = '#ff4d6d';
  const px = [
    '.11.11.',
    '1111111',
    '1111111',
    '.11111.',
    '..111..',
    '...1...',
  ];
  px.forEach((row, j) => [...row].forEach((c, i) => c === '1' && ctx.fillRect(x - 3 + i, y - 3 + j + b, 1, 1)));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 2, y - 2 + b, 1, 1);
}

function drawExit(ctx: CanvasRenderingContext2D, x: number, y: number, open: boolean, t: number) {
  // Arkali darvoza (ikki plitka balandlikda)
  const left = x - 7;
  const top = y - 16;
  ctx.fillStyle = '#3a2a6a';
  ctx.fillRect(left, top + 6, 14, 18);
  ctx.beginPath();
  ctx.arc(x, top + 7, 7, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = open ? `rgba(80, 255, 160, ${0.55 + 0.25 * Math.sin(t * 6)})` : '#141028';
  ctx.fillRect(left + 2, top + 7, 10, 17);
  ctx.beginPath();
  ctx.arc(x, top + 7, 5, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = C.gold;
  ctx.fillRect(left, top + 23, 14, 1);
  if (!open) {
    ctx.fillStyle = '#8b94a0';
    for (let k = 0; k < 3; k++) ctx.fillRect(left + 3 + k * 3, top + 5, 1, 19);
  }
}

function drawEnemy(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.strokeStyle = '#1e2a4a';
  ctx.lineWidth = 1;
  for (let k = 0; k < 8; k++) {
    const a = t * 2 + (k * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3);
    ctx.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7);
    ctx.stroke();
  }
  ctx.fillStyle = '#2c3d6e';
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 2, y - 1, 1, 2);
  ctx.fillRect(x + 1, y - 1, 1, 2);
}

// ---------------------------------------------------------------- kamera + kadr

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private layers: Layers;
  private camX = 0;
  private camY = 0;
  private t = 0;
  private popT = 0;
  private popX = 0;
  private popY = 0;

  constructor(
    cv: HTMLCanvasElement,
    private w: World,
  ) {
    cv.width = SW;
    cv.height = SH;
    this.ctx = cv.getContext('2d', { alpha: false })!;
    this.ctx.imageSmoothingEnabled = false;
    this.layers = new Layers(w);
    this.snapCamera();
  }

  snapCamera(): void {
    this.camY = this.w.ball.y - PH * 0.62; // to'p ekranning pastroq qismida, pol ko'rinib tursin
    const [x, y] = this.camTarget();
    this.camX = x;
    this.camY = y;
  }

  /** To'p yorilgan joyda animatsiya. */
  pop(): void {
    this.popT = 0.9;
    this.popX = this.w.ball.x;
    this.popY = this.w.ball.y;
  }

  private camTarget(): [number, number] {
    const b = this.w.ball;
    const maxX = Math.max(0, this.w.w * T - SW);
    const maxY = Math.max(0, this.w.h * T - PH);
    // Vertikal o'lik zona: sakraganda kamera qimirlamaydi, faqat to'p chetga yaqinlashsa siljiydi
    let ty = this.camY;
    const sy = b.y - ty;
    if (sy < 40) ty = b.y - 40;
    else if (sy > PH - 34) ty = b.y - (PH - 34);
    return [Math.max(0, Math.min(maxX, b.x - SW / 2)), Math.max(0, Math.min(maxY, ty))];
  }

  draw(dt: number): void {
    const { ctx, w } = this;
    this.t += dt;
    if (w.state !== 'dead') {
      const [tx, ty] = this.camTarget();
      const k = 1 - Math.pow(0.0005, dt); // silliq kuzatish
      this.camX += (tx - this.camX) * k;
      this.camY += (ty - this.camY) * k;
    }
    const cx = Math.round(this.camX);
    const cy = Math.round(this.camY);

    // fon (parallaks: kameraning yarmi tezligida)
    ctx.drawImage(this.layers.bg, Math.round(cx * 0.5), cy, SW, PH, 0, 0, SW, PH);
    ctx.drawImage(this.layers.solid, cx, cy, SW, PH, 0, 0, SW, PH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, SW, PH);
    ctx.clip();
    ctx.translate(-cx, -cy);

    drawExit(ctx, w.exit.x, w.exit.y, w.exitOpen, this.t);
    for (const r of w.rings) drawRing(ctx, r.x, r.y, r.taken, 'back');
    for (const p of w.pickups) {
      if (p.kind === 'check') drawFlag(ctx, p.x, p.y, p.used, this.t);
      else if (!p.used) drawHeart(ctx, p.x, p.y, this.t);
    }
    for (const e of w.enemies) drawEnemy(ctx, e.x, e.y, this.t);

    if (w.state === 'dead' || this.popT > 0) {
      this.popT = Math.max(0, this.popT - dt);
      const k = 1 - this.popT / 0.9;
      ctx.fillStyle = C.ball;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.fillRect(Math.round(this.popX + Math.cos(a) * k * 18) - 1, Math.round(this.popY + Math.sin(a) * k * 18) - 1, 2, 2);
      }
    } else {
      drawBall(ctx, Math.round(w.ball.x), Math.round(w.ball.y), w.ball.spin);
    }
    for (const r of w.rings) drawRing(ctx, r.x, r.y, r.taken, 'front');
    ctx.restore();

    ctx.drawImage(this.layers.water, cx, cy, SW, PH, 0, 0, SW, PH);
    this.drawHud();
  }

  private drawHud(): void {
    const { ctx, w } = this;
    const y = PH;
    ctx.fillStyle = C.hud;
    ctx.fillRect(0, y, SW, HUD_H);
    ctx.fillStyle = C.hudHi;
    ctx.fillRect(0, y, SW, 1);
    // jonlar
    for (let i = 0; i < w.lives; i++) {
      ctx.fillStyle = C.ballDk;
      ctx.beginPath();
      ctx.arc(7 + i * 9, y + 8, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.ball;
      ctx.beginPath();
      ctx.arc(6.5 + i * 9, y + 7.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // qolgan halqalar
    const left = w.ringsLeft;
    for (let i = 0; i < Math.min(left, 8); i++) {
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(56 + i * 7, y + 8, 2, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (left === 0 && w.rings.length) {
      // darvoza ochiq — yashil strelka
      ctx.fillStyle = '#5cff9d';
      ctx.fillRect(56, y + 7, 8, 2);
      ctx.fillRect(62, y + 5, 2, 6);
      ctx.fillRect(64, y + 6, 1, 4);
    }
    drawDigits(ctx, String(Math.min(9999999, w.score)).padStart(7, '0'), SW - 7 * 8 - 3, y + 3, 2, '#ffffff');
  }
}
