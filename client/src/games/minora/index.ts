/* Minora — siljuvchi bloklardan osmono'par minora. Canvas 2D, kutubxonasiz. */
import './minora.css';
import { BH, PALETTES, Tower, W, type Block, type DropResult } from './logic';
import { GOLD, PAL, cloudCanvas, drawBird, drawMoon, drawPlane, drawPlanet, drawRocket, skyColors, skylineCanvas, tileCanvas } from './art';
import { progress, recordGame } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { mulberry32, tashkentToday } from '../../shared/rng';
import { deepLink } from '../../shared/env';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'minora';
const MAX_TIME_MS = 2 * 3600 * 1000;
/** Kran blokni minora tepasidan shuncha balandlikda ushlab turadi. */
const HOVER = 3 * BH;
const DROP_G = 2600; // tushish tezlanishi (dunyo birligi / s²)

type Mode = 'endless' | 'daily';

/** Balandlik bosqichlari: shu qavatga yetganda banner chiqadi. */
const ZONES: [number, string][] = [
  [15, '☁️ Bulutlar ustida!'],
  [25, '🎉 25 qavat!'],
  [45, '✈️ Samolyotlar balandligi!'],
  [50, '🎉 50 qavat — osmono‘par!'],
  [75, '🌌 Koinot chegarasi!'],
  [100, '🪐 100 qavat — ochiq koinot!'],
];

interface Falling {
  b: Block;
  y: number;
  vy: number;
  vx: number;
  rot: number;
  vr: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t0: number;
  life: number;
  color: string;
  size: number;
}

interface Popup {
  text: string;
  x: number;
  y: number;
  t0: number;
  big: boolean;
  color: string;
}

interface Cloud {
  x: number;
  a: number;
  w: number;
  v: number;
  front: boolean;
}

class MinoraApp implements GameHandle {
  private canvas: HTMLCanvasElement | null = null;
  private c: CanvasRenderingContext2D | null = null;
  private game: Tower | null = null;
  private mode: Mode = 'endless';
  private raf = 0;
  private last = 0;
  private paused = false;
  private alive = true;
  private boardTab: Mode = 'daily';

  // ekran
  private cw = 360;
  private ch = 640;
  private dpr = 1;
  private scale = 1; // px / dunyo birligi
  private zoom = 1;
  private cam = 0; // ekran pastidagi balandlik (dunyo birligi)

  // grafika keshi
  private tiles = new Map<string, HTMLCanvasElement>();
  private skyNear: HTMLCanvasElement | null = null;
  private skyFar: HTMLCanvasElement | null = null;
  private cloudSpr: HTMLCanvasElement | null = null;
  private stars: [number, number, number][] = [];
  private clouds: Cloud[] = [];

  // effektlar
  private falling: Falling[] = [];
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private flash: { b: Block; floor: number; t0: number } | null = null;
  private banner: { text: string; t0: number } | null = null;
  private shake = 0;
  private overAt = 0;
  private shown = false;
  /** Krandan qo'yib yuborilgan, hali qo'nmagan blok. */
  private dropping: { b: Block; y: number; vy: number; res: DropResult } | null = null;
  /** Yangi blok kran bilan pastga tushirilayotgan payt (silliq paydo bo'lish). */
  private lowerAt = 0;
  private hookUp: { x: number; t0: number } | null = null;

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud().then((changed) => {
      if (changed && this.alive && !this.game && this.ui.querySelector('.mn-logo')) this.showMenu();
    });
    if (this.ctx.param === 'daily') this.start('daily');
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    if (this.game && !this.game.over && !this.paused) this.showPause();
  }

  destroy(): void {
    this.alive = false;
    this.stop();
    telegram.backButton(null);
    this.ui.innerHTML = '';
  }

  // ===================================================================== menyular

  private showMenu = (): void => {
    this.stop();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const today = tashkentToday();
    const dailyBest = p.daily[today] ?? 0;
    const tower = Array.from({ length: 7 }, (_, i) => {
      const [base, , light, ink] = PAL[(6 - i) % PALETTES];
      const w = 84 - i * 6 + (i % 2 ? 4 : 0);
      return `<i style="width:${w}px;background:linear-gradient(${light},${base} 25%,${base} 80%);--ink:${ink};margin-left:${(i % 3) * 4 - 4}px"></i>`;
    }).join('');
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="mn-logo">
         <div class="mn-tower">${tower}</div>
         <h1>MINORA</h1>
         <p class="sub">🏆 Rekord: ${fmtNum(p.best)} · 🏗 ${p.floors} qavat</p>
       </div>
       <div class="menu">
         <button class="btn primary" data-act="play">▶ O‘ynash</button>
         <button class="btn gold" data-act="daily">📅 Kunlik challenge${dailyBest ? ` · ${fmtNum(dailyBest)}` : ''}</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint">Kran blokni u yoqdan-bu yoqqa olib yuradi. Ekranga bos — blok pastga tushadi. Pastdagidan chiqib qolgan qismi kesilib ketadi. Aniq tushirsang — <b>Mukammal!</b>, ketma-ket mukammallar blokni kengaytiradi. Shahardan bulutlarga, undan koinotgacha qur!</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('mn-bg');
    bind(this.ui, {
      exit: this.ctx.exit,
      play: () => this.start('endless'),
      daily: () => this.start('daily'),
      board: () => void this.showBoard(),
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        this.showMenu();
      },
    });
  };

  private async showBoard(): Promise<void> {
    telegram.backButton(this.showMenu);
    const today = tashkentToday();
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs">
         <button class="${this.boardTab === 'daily' ? 'on' : ''}" data-act="tdaily">📅 Bugun</button>
         <button class="${this.boardTab === 'endless' ? 'on' : ''}" data-act="tall">🏆 Rekordlar</button>
       </div>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('mn-bg');
    bind(this.ui, {
      back: this.showMenu,
      tdaily: () => ((this.boardTab = 'daily'), void this.showBoard()),
      tall: () => ((this.boardTab = 'endless'), void this.showBoard()),
    });
    const box = this.ui.querySelector('.board')!;
    if (!inTelegram) {
      box.innerHTML = `<p class="muted">Reyting faqat Telegram ichida ochilganda ishlaydi.</p>`;
      return;
    }
    const data: Board | null = await api.leaderboard(GAME_ID, this.boardTab === 'daily' ? { daily: today } : { level: 1 });
    if (!this.alive || !box.isConnected) return;
    if (!data) {
      box.innerHTML = `<p class="muted">Server bilan aloqa yo‘q. Keyinroq urinib ko‘r.</p>`;
      return;
    }
    if (!data.top.length) {
      box.innerHTML = `<p class="muted">Hali hech kim o‘ynamagan — birinchi bo‘l! 🏁</p>`;
      return;
    }
    const row = (r: { rank: number; name: string; score: number; timeMs: number }, me = false) =>
      `<div class="row ${me ? 'me' : ''}"><span class="rk">${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span>
       <span class="nm">${esc(r.name)}</span><span class="sc">${fmtNum(r.score)}</span>
       <span class="tm">${fmtTime(r.timeMs / 1000)}</span></div>`;
    box.innerHTML =
      data.top.map((r) => row(r, !!r.me)).join('') +
      (data.me && !data.top.some((r) => r.me) ? `<div class="sep">…</div>${row(data.me, true)}` : '');
  }

  // ===================================================================== o'yin

  private start(mode: Mode): void {
    unlockAudio();
    this.stop();
    this.mode = mode;
    this.game = Tower.forMode(mode === 'daily' ? 'daily:' + tashkentToday() : 'endless');
    this.paused = false;
    this.zoom = 1;
    this.overAt = 0;
    this.shown = false;
    this.dropping = null;
    this.hookUp = null;
    this.lowerAt = performance.now();

    render(
      this.ui,
      `<div class="hud">
         <div class="hud-l"><button class="icon small" data-act="pause">❚❚</button><span class="lvl">${mode === 'daily' ? 'Kunlik challenge' : 'Minora'}</span></div>
         <div class="hud-c"><span id="m-score">0</span></div>
         <div class="hud-r mn-floors">🏗 <b id="m-floors">0</b></div>
       </div>
       <div class="mn-tap">Bos — kran blokni tushiradi</div>`,
      'screen game',
    );
    bind(this.ui, { pause: this.showPause });
    telegram.backButton(this.showPause);

    const cv = document.createElement('canvas');
    this.canvas = cv;
    this.c = cv.getContext('2d')!;
    this.ctx.stage.appendChild(cv);
    this.layout();
    this.cam = this.camTarget();
    cv.addEventListener('pointerdown', this.onDown);
    window.addEventListener('resize', this.onResize);
    this.updateHud();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) (window as unknown as { __minora: unknown }).__minora = { app: this, game: this.game };
  }

  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onDown);
      window.removeEventListener('resize', this.onResize);
      this.canvas.remove();
      this.canvas = null;
    }
    this.ctx.stage.innerHTML = '';
    this.game = null;
    this.falling = [];
    this.particles = [];
    this.popups = [];
    this.flash = null;
    this.banner = null;
    this.tiles.clear();
    telegram.closingConfirmation(false);
  }

  private layout(): void {
    const cv = this.canvas!;
    const host = this.ctx.stage;
    this.cw = host.clientWidth;
    this.ch = host.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(this.cw * this.dpr);
    cv.height = Math.round(this.ch * this.dpr);
    cv.style.width = this.cw + 'px';
    cv.style.height = this.ch + 'px';
    // kenglikka moslash; juda keng ekranda (planshet) balandlik bo'yicha cheklash
    this.scale = Math.min(this.cw / W, this.ch / 560);
    const s = this.scale * this.dpr;
    this.skyNear = skylineCanvas(W * s, 110 * s, true);
    this.skyFar = skylineCanvas(W * s, 130 * s, false);
    this.cloudSpr = cloudCanvas(120 * s);
    this.tiles.clear();
    const r = mulberry32(7);
    this.stars = Array.from({ length: 90 }, () => [r(), r(), 0.5 + r() * 1.5]);
    this.clouds = Array.from({ length: 34 }, (_, i) => ({
      x: r() * (W + 160) - 80,
      a: 260 + i * 42 + r() * 30,
      w: 0.6 + r() * 0.9,
      v: (r() < 0.5 ? -1 : 1) * (4 + r() * 10),
      front: i % 5 === 2,
    }));
  }

  private onResize = (): void => {
    requestAnimationFrame(() => this.canvas && this.layout());
  };

  private tile(b: Block): HTMLCanvasElement {
    const px = BH * this.scale * this.zoom * this.dpr;
    const k = `${b.gold ? 'g' : b.pal}:${Math.round(px)}`;
    let t = this.tiles.get(k);
    if (!t) {
      t = tileCanvas(b.pal, b.gold, px);
      this.tiles.set(k, t);
    }
    return t;
  }

  // ------------------------------------------------------------------ koordinatalar

  private get S(): number {
    return this.scale * this.zoom;
  }

  private sx(x: number): number {
    return this.cw / 2 + (x - W / 2) * this.S;
  }

  private sy(y: number): number {
    return this.ch - (y - this.cam) * this.S;
  }

  private camTarget(): number {
    const g = this.game!;
    const top = (g.blocks.length) * BH;
    const viewH = this.ch / this.S;
    if (g.over) return -viewH * 0.14;
    return Math.max(-viewH * 0.2, top - viewH * 0.6);
  }

  // ------------------------------------------------------------------ boshqaruv

  private onDown = (e: PointerEvent): void => {
    e.preventDefault();
    const g = this.game;
    if (!g || this.paused || g.over || this.dropping) return;
    unlockAudio();
    const cur: Block = { x: g.cur.x, w: g.cur.w, pal: g.cur.pal, gold: g.cur.gold };
    const res = g.drop();
    // natija hisoblandi, lekin ko'rinishda blok krandan tushib, qo'nganda "sodir bo'ladi"
    this.dropping = { b: cur, y: res.floor * BH + HOVER, vy: -40, res };
    this.hookUp = { x: cur.x + cur.w / 2, t0: performance.now() };
    sfx.swap();
    telegram.haptic('light');
    this.ui.querySelector('.mn-tap')?.remove();
  };

  private onDrop(res: DropResult, cur: Block, now: number): void {
    const g = this.game!;
    const y = res.floor * BH;
    telegram.closingConfirmation(true);
    if (res.kind === 'miss') {
      this.falling.push({ b: cur, y, vy: 0, vx: 0, rot: 0, vr: (cur.x + cur.w / 2 < W / 2 ? -1 : 1) * 1.5 });
      this.overAt = now;
      this.shake = 0.4;
      sfx.lose();
      telegram.haptic('error');
      telegram.closingConfirmation(false);
      this.updateHud();
      return;
    }
    const placed = g.top;
    if (res.piece) {
      const left = res.piece.x < placed.x;
      this.falling.push({ b: res.piece, y, vy: 40, vx: left ? -50 : 50, rot: 0, vr: left ? -2.2 : 2.2 });
      this.dust(left ? placed.x : placed.x + placed.w, y + BH / 2, now, '#fff8e0', 8);
    }
    if (res.kind === 'perfect') {
      this.flash = { b: placed, floor: res.floor, t0: now };
      this.dust(placed.x + placed.w / 2, y + BH / 2, now, placed.gold ? GOLD[2] : '#ffffff', 14 + Math.min(res.streak, 6) * 3, placed.w / 2);
      const word = res.streak >= 2 ? `Mukammal ×${res.streak}!` : 'Mukammal!';
      this.popups.push({ text: word, x: W / 2, y: y + BH * 3.2, t0: now, big: true, color: '#ffe066' });
      if (placed.gold) {
        this.popups.push({ text: '+50 Oltin qavat!', x: W / 2, y: y + BH * 1.8, t0: now + 120, big: false, color: GOLD[0] });
        sfx.multiply();
      } else sfx.match(res.streak);
      if (res.widened) {
        this.popups.push({ text: '↔ Kengaydi!', x: W / 2, y: y - BH * 0.2, t0: now + 200, big: false, color: '#8af0f2' });
        sfx.powerup();
      }
      telegram.haptic('medium');
    } else {
      sfx.place();
      telegram.haptic('light');
    }
    this.popups.push({ text: `+${res.gained}`, x: placed.x + placed.w / 2, y: y + BH * 1.2, t0: now, big: false, color: '#fff' });
    for (const [f, text] of ZONES) {
      if (res.floor === f) {
        this.banner = { text, t0: now };
        this.confetti(now);
        sfx.win();
        telegram.haptic('success');
      }
    }
    if (res.floor > 100 && res.floor % 50 === 0) {
      this.banner = { text: `🚀 ${res.floor} qavat — afsonaviy!`, t0: now };
      this.confetti(now);
      sfx.win();
    }
    this.updateHud();
  }

  private dust(x: number, y: number, now: number, color: string, n: number, spread = 4): void {
    for (let k = 0; k < n && this.particles.length < 300; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 90;
      this.particles.push({ x: x + (Math.random() - 0.5) * spread * 2, y, vx: Math.cos(a) * sp, vy: Math.abs(Math.sin(a)) * sp + 20, t0: now, life: 500 + Math.random() * 400, color, size: 1.5 + Math.random() * 2.5 });
    }
  }

  private confetti(now: number): void {
    const cols = ['#ff5a5a', '#ffd23f', '#3ad4ff', '#7cff7a', '#ff7ae8', '#ffffff'];
    const top = this.cam + this.ch / this.S;
    for (let k = 0; k < 70 && this.particles.length < 360; k++) {
      this.particles.push({ x: Math.random() * W, y: top + Math.random() * 30, vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 80, t0: now, life: 1800 + Math.random() * 800, color: cols[k % cols.length], size: 2 + Math.random() * 2.5 });
    }
  }

  // ------------------------------------------------------------------ sikl

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const g = this.game;
    if (!g || !this.c) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      if (this.dropping) {
        const d = this.dropping;
        d.vy -= DROP_G * dt;
        d.y += d.vy * dt;
        const land = d.res.floor * BH;
        if (d.y <= land) {
          this.dropping = null;
          this.onDrop(d.res, d.b, now);
          if (d.res.kind !== 'miss') {
            this.shake = Math.max(this.shake, 0.08);
            this.lowerAt = now;
          }
        }
      } else g.step(dt * 1000);
      // kamera va yakuniy uzoqlashish
      if (g.over && this.overAt) {
        const k = Math.min(1, (now - this.overAt) / 1300);
        const fit = Math.min(1, (this.ch * 0.72) / ((g.blocks.length * BH + 40) * this.scale));
        this.zoom = 1 + (fit - 1) * (1 - Math.pow(1 - k, 3));
        if (now - this.overAt > 1500 && !this.shown) this.gameOver();
      }
      this.cam += (this.camTarget() - this.cam) * Math.min(1, dt * (g.over ? 4 : 6));
      for (const f of this.falling) {
        f.vy -= 900 * dt;
        f.y += f.vy * dt;
        f.b = { ...f.b, x: f.b.x + f.vx * dt };
        f.rot += f.vr * dt;
      }
      this.falling = this.falling.filter((f) => this.sy(f.y) < this.ch + 200);
      for (const cl of this.clouds) {
        cl.x += cl.v * dt;
        if (cl.x > W + 100) cl.x = -100;
        if (cl.x < -100) cl.x = W + 100;
      }
    }
    this.draw(now, dt);
  };

  private draw(now: number, dt: number): void {
    const c = this.c!;
    const g = this.game!;
    const d = this.dpr;
    const t = now / 1000;
    const S = this.S;
    c.setTransform(d, 0, 0, d, 0, 0);
    let shx = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      shx = (Math.random() - 0.5) * 10 * this.shake;
    }

    // --- osmon
    const camFloor = Math.max(0, (this.cam + (this.ch / S) * 0.5) / BH);
    const [top, bottom] = skyColors(camFloor);
    const sky = c.createLinearGradient(0, 0, 0, this.ch);
    sky.addColorStop(0, top);
    sky.addColorStop(1, bottom);
    c.fillStyle = sky;
    c.fillRect(0, 0, this.cw, this.ch);

    // yulduzlar
    const starA = Math.max(0, Math.min(1, (camFloor - 55) / 35));
    if (starA > 0) {
      const off = (this.cam * 0.04 * S) % this.ch;
      for (const [x, y, r] of this.stars) {
        c.globalAlpha = starA * (0.55 + 0.45 * Math.sin(t * 2 + x * 40));
        c.fillStyle = '#ffffff';
        c.fillRect(x * this.cw, (y * this.ch + off) % this.ch, r, r);
      }
      c.globalAlpha = 1;
    }
    // quyosh (shahar ustida)
    const sunY = this.ch - (520 - this.cam * 0.3) * S;
    if (sunY > -80 * S) {
      const sg = c.createRadialGradient(this.sx(290), sunY, 4, this.sx(290), sunY, 70 * S);
      sg.addColorStop(0, 'rgba(255,250,220,0.95)');
      sg.addColorStop(0.25, 'rgba(255,230,150,0.55)');
      sg.addColorStop(1, 'rgba(255,220,150,0)');
      c.fillStyle = sg;
      c.fillRect(0, sunY - 80 * S, this.cw, 160 * S);
    }
    // oy, sayyora, raketa (sekin parallaks)
    const par = (a: number, p: number) => this.ch - (a - this.cam * p) * S;
    const moonY = par(1020, 0.4);
    if (moonY > -60 && moonY < this.ch + 60) drawMoon(c, this.sx(80), moonY, 26 * S);
    const plY = par(1290, 0.4);
    if (plY > -80 && plY < this.ch + 80) drawPlanet(c, this.sx(270), plY, 30 * S);
    const rkY = par(2050, 0.6);
    if (rkY > -60 && rkY < this.ch + 60) drawRocket(c, this.sx(((t * 25) % 460) - 50), rkY - ((t * 25) % 460) * 0.5 * S, 12 * S, t);

    // uzoq shahar
    const farY = par(0, 0.55);
    if (farY - 130 * S < this.ch) c.drawImage(this.skyFar!, this.sx(0), farY - (this.skyFar!.height / d) * this.zoom, W * S, (this.skyFar!.height / d) * this.zoom);

    // qushlar va samolyot
    for (let i = 0; i < 6; i++) {
      const by = par(760 + i * 35 + Math.sin(t + i) * 6, 0.8);
      if (by < -20 || by > this.ch + 20) continue;
      const bx = ((t * (18 + i * 3) + i * 70) % (W + 60)) - 30;
      drawBird(c, this.sx(bx), by, 6 * S, t + i);
    }
    const pY = par(1180, 0.8);
    if (pY > -30 && pY < this.ch + 30) drawPlane(c, this.sx(((t * 40) % (W + 220)) - 60), pY, 22 * S, 1);

    // orqa bulutlar
    this.drawClouds(c, false);

    // --- yer va yaqin shahar
    const groundY = this.sy(0);
    if (groundY - 110 * S < this.ch) {
      c.drawImage(this.skyNear!, this.sx(0), groundY - this.skyNear!.height / d * this.zoom, W * S, (this.skyNear!.height / d) * this.zoom);
      const gg = c.createLinearGradient(0, groundY, 0, groundY + 60 * S);
      gg.addColorStop(0, '#c99a5c');
      gg.addColorStop(1, '#8a6235');
      c.fillStyle = gg;
      c.fillRect(0, groundY, this.cw, this.ch - groundY + 10);
      // maydon toshlari
      c.strokeStyle = 'rgba(255,240,200,0.25)';
      c.lineWidth = 1;
      for (let k = 0; k < 4; k++) {
        const yy = groundY + (6 + k * k * 7) * S;
        c.beginPath();
        c.moveTo(0, yy);
        c.lineTo(this.cw, yy);
        c.stroke();
      }
      // poydevor
      const b0 = g.blocks[0];
      c.fillStyle = '#6b4a2a';
      c.fillRect(this.sx(b0.x - 12) + shx, groundY - 4 * S, (b0.w + 24) * S, 10 * S);
    }

    // --- minora
    const n = g.blocks.length;
    const yTop = this.cam + this.ch / S;
    // tushayotgan blok hali qo'nmagan — minorada ko'rsatmaymiz
    const shown = this.dropping && this.dropping.res.kind !== 'miss' ? n - 1 : n;
    for (let i = 0; i < shown; i++) {
      const y = i * BH;
      if (y > yTop || (i + 1) * BH < this.cam - 10) continue;
      this.drawBlock(c, g.blocks[i], y, shx);
    }
    // mukammal: oq chaqnash
    if (this.flash) {
      const k = (now - this.flash.t0) / 450;
      if (k >= 1) this.flash = null;
      else {
        const b = this.flash.b;
        const y = this.flash.floor * BH;
        const grow = 2 + k * 14;
        c.strokeStyle = `rgba(255,255,255,${1 - k})`;
        c.lineWidth = 3 * (1 - k) + 1;
        c.strokeRect(this.sx(b.x - grow), this.sy(y + BH + grow), (b.w + grow * 2) * S, (BH + grow * 2) * S);
        c.fillStyle = `rgba(255,255,255,${0.5 * (1 - k)})`;
        c.fillRect(this.sx(b.x), this.sy(y + BH), b.w * S, BH * S);
      }
    }

    // kran: tepada strela, aravacha, tros, ilmoq va osilgan blok
    const jibY = 16;
    this.drawJib(c, jibY, t);
    if (this.dropping) {
      const d = this.dropping;
      this.drawBlock(c, d.b, d.y, 0, d.b.gold ? 0.6 : 0);
    }
    if (this.hookUp && !this.dropping && now - this.hookUp.t0 > 400) this.hookUp = null;
    if (!g.over && !this.dropping) {
      const cur = g.cur;
      const k = Math.min(1, (now - this.lowerAt) / 260);
      const lift = (1 - k) * (1 - k) * 140;
      const y = n * BH + HOVER + lift;
      const cx = this.sx(cur.x + cur.w / 2);
      // tushish yo'lagi: blok chetlaridan minora tepasigacha
      const top = this.sy(n * BH);
      c.strokeStyle = 'rgba(255,255,255,0.22)';
      c.setLineDash([3, 5]);
      c.lineWidth = 1;
      c.beginPath();
      for (const ex of [cur.x, cur.x + cur.w]) {
        c.moveTo(this.sx(ex), this.sy(y));
        c.lineTo(this.sx(ex), top);
      }
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(this.sx(cur.x), top - 2 * S, cur.w * S, 3 * S);
      this.drawHook(c, cx, jibY, this.sy(y + BH), true);
      this.drawBlock(c, cur, y, 0, cur.gold ? 0.5 + 0.5 * Math.sin(t * 8) : 0);
    } else if (this.hookUp) {
      // bo'shagan ilmoq yuqoriga qaytadi
      const k = Math.min(1, (now - this.hookUp.t0) / 400);
      const hy = this.sy(n * BH + HOVER + BH) - k * k * (this.sy(n * BH + HOVER + BH) - jibY - 30);
      this.drawHook(c, this.sx(this.hookUp.x), jibY, hy, false);
    }

    // tushayotgan bo'laklar
    for (const f of this.falling) {
      const cx = this.sx(f.b.x + f.b.w / 2);
      const cy = this.sy(f.y + BH / 2);
      c.save();
      c.translate(cx, cy);
      c.rotate(f.rot);
      c.translate(-cx, -cy);
      this.drawBlock(c, f.b, f.y, 0);
      c.restore();
    }

    // old bulutlar
    this.drawClouds(c, true);

    // zarrachalar
    for (const p of this.particles) {
      const k = (now - p.t0) / p.life;
      if (k < 0 || k >= 1) continue;
      const tt = (now - p.t0) / 1000;
      const x = p.x + p.vx * tt;
      const y = p.y + p.vy * tt - 160 * tt * tt;
      c.globalAlpha = 1 - k;
      c.fillStyle = p.color;
      c.fillRect(this.sx(x), this.sy(y), p.size * S, p.size * S);
    }
    c.globalAlpha = 1;
    this.particles = this.particles.filter((p) => now - p.t0 < p.life);

    // yozuvlar
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const p of this.popups) {
      const k = (now - p.t0) / 1000;
      if (k < 0 || k >= 1) continue;
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.4 : 1;
      c.globalAlpha = 1 - k * k;
      c.font = `900 ${Math.round((p.big ? 28 : 16) * pop * Math.min(1.2, this.scale))}px system-ui, sans-serif`;
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(20,20,50,0.85)';
      const y = this.sy(p.y) - k * 36;
      c.strokeText(p.text, this.sx(p.x), y);
      c.fillStyle = p.color;
      c.fillText(p.text, this.sx(p.x), y);
    }
    c.globalAlpha = 1;
    this.popups = this.popups.filter((p) => now - p.t0 < 1000);

    if (this.banner) {
      const k = (now - this.banner.t0) / 2400;
      if (k >= 1) this.banner = null;
      else {
        const a = k < 0.12 ? k / 0.12 : k > 0.8 ? (1 - k) / 0.2 : 1;
        const by = this.ch * 0.24;
        c.globalAlpha = a;
        c.fillStyle = 'rgba(15,12,40,0.78)';
        const bw = Math.min(this.cw - 30, 340);
        c.beginPath();
        if (c.roundRect) c.roundRect((this.cw - bw) / 2, by - 30, bw, 60, 16);
        else c.rect((this.cw - bw) / 2, by - 30, bw, 60);
        c.fill();
        c.strokeStyle = '#ffd23f';
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = '#fff3c0';
        c.font = '900 20px system-ui, sans-serif';
        c.fillText(this.banner.text, this.cw / 2, by, bw - 24);
        c.globalAlpha = 1;
      }
    }
  }

  /** Kran strelasi (ekran tepasida, panjarali sariq to'sin). */
  private drawJib(c: CanvasRenderingContext2D, y: number, t: number): void {
    const h = 12;
    c.fillStyle = '#f5b301';
    c.fillRect(0, y - h / 2, this.cw, 2.5);
    c.fillRect(0, y + h / 2 - 2.5, this.cw, 2.5);
    c.strokeStyle = '#f5b301';
    c.lineWidth = 1.6;
    c.beginPath();
    for (let x = -h; x < this.cw + h; x += h) {
      c.moveTo(x, y + h / 2);
      c.lineTo(x + h / 2, y - h / 2);
      c.lineTo(x + h, y + h / 2);
    }
    c.stroke();
    // ogohlantirish chiroqchalari
    c.fillStyle = Math.sin(t * 4) > 0 ? '#ff3b30' : '#7a1a14';
    c.beginPath();
    c.arc(6, y - h / 2 - 2, 2.5, 0, Math.PI * 2);
    c.arc(this.cw - 6, y - h / 2 - 2, 2.5, 0, Math.PI * 2);
    c.fill();
  }

  /** Aravacha + tros + ilmoq; loaded — blokka ikki arqon bilan ulangan. */
  private drawHook(c: CanvasRenderingContext2D, x: number, jibY: number, hookY: number, loaded: boolean): void {
    const S = this.S;
    // aravacha
    c.fillStyle = '#2b2f3a';
    c.fillRect(x - 9, jibY - 4, 18, 9);
    c.fillStyle = '#9aa3b5';
    c.beginPath();
    c.arc(x - 5, jibY - 5, 2, 0, Math.PI * 2);
    c.arc(x + 5, jibY - 5, 2, 0, Math.PI * 2);
    c.fill();
    // tros
    const ringY = hookY - 16 * S;
    c.strokeStyle = 'rgba(30,30,40,0.85)';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(x - 2, jibY + 5);
    c.lineTo(x - 2, ringY);
    c.moveTo(x + 2, jibY + 5);
    c.lineTo(x + 2, ringY);
    c.stroke();
    // ilmoq bloki
    c.fillStyle = '#ffb02e';
    c.fillRect(x - 5 * S, ringY - 3 * S, 10 * S, 7 * S);
    c.strokeStyle = '#3a3f4b';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, ringY + 8 * S, 3.5 * S, -Math.PI * 0.1, Math.PI * 1.25);
    c.stroke();
    if (loaded && this.game) {
      const cur = this.game.cur;
      c.strokeStyle = 'rgba(30,30,40,0.7)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x, ringY + 6 * S);
      c.lineTo(this.sx(cur.x + Math.min(10, cur.w * 0.15)), hookY);
      c.moveTo(x, ringY + 6 * S);
      c.lineTo(this.sx(cur.x + cur.w - Math.min(10, cur.w * 0.15)), hookY);
      c.stroke();
    }
  }

  private drawClouds(c: CanvasRenderingContext2D, front: boolean): void {
    const spr = this.cloudSpr!;
    const S = this.S;
    for (const cl of this.clouds) {
      if (cl.front !== front) continue;
      const p = front ? 1.25 : 0.75;
      const y = this.ch - (cl.a * (front ? 1.6 : 1) - this.cam * p) * S;
      const w = 120 * cl.w * S * (front ? 1.4 : 1);
      const h = w * 0.5;
      if (y < -h || y - h > this.ch) continue;
      c.globalAlpha = front ? 0.82 : 0.95;
      c.drawImage(spr, this.sx(cl.x) - w / 2, y - h, w, h);
    }
    c.globalAlpha = 1;
  }

  private drawBlock(c: CanvasRenderingContext2D, b: Block, y: number, shx: number, glow = 0): void {
    const S = this.S;
    const x0 = this.sx(b.x) + shx;
    const y0 = this.sy(y + BH);
    const w = b.w * S;
    const h = BH * S;
    if (w < 0.5) return;
    const tile = this.tile(b);
    const tw = (tile.width / this.dpr) * (h / (tile.height / this.dpr));
    c.save();
    c.beginPath();
    c.rect(x0, y0, w, h);
    c.clip();
    // naqsh dunyo koordinatasiga bog'langan: kesilgan bo'lak ham "o'sha" plitkani davom ettiradi
    const origin = this.sx(0) + shx;
    let tx = origin + Math.floor((x0 - origin) / tw) * tw;
    for (; tx < x0 + w; tx += tw) c.drawImage(tile, tx, y0, tw, h);
    if (glow > 0) {
      c.fillStyle = `rgba(255,255,200,${glow * 0.35})`;
      c.fillRect(x0, y0, w, h);
    }
    c.restore();
    c.strokeStyle = 'rgba(0,0,0,0.25)';
    c.lineWidth = 1;
    c.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
  }

  // ------------------------------------------------------------------ HUD, pauza, natija

  private updateHud(): void {
    const g = this.game;
    if (!g) return;
    const sc = this.ui.querySelector<HTMLElement>('#m-score');
    if (sc) sc.textContent = fmtNum(g.score);
    const fl = this.ui.querySelector<HTMLElement>('#m-floors');
    if (fl) fl.textContent = String(g.floors);
  }

  private showPause = (): void => {
    if (!this.game || this.game.over) return;
    this.paused = true;
    overlay(
      this.ui,
      `<h2>Pauza</h2>
       <div class="menu">
         <button class="btn primary" data-act="resume">▶ Davom etish</button>
         <button class="btn" data-act="restart">↻ Qaytadan</button>
         <button class="btn ghost" data-act="menu">☰ Menyu</button>
       </div>`,
    );
    telegram.backButton(this.resume);
    bind(this.ui, {
      resume: this.resume,
      restart: () => this.start(this.mode),
      menu: this.showMenu,
    });
  };

  private resume = (): void => {
    closeOverlay(this.ui);
    this.paused = false;
    this.last = performance.now();
    unlockAudio();
    telegram.backButton(this.showPause);
  };

  private gameOver(): void {
    this.shown = true;
    const g = this.game!;
    const mode = this.mode;
    const today = tashkentToday();
    const prev = mode === 'daily' ? (progress.data.daily[today] ?? 0) : progress.data.best;
    recordGame(mode === 'daily' ? today : null, g.score, g.floors);
    const record = g.score > prev && g.score > 0;
    if (record) sfx.win();
    overlay(
      this.ui,
      `<h2>${record ? 'Yangi rekord! 🎉' : 'Minora qulab tushdi'}</h2>
       <div class="mn-height"><b>${g.floors}</b> qavat · ${Math.round(g.floors * 3.5)} metr</div>
       <div class="stats">
         <div><b>${fmtNum(g.score)}</b><span>ochko</span></div>
         <div><b>${g.perfects}</b><span>mukammal</span></div>
         <div><b id="rank">…</b><span>o‘rin</span></div>
       </div>
       <div class="menu">
         <button class="btn primary" data-act="again">↻ Yana qurish</button>
         <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
         <button class="btn ghost" data-act="menu">☰ Menyu</button>
       </div>`,
    );
    telegram.backButton(this.showMenu);
    bind(this.ui, {
      again: () => {
        closeOverlay(this.ui);
        this.start(mode);
      },
      menu: this.showMenu,
      share: () =>
        telegram.share(
          deepLink(mode === 'daily' ? 'minora_daily' : 'minora'),
          `🏗 Minora: ${g.floors} qavatli minora qurdim, ${fmtNum(g.score)} ochko! Balandroq qura olasanmi? 🔥`,
        ),
    });
    void this.submit(g, mode);
  }

  private async submit(g: Tower, mode: Mode): Promise<void> {
    const rankEl = this.ui.querySelector('#rank');
    const timeMs = Math.min(MAX_TIME_MS, Math.round(g.time));
    if (!inTelegram || g.score === 0 || timeMs < 3000) {
      if (rankEl) rankEl.textContent = '—';
      return;
    }
    const daily = mode === 'daily' ? g.mode.slice(6) : undefined;
    const res = await api.submitScore({ game: GAME_ID, level: daily ? 0 : 1, daily, score: g.score, timeMs, stars: 0, cleared: 0 });
    if (rankEl?.isConnected) rankEl.textContent = res?.rank ? `#${res.rank}` : '—';
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new MinoraApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
