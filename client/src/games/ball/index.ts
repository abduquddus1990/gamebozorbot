/* Ball ×3 Breakout — katalog ichidagi o'yin moduli. Katalog `mount()` ni chaqiradi, chiqishda `destroy()`. */
import { Application, Graphics, type Texture } from 'pixi.js';
import { Game, type GameResult, type HudState } from './game/Game';
import { makePowerUpTextures } from './game/PowerUps';
import { LEVEL_COUNT, makeDailyLevel, makeLevels, type LevelDef } from './levels';
import { progress, recordResult } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { tashkentToday } from '../../shared/rng';
import { isAdmin } from '../../shared/admin';
import { deepLink } from '../../shared/env';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render, starsHtml } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'ball';
const BG = 0x121214;
const LEVELS = makeLevels();

class BallApp implements GameHandle {
  private app = new Application();
  private ballTex!: Texture;
  private puTex!: Texture[];
  private game: Game | null = null;
  private current: LevelDef | null = null;
  private boardTab: 'daily' | 'level' = 'daily';
  private alive = true;

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  async init(): Promise<void> {
    await this.app.init({
      resizeTo: this.ctx.stage,
      background: BG,
      antialias: false,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
      powerPreference: 'high-performance',
    });
    this.ctx.stage.appendChild(this.app.canvas);

    const g = new Graphics().circle(0, 0, 8).fill(0xffffff);
    this.ballTex = this.app.renderer.generateTexture({ target: g, antialias: true });
    g.destroy();
    this.puTex = makePowerUpTextures(this.app.renderer);

    void progress.syncCloud().then((changed) => {
      if (changed && this.alive && !this.game && this.ui.querySelector('.logo')) this.showMenu();
    });

    if (this.ctx.param === 'daily') void this.startLevel(makeDailyLevel(tashkentToday()));
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    if (this.game && !this.game.isPaused) this.showPause();
  }

  destroy(): void {
    this.alive = false;
    this.stopGame();
    telegram.backButton(null);
    this.ui.innerHTML = '';
    this.ballTex?.destroy(true);
    this.puTex?.forEach((t) => t.destroy(true));
    // removeView: canvas DOM'dan olinadi; teksturalar GPU xotirasidan bo'shatiladi
    this.app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
  }

  private stopGame(): void {
    this.game?.destroy();
    this.game = null;
    telegram.closingConfirmation(false);
  }

  // ===================================================================== ekranlar

  private showMenu = (): void => {
    this.stopGame();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const totalStars = Object.values(p.stars).reduce((a, b) => a + b, 0);
    const next = Math.min(p.unlocked, LEVEL_COUNT);
    render(
      this.ui,
      `
      <div class="head"><button class="icon" data-act="exit">‹</button></div>
      <div class="logo">
        <div class="logo-balls"><i></i><i></i><i></i></div>
        <h1>BALL <b>×3</b><br/>BREAKOUT</h1>
        <p class="sub">⭐ ${totalStars} / ${LEVEL_COUNT * 3}</p>
      </div>
      <div class="menu">
        <button class="btn primary" data-act="play">▶ O'ynash · ${next}-daraja</button>
        <button class="btn" data-act="levels">🗂 Darajalar</button>
        <button class="btn gold" data-act="daily">📅 Kunlik challenge</button>
        <button class="btn" data-act="board">🏆 Reyting</button>
        <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
      </div>
      <p class="hint">Barmoqni chapga-o‘ngga sur — platforma yuradi. Bosib qo‘yib yubor — to‘p uchadi.</p>`,
    );
    bind(this.ui, {
      exit: this.ctx.exit,
      play: () => this.startLevel(LEVELS[next - 1]),
      levels: this.showLevels,
      daily: () => this.startLevel(makeDailyLevel(tashkentToday())),
      board: () => this.showBoard(),
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        this.showMenu();
      },
    });
  };

  private showLevels = (): void => {
    telegram.backButton(this.showMenu);
    const p = progress.data;
    const tiles = LEVELS.map((l) => {
      const locked = l.id > p.unlocked && !isAdmin(); // admin uchun hammasi ochiq
      const s = p.stars[String(l.id)] ?? 0;
      return `<button class="tile ${locked ? 'locked' : ''}" data-lvl="${l.id}" ${locked ? 'disabled' : ''}>
        <span class="num">${locked ? '🔒' : l.id}</span>
        <span class="stars">${locked ? '' : starsHtml(s)}</span>
      </button>`;
    }).join('');
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Darajalar</h2></div>
       ${isAdmin() ? '<p class="muted">👑 Admin: barcha darajalar ochiq</p>' : ''}
       <div class="grid">${tiles}</div>`,
    );
    bind(this.ui, { back: this.showMenu });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-lvl]').forEach((b) =>
      b.addEventListener('click', () => this.startLevel(LEVELS[Number(b.dataset.lvl) - 1])),
    );
  };

  private async showBoard(): Promise<void> {
    this.stopGame();
    telegram.backButton(this.showMenu);
    const lvl = Math.min(progress.data.unlocked, LEVEL_COUNT);
    const today = tashkentToday();
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs">
         <button class="${this.boardTab === 'daily' ? 'on' : ''}" data-act="tdaily">📅 Bugun</button>
         <button class="${this.boardTab === 'level' ? 'on' : ''}" data-act="tlevel">🗂 ${lvl}-daraja</button>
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

  private async startLevel(def: LevelDef): Promise<void> {
    unlockAudio();
    this.stopGame();
    this.current = def;
    render(
      this.ui,
      `<div class="hud">
        <div class="hud-l"><button class="icon small" data-act="pause">❚❚</button><span class="lvl">${esc(def.name)}</span></div>
        <div class="hud-c"><span id="h-score">0</span></div>
        <div class="hud-r"><span id="h-lives"></span></div>
      </div>
      <div class="hud2"><span id="h-balls">● 1</span><span id="h-fx"></span><span id="h-time">0:00</span></div>
      <div class="toast" id="toast">${def.daily ? 'Kunlik challenge' : `${def.id}-daraja`}<br/><small>Bosing — boshlash</small></div>`,
      'screen game',
    );
    bind(this.ui, { pause: this.showPause });
    telegram.backButton(this.showPause);

    const $ = (id: string) => this.ui.querySelector<HTMLElement>('#' + id)!;
    const hScore = $('h-score');
    const hLives = $('h-lives');
    const hBalls = $('h-balls');
    const hTime = $('h-time');
    const hFx = $('h-fx');
    const toast = $('toast');
    let lastLives = -1;

    const game = new Game(
      this.app,
      this.ballTex,
      this.puTex,
      {
        onHud(s: HudState) {
          hScore.textContent = fmtNum(s.score);
          if (s.lives !== lastLives) {
            lastLives = s.lives;
            hLives.textContent = '♥'.repeat(Math.max(0, s.lives));
          }
          hBalls.textContent = `● ${s.balls}`;
          hTime.textContent = fmtTime(s.time);
          hFx.textContent =
            (s.fire > 0 ? `★ ${Math.ceil(s.fire)}s ` : '') +
            (s.wide > 0 ? `↔ ${Math.ceil(s.wide)}s ` : '') +
            (s.shrink > 0 ? `→← ${Math.ceil(s.shrink)}s ` : '') +
            (s.magnet > 0 ? `🧲 ${Math.ceil(s.magnet)}s — qo‘yib yubor!` : '');
          if (s.time > 0 && toast.style.display !== 'none') toast.style.display = 'none';
        },
        onEnd: (r) => void this.showResult(def, r),
        onQuality(q) {
          progress.data.quality = q;
          progress.save();
        },
      },
      progress.data.quality,
    );
    this.game = game;
    await game.load(def);
    // Faqat `npm run dev` rejimida: konsoldan sinash uchun (prod build'ga kirmaydi)
    if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
  }

  private showPause = (): void => {
    if (!this.game) return;
    this.game.pause();
    suspendAudio();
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
      restart: () => this.current && this.startLevel(this.current),
      menu: this.showMenu,
    });
  };

  private resume = (): void => {
    closeOverlay(this.ui);
    unlockAudio();
    this.game?.resume();
    telegram.backButton(this.showPause);
  };

  private async showResult(def: LevelDef, r: GameResult): Promise<void> {
    if (!this.alive) return;
    if (!def.daily) recordResult(def.id, r.win ? r.stars : 0, r.score);
    const hasNext = !def.daily && r.win && def.id < LEVEL_COUNT;
    overlay(
      this.ui,
      `<h2>${r.win ? 'Barakalla! 🎉' : 'Jonlar tugadi'}</h2>
       ${r.win ? `<div class="big-stars">${starsHtml(r.stars)}</div>` : `<p class="muted">${Math.round(r.cleared * 100)}% tozalandi</p>`}
       <div class="stats">
         <div><b>${fmtNum(r.score)}</b><span>ball</span></div>
         <div><b>${fmtTime(r.timeMs / 1000)}</b><span>vaqt</span></div>
         <div><b id="rank">…</b><span>o‘rin</span></div>
       </div>
       <div class="menu">
         ${hasNext ? `<button class="btn primary" data-act="next">▶ Keyingi daraja</button>` : ''}
         <button class="btn ${hasNext ? '' : 'primary'}" data-act="again">↻ Yana o‘ynash</button>
         <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
         <button class="btn ghost" data-act="menu">☰ Menyu</button>
       </div>`,
    );
    telegram.backButton(this.showMenu);
    bind(this.ui, {
      next: () => this.startLevel(LEVELS[def.id]),
      again: () => this.startLevel(def),
      menu: this.showMenu,
      share: () =>
        telegram.share(
          deepLink(def.daily ? 'ball_daily' : 'ball'),
          `Ball ×3 Breakout: ${def.daily ? 'kunlik challenge' : def.id + '-daraja'} — ${fmtNum(r.score)} ball! Meni yenga olasanmi? 🔥`,
        ),
    });

    const rankEl = this.ui.querySelector('#rank');
    if (!inTelegram || (!r.win && r.score === 0)) {
      if (rankEl) rankEl.textContent = '—';
      return;
    }
    const res = await api.submitScore({
      game: GAME_ID,
      level: def.daily ? 0 : def.id,
      daily: def.daily,
      score: r.score,
      timeMs: r.timeMs,
      stars: r.stars,
      cleared: Math.round(r.cleared * 1000) / 1000,
    });
    if (rankEl?.isConnected) rankEl.textContent = res?.rank ? `#${res.rank}` : '—';
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const b = new BallApp(ctx);
    await b.init();
    return b;
  },
};

export const mount = mod.mount;
