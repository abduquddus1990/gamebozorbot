/* Samarqand Xazinasi — match-3. Katalog `mount()` ni chaqiradi, chiqishda `destroy()`. Canvas 2D, kutubxonasiz. */
import './xazina.css';
import { H, Match3, Sp, W, type Fx, type Gem, type LevelDef, type Phase } from './logic';
import { LEVEL_COUNT, THEMES, levelSeed, makeDailyLevel, makeLevels } from './levels';
import { GEM_MAIN, GEM_NAMES, chainSprite, crateSprite, drawSpecialOverlay, gemSprite, iconUrl, sceneCanvas, sceneDataUrl, starSprite } from './art';
import { progress, recordLevel, type BoosterId } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { tashkentToday } from '../../shared/rng';
import { isAdmin } from '../../shared/admin';
import { deepLink } from '../../shared/env';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render, starsHtml } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'xazina';
const LEVELS = makeLevels();
const BOOSTERS: { id: BoosterId; icon: string; name: string; hint: string }[] = [
  { id: 'hammer', icon: '🔨', name: 'Bolg‘a', hint: 'Bitta toshni yoki sandiqni ur' },
  { id: 'shuffle', icon: '🔀', name: 'Aralash', hint: '' },
  { id: 'bomb', icon: '💣', name: 'Bomba', hint: 'Portlash joyini tanla' },
  { id: 'wand', icon: '🪄', name: 'Tayoqcha', hint: 'Rangni tanla — hammasi yo‘qoladi' },
];
const COMBO_WORDS = ['', '', 'Zo‘r!', 'Ajoyib!', 'Barakalla!', 'Afsonaviy!'];

// ============================================================================ ko'rinish modeli

interface VGem extends Gem {
  x: number;
  y: number;
  fx: number; // harakat boshlanishi
  fy: number;
  tx: number; // maqsad
  ty: number;
  vy: number;
  pop: number; // portlash boshlangan vaqt (-1 — yo'q)
  flash: number; // maxsus toshga aylangan vaqt
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t0: number;
  color: string;
}

interface Popup {
  text: string;
  x: number;
  y: number;
  t0: number;
  big: boolean;
}

interface Layout {
  W: number;
  H: number;
  cell: number;
  bx: number;
  by: number;
  dpr: number;
}

const POP_MS = 200;
const SWAP_MS = 150;
const SHUFFLE_MS = 420;
const GRAV = 60; // katak/s²

class Renderer {
  readonly canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!;
  L!: Layout;
  private scene: HTMLCanvasElement | null = null;
  private boardLayer: HTMLCanvasElement | null = null;
  private sprites: { gems: HTMLCanvasElement[]; star: HTMLCanvasElement; crates: HTMLCanvasElement[]; chain: HTMLCanvasElement } | null = null;

  constructor(
    private host: HTMLElement,
    private theme: 0 | 1,
    private mask: boolean[],
  ) {
    host.appendChild(this.canvas);
    this.resize();
  }

  resize(): void {
    const Wpx = this.host.clientWidth;
    const Hpx = this.host.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(Wpx * dpr);
    this.canvas.height = Math.round(Hpx * dpr);
    this.canvas.style.width = Wpx + 'px';
    this.canvas.style.height = Hpx + 'px';
    const bottomBar = 86; // yordamchilar paneli
    const cell = Math.floor(Math.min((Wpx - 16) / W, (Hpx - bottomBar - 24) / H, 64));
    const bw = cell * W;
    const bh = cell * H;
    this.L = { W: Wpx, H: Hpx, cell, bx: Math.round((Wpx - bw) / 2), by: Math.max(10, Math.round((Hpx - bottomBar - bh) / 2)), dpr };
    // Binolar asosi — maydonning tepa cheti (minoralar maydon ustidagi bo'sh joyda ko'rinadi)
    this.scene = sceneCanvas(this.theme, Math.round(Wpx * dpr), Math.round(Hpx * dpr), (this.L.by + cell * 1.2) * dpr);
    this.buildBoardLayer();
    const s = Math.round(cell * dpr);
    this.sprites = {
      gems: GEM_MAIN.map((_, k) => gemSprite(k, s)),
      star: starSprite(s),
      crates: [crateSprite(1, s), crateSprite(2, s)],
      chain: chainSprite(s),
    };
  }

  private buildBoardLayer(): void {
    const { cell, dpr } = this.L;
    const cv = document.createElement('canvas');
    const pad = 6;
    cv.width = Math.round((cell * W + pad * 2) * dpr);
    cv.height = Math.round((cell * H + pad * 2) * dpr);
    const c = cv.getContext('2d')!;
    c.scale(dpr, dpr);
    // ramka: kataklar atrofida oltin chiziq
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!this.mask[y * W + x]) continue;
        c.fillStyle = 'rgba(232,194,122,0.85)';
        c.fillRect(pad + x * cell - 3, pad + y * cell - 3, cell + 6, cell + 6);
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!this.mask[y * W + x]) continue;
        const px = pad + x * cell;
        const py = pad + y * cell;
        c.fillStyle = (x + y) % 2 ? 'rgba(22,18,34,0.9)' : 'rgba(30,25,46,0.9)';
        c.fillRect(px, py, cell, cell);
        // girih naqsh (xira sakkiz burchak)
        c.strokeStyle = 'rgba(232,194,122,0.08)';
        c.lineWidth = 1;
        c.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = Math.PI / 8 + (k * Math.PI) / 4;
          const qx = px + cell / 2 + Math.cos(a) * cell * 0.42;
          const qy = py + cell / 2 + Math.sin(a) * cell * 0.42;
          if (k) c.lineTo(qx, qy);
          else c.moveTo(qx, qy);
        }
        c.closePath();
        c.stroke();
      }
    }
    this.boardLayer = cv;
  }

  /** Ekran koordinatasidan katak indeksi (yo'q — -1). */
  cellAt(px: number, py: number): number {
    const { bx, by, cell } = this.L;
    const x = Math.floor((px - bx) / cell);
    const y = Math.floor((py - by) / cell);
    if (x < 0 || y < 0 || x >= W || y >= H || !this.mask[y * W + x]) return -1;
    return y * W + x;
  }

  draw(
    now: number,
    gems: Iterable<VGem>,
    crates: number[],
    crateHit: number[],
    sel: number,
    hint: [number, number] | null,
    effects: { fx: Fx; t0: number }[],
    particles: Particle[],
    popups: Popup[],
    aimMode: boolean,
  ): void {
    const { c, L } = this;
    const sp = this.sprites!;
    const { cell, bx, by, dpr } = L;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.scene!, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.drawImage(this.boardLayer!, bx - 6, by - 6, cell * W + 12, cell * H + 12);
    const t = now / 1000;

    // sandiqlar
    for (let i = 0; i < W * H; i++) {
      const hp = crates[i];
      const hit = crateHit[i] ? Math.max(0, 1 - (now - crateHit[i]) / 260) : 0;
      if (!hp && !hit) continue;
      const x = bx + (i % W) * cell + (hit ? Math.sin(now / 18) * cell * 0.05 * hit : 0);
      const y = by + ((i / W) | 0) * cell;
      if (hp) c.drawImage(sp.crates[Math.min(hp, 2) - 1], x, y, cell, cell);
      else {
        // sinish: parchalar tarqaladi
        c.globalAlpha = hit;
        const s = cell * (1 + (1 - hit) * 0.3);
        c.drawImage(sp.crates[0], x - (s - cell) / 2, y - (s - cell) / 2, s, s);
        c.globalAlpha = 1;
      }
    }

    // toshlar (maydon tepasidan tushayotganlari kesiladi)
    c.save();
    c.beginPath();
    c.rect(bx - 4, by - 2, cell * W + 8, cell * H + 6);
    c.clip();
    for (const g of gems) {
      let scale = 1;
      let alpha = 1;
      if (g.pop >= 0) {
        const k = Math.min(1, (now - g.pop) / POP_MS);
        scale = 1 + k * 0.35;
        alpha = 1 - k;
        if (alpha <= 0) continue;
      }
      const i = Math.round(g.y) * W + Math.round(g.x);
      if (i === sel && g.pop < 0) scale = 1.12 + Math.sin(t * 8) * 0.03;
      if (hint && (hint[0] === i || hint[1] === i) && g.pop < 0) scale = 1 + Math.abs(Math.sin(t * 4)) * 0.12;
      const size = cell * scale;
      const px = bx + g.x * cell + (cell - size) / 2;
      const py = by + g.y * cell + (cell - size) / 2;
      c.globalAlpha = alpha;
      if (i === sel && g.pop < 0) {
        c.fillStyle = 'rgba(255,240,190,0.25)';
        c.fillRect(bx + g.x * cell + 1, by + g.y * cell + 1, cell - 2, cell - 2);
      }
      c.drawImage(g.s === Sp.Color ? sp.star : sp.gems[Math.max(0, g.c)], px, py, size, size);
      if (g.s !== Sp.None && g.s !== Sp.Color) drawSpecialOverlay(c, g.s, px, py, size, t);
      if (g.ch) c.drawImage(sp.chain, px, py, size, size);
      if (g.flash >= 0 && now - g.flash < 400) {
        c.globalAlpha = 1 - (now - g.flash) / 400;
        c.fillStyle = '#fff';
        c.beginPath();
        c.arc(px + size / 2, py + size / 2, size * 0.5, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    }
    c.restore();

    // effektlar
    for (const e of effects) {
      const k = (now - e.t0) / 380;
      if (k >= 1) continue;
      const a = 1 - k;
      const fx = e.fx;
      c.save();
      c.globalAlpha = a;
      c.shadowColor = '#fff3c4';
      c.shadowBlur = 16;
      c.fillStyle = '#fff6d8';
      if (fx.t === 'row') c.fillRect(bx, by + fx.y * cell + cell * (0.5 - 0.18 * a), cell * W, cell * 0.36 * a);
      else if (fx.t === 'col') c.fillRect(bx + fx.x * cell + cell * (0.5 - 0.18 * a), by, cell * 0.36 * a, cell * H);
      else if (fx.t === 'bomb' || fx.t === 'color') {
        c.strokeStyle = fx.t === 'color' ? GEM_MAIN[Math.max(0, fx.c)] : '#ffd25a';
        c.lineWidth = cell * 0.25 * a;
        c.beginPath();
        c.arc(bx + (fx.x + 0.5) * cell, by + (fx.y + 0.5) * cell, cell * (0.4 + k * (fx.t === 'color' ? 5 : 2.6)), 0, Math.PI * 2);
        c.stroke();
      } else {
        c.globalAlpha = a * 0.6;
        c.fillRect(bx, by, cell * W, cell * H);
      }
      c.restore();
    }

    // zarrachalar
    for (const p of particles) {
      const k = (now - p.t0) / 600;
      if (k >= 1) continue;
      const dt = (now - p.t0) / 1000;
      c.globalAlpha = 1 - k;
      c.fillStyle = p.color;
      c.fillRect(bx + (p.x + p.vx * dt) * cell, by + (p.y + p.vy * dt + 4 * dt * dt) * cell, cell * 0.1, cell * 0.1);
    }
    c.globalAlpha = 1;

    // ochko yozuvlari
    for (const p of popups) {
      const k = (now - p.t0) / 1000;
      if (k >= 1) continue;
      c.globalAlpha = 1 - k * k;
      c.font = `900 ${Math.round(cell * (p.big ? 0.75 : 0.5))}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 4;
      c.strokeStyle = '#2a1600';
      const x = bx + (p.x + 0.5) * cell;
      const y = by + (p.y + 0.5) * cell - k * cell * 0.8;
      c.strokeText(p.text, x, y);
      c.fillStyle = p.big ? '#ffd25a' : '#fff';
      c.fillText(p.text, x, y);
    }
    c.globalAlpha = 1;

    if (aimMode) {
      c.strokeStyle = 'rgba(255,210,90,0.8)';
      c.lineWidth = 3;
      c.setLineDash([8, 6]);
      c.strokeRect(bx - 3, by - 3, cell * W + 6, cell * H + 6);
      c.setLineDash([]);
    }
  }
}

// ============================================================================ ilova

class XazinaApp implements GameHandle {
  private r: Renderer | null = null;
  private game: Match3 | null = null;
  private def: LevelDef | null = null;
  private vis = new Map<number, VGem>();
  private crates: number[] = [];
  private crateHit: number[] = [];
  private effects: { fx: Fx; t0: number }[] = [];
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private queue: Phase[] = [];
  private phase: { p: Phase; t0: number; dur: number } | null = null;
  private busy = false;
  private sel = -1;
  private drag: { i: number; x: number; y: number; pointer: number; done: boolean } | null = null;
  private hint: [number, number] | null = null;
  private lastAction = 0;
  private aim: BoosterId | null = null;
  private raf = 0;
  private lastFrame = 0;
  private startedAt = 0;
  private boardTab: 'daily' | 'level' = 'daily';
  private alive = true;
  private menuBg: Record<number, string> = {};

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud().then((changed) => {
      if (changed && this.alive && !this.game && this.ui.querySelector('.xz-logo')) this.showMenu();
    });
    if (this.ctx.param === 'daily') this.start(makeDailyLevel(tashkentToday()));
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
  }

  destroy(): void {
    this.alive = false;
    this.stop();
    telegram.backButton(null);
    this.ui.innerHTML = '';
  }

  private bg(theme: 0 | 1): string {
    this.menuBg[theme] ??= sceneDataUrl(theme);
    return `background-image: linear-gradient(rgba(14,10,22,0.55), rgba(14,10,22,0.92)), url(${this.menuBg[theme]}); background-size: cover; background-position: center;`;
  }

  // ===================================================================== menyular

  private showMenu = (): void => {
    this.stop();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const totalStars = Object.values(p.stars).reduce((a, b) => a + b, 0);
    const next = Math.min(p.unlocked, LEVEL_COUNT);
    const today = tashkentToday();
    const giftReady = p.gift !== today;
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="xz-logo">
         <div class="xz-gems">${[0, 1, 2, 3, 4, 5].map((k) => `<img src="${iconUrl('gem', k, 56)}" alt="" />`).join('')}</div>
         <h1>SAMARQAND<br/><b>XAZINASI</b></h1>
         <p class="sub">⭐ ${totalStars} / ${LEVEL_COUNT * 3}</p>
       </div>
       <div class="menu">
         <button class="btn primary" data-act="play">▶ O‘ynash · ${next}-daraja</button>
         <button class="btn" data-act="levels">🗺 Darajalar</button>
         <button class="btn gold" data-act="daily">📅 Kunlik challenge</button>
         ${giftReady ? `<button class="btn xz-gift" data-act="gift">🎁 Kunlik sovg‘a</button>` : ''}
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint">Yonma-yon toshlarni almashtir — 3 ta bir xil qator bo‘lsa, yo‘qoladi. 4 ta, 5 ta va L shakl — maxsus tosh beradi.</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).setAttribute('style', this.bg(next <= 15 ? 0 : 1));
    bind(this.ui, {
      exit: this.ctx.exit,
      play: () => this.start(LEVELS[next - 1]),
      levels: this.showLevels,
      daily: () => this.start(makeDailyLevel(today)),
      gift: this.claimGift,
      board: () => void this.showBoard(),
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        this.showMenu();
      },
    });
  };

  private claimGift = (): void => {
    const p = progress.data;
    const today = tashkentToday();
    if (p.gift === today) return;
    p.gift = today;
    for (const b of BOOSTERS) p.boosters[b.id] = (p.boosters[b.id] ?? 0) + 1;
    progress.save();
    sfx.win();
    telegram.haptic('success');
    overlay(
      this.ui,
      `<h2>🎁 Kunlik sovg‘a</h2>
       <p class="muted">Har bir yordamchidan +1 ta</p>
       <div class="xz-boost-list">${BOOSTERS.map((b) => `<div><span>${b.icon}</span><b>${p.boosters[b.id]}</b><small>${b.name}</small></div>`).join('')}</div>
       <p class="muted">Ertaga yana kel!</p>
       <div class="menu"><button class="btn primary" data-act="ok">Rahmat!</button></div>`,
    );
    bind(this.ui, { ok: this.showMenu });
  };

  private showLevels = (): void => {
    telegram.backButton(this.showMenu);
    const p = progress.data;
    const section = (theme: 0 | 1) =>
      `<h3 class="xz-theme">${theme === 0 ? '🕌' : '🏰'} ${THEMES[theme]}</h3>
       <div class="grid">${LEVELS.filter((l) => l.theme === theme)
         .map((l) => {
           const locked = l.id > p.unlocked && !isAdmin(); // admin uchun hammasi ochiq
           const s = p.stars[String(l.id)] ?? 0;
           return `<button class="tile xz-tile ${locked ? 'locked' : ''}" data-lvl="${l.id}" ${locked ? 'disabled' : ''}>
             <span class="num">${locked ? '🔒' : l.id}</span><span class="stars">${locked ? '' : starsHtml(s)}</span></button>`;
         })
         .join('')}</div>`;
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Darajalar</h2></div>
       ${isAdmin() ? '<p class="muted">👑 Admin: barcha darajalar ochiq</p>' : ''}
       ${section(0)}${section(1)}`,
    );
    (this.ui.firstElementChild as HTMLElement).setAttribute('style', this.bg(0));
    bind(this.ui, { back: this.showMenu });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-lvl]').forEach((b) =>
      b.addEventListener('click', () => this.start(LEVELS[Number(b.dataset.lvl) - 1])),
    );
  };

  private async showBoard(): Promise<void> {
    telegram.backButton(this.showMenu);
    const lvl = Math.min(progress.data.unlocked, LEVEL_COUNT);
    const today = tashkentToday();
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs">
         <button class="${this.boardTab === 'daily' ? 'on' : ''}" data-act="tdaily">📅 Bugun</button>
         <button class="${this.boardTab === 'level' ? 'on' : ''}" data-act="tlevel">🗺 ${lvl}-daraja</button>
       </div>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
    );
    bind(this.ui, {
      back: this.showMenu,
      tdaily: () => ((this.boardTab = 'daily'), void this.showBoard()),
      tlevel: () => ((this.boardTab = 'level'), void this.showBoard()),
    });
    const box = this.ui.querySelector('.board')!;
    if (!inTelegram) {
      box.innerHTML = `<p class="muted">Reyting faqat Telegram ichida ochilganda ishlaydi.</p>`;
      return;
    }
    const data: Board | null = await api.leaderboard(GAME_ID, this.boardTab === 'daily' ? { daily: today } : { level: lvl });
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

  private start(def: LevelDef): void {
    unlockAudio();
    this.stop();
    this.def = def;
    const g = new Match3(def, levelSeed(def));
    this.game = g;
    this.startedAt = performance.now();
    this.lastAction = performance.now();
    this.vis.clear();
    g.cells.forEach((q, i) => q && this.vis.set(q.id, this.makeV(q, i % W, (i / W) | 0)));
    this.crates = g.crates.slice();
    this.crateHit = new Array(W * H).fill(0);

    const goalsHtml = g.goals
      .map(
        (q, k) =>
          `<div class="xz-goal" data-goal="${k}"><img src="${q.kind === 'gem' ? iconUrl('gem', q.c, 48) : iconUrl(q.kind, 0, 48)}" alt="" /><b>${q.need}</b></div>`,
      )
      .join('');
    render(
      this.ui,
      `<div class="xz-hud">
         <button class="icon small" data-act="pause">❚❚</button>
         <div class="xz-moves"><small>Yurish</small><b id="x-moves">${g.moves}</b></div>
         <div class="xz-goals">${goalsHtml}</div>
         <div class="xz-score"><small>${esc(def.daily ? 'Kunlik' : def.id + '-daraja')}</small><b id="x-score">0</b></div>
       </div>
       <div class="xz-aim" id="x-aim"></div>
       <div class="xz-boosters">${BOOSTERS.map(
         (b) => `<button class="xz-boost" data-boost="${b.id}"><span>${b.icon}</span><i id="xb-${b.id}">0</i><small>${b.name}</small></button>`,
       ).join('')}</div>`,
      'screen game',
    );
    bind(this.ui, { pause: this.showPause });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-boost]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onBooster(b.dataset.boost as BoosterId);
      }),
    );
    this.updateBoosters();
    telegram.backButton(this.showPause);

    this.r = new Renderer(this.ctx.stage, def.theme, g.mask);
    const cv = this.r.canvas;
    cv.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('resize', this.onResize);
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    // Faqat `npm run dev`: konsoldan sinash (prod build'ga kirmaydi)
    if (import.meta.env.DEV) (window as unknown as { __xazina: unknown }).__xazina = { app: this, game: g, levels: LEVELS };
  }

  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.r) {
      this.r.canvas.removeEventListener('pointerdown', this.onDown);
      window.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
      window.removeEventListener('pointercancel', this.onUp);
      window.removeEventListener('resize', this.onResize);
      this.r.canvas.remove();
      this.r = null;
    }
    this.ctx.stage.innerHTML = '';
    this.game = null;
    this.queue = [];
    this.phase = null;
    this.busy = false;
    this.aim = null;
    this.sel = -1;
    this.effects = [];
    this.particles = [];
    this.popups = [];
    telegram.closingConfirmation(false);
  }

  private makeV(g: Gem, x: number, y: number): VGem {
    return { ...g, x, y, fx: x, fy: y, tx: x, ty: y, vy: 0, pop: -1, flash: -1 };
  }

  private onResize = (): void => {
    requestAnimationFrame(() => this.r?.resize());
  };

  // ------------------------------------------------------------------ boshqaruv

  private local(e: PointerEvent): [number, number] {
    const b = this.r!.canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }

  private onDown = (e: PointerEvent): void => {
    if (!this.r || !this.game || this.busy || this.game.won || this.game.lost) return;
    unlockAudio();
    const [px, py] = this.local(e);
    const i = this.r.cellAt(px, py);
    if (i < 0) {
      this.sel = -1;
      return;
    }
    this.lastAction = performance.now();
    this.hint = null;
    if (this.aim) return this.useAim(i);
    if (this.sel >= 0 && this.sel !== i && this.adjacent(this.sel, i)) {
      const a = this.sel;
      this.sel = -1;
      return this.trySwap(a, i);
    }
    this.sel = this.game.movable(i % W, (i / W) | 0) ? i : -1;
    if (this.sel >= 0) telegram.haptic('light');
    this.drag = { i, x: px, y: py, pointer: e.pointerId, done: false };
  };

  private onMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || d.done || e.pointerId !== d.pointer || !this.r) return;
    const [px, py] = this.local(e);
    const dx = px - d.x;
    const dy = py - d.y;
    const th = this.r.L.cell * 0.35;
    if (Math.abs(dx) < th && Math.abs(dy) < th) return;
    d.done = true;
    const x = d.i % W;
    const y = (d.i / W) | 0;
    const [nx, ny] = Math.abs(dx) > Math.abs(dy) ? [x + Math.sign(dx), y] : [x, y + Math.sign(dy)];
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
    this.sel = -1;
    this.trySwap(d.i, ny * W + nx);
  };

  private onUp = (e: PointerEvent): void => {
    if (this.drag && e.pointerId === this.drag.pointer) this.drag = null;
  };

  private adjacent(a: number, b: number): boolean {
    return Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0)) === 1;
  }

  private trySwap(a: number, b: number): void {
    const g = this.game!;
    const res = g.swap(a, b);
    if (!res.phases.length) return;
    if (res.ok) {
      sfx.swap();
      telegram.closingConfirmation(true);
    } else {
      sfx.bad();
      telegram.haptic('warning');
    }
    this.setText('x-moves', String(g.moves));
    this.play(res.phases);
  }

  // ------------------------------------------------------------------ yordamchilar

  private onBooster(id: BoosterId): void {
    const g = this.game;
    if (!g || this.busy || g.won || g.lost) return;
    unlockAudio();
    const p = progress.data;
    if ((p.boosters[id] ?? 0) <= 0) {
      this.flashAim(`${BOOSTERS.find((b) => b.id === id)!.icon} tugadi — 🎁 kunlik sovg‘ani ol yoki darajani 3 yulduz bilan o‘t`);
      return;
    }
    if (this.aim === id) {
      this.aim = null;
      this.updateBoosters();
      return;
    }
    if (id === 'shuffle') {
      p.boosters.shuffle--;
      progress.save();
      sfx.swap();
      this.play(g.shuffle());
      this.updateBoosters();
      return;
    }
    this.aim = id;
    this.sel = -1;
    this.updateBoosters();
  }

  private useAim(i: number): void {
    const g = this.game!;
    const id = this.aim!;
    const phases = id === 'hammer' ? g.hammer(i) : id === 'bomb' ? g.bomb(i) : g.wand(i);
    if (!phases.length) return;
    progress.data.boosters[id]--;
    progress.save();
    this.aim = null;
    this.updateBoosters();
    telegram.haptic('heavy');
    this.play(phases);
  }

  private updateBoosters(): void {
    for (const b of BOOSTERS) {
      const el = this.ui.querySelector<HTMLElement>(`#xb-${b.id}`);
      if (el) el.textContent = String(progress.data.boosters[b.id] ?? 0);
      this.ui.querySelector(`[data-boost="${b.id}"]`)?.classList.toggle('on', this.aim === b.id);
    }
    const aim = this.ui.querySelector<HTMLElement>('#x-aim');
    if (aim) {
      const b = BOOSTERS.find((q) => q.id === this.aim);
      aim.textContent = b ? `${b.icon} ${b.hint}` : '';
      aim.classList.toggle('on', !!b);
    }
  }

  private flashAim(text: string): void {
    const aim = this.ui.querySelector<HTMLElement>('#x-aim');
    if (!aim) return;
    aim.textContent = text;
    aim.classList.add('on');
    setTimeout(() => aim.isConnected && !this.aim && aim.classList.remove('on'), 2200);
  }

  // ------------------------------------------------------------------ animatsiya

  private play(phases: Phase[]): void {
    this.queue.push(...phases);
    this.busy = true;
    if (!this.phase) this.nextPhase(performance.now());
  }

  private nextPhase(now: number): void {
    const p = this.queue.shift();
    if (!p) {
      this.phase = null;
      this.busy = false;
      this.onSettled();
      return;
    }
    this.phase = { p, t0: now, dur: this.applyPhase(p, now) };
  }

  /** Bosqich boshida ko'rinish modelini yangilaydi; davomiyligini qaytaradi (fall — 0: hamma tushguncha). */
  private applyPhase(p: Phase, now: number): number {
    const snap = p.snap;
    const present = new Set<number>();
    if (p.kind === 'swap' || p.kind === 'unswap' || p.kind === 'shuffle') {
      snap.cells.forEach((g, i) => {
        if (!g) return;
        present.add(g.id);
        const v = this.vis.get(g.id);
        if (!v) return;
        v.fx = v.x;
        v.fy = v.y;
        v.tx = i % W;
        v.ty = (i / W) | 0;
      });
      return p.kind === 'shuffle' ? SHUFFLE_MS : SWAP_MS;
    }
    if (p.kind === 'clear') {
      snap.cells.forEach((g) => g && present.add(g.id));
      let popped = 0;
      for (const v of this.vis.values()) {
        if (v.pop >= 0 || present.has(v.id)) continue;
        v.pop = now;
        popped++;
        if (this.particles.length < 260) {
          for (let k = 0; k < 5; k++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1.5 + Math.random() * 2.5;
            this.particles.push({ x: v.x + 0.45, y: v.y + 0.45, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, t0: now, color: v.s === Sp.Color ? '#fff3c4' : GEM_MAIN[Math.max(0, v.c)] });
          }
        }
      }
      snap.cells.forEach((g) => {
        if (!g) return;
        const v = this.vis.get(g.id);
        if (!v) return;
        if (v.s !== g.s) v.flash = now;
        v.s = g.s;
        v.c = g.c;
        v.ch = g.ch;
      });
      snap.crates.forEach((hp, i) => {
        if (hp < this.crates[i]) this.crateHit[i] = now;
      });
      this.crates = snap.crates.slice();
      const big = (p.fx?.length ?? 0) > 0;
      for (const fx of p.fx ?? []) this.effects.push({ fx, t0: now });
      if (big) sfx.boom();
      else if (popped) sfx.match(p.combo ?? 1);
      if (big) telegram.haptic('heavy');
      else if ((p.combo ?? 1) >= 2) telegram.haptic('medium');
      if (p.gained && p.at) {
        const word = COMBO_WORDS[Math.min(p.combo ?? 0, COMBO_WORDS.length - 1)];
        this.popups.push({ text: `+${p.gained}`, x: p.at[0], y: p.at[1], t0: now, big: false });
        if (word) this.popups.push({ text: word, x: (W - 1) / 2, y: (H - 1) / 2 - 1, t0: now, big: true });
      }
      if (p.got) this.updateGoals(p.got);
      if (p.score !== undefined) this.setText('x-score', fmtNum(p.score));
      return big ? 300 : POP_MS;
    }
    // fall: yangi toshlar ustun tepasidan, qolganlari o'z joyiga
    const spawnK = new Array(W).fill(0);
    const topRow = (x: number) => {
      for (let y = 0; y < H; y++) if (this.game!.mask[y * W + x]) return y;
      return 0;
    };
    for (let i = W * H - 1; i >= 0; i--) {
      const g = snap.cells[i];
      if (!g) continue;
      present.add(g.id);
      const x = i % W;
      const y = (i / W) | 0;
      let v = this.vis.get(g.id);
      if (!v) {
        v = this.makeV(g, x, topRow(x) - 1 - spawnK[x]++);
        this.vis.set(g.id, v);
      }
      v.fx = v.x;
      v.fy = v.y;
      v.tx = x;
      v.ty = y;
      v.vy = 0;
    }
    // portlab bo'lganlarni o'chiramiz
    for (const id of [...this.vis.keys()]) if (!present.has(id)) this.vis.delete(id);
    return 0;
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (!this.r || !this.game) return;

    const ph = this.phase;
    if (ph) {
      const k = ph.dur ? Math.min(1, (now - ph.t0) / ph.dur) : 0;
      if (ph.p.kind === 'swap' || ph.p.kind === 'unswap' || ph.p.kind === 'shuffle') {
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        for (const v of this.vis.values()) {
          v.x = v.fx + (v.tx - v.fx) * e;
          v.y = v.fy + (v.ty - v.fy) * e;
        }
        if (k >= 1) this.nextPhase(now);
      } else if (ph.p.kind === 'clear') {
        if (k >= 1) this.nextPhase(now);
      } else {
        // tushish: tortishish bilan, x — y bo'yicha mutanosib (qiya sirpanish)
        let moving = false;
        for (const v of this.vis.values()) {
          if (v.y === v.ty && v.x === v.tx) continue;
          v.vy += GRAV * dt;
          const ny = Math.min(v.ty, v.y + v.vy * dt);
          const span = v.ty - v.fy;
          v.y = ny;
          v.x = span > 0 ? v.fx + (v.tx - v.fx) * Math.min(1, (ny - v.fy) / span) : v.tx;
          if (v.y >= v.ty) {
            v.y = v.ty;
            v.x = v.tx;
          } else moving = true;
        }
        if (!moving) this.nextPhase(now);
      }
    } else if (!this.busy && !this.hint && now - this.lastAction > 6000 && !this.game.won && !this.game.lost) {
      this.hint = this.game.findMove();
    }

    this.effects = this.effects.filter((e) => now - e.t0 < 400);
    this.particles = this.particles.filter((p) => now - p.t0 < 600);
    this.popups = this.popups.filter((p) => now - p.t0 < 1000);
    this.r.draw(now, this.vis.values(), this.crates, this.crateHit, this.sel, this.hint, this.effects, this.particles, this.popups, !!this.aim);
  };

  // ------------------------------------------------------------------ HUD

  private setText(id: string, text: string): void {
    const el = this.ui.querySelector<HTMLElement>('#' + id);
    if (el) el.textContent = text;
  }

  private updateGoals(got: number[]): void {
    const g = this.game!;
    got.forEach((n, k) => {
      const el = this.ui.querySelector<HTMLElement>(`[data-goal="${k}"]`);
      if (!el) return;
      const left = Math.max(0, g.goals[k].need - n);
      const b = el.querySelector('b')!;
      if (b.textContent !== (left ? String(left) : '✓')) {
        b.textContent = left ? String(left) : '✓';
        el.classList.toggle('done', !left);
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
      }
    });
  }

  private onSettled(): void {
    const g = this.game;
    if (!g) return;
    this.setText('x-moves', String(g.moves));
    this.setText('x-score', fmtNum(g.score));
    this.updateGoals(g.goals.map((q) => q.got));
    this.lastAction = performance.now();
    if (g.won || g.lost) {
      const win = g.won;
      setTimeout(() => this.alive && this.game === g && this.finish(win), 450);
    }
  }

  // ------------------------------------------------------------------ pauza / natija

  private showPause = (): void => {
    if (!this.game) return;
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
      restart: () => this.def && this.start(this.def),
      menu: this.showMenu,
    });
  };

  private resume = (): void => {
    closeOverlay(this.ui);
    telegram.backButton(this.showPause);
  };

  private finish(win: boolean): void {
    const g = this.game!;
    const def = this.def!;
    telegram.closingConfirmation(false);
    const bonus = g.finishBonus();
    const stars = g.stars();
    const timeMs = Math.min(3_600_000, Math.round(performance.now() - this.startedAt));
    let reward = '';
    if (!def.daily) {
      const { firstThree } = recordLevel(def.id, stars, g.score);
      if (firstThree) {
        const b = BOOSTERS[Math.floor(Math.random() * BOOSTERS.length)];
        progress.data.boosters[b.id] = (progress.data.boosters[b.id] ?? 0) + 1;
        progress.save();
        reward = `🎁 3 yulduz uchun sovg‘a: ${b.icon} ${b.name} +1`;
      }
    }
    if (win) {
      sfx.win();
      telegram.haptic('success');
    } else {
      sfx.lose();
      telegram.haptic('error');
    }
    const hasNext = !def.daily && win && def.id < LEVEL_COUNT;
    const left = g.goals.filter((q) => q.got < q.need);
    overlay(
      this.ui,
      `<h2>${win ? 'Barakalla! 🎉' : 'Yurishlar tugadi'}</h2>
       ${
         win
           ? `<div class="big-stars">${starsHtml(stars)}</div>${bonus ? `<p class="muted">Qolgan yurishlar uchun +${fmtNum(bonus)}</p>` : ''}`
           : `<p class="muted">Yana ozgina qoldi: ${left
               .map((q) => (q.kind === 'gem' ? `${GEM_NAMES[q.c]} ${q.need - q.got}` : `${q.kind === 'crate' ? 'sandiq' : 'zanjir'} ${q.need - q.got}`))
               .join(', ')}</p>`
       }
       ${reward ? `<p class="xz-reward">${reward}</p>` : ''}
       <div class="stats">
         <div><b>${fmtNum(g.score)}</b><span>ochko</span></div>
         <div><b>${fmtTime(timeMs / 1000)}</b><span>vaqt</span></div>
         <div><b id="rank">…</b><span>o‘rin</span></div>
       </div>
       <div class="menu">
         ${hasNext ? `<button class="btn primary" data-act="next">▶ Keyingi daraja</button>` : ''}
         <button class="btn ${hasNext ? '' : 'primary'}" data-act="again">↻ ${win ? 'Yana o‘ynash' : 'Qaytadan'}</button>
         <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
         <button class="btn ghost" data-act="menu">☰ Menyu</button>
       </div>`,
    );
    telegram.backButton(this.showMenu);
    bind(this.ui, {
      next: () => this.start(LEVELS[def.id]),
      again: () => this.start(def),
      menu: this.showMenu,
      share: () =>
        telegram.share(
          deepLink(def.daily ? 'xazina_daily' : 'xazina'),
          `💎 Samarqand Xazinasi: ${def.daily ? 'kunlik challenge' : def.id + '-daraja'} — ${fmtNum(g.score)} ochko! Sen ham urinib ko‘r 🔥`,
        ),
    });
    void this.submit(def, g, stars, timeMs, win);
  }

  private async submit(def: LevelDef, g: Match3, stars: number, timeMs: number, win: boolean): Promise<void> {
    const rankEl = this.ui.querySelector('#rank');
    // Oddiy darajada faqat g'alaba reytingga kiradi; kunlikda — har qanday natija
    if (!inTelegram || g.score === 0 || timeMs < 3000 || (!def.daily && !win)) {
      if (rankEl) rankEl.textContent = '—';
      return;
    }
    const res = await api.submitScore({
      game: GAME_ID,
      level: def.daily ? 0 : def.id,
      daily: def.daily,
      score: g.score,
      timeMs,
      stars,
      cleared: 0,
    });
    if (rankEl?.isConnected) rankEl.textContent = res?.rank ? `#${res.rank}` : '—';
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new XazinaApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
