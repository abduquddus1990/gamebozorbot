/*
 * Qizil To'p — chizish (Canvas 2D). Ekran 192x144 piksel, CSS bilan "pixelated" kattalashtiriladi:
 * retro ko'rinish + har qanday telefonda juda tez.
 * Barcha grafika kodda chiziladi (o'zimizning piksel-art), tashqi rasm fayllari yo'q.
 */
import { BALL_R, T, Tile, type Theme, type World } from './world';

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


// ---------------------------------------------------------------- olamlar (tema)
type Ctx = CanvasRenderingContext2D;
type Ambient = 'clouds' | 'dust' | 'bubbles' | 'petals' | 'snow' | 'embers';

interface ThemeDef {
  sky: [string, string];
  water: string;
  waterTop: string;
  hud: string;
  hudHi: string;
  enemy: [string, string]; // tana, tikanlar
  ambient: Ambient;
  /** Qattiq plitka: top — ustida bo'sh joy bormi (o't, qor qatlami uchun). */
  tile(ctx: Ctx, ox: number, oy: number, top: boolean, h: number): void;
  bg(ctx: Ctx, W: number, H: number): void;
}

const hash = (x: number, y: number) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 997;

function speckle(ctx: Ctx, ox: number, oy: number, h: number, color: string, n: number) {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const k = (h * (i + 3) * 31) % 256;
    ctx.fillRect(ox + (k % 15), oy + ((k >> 4) % 15), 1, 1);
  }
}

function skyGrad(ctx: Ctx, W: number, H: number, a: string, b: string) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

const THEMES: Record<Theme, ThemeDef> = {
  city: {
    sky: ['#9fd3f7', '#c6e8fb'],
    water: 'rgba(28, 92, 196, 0.55)',
    waterTop: '#d8f0ff',
    hud: '#1434a4',
    hudHi: '#3d63d8',
    enemy: ['#2c3d6e', '#1e2a4a'],
    ambient: 'clouds',
    tile: (ctx, ox, oy) => brickPattern(ctx, ox, oy),
    bg: (bg, W, H) => {
      skyGrad(bg, W, H, '#9fd3f7', '#c6e8fb');
      bg.fillStyle = '#8cc3e8';
      for (let x = 0; x < W; x += 150) {
        const by = H - 8;
        bg.fillRect(x + 10, by - 34, 40, 34);
        bg.beginPath();
        bg.arc(x + 30, by - 34, 20, Math.PI, 0);
        bg.fill();
        bg.fillRect(x + 60, by - 60, 8, 60);
        bg.fillRect(x + 58, by - 62, 12, 4);
        bg.fillRect(x + 90, by - 22, 46, 22);
        bg.beginPath();
        bg.arc(x + 113, by - 22, 13, Math.PI, 0);
        bg.fill();
      }
    },
  },
  cave: {
    sky: ['#2a1f1a', '#120c0a'],
    water: 'rgba(40, 90, 120, 0.6)',
    waterTop: '#9fd0e0',
    hud: '#3b2a1e',
    hudHi: '#6a4a32',
    enemy: ['#5a2d82', '#2a1040'],
    ambient: 'dust',
    tile: (ctx, ox, oy, top, h) => {
      ctx.fillStyle = '#5b4a3c';
      ctx.fillRect(ox, oy, T, T);
      ctx.fillStyle = '#6e5a49';
      ctx.fillRect(ox + 1, oy + 1, 7, 6);
      ctx.fillRect(ox + 9, oy + 9, 6, 6);
      ctx.fillStyle = '#3d3128';
      ctx.fillRect(ox, oy + 7, T, 1);
      ctx.fillRect(ox + 8, oy, 1, 7);
      ctx.fillRect(ox + 4, oy + 8, 1, 8);
      speckle(ctx, ox, oy, h, '#7d6a58', 4);
      if (top) {
        ctx.fillStyle = '#8a7560';
        ctx.fillRect(ox, oy, T, 1);
      }
    },
    bg: (bg, W, H) => {
      skyGrad(bg, W, H, '#2a1f1a', '#120c0a');
      for (let x = 0; x < W; x += 37) {
        const hh = 20 + ((x * 7) % 40);
        bg.fillStyle = '#33271f';
        bg.beginPath();
        bg.moveTo(x, 0);
        bg.lineTo(x + 9, hh);
        bg.lineTo(x + 18, 0);
        bg.fill();
        bg.fillStyle = '#2b2019';
        bg.fillRect(x + 20, H - 30 - ((x * 3) % 25), 10, 60);
      }
      // yaltiroq kristallar
      for (let i = 0; i < W / 25; i++) {
        bg.fillStyle = i % 3 ? '#5fd3c9' : '#c98bff';
        bg.fillRect((i * 97) % W, 20 + ((i * 53) % (H - 40)), 1, 2);
      }
    },
  },
  sea: {
    sky: ['#1b6fa8', '#0a2f5a'],
    water: 'rgba(10, 60, 140, 0.55)',
    waterTop: '#bfe8ff',
    hud: '#0a3a6a',
    hudHi: '#2a6aa8',
    enemy: ['#e05aa0', '#7a1f5a'],
    ambient: 'bubbles',
    tile: (ctx, ox, oy, top, h) => {
      ctx.fillStyle = '#c9a86a';
      ctx.fillRect(ox, oy, T, T);
      ctx.fillStyle = '#b08f52';
      ctx.fillRect(ox, oy + 10, T, 1);
      speckle(ctx, ox, oy, h, '#e3c98e', 5);
      speckle(ctx, ox, oy, h + 7, '#9a7a42', 3);
      if (top) {
        ctx.fillStyle = h % 2 ? '#ff7aa8' : '#ff9a5a';
        ctx.fillRect(ox + 3, oy - 3, 2, 3);
        ctx.fillRect(ox + 2, oy - 5, 1, 2);
        ctx.fillRect(ox + 5, oy - 4, 1, 2);
        ctx.fillStyle = '#e8d29a';
        ctx.fillRect(ox, oy, T, 1);
      }
    },
    bg: (bg, W, H) => {
      skyGrad(bg, W, H, '#1b6fa8', '#0a2f5a');
      bg.fillStyle = 'rgba(200, 240, 255, 0.08)';
      for (let x = 0; x < W; x += 90) {
        bg.beginPath();
        bg.moveTo(x, 0);
        bg.lineTo(x + 30, 0);
        bg.lineTo(x + 70, H);
        bg.lineTo(x + 50, H);
        bg.fill();
      }
      bg.strokeStyle = '#0f4a5a';
      bg.lineWidth = 3;
      for (let x = 10; x < W; x += 41) {
        bg.beginPath();
        bg.moveTo(x, H);
        for (let y = H; y > H - 30 - ((x * 5) % 30); y -= 4) bg.lineTo(x + Math.sin(y * 0.2) * 3, y);
        bg.stroke();
      }
    },
  },
  garden: {
    sky: ['#8fd8ff', '#e6f8ff'],
    water: 'rgba(40, 140, 200, 0.5)',
    waterTop: '#e0fbff',
    hud: '#2d7a1e',
    hudHi: '#56b03a',
    enemy: ['#f2c41a', '#2a2208'],
    ambient: 'petals',
    tile: (ctx, ox, oy, top, h) => {
      ctx.fillStyle = '#8a5a32';
      ctx.fillRect(ox, oy, T, T);
      speckle(ctx, ox, oy, h, '#a8743f', 5);
      speckle(ctx, ox, oy, h + 3, '#6a4224', 3);
      if (top) {
        ctx.fillStyle = '#4cbb3c';
        ctx.fillRect(ox, oy, T, 4);
        ctx.fillStyle = '#7ee05a';
        ctx.fillRect(ox, oy, T, 1);
        ctx.fillStyle = '#2f8a26';
        for (let k = 1; k < T; k += 3) ctx.fillRect(ox + k, oy + 4, 1, 1 + (h + k) % 2);
      }
    },
    bg: (bg, W, H) => {
      skyGrad(bg, W, H, '#8fd8ff', '#e6f8ff');
      bg.fillStyle = '#fff3a0';
      bg.beginPath();
      bg.arc(60, 30, 12, 0, Math.PI * 2);
      bg.fill();
      for (const [c, k, hh] of [['#a6e08a', 0.013, 46], ['#7fcf6a', 0.021, 30]] as [string, number, number][]) {
        bg.fillStyle = c;
        bg.beginPath();
        bg.moveTo(0, H);
        for (let x = 0; x <= W; x += 4) bg.lineTo(x, H - hh - Math.sin(x * k) * 10);
        bg.lineTo(W, H);
        bg.fill();
      }
      for (let x = 30; x < W; x += 70) {
        const y = H - 34 - Math.sin(x * 0.021) * 10;
        bg.fillStyle = '#6a4a2a';
        bg.fillRect(x, y - 10, 3, 12);
        bg.fillStyle = x % 140 ? '#3f9e36' : '#ff9ac0';
        bg.beginPath();
        bg.arc(x + 1, y - 14, 8, 0, Math.PI * 2);
        bg.fill();
      }
    },
  },
  ice: {
    sky: ['#0b1640', '#2a3f7a'],
    water: 'rgba(120, 190, 240, 0.5)',
    waterTop: '#ffffff',
    hud: '#1a2f6a',
    hudHi: '#4a6ab0',
    enemy: ['#e8f6ff', '#5a8ac0'],
    ambient: 'snow',
    tile: (ctx, ox, oy, top, h) => {
      ctx.fillStyle = '#6f8fb8';
      ctx.fillRect(ox, oy, T, T);
      ctx.fillStyle = '#8aaad0';
      ctx.fillRect(ox + 1, oy + 1, 14, 6);
      ctx.fillStyle = '#56739a';
      ctx.fillRect(ox, oy + 8, T, 1);
      speckle(ctx, ox, oy, h, '#a8c4e4', 3);
      if (top) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox, oy, T, 3);
        ctx.fillRect(ox + (h % 10), oy + 3, 3, 1);
      }
    },
    bg: (bg, W, H) => {
      skyGrad(bg, W, H, '#0b1640', '#2a3f7a');
      bg.fillStyle = '#ffffff';
      for (let i = 0; i < W / 6; i++) bg.fillRect((i * 131) % W, (i * 71) % (H * 0.6), 1, 1);
      // shimol shafag'i
      for (let x = 0; x < W; x += 2) {
        const y = 26 + Math.sin(x * 0.02) * 10;
        const a = 0.12 + 0.1 * Math.sin(x * 0.05);
        bg.fillStyle = `rgba(90, 255, 170, ${a.toFixed(2)})`;
        bg.fillRect(x, y, 2, 18);
      }
      for (let x = -20; x < W; x += 80) {
        const hh = 50 + ((x * 13) % 30);
        bg.fillStyle = '#3a5590';
        bg.beginPath();
        bg.moveTo(x, H);
        bg.lineTo(x + 40, H - hh);
        bg.lineTo(x + 80, H);
        bg.fill();
        bg.fillStyle = '#e8f0ff';
        bg.beginPath();
        bg.moveTo(x + 30, H - hh + 12);
        bg.lineTo(x + 40, H - hh);
        bg.lineTo(x + 50, H - hh + 12);
        bg.fill();
      }
    },
  },
  volcano: {
    sky: ['#2a0a0a', '#7a1e0e'],
    water: 'rgba(60, 120, 160, 0.5)',
    waterTop: '#ffd0a0',
    hud: '#5a1208',
    hudHi: '#a8301a',
    enemy: ['#ff5a1a', '#ffd24a'],
    ambient: 'embers',
    tile: (ctx, ox, oy, top, h) => {
      ctx.fillStyle = '#3a2a2e';
      ctx.fillRect(ox, oy, T, T);
      ctx.fillStyle = '#4a3638';
      ctx.fillRect(ox + 2, oy + 2, 6, 5);
      ctx.fillRect(ox + 9, oy + 9, 5, 5);
      speckle(ctx, ox, oy, h, '#24181a', 4);
      if (h % 4 === 0) {
        ctx.fillStyle = '#ff6a1a';
        ctx.fillRect(ox + 3, oy + 9, 5, 1);
        ctx.fillRect(ox + 7, oy + 10, 1, 3);
      }
      if (top) {
        ctx.fillStyle = '#5a4446';
        ctx.fillRect(ox, oy, T, 1);
      }
    },
    bg: (bg, W, H) => {
      skyGrad(bg, W, H, '#2a0a0a', '#7a1e0e');
      for (let x = 0; x < W; x += 220) {
        bg.fillStyle = '#1a0808';
        bg.beginPath();
        bg.moveTo(x, H);
        bg.lineTo(x + 80, H - 80);
        bg.lineTo(x + 110, H - 80);
        bg.lineTo(x + 190, H);
        bg.fill();
        const g = bg.createRadialGradient(x + 95, H - 82, 2, x + 95, H - 82, 30);
        g.addColorStop(0, 'rgba(255, 160, 40, 0.8)');
        g.addColorStop(1, 'rgba(255, 60, 0, 0)');
        bg.fillStyle = g;
        bg.fillRect(x + 60, H - 115, 70, 60);
      }
    },
  },
};

/** Muz plitkasi (har qanday olamda bir xil — o'yinchi tanib olsin). */
function iceTile(ctx: Ctx, ox: number, oy: number) {
  ctx.fillStyle = '#7fe0ff';
  ctx.fillRect(ox, oy, T, T);
  ctx.fillStyle = '#c8f6ff';
  ctx.fillRect(ox, oy, T, 2);
  ctx.fillRect(ox + 3, oy + 4, 6, 1);
  ctx.fillRect(ox + 10, oy + 9, 3, 1);
  ctx.fillStyle = '#3ab0e0';
  ctx.fillRect(ox, oy + T - 1, T, 1);
}

/** Batut: asos, prujina va qizil yostiq. */
function springTile(ctx: Ctx, ox: number, oy: number) {
  ctx.fillStyle = '#4a4a55';
  ctx.fillRect(ox, oy + 12, T, 4);
  ctx.fillStyle = '#c0c4cc';
  for (let k = 0; k < 3; k++) ctx.fillRect(ox + 3, oy + 5 + k * 2.4, 10, 1);
  ctx.fillStyle = '#f23b2e';
  ctx.fillRect(ox + 1, oy + 1, 14, 4);
  ctx.fillStyle = '#ffd24a';
  ctx.fillRect(ox + 1, oy + 1, 14, 1);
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

    const th = THEMES[w.level.theme ?? 'city'];
    th.bg(bg, W, H);

    for (let ty = 0; ty < w.h; ty++) {
      for (let tx = 0; tx < w.w; tx++) {
        const t = w.tiles[ty * w.w + tx] as Tile;
        const ox = tx * T;
        const oy = ty * T;
        const top = !isSolid(w.tileAt(tx, ty - 1));
        const h = hash(tx, ty);
        if (t === Tile.Brick) th.tile(s, ox, oy, top, h);
        else if (t === Tile.Ice) iceTile(s, ox, oy);
        else if (t === Tile.Spring) springTile(s, ox, oy);
        else if (t === Tile.Lava) {
          s.fillStyle = '#8a1a08';
          s.fillRect(ox, oy + 4, T, T - 4);
        } else if (t >= Tile.SlopeUpRight && t <= Tile.CeilLeft) {
          s.save();
          triPath(s, ox, oy, t);
          s.clip();
          th.tile(s, ox, oy, false, h);
          s.restore();
          s.strokeStyle = 'rgba(0, 0, 0, 0.35)';
          s.lineWidth = 1;
          triPath(s, ox + 0.5, oy + 0.5, t);
          s.stroke();
        } else if (t === Tile.SpikeUp || t === Tile.SpikeDown) {
          spikes(s, ox, oy, t === Tile.SpikeUp);
          // suv tubidagi tikan — atrofi ham suv bilan qoplanadi
          if (w.tileAt(tx - 1, ty) === Tile.Water || w.tileAt(tx + 1, ty) === Tile.Water) {
            wa.fillStyle = th.water;
            wa.fillRect(ox, oy, T, T);
          }
        } else if (t === Tile.Water) {
          wa.fillStyle = th.water;
          wa.fillRect(ox, oy, T, T);
          if (w.tileAt(tx, ty - 1) !== Tile.Water) {
            wa.fillStyle = th.waterTop;
            for (let k = 0; k < T; k += 4) wa.fillRect(ox + k, oy, 2, 1);
          }
        }
      }
    }
  }
}

function isSolid(t: Tile): boolean {
  return t === Tile.Brick || t === Tile.Ice || t === Tile.Spring || (t >= Tile.SlopeUpRight && t <= Tile.CeilLeft);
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

function drawEnemy(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, col: [string, string]) {
  ctx.strokeStyle = col[1];
  ctx.lineWidth = 1;
  for (let k = 0; k < 8; k++) {
    const a = t * 2 + (k * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3);
    ctx.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7);
    ctx.stroke();
  }
  ctx.fillStyle = col[0];
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 2, y - 1, 1, 2);
  ctx.fillRect(x + 1, y - 1, 1, 2);
}

// ---------------------------------------------------------------- kamera + kadr

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private layers: Layers;
  private th: ThemeDef;
  private camX = 0;
  private camY = 0;
  private t = 0;
  private popT = 0;
  private popX = 0;
  private popY = 0;
  private shake = 0;
  private ambient: Particle[] = []; // ekran koordinatalarida (qor, pufakchalar, uchqunlar)
  private bursts: Particle[] = []; // dunyo koordinatalarida (halqa uchqunlari, chang)
  private lavaTiles: [number, number][] = [];
  private vignette: HTMLCanvasElement | null = null;

  constructor(
    cv: HTMLCanvasElement,
    private w: World,
  ) {
    cv.width = SW;
    cv.height = SH;
    this.ctx = cv.getContext('2d', { alpha: false })!;
    this.ctx.imageSmoothingEnabled = false;
    this.layers = new Layers(w);
    this.th = THEMES[w.level.theme ?? 'city'];
    for (let ty = 0; ty < w.h; ty++)
      for (let tx = 0; tx < w.w; tx++) if (w.tiles[ty * w.w + tx] === Tile.Lava) this.lavaTiles.push([tx, ty]);
    for (let i = 0; i < 26; i++) this.ambient.push(this.spawnAmbient(true));
    if (w.level.theme === 'cave') this.vignette = makeVignette();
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
    this.shake = 0.25;
  }

  /** Effekt: halqa uchqunlari, batut changi, bayroq va h.k. */
  burst(kind: 'ring' | 'spring' | 'check' | 'life' | 'land', x = this.w.ball.x, y = this.w.ball.y): void {
    const conf = {
      ring: { n: 12, colors: ['#ffd24a', '#fff3b0', '#f2b632'], speed: 70, life: 0.5 },
      spring: { n: 8, colors: ['#ffffff', '#ffd24a'], speed: 50, life: 0.4 },
      check: { n: 14, colors: ['#2fbf62', '#a8ffb0', '#ffffff'], speed: 60, life: 0.7 },
      life: { n: 14, colors: ['#ff4d6d', '#ffb0c0'], speed: 55, life: 0.7 },
      land: { n: 3, colors: ['rgba(255,255,255,0.7)'], speed: 25, life: 0.25 },
    }[kind];
    for (let i = 0; i < conf.n; i++) {
      const a = kind === 'land' || kind === 'spring' ? Math.PI + Math.random() * Math.PI : Math.random() * Math.PI * 2;
      const sp = conf.speed * (0.4 + Math.random() * 0.6);
      this.bursts.push({
        x,
        y: kind === 'land' || kind === 'spring' ? y + BALL_R : y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: conf.life,
        max: conf.life,
        color: conf.colors[i % conf.colors.length],
        size: kind === 'land' ? 1 : 2,
      });
    }
  }

  private spawnAmbient(anywhere: boolean): Particle {
    const kind = this.th.ambient;
    const r = Math.random;
    const p: Particle = { x: r() * SW, y: anywhere ? r() * PH : 0, vx: 0, vy: 0, life: 1, max: 1, color: '#fff', size: 1 };
    switch (kind) {
      case 'snow':
        p.vy = 12 + r() * 14;
        p.vx = -4 + r() * 8;
        p.size = r() < 0.3 ? 2 : 1;
        if (!anywhere) p.y = -2;
        break;
      case 'bubbles':
        p.vy = -(10 + r() * 14);
        p.color = 'rgba(200, 240, 255, 0.7)';
        p.size = r() < 0.4 ? 3 : 2;
        if (!anywhere) p.y = PH + 2;
        break;
      case 'embers':
        p.vy = -(8 + r() * 16);
        p.vx = -3 + r() * 6;
        p.color = r() < 0.5 ? '#ffb020' : '#ff5a1a';
        if (!anywhere) p.y = PH + 2;
        break;
      case 'petals':
        p.vy = 8 + r() * 8;
        p.vx = 6 + r() * 8;
        p.color = r() < 0.5 ? '#ffb0d0' : '#ffffff';
        p.size = 2;
        if (!anywhere) p.y = -2;
        break;
      case 'dust':
        p.vy = -2 + r() * 4;
        p.vx = -2 + r() * 4;
        p.color = 'rgba(255, 230, 180, 0.35)';
        break;
      case 'clouds':
        p.vx = -(3 + r() * 3);
        p.y = 4 + r() * 40;
        p.size = 10 + Math.floor(r() * 10);
        p.color = 'rgba(255, 255, 255, 0.75)';
        if (!anywhere) p.x = SW + 20;
        break;
    }
    return p;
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
    this.shake = Math.max(0, this.shake - dt);
    const sh = this.shake > 0 ? Math.round((Math.random() - 0.5) * 6 * (this.shake / 0.25)) : 0;
    const cx = Math.round(this.camX) + sh;
    const cy = Math.round(this.camY);

    // fon (parallaks: kameraning yarmi tezligida)
    ctx.drawImage(this.layers.bg, Math.max(0, Math.round(cx * 0.5)), Math.max(0, cy), SW, PH, 0, 0, SW, PH);
    this.drawAmbient(dt, true);
    ctx.drawImage(this.layers.solid, Math.max(0, cx), cy, SW, PH, 0, 0, SW, PH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, SW, PH);
    ctx.clip();
    ctx.translate(-cx, -cy);

    this.drawLava(cx);
    drawExit(ctx, w.exit.x, w.exit.y, w.exitOpen, this.t);
    for (const r of w.rings) drawRing(ctx, r.x, r.y, r.taken, 'back');
    for (const p of w.pickups) {
      if (p.kind === 'check') drawFlag(ctx, p.x, p.y, p.used, this.t);
      else if (!p.used) drawHeart(ctx, p.x, p.y, this.t);
    }
    for (const e of w.enemies) drawEnemy(ctx, e.x, e.y, this.t, this.th.enemy);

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
    // uchqunlar
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const p = this.bursts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.bursts.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.5);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    ctx.drawImage(this.layers.water, Math.max(0, cx), cy, SW, PH, 0, 0, SW, PH);
    this.drawAmbient(dt, false);
    this.drawOverlay();
    this.drawHud();
  }

  /** Lava sirti har kadrda "qaynaydi". */
  private drawLava(cx: number): void {
    const { ctx } = this;
    for (const [tx, ty] of this.lavaTiles) {
      const ox = tx * T;
      if (ox + T < cx || ox > cx + SW) continue;
      const oy = ty * T;
      for (let k = 0; k < T; k += 2) {
        const wv = Math.sin(this.t * 4 + (ox + k) * 0.4) * 1.5;
        ctx.fillStyle = '#ff5a10';
        ctx.fillRect(ox + k, oy + 4 + wv, 2, T - 4 - wv);
        ctx.fillStyle = '#ffd040';
        ctx.fillRect(ox + k, oy + 4 + wv, 2, 1);
      }
      if (((tx * 13 + Math.floor(this.t * 2)) % 9) === 0) {
        ctx.fillStyle = '#ffe080';
        ctx.fillRect(ox + 6, oy + 1 - ((this.t * 8) % 4), 2, 2);
      }
    }
  }

  /** Atrof zarralari: back=true — fon ustida (bulutlar), aks holda hamma narsaning ustida. */
  private drawAmbient(dt: number, back: boolean): void {
    const isBack = this.th.ambient === 'clouds';
    if (back !== isBack) return;
    const { ctx } = this;
    for (let i = 0; i < this.ambient.length; i++) {
      const p = this.ambient[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (this.th.ambient === 'petals' || this.th.ambient === 'snow') p.x += Math.sin(this.t * 2 + i) * 6 * dt;
      if (p.y > PH + 4 || p.y < -6 || p.x < -30 || p.x > SW + 30) {
        this.ambient[i] = this.spawnAmbient(false);
        continue;
      }
      ctx.fillStyle = p.color;
      if (this.th.ambient === 'clouds') {
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        ctx.fillRect(x, y, p.size * 2, 4);
        ctx.fillRect(x + 4, y - 3, p.size, 3);
      } else if (this.th.ambient === 'bubbles') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(Math.round(p.x) + 0.5, Math.round(p.y) + 0.5, p.size / 2 + 0.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (this.th.ambient === 'embers') {
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.t * 10 + i);
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
        ctx.globalAlpha = 1;
      } else ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
  }

  /** Olamga xos qoplama: suv osti ko'kligi, g'or qorong'iligi, vulqon yog'dusi. */
  private drawOverlay(): void {
    const { ctx, w } = this;
    const theme = w.level.theme;
    if (theme === 'sea') {
      ctx.fillStyle = 'rgba(20, 90, 170, 0.14)';
      ctx.fillRect(0, 0, SW, PH);
    } else if (theme === 'volcano') {
      ctx.fillStyle = `rgba(255, 80, 20, ${(0.06 + 0.04 * Math.sin(this.t * 3)).toFixed(3)})`;
      ctx.fillRect(0, 0, SW, PH);
    } else if (theme === 'cave' && this.vignette) {
      const bx = Math.round(w.ball.x - this.camX);
      const by = Math.round(w.ball.y - this.camY);
      ctx.drawImage(this.vignette, bx - SW, by - PH);
    }
  }

  private drawHud(): void {
    const { ctx, w } = this;
    const y = PH;
    ctx.fillStyle = this.th.hud;
    ctx.fillRect(0, y, SW, HUD_H);
    ctx.fillStyle = this.th.hudHi;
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
    // qolgan halqalar: belgi + son
    const left = w.ringsLeft;
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(60, y + 8, 2.5, 5, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (left > 0) drawDigits(ctx, String(left), 68, y + 3, 2, C.gold);
    else if (w.rings.length) {
      // darvoza ochiq — yashil strelka
      ctx.fillStyle = '#5cff9d';
      ctx.fillRect(68, y + 7, 8, 2);
      ctx.fillRect(74, y + 5, 2, 6);
      ctx.fillRect(76, y + 6, 1, 4);
    }
    drawDigits(ctx, String(Math.min(9999999, w.score)).padStart(7, '0'), SW - 7 * 8 - 3, y + 3, 2, '#ffffff');
  }
}

/** G'or: to'p atrofidagina yorug' — qolgani qorong'i (ikki barobar katta oldindan chizilgan doira). */
function makeVignette(): HTMLCanvasElement {
  const c = canvas(SW * 2, PH * 2);
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(SW, PH, 30, SW, PH, 120);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
  g.fillStyle = grad;
  g.fillRect(0, 0, SW * 2, PH * 2);
  return c;
}
