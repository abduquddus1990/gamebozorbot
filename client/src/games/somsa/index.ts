/* Chitir somsa — "qozonga tashlash" merge o'yini. Canvas 2D, kutubxonasiz. */
import './somsa.css';
import { DANGER_Y, DROP_Y, PHYSICS_DT, POT_BOTTOM, POT_L, POT_R, SomsaGame, TIERS, TOP, WORLD_H, WORLD_W, type MergeEvent, type Snapshot } from './logic';
import { SPRITE_PAD, TIER_COLORS, drawPot, sceneCanvas, tierSprite } from './art';
import { progress, recordGame } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { tashkentToday } from '../../shared/rng';
import { deepLink } from '../../shared/env';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'somsa';
const SAVE_KEY = 'gh_somsa_save_v1';
const MAX_TIME_MS = 3 * 3600 * 1000;
const COMBO_WORDS = ['', '', 'Kombo!', 'Zo‘r!', 'Ajoyib!', 'Barakalla!', 'Afsonaviy!'];

type Mode = 'endless' | 'daily';

function loadSaves(): Record<string, Snapshot> {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') as Record<string, Snapshot>;
  } catch {
    return {};
  }
}

function writeSave(mode: Mode, s: Snapshot | null): void {
  const all = loadSaves();
  if (s) all[mode] = s;
  else delete all[mode];
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(all));
  } catch {
    /* xotira to'la */
  }
}

function savedGame(mode: Mode): SomsaGame | null {
  const s = loadSaves()[mode];
  if (!s) return null;
  if (mode === 'daily' && s.mode !== 'daily:' + tashkentToday()) return null;
  return SomsaGame.restore(s);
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
  steam?: boolean;
}

interface Popup {
  text: string;
  x: number;
  y: number;
  t0: number;
  big: boolean;
  color: string;
}

class SomsaApp implements GameHandle {
  private canvas: HTMLCanvasElement | null = null;
  private c: CanvasRenderingContext2D | null = null;
  private game: SomsaGame | null = null;
  private mode: Mode = 'endless';
  private raf = 0;
  private last = 0;
  private acc = 0;
  private paused = false;
  private aimX = WORLD_W / 2;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private dpr = 1;
  private scene: HTMLCanvasElement | null = null;
  private sprites = new Map<string, HTMLCanvasElement>();
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private shake = 0;
  private banner: { text: string; t: number; t0: number } | null = null;
  private seen = new Set<number>();
  private saveT = 0;
  private lastWarn = 0;
  private boardTab: Mode = 'daily';
  private alive = true;

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud().then((changed) => {
      if (changed && this.alive && !this.game && this.ui.querySelector('.sm-logo')) this.showMenu();
    });
    if (this.ctx.param === 'daily') this.start('daily', true);
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    this.save();
    if (this.game && !this.game.over && !this.paused) this.showPause();
  }

  destroy(): void {
    this.alive = false;
    this.save();
    this.stop();
    telegram.backButton(null);
    this.ui.innerHTML = '';
  }

  // ===================================================================== menyular

  private showMenu = (): void => {
    this.save();
    this.stop();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const today = tashkentToday();
    const endlessSave = savedGame('endless');
    const dailySave = savedGame('daily');
    const dailyBest = p.daily[today] ?? 0;
    const chain = TIERS.map((t, i) => `<img src="${this.iconUrl(i)}" alt="${esc(t.name)}" class="${p.seen.includes(i) ? '' : 'locked'}" />`).join('');
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="sm-logo">
         <img class="sm-hero" src="${this.iconUrl(8, 120)}" alt="" />
         <h1>CHITIR<br/><b>SOMSA</b></h1>
         <p class="sub">🏆 Rekord: ${fmtNum(p.best)}</p>
       </div>
       <div class="sm-chain">${chain}</div>
       <div class="menu">
         ${
           endlessSave
             ? `<button class="btn primary" data-act="cont">▶ Davom etish · ${fmtNum(endlessSave.score)}</button>
                <button class="btn" data-act="play">↻ Yangi o‘yin</button>`
             : `<button class="btn primary" data-act="play">▶ O‘ynash</button>`
         }
         <button class="btn gold" data-act="daily">📅 Kunlik challenge${dailySave ? ' · davom' : dailyBest ? ` · ${fmtNum(dailyBest)}` : ''}</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint">Barmoq bilan joyni tanla, qo‘yib yubor — qozonga tushadi. Ikkita bir xil taom tegsa — kattasiga aylanadi. Qozon to‘lib, qizil chiziqdan oshsa — o‘yin tugaydi.</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('sm-bg');
    bind(this.ui, {
      exit: this.ctx.exit,
      cont: () => this.start('endless', true),
      play: () => this.start('endless', false),
      daily: () => this.start('daily', true),
      board: () => void this.showBoard(),
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        this.showMenu();
      },
    });
  };

  private iconCache = new Map<string, string>();
  private iconUrl(t: number, size = 48): string {
    const k = `${t}:${size}`;
    if (!this.iconCache.has(k)) this.iconCache.set(k, tierSprite(t, size).toDataURL());
    return this.iconCache.get(k)!;
  }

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

  private start(mode: Mode, resume: boolean): void {
    unlockAudio();
    this.stop();
    this.mode = mode;
    const key = mode === 'daily' ? 'daily:' + tashkentToday() : 'endless';
    this.game = (resume && savedGame(mode)) || SomsaGame.forMode(key);
    if (!resume) writeSave(mode, null);
    this.seen = new Set(progress.data.seen);
    this.paused = false;

    render(
      this.ui,
      `<div class="hud">
         <div class="hud-l"><button class="icon small" data-act="pause">❚❚</button><span class="lvl">${mode === 'daily' ? 'Kunlik challenge' : 'Chitir somsa'}</span></div>
         <div class="hud-c"><span id="s-score">0</span></div>
         <div class="hud-r sm-next"><small>Keyingi</small><img id="s-next" alt="" /></div>
       </div>`,
      'screen game',
    );
    bind(this.ui, { pause: this.showPause });
    telegram.backButton(this.showPause);

    const cv = document.createElement('canvas');
    this.canvas = cv;
    this.c = cv.getContext('2d')!;
    this.ctx.stage.appendChild(cv);
    this.layout();
    cv.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('resize', this.onResize);
    this.updateHud();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) (window as unknown as { __somsa: unknown }).__somsa = { app: this, game: this.game };
  }

  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onDown);
      window.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
      window.removeEventListener('resize', this.onResize);
      this.canvas.remove();
      this.canvas = null;
    }
    this.ctx.stage.innerHTML = '';
    this.game = null;
    this.particles = [];
    this.popups = [];
    this.banner = null;
    this.sprites.clear();
    telegram.closingConfirmation(false);
  }

  private save(): void {
    const g = this.game;
    if (g && !g.over && g.drops > 0) writeSave(this.mode, g.snapshot());
  }

  private layout(): void {
    const cv = this.canvas!;
    const host = this.ctx.stage;
    const w = host.clientWidth;
    const h = host.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(w * this.dpr);
    cv.height = Math.round(h * this.dpr);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    this.scale = Math.min(w / WORLD_W, h / WORLD_H);
    this.ox = (w - WORLD_W * this.scale) / 2;
    this.oy = (h - WORLD_H * this.scale) / 2;
    this.scene = sceneCanvas(cv.width, cv.height);
    this.sprites.clear();
  }

  private onResize = (): void => {
    requestAnimationFrame(() => this.canvas && this.layout());
  };

  private sprite(t: number): HTMLCanvasElement {
    const px = Math.round(TIERS[t].r * 2 * this.scale * this.dpr);
    const k = `${t}:${px}`;
    let s = this.sprites.get(k);
    if (!s) {
      s = tierSprite(t, px);
      this.sprites.set(k, s);
    }
    return s;
  }

  // ------------------------------------------------------------------ boshqaruv

  private worldX(e: PointerEvent): number {
    const b = this.canvas!.getBoundingClientRect();
    return (e.clientX - b.left - this.ox) / this.scale;
  }

  private aiming = false;

  private onDown = (e: PointerEvent): void => {
    if (!this.game || this.paused || this.game.over) return;
    unlockAudio();
    this.aiming = true;
    this.aimX = this.worldX(e);
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.aiming) return;
    this.aimX = this.worldX(e);
  };

  private onUp = (): void => {
    if (!this.aiming) return;
    this.aiming = false;
    const g = this.game;
    if (!g || this.paused || g.over) return;
    if (g.drop(this.aimX)) {
      sfx.place();
      telegram.haptic('light');
      telegram.closingConfirmation(true);
      this.updateHud();
    }
  };

  // ------------------------------------------------------------------ sikl

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const g = this.game;
    if (!g || !this.c) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused && !g.over) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= PHYSICS_DT && steps < 4) {
        const events = g.step(PHYSICS_DT, this.seen);
        for (const ev of events) this.onMerge(ev, now);
        this.acc -= PHYSICS_DT;
        steps++;
      }
      if (steps === 4) this.acc = 0;
      this.saveT += dt;
      if (this.saveT > 3) {
        this.saveT = 0;
        this.save();
      }
      // xavf: chiziq qizarsa — ogohlantirish tebranishi
      if (g.danger > 0.5 && now - this.lastWarn > 700) {
        this.lastWarn = now;
        telegram.haptic('warning');
      }
      if (g.over) this.gameOver();
    }
    this.steam(now, dt);
    this.draw(now);
  };

  private onMerge(ev: MergeEvent, now: number): void {
    const g = this.game!;
    const top = ev.t > TOP;
    const color = TIER_COLORS[Math.min(ev.t, TOP)];
    const n = top ? 40 : 8 + ev.t * 2;
    for (let k = 0; k < n && this.particles.length < 400; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * (120 + ev.t * 20);
      this.particles.push({ x: ev.x, y: ev.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, t0: now, life: 500 + Math.random() * 400, color: Math.random() < 0.3 ? '#fff4d6' : color, size: 2 + Math.random() * 3 });
    }
    this.popups.push({ text: `+${ev.gained}`, x: ev.x, y: ev.y, t0: now, big: false, color: '#fff' });
    const word = COMBO_WORDS[Math.min(ev.combo, COMBO_WORDS.length - 1)];
    if (word) this.popups.push({ text: word, x: WORLD_W / 2, y: 250, t0: now, big: true, color: '#ffd25a' });
    if (top) {
      this.banner = { text: 'TO‘Y OSHI ×2 — Katta bayram! 🎉', t: TOP, t0: now };
      this.shake = 0.5;
      sfx.win();
      telegram.haptic('success');
    } else {
      sfx.match(ev.t);
      if (ev.t >= 6) this.shake = Math.max(this.shake, 0.12 + (ev.t - 6) * 0.05);
      telegram.haptic(ev.t >= 7 ? 'heavy' : ev.t >= 4 ? 'medium' : 'light');
      if (ev.first) {
        this.banner = { text: `Yangi taom: ${TIERS[ev.t].name}!`, t: ev.t, t0: now };
        const p = progress.data;
        if (!p.seen.includes(ev.t)) {
          p.seen = [...p.seen, ev.t].sort((a, b) => a - b);
          progress.save();
        }
        sfx.powerup();
      }
    }
    this.updateHud();
    void g;
  }

  /** Issiq somsa va oshdan bug' ko'tariladi. */
  private steam(now: number, dt: number): void {
    const g = this.game!;
    for (const it of g.items) {
      if (it.t < 7 || Math.random() > dt * 2.5 || this.particles.length > 380) continue;
      const r = TIERS[it.t].r;
      this.particles.push({ x: it.x + (Math.random() - 0.5) * r, y: it.y - r * 0.6, vx: (Math.random() - 0.5) * 10, vy: -25 - Math.random() * 20, t0: now, life: 1400, color: '#ffffff', size: 4 + Math.random() * 4, steam: true });
    }
  }

  private draw(now: number): void {
    const c = this.c!;
    const g = this.game!;
    const t = now / 1000;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.scene!, 0, 0);
    let sx = 0;
    let sy = 0;
    if (this.shake > 0) {
      this.shake -= 1 / 60;
      sx = (Math.random() - 0.5) * 8 * this.shake;
      sy = (Math.random() - 0.5) * 8 * this.shake;
    }
    const s = this.scale * this.dpr;
    c.setTransform(s, 0, 0, s, this.ox * this.dpr + sx * s, this.oy * this.dpr + sy * s);

    drawPot(c, POT_L, POT_R, DANGER_Y, POT_BOTTOM, g.danger, t);

    // qo'ldagi taom va tushish yo'li
    if (!g.over) {
      const r = TIERS[g.cur].r;
      const x = Math.max(POT_L + r, Math.min(POT_R - r, this.aimX));
      c.strokeStyle = 'rgba(255,240,210,0.35)';
      c.setLineDash([4, 8]);
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x, DROP_Y + r);
      c.lineTo(x, POT_BOTTOM);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = g.canDrop ? 1 : 0.45;
      this.drawItem(c, g.cur, x, DROP_Y + Math.sin(t * 3) * 2, 0, 1);
      c.globalAlpha = 1;
    }

    // qozondagi taomlar
    for (const it of g.items) {
      const age = g.time - it.born;
      // "puf": tug'ilganda kattalashib, biroz oshib, joyiga qaytadi
      const k = Math.min(1, age / 180);
      const scale = age < 0 ? 1 : k < 1 ? 0.6 + 0.5 * k : 1 + Math.max(0, 0.08 - (age - 180) / 2500);
      this.drawItem(c, it.t, it.x, it.y, it.a, scale);
    }

    // zarrachalar va bug'
    for (const p of this.particles) {
      const k = (now - p.t0) / p.life;
      if (k >= 1) continue;
      const dtp = (now - p.t0) / 1000;
      const x = p.x + p.vx * dtp;
      const y = p.y + p.vy * dtp + (p.steam ? 0 : 300 * dtp * dtp);
      c.globalAlpha = p.steam ? (1 - k) * 0.25 : 1 - k;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(x, y, p.size * (p.steam ? 1 + k * 2 : 1), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    this.particles = this.particles.filter((p) => now - p.t0 < p.life);

    // ochko yozuvlari
    for (const p of this.popups) {
      const k = (now - p.t0) / 1000;
      if (k >= 1) continue;
      c.globalAlpha = 1 - k * k;
      c.font = `900 ${p.big ? 30 : 18}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 4;
      c.strokeStyle = '#3a1a06';
      const y = p.y - k * 40;
      c.strokeText(p.text, p.x, y);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, y);
    }
    c.globalAlpha = 1;
    this.popups = this.popups.filter((p) => now - p.t0 < 1000);

    // yangi taom banneri
    if (this.banner) {
      const k = (now - this.banner.t0) / 2200;
      if (k >= 1) this.banner = null;
      else {
        const a = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
        const pop = k < 0.15 ? 0.7 + 0.3 * (k / 0.15) : 1;
        c.globalAlpha = a;
        c.fillStyle = 'rgba(30,12,4,0.85)';
        c.beginPath();
        // roundRect eski WebView'larda yo'q — oddiy to'rtburchak zaxira
        if (c.roundRect) c.roundRect(30, 300, WORLD_W - 60, 92, 18);
        else c.rect(30, 300, WORLD_W - 60, 92);
        c.fill();
        c.strokeStyle = '#f5c84a';
        c.lineWidth = 2;
        c.stroke();
        this.drawItem(c, Math.min(this.banner.t, TOP), 82, 346, 0, 0.62 * pop);
        c.fillStyle = '#ffe9b0';
        c.font = '900 18px system-ui, sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText(this.banner.text, 132, 346, WORLD_W - 180);
        c.globalAlpha = 1;
      }
    }
  }

  private drawItem(c: CanvasRenderingContext2D, t: number, x: number, y: number, a: number, scale: number): void {
    const r = TIERS[t].r * scale;
    const spr = this.sprite(t);
    const full = r * 2 * (1 + SPRITE_PAD * 2);
    c.save();
    c.translate(x, y);
    // somsa va un qopchasi dumalamasin (tik turgani chiroyliroq), qolganlari sekin aylanadi
    if (t !== 1 && !(t >= 6 && t <= 8)) c.rotate(a);
    else c.rotate(Math.max(-0.35, Math.min(0.35, a * 0.15)));
    c.drawImage(spr, -full / 2, -full / 2, full, full);
    c.restore();
  }

  // ------------------------------------------------------------------ HUD, pauza, natija

  private updateHud(): void {
    const g = this.game;
    if (!g) return;
    const sc = this.ui.querySelector<HTMLElement>('#s-score');
    if (sc) sc.textContent = fmtNum(g.score);
    const nx = this.ui.querySelector<HTMLImageElement>('#s-next');
    if (nx) nx.src = this.iconUrl(g.next, 40);
  }

  private showPause = (): void => {
    if (!this.game || this.game.over) return;
    this.paused = true;
    this.save();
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
      restart: () => this.start(this.mode, false),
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
    const g = this.game!;
    const mode = this.mode;
    telegram.closingConfirmation(false);
    writeSave(mode, null);
    sfx.lose();
    telegram.haptic('error');
    const today = tashkentToday();
    const prev = mode === 'daily' ? (progress.data.daily[today] ?? 0) : progress.data.best;
    recordGame(mode === 'daily' ? today : null, g.score);
    const record = g.score > prev && g.score > 0;
    setTimeout(() => {
      if (!this.alive || this.game !== g) return;
      overlay(
        this.ui,
        `<h2>${record ? 'Yangi rekord! 🎉' : 'Qozon to‘ldi'}</h2>
         <div class="sm-best"><img src="${this.iconUrl(g.best, 72)}" alt="" /><span>Eng zo‘r taom:<br/><b>${esc(TIERS[g.best].name)}</b></span></div>
         <div class="stats">
           <div><b>${fmtNum(g.score)}</b><span>ochko</span></div>
           <div><b>${fmtTime(g.time / 1000)}</b><span>vaqt</span></div>
           <div><b id="rank">…</b><span>o‘rin</span></div>
         </div>
         <div class="menu">
           <button class="btn primary" data-act="again">↻ Yana o‘ynash</button>
           <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
           <button class="btn ghost" data-act="menu">☰ Menyu</button>
         </div>`,
      );
      telegram.backButton(this.showMenu);
      bind(this.ui, {
        again: () => {
          closeOverlay(this.ui);
          this.start(mode, false);
        },
        menu: this.showMenu,
        share: () =>
          telegram.share(
            deepLink(mode === 'daily' ? 'somsa_daily' : 'somsa'),
            `🥟 Chitir somsa: ${fmtNum(g.score)} ochko, ${TIERS[g.best].name}gacha yetdim! Sen-chi? 🔥`,
          ),
      });
      void this.submit(g, mode);
    }, 700);
  }

  private async submit(g: SomsaGame, mode: Mode): Promise<void> {
    const rankEl = this.ui.querySelector('#rank');
    const timeMs = Math.min(MAX_TIME_MS, Math.round(g.time));
    if (!inTelegram || g.score === 0 || timeMs < 3000) {
      if (rankEl) rankEl.textContent = '—';
      return;
    }
    const daily = mode === 'daily' ? (g.mode.startsWith('daily:') ? g.mode.slice(6) : tashkentToday()) : undefined;
    const res = await api.submitScore({ game: GAME_ID, level: daily ? 0 : 1, daily, score: g.score, timeMs, stars: 0, cleared: 0 });
    if (rankEl?.isConnected) rankEl.textContent = res?.rank ? `#${res.rank}` : '—';
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new SomsaApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
