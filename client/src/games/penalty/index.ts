/* Penalti — ikki rol: zarba (barmoq surish) va darvozabon (bosish). Canvas 2D, kutubxonasiz. */
import './penalty.css';
import {
  GOAL,
  LEAGUES,
  MATCHES,
  ME,
  MY_DIVE,
  Match,
  SPOT,
  WORLD_H,
  WORLD_W,
  aiDive,
  aiShot,
  clampDive,
  keeperPose,
  opponentOf,
  resolve,
  shotFromSwipe,
  type Dive,
  type Outcome,
  type Shot,
  type Team,
} from './logic';
import { badgeStyle, drawBall, drawBoard, drawCrowd, drawGoal, drawKeeper, drawPosts, drawShooter, makeCrowd, sceneCanvas, type Fan } from './art';
import { progress, recordMatch } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { tashkentToday } from '../../shared/rng';
import { deepLink } from '../../shared/env';
import { isAdmin } from '../../shared/admin';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render, starsHtml } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'penalty';
const MAX_TIME_MS = 3600 * 1000;

type Phase = 'intro' | 'aim' | 'runup' | 'fly' | 'after' | 'end';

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
  y: number;
  t0: number;
  size: number;
  color: string;
}

const OUT_TEXT: Record<Outcome, string> = {
  goal: 'GOOOL!',
  saved: 'Qaytardi!',
  post: 'Shtanga!',
  over: 'Darvozadan oshdi',
  wide: 'Yonidan o‘tdi',
};

class PenaltyApp implements GameHandle {
  private canvas: HTMLCanvasElement | null = null;
  private c: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private last = 0;
  private paused = false;
  private alive = true;
  private boardTab: 'daily' | 'final' = 'daily';

  // ekran
  private cw = 360;
  private ch = 640;
  private dpr = 1;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private scene: HTMLCanvasElement | null = null;
  private fans: Fan[] = [];

  // o'yin
  private match: Match | null = null;
  private day: string | null = null;
  private phase: Phase = 'intro';
  private phaseAt = 0;
  private shot: Shot | null = null;
  private dive: Dive | null = null;
  private outcome: Outcome = 'goal';
  private kickAt = 0;
  private runupDur = 1.2;
  private tapAt = 0;
  private pts: { x: number; y: number; t: number }[] = [];
  private swiping = false;
  private startedAt = 0;
  private kicks = 0;

  // effektlar
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private excite = 0;
  private shake = 0;
  private postShake = 0;
  private goalFlash = 0;
  private savePoint: { x: number; y: number; vx: number; vy: number } | null = null;

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud().then((changed) => {
      if (changed && this.alive && !this.match && this.ui.querySelector('.pn-logo')) this.showMenu();
    });
    if (this.ctx.param === 'daily') this.start(0);
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    if (this.match && this.phase !== 'end' && !this.paused) this.showPause();
  }

  destroy(): void {
    this.alive = false;
    this.stop();
    telegram.backButton(null);
    this.ui.innerHTML = '';
  }

  // ===================================================================== menyular

  private nextLevel(): number {
    return Math.min(MATCHES, progress.data.unlocked);
  }

  private showMenu = (): void => {
    this.stop();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const today = tashkentToday();
    const lvl = this.nextLevel();
    const lg = LEAGUES[Math.floor((lvl - 1) / 3)];
    const opp = opponentOf(lvl);
    const stars = Object.values(p.stars).reduce((a, b) => a + b, 0);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="pn-logo">
         <div class="pn-hero"><span class="pn-net"></span><span class="pn-ball">⚽</span></div>
         <h1>PENALTI</h1>
         <p class="sub">⭐ ${stars}/36 · ⚽ ${p.goals} gol</p>
       </div>
       <div class="menu">
         <button class="btn primary" data-act="play">▶ ${lg.icon} ${esc(lg.name)} · <span class="pn-chip" style="${badgeStyle(opp)}"></span> ${esc(opp.name)}</button>
         <button class="btn" data-act="levels">🏟 Turnir jadvali</button>
         <button class="btn gold" data-act="daily">📅 Kunlik challenge${p.daily[today] ? ` · ${fmtNum(p.daily[today])}` : ''}</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint"><b>Zarba:</b> barmoqni to‘pdan darvozadagi nishonga sur. Tez sursang — kuchli, lekin aniqligi pasayadi; yoy chizsang — qayrilma.<br/><b>Darvozabon:</b> to‘p qayerga uchsa, o‘sha joyga bos.</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('pn-bg');
    bind(this.ui, {
      exit: this.ctx.exit,
      play: () => this.start(lvl),
      levels: this.showLevels,
      daily: () => this.start(0),
      board: () => void this.showBoard(),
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
    const html = LEAGUES.map((lg, li) => {
      const tiles = lg.teams
        .map((t, k) => {
          const lvl = li * 3 + k + 1;
          const locked = lvl > p.unlocked && !isAdmin();
          const s = p.stars[String(lvl)] ?? 0;
          return `<button class="tile pn-tile ${locked ? 'locked' : ''}" data-lvl="${lvl}" ${locked ? 'disabled' : ''}>
            <span class="pn-badge" style="${badgeStyle(t)}"></span>
            <span class="pn-tn">${locked ? '🔒' : esc(t.name)}</span>
            <span class="stars">${locked ? '' : starsHtml(s)}</span></button>`;
        })
        .join('');
      return `<h3 class="pn-league">${lg.icon} ${esc(lg.name)}</h3><div class="pn-grid">${tiles}</div>`;
    }).join('');
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Turnir jadvali</h2></div>
       ${isAdmin() ? '<p class="muted">👑 Admin: barcha o‘yinlar ochiq</p>' : ''}
       ${html}`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('pn-bg');
    bind(this.ui, { back: this.showMenu });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-lvl]').forEach((b) => b.addEventListener('click', () => this.start(Number(b.dataset.lvl))));
  };

  private async showBoard(): Promise<void> {
    telegram.backButton(this.showMenu);
    const today = tashkentToday();
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs">
         <button class="${this.boardTab === 'daily' ? 'on' : ''}" data-act="tdaily">📅 Bugun</button>
         <button class="${this.boardTab === 'final' ? 'on' : ''}" data-act="tfinal">🌍 Jahon finali</button>
       </div>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('pn-bg');
    bind(this.ui, {
      back: this.showMenu,
      tdaily: () => ((this.boardTab = 'daily'), void this.showBoard()),
      tfinal: () => ((this.boardTab = 'final'), void this.showBoard()),
    });
    const box = this.ui.querySelector('.board')!;
    if (!inTelegram) {
      box.innerHTML = `<p class="muted">Reyting faqat Telegram ichida ochilganda ishlaydi.</p>`;
      return;
    }
    const data: Board | null = await api.leaderboard(GAME_ID, this.boardTab === 'daily' ? { daily: today } : { level: MATCHES });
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

  private start(level: number): void {
    unlockAudio();
    this.stop();
    this.day = level === 0 ? tashkentToday() : null;
    const m = Match.forLevel(level, this.day ?? undefined);
    this.match = m;
    this.paused = false;
    this.kicks = 0;
    this.fans = makeCrowd(ME, m.opp, level * 7 + 3);

    render(
      this.ui,
      `<div class="hud pn-hud">
         <button class="icon small" data-act="pause">❚❚</button>
         <div class="pn-score">
           <div class="pn-row"><span class="pn-chip" style="${badgeStyle(ME)}"></span><b class="pn-name">${esc(ME.name)}</b><span class="pn-dots" id="d-me"></span><b class="pn-g" id="g-me">0</b></div>
           <div class="pn-row"><span class="pn-chip" style="${badgeStyle(m.opp)}"></span><b class="pn-name">${esc(m.opp.name)}</b><span class="pn-dots" id="d-them"></span><b class="pn-g" id="g-them">0</b></div>
         </div>
         <div class="pn-pts"><small>ochko</small><b id="p-score">0</b></div>
       </div>
       <div class="pn-hint" id="p-hint"></div>`,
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
    this.setPhase('intro');
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.showIntro();
    if (import.meta.env.DEV) (window as unknown as { __penalty: unknown }).__penalty = { app: this, match: m };
  }

  private showIntro(): void {
    const m = this.match!;
    const lg = m.league;
    const num = m.level ? `${((m.level - 1) % 3) + 1}-o‘yin` : 'Bugungi raqib';
    overlay(
      this.ui,
      `<p class="pn-lg">${lg.icon} ${esc(lg.name)} · ${num}</p>
       <div class="pn-vs">
         <div><span class="pn-badge big" style="${badgeStyle(ME)}"></span><b>${esc(ME.name)}</b></div>
         <i>VS</i>
         <div><span class="pn-badge big" style="${badgeStyle(m.opp)}"></span><b>${esc(m.opp.name)}</b></div>
       </div>
       <p class="muted">5 tadan zarba. Teng bo‘lsa — birinchi xatogacha.</p>
       <div class="menu"><button class="btn primary" data-act="go">⚽ Boshlash</button></div>`,
    );
    telegram.backButton(this.showMenu);
    bind(this.ui, {
      go: () => {
        closeOverlay(this.ui);
        telegram.backButton(this.showPause);
        this.startedAt = performance.now();
        this.nextKick();
      },
    });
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
    this.match = null;
    this.particles = [];
    this.popups = [];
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
    this.scale = Math.min(this.cw / WORLD_W, this.ch / WORLD_H);
    this.ox = (this.cw - WORLD_W * this.scale) / 2;
    // tor ekranlarda ortiqcha joy tepaga (tribuna) ketadi — darvoza barmoqqa yaqinroq
    this.oy = Math.max(0, this.ch - WORLD_H * this.scale);
    this.scene = sceneCanvas(cv.width, cv.height, this.scale * this.dpr, this.ox * this.dpr, this.oy * this.dpr);
  }

  private onResize = (): void => {
    requestAnimationFrame(() => this.canvas && this.layout());
  };

  private world(e: PointerEvent): { x: number; y: number } {
    const b = this.canvas!.getBoundingClientRect();
    return { x: (e.clientX - b.left - this.ox) / this.scale, y: (e.clientY - b.top - this.oy) / this.scale };
  }

  // ------------------------------------------------------------------ bosqichlar

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseAt = performance.now();
    const hint = this.ui.querySelector<HTMLElement>('#p-hint');
    if (!hint) return;
    hint.textContent =
      p === 'aim' ? (this.kicks < 2 ? '👆 Barmoqni to‘pdan darvozaga sur' : '') : p === 'runup' ? (this.kicks < 4 ? '🧤 To‘p uchadigan joyga bos!' : '') : '';
    hint.className = 'pn-hint' + (hint.textContent ? ' on' : '');
  }

  private nextKick(): void {
    const m = this.match!;
    if (m.result !== null) {
      this.endMatch();
      return;
    }
    this.shot = null;
    this.dive = null;
    this.savePoint = null;
    this.tapAt = 0;
    this.pts = [];
    if (m.turn === 'shoot') {
      this.setPhase('aim');
      sfx.whistle();
    } else {
      this.runupDur = 0.9 + m.rnd() * 0.7;
      this.setPhase('runup');
      sfx.whistle();
    }
    if (m.suddenDeath && m.me.length === m.them.length) this.popups.push({ text: 'Oltin gol seriyasi!', y: 150, t0: performance.now(), size: 22, color: '#ffd23f' });
  }

  private kick(s: Shot, d: Dive | null, now: number): void {
    this.shot = s;
    this.dive = d;
    this.kickAt = now;
    this.outcome = resolve(s, d);
    this.kicks++;
    this.setPhase('fly');
    sfx.kick(s.power);
    telegram.haptic('medium');
    telegram.closingConfirmation(true);
  }

  private onArrive(now: number): void {
    const m = this.match!;
    const s = this.shot!;
    const o = this.outcome;
    const mine = m.turn === 'shoot';
    const pts = mine ? m.recordShot(s, o) : m.recordSave(o);
    const pose = keeperPose(this.dive, s.T);
    if (o === 'saved' || o === 'post') {
      const away = Math.sign(s.x - pose.x) || 1;
      this.savePoint = { x: s.x, y: s.y, vx: (o === 'post' ? -away : away) * (60 + Math.random() * 60), vy: 120 + Math.random() * 80 };
    }
    let text = OUT_TEXT[o];
    let color = '#ffffff';
    let size = 30;
    if (mine) {
      if (o === 'goal') {
        color = '#ffd23f';
        size = 48;
        this.celebrate(now, ME);
        sfx.goal();
        telegram.haptic('success');
      } else {
        color = '#ff8a8a';
        if (o === 'post') sfx.post();
        sfx.groan();
        telegram.haptic('error');
      }
    } else if (o === 'saved') {
      text = 'SEYV! 🧤';
      color = '#7cff9a';
      size = 44;
      this.celebrate(now, ME);
      sfx.goal();
      telegram.haptic('success');
    } else if (o === 'goal') {
      text = 'Gol…';
      color = '#ff8a8a';
      this.excite = 0.5;
      sfx.groan();
      telegram.haptic('error');
    } else {
      text = o === 'post' ? 'Shtanga! Omad!' : 'Xato qildi!';
      color = '#7cff9a';
      if (o === 'post') sfx.post();
      sfx.groan();
      telegram.haptic('light');
    }
    if (o === 'goal') {
      this.goalFlash = 1.6;
      this.shake = 0.35;
    }
    if (o === 'post') this.postShake = 0.5;
    this.popups.push({ text, y: 140, t0: now, size, color });
    pts.labels.forEach((l, i) => this.popups.push({ text: l, y: 180 + i * 26, t0: now + 250 + i * 200, size: 18, color: '#8af0ff' }));
    if (pts.gained) this.popups.push({ text: `+${pts.gained}`, y: 340, t0: now + 100, size: 20, color: '#ffffff' });
    this.updateHud();
    this.setPhase('after');
  }

  private celebrate(now: number, t: Team): void {
    this.excite = 1;
    const cols = [t.c1, t.c2, '#ffd23f', '#ffffff', '#ff5d8f'];
    for (let k = 0; k < 90 && this.particles.length < 300; k++) {
      const left = k % 2 === 0;
      this.particles.push({
        x: left ? -5 : WORLD_W + 5,
        y: 200 + Math.random() * 120,
        vx: (left ? 1 : -1) * (80 + Math.random() * 160),
        vy: -180 - Math.random() * 160,
        t0: now + Math.random() * 300,
        life: 1600 + Math.random() * 800,
        color: cols[k % cols.length],
        size: 2.5 + Math.random() * 2.5,
      });
    }
  }

  // ------------------------------------------------------------------ boshqaruv

  private onDown = (e: PointerEvent): void => {
    e.preventDefault();
    if (!this.match || this.paused) return;
    unlockAudio();
    const p = this.world(e);
    const now = performance.now();
    if (this.phase === 'aim') {
      // to'p atrofidan boshlash shart emas — pastki yarmidan istalgan joydan surish mumkin
      if (p.y < GOAL.GROUND + 40) return;
      this.swiping = true;
      this.pts = [{ x: p.x, y: p.y, t: now }];
    } else if ((this.phase === 'runup' || this.phase === 'fly') && !this.tapAt && this.match.turn === 'keep') {
      this.tapAt = now;
      const c = clampDive(p.x, p.y + 12);
      const start = this.phase === 'fly' ? (now - this.kickAt) / 1000 : 0;
      this.dive = { x: c.x, y: c.y, start, dur: MY_DIVE };
      telegram.haptic('light');
      if (this.phase === 'fly' && this.shot) this.outcome = resolve(this.shot, this.dive);
    } else if (this.phase === 'after' && now - this.phaseAt > 500) {
      this.nextKick();
    }
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.swiping) return;
    const p = this.world(e);
    this.pts.push({ x: p.x, y: p.y, t: performance.now() });
    if (this.pts.length > 60) this.pts.splice(1, 1);
  };

  private onUp = (): void => {
    if (!this.swiping) return;
    this.swiping = false;
    if (this.phase !== 'aim' || !this.match) return;
    // barmoq to'xtagan joy — nishon (surish pastki yarmidan istalgan joydan boshlanishi mumkin)
    const s = shotFromSwipe(this.pts, this.match.rnd);
    this.pts = [];
    if (!s) return;
    this.kick(s, aiDive(this.match.league, s, this.match.rnd), performance.now());
  };

  // ------------------------------------------------------------------ sikl

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.match || !this.c) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.paused) {
      this.kickAt += dt * 1000;
      this.phaseAt += dt * 1000;
      if (this.tapAt) this.tapAt += dt * 1000;
    } else {
      this.tick(now);
    }
    this.excite = Math.max(0, this.excite - dt * 0.35);
    this.shake = Math.max(0, this.shake - dt);
    this.postShake = Math.max(0, this.postShake - dt);
    this.goalFlash = Math.max(0, this.goalFlash - dt);
    this.draw(now);
  };

  private tick(now: number): void {
    const m = this.match!;
    const age = (now - this.phaseAt) / 1000;
    if (this.phase === 'runup' && age >= this.runupDur) {
      const s = aiShot(m.league, m.rnd);
      let d: Dive | null = null;
      if (this.dive) d = { ...this.dive, start: (this.tapAt - now) / 1000 };
      this.kick(s, d, now);
    } else if (this.phase === 'fly' && this.shot && (now - this.kickAt) / 1000 >= this.shot.T) {
      this.onArrive(now);
    } else if (this.phase === 'after' && age >= 1.9) {
      this.nextKick();
    }
  }

  /** To'p holati: u = t/T (1 — darvoza tekisligi). */
  private ballAt(s: Shot, u: number): { x: number; y: number; r: number; gy: number; gx: number } {
    const p = u <= 1 ? 1 - Math.pow(1 - u, 1.3) : 1;
    const gx = SPOT.x + (s.x - SPOT.x) * p + s.curve * 42 * Math.sin(Math.PI * p);
    const gy = SPOT.y + (GOAL.GROUND - SPOT.y) * p;
    const h = (GOAL.GROUND - s.y) * p + 14 * Math.sin(Math.PI * p) * (1 - s.power * 0.6);
    return { x: gx, y: gy - h, r: 14 + (6 - 14) * p, gy, gx };
  }

  private draw(now: number): void {
    const c = this.c!;
    const m = this.match!;
    const t = now / 1000;
    const d = this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.scene!, 0, 0);
    const shx = this.shake > 0 ? (Math.random() - 0.5) * 8 * this.shake : 0;
    const s = this.scale * d;
    c.setTransform(s, 0, 0, s, (this.ox + shx) * d, this.oy * d);
    const L = -this.ox / this.scale - 2;
    const R = (this.cw - this.ox) / this.scale + 2;

    drawCrowd(c, this.fans, t, this.excite, this.excite > 0.3);
    drawBoard(c, t, this.goalFlash, L, R);

    const shot = this.shot;
    const ft = this.phase === 'fly' || this.phase === 'after' ? (now - this.kickAt) / 1000 : 0;
    const u = shot ? ft / shot.T : 0;
    const scored = this.outcome === 'goal' && u >= 1;
    drawGoal(c, scored && shot ? { x: shot.x, y: shot.y, k: Math.max(0, 1 - (u - 1) * 0.6) * Math.min(1, (u - 1) * 6) } : null);

    // darvozabon (sening jamoang darvozada turganda — sening ranglaring)
    const shooterMine = this.phase === 'fly' || this.phase === 'after' || this.phase === 'end' ? this.lastShooterMine() : m.turn === 'shoot';
    const kt = this.phase === 'runup' ? (this.tapAt ? (now - this.tapAt) / 1000 : -1) : shot ? Math.min(ft, shot.T + 0.8) : 0;
    const kd = this.phase === 'runup' ? (this.dive ? { ...this.dive, start: 0 } : null) : this.dive;
    const pose = keeperPose(kd, kt);
    const ball = shot ? this.ballPos(shot, u, pose, now) : null;
    // to'p darvozabon orqasida (gol) bo'lsa — avval to'p
    if (ball && scored) drawBall(c, ball.x, ball.y, ball.r, t * 8);
    drawKeeper(c, pose.x, pose.y, pose.rot, shooterMine ? m.opp : ME, t, pose.k);
    drawPosts(c, this.postShake);

    // to'purar va to'p
    if (this.phase === 'runup') {
      const k = Math.min(1, (now - this.phaseAt) / 1000 / this.runupDur);
      drawShooter(c, 110 + (150 - 110) * k, 640 - (640 - 585) * k, 1.05, m.opp, k * this.runupDur, k > 0.85 ? (k - 0.85) / 0.15 : 0);
    } else {
      const kick = this.phase === 'fly' ? Math.max(0, 1 - ft * 3) : 0;
      drawShooter(c, 150, 585, 1.05, shooterMine ? ME : m.opp, 0, kick);
    }
    if (!shot) {
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath();
      c.ellipse(SPOT.x, SPOT.y + 12, 14, 4, 0, 0, Math.PI * 2);
      c.fill();
      drawBall(c, SPOT.x, SPOT.y, 14, 0);
      if (this.phase === 'aim') {
        // nishon halqasi
        const a = 0.5 + 0.5 * Math.sin(t * 5);
        c.strokeStyle = `rgba(255,255,255,${0.3 + a * 0.4})`;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(SPOT.x, SPOT.y, 22 + a * 5, 0, Math.PI * 2);
        c.stroke();
      }
    } else if (ball && !scored) {
      c.fillStyle = 'rgba(0,0,0,0.28)';
      c.beginPath();
      c.ellipse(ball.gx, ball.gy + ball.r * 0.6, ball.r, ball.r * 0.3, 0, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = ball.a;
      drawBall(c, ball.x, ball.y, ball.r, t * (8 + shot.power * 14) * (shot.curve >= 0 ? 1 : -1));
      c.globalAlpha = 1;
    }

    // surish izi
    if (this.swiping && this.pts.length > 1) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const [w, col] of [
        [10, 'rgba(255,210,63,0.25)'],
        [4, 'rgba(255,255,255,0.9)'],
      ] as const) {
        c.strokeStyle = col;
        c.lineWidth = w;
        c.beginPath();
        this.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
        c.stroke();
      }
    }
    // darvozabon nishoni (bosilgan joy)
    if (m.turn === 'keep' && this.dive && this.phase !== 'after') {
      c.strokeStyle = 'rgba(198,255,61,0.8)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(this.dive.x, this.dive.y - 12, 8, 0, Math.PI * 2);
      c.stroke();
    }

    // zarrachalar
    for (const p of this.particles) {
      const k = (now - p.t0) / p.life;
      if (k < 0 || k >= 1) continue;
      const tt = (now - p.t0) / 1000;
      c.globalAlpha = 1 - k;
      c.fillStyle = p.color;
      c.save();
      c.translate(p.x + p.vx * tt, p.y + p.vy * tt + 260 * tt * tt);
      c.rotate(tt * 8 + p.size);
      c.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
      c.restore();
    }
    c.globalAlpha = 1;
    this.particles = this.particles.filter((p) => now - p.t0 < p.life);

    // yozuvlar
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const p of this.popups) {
      const k = (now - p.t0) / 1600;
      if (k < 0 || k >= 1) continue;
      const pop = k < 0.08 ? 0.4 + (k / 0.08) * 0.75 : k < 0.14 ? 1.15 - ((k - 0.08) / 0.06) * 0.15 : 1;
      c.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      c.font = `900 ${Math.round(p.size * pop)}px system-ui, sans-serif`;
      c.lineWidth = Math.max(4, p.size / 6);
      c.strokeStyle = 'rgba(8,12,40,0.9)';
      c.strokeText(p.text, WORLD_W / 2, p.y - k * 16);
      c.fillStyle = p.color;
      c.fillText(p.text, WORLD_W / 2, p.y - k * 16);
    }
    c.globalAlpha = 1;
    this.popups = this.popups.filter((p) => now - p.t0 < 1600);
  }

  private lastShooterMine(): boolean {
    const m = this.match!;
    // fly/after bosqichida: zarba hali yozilmagan (fly) yoki yozilgan (after)
    return this.phase === 'fly' ? m.turn === 'shoot' : m.me.length > m.them.length;
  }

  /** To'p o'rni: darvoza tekisligidan keyin — to'rga, qaytishga yoki tribunaga. */
  private ballPos(s: Shot, u: number, pose: { x: number; y: number }, now: number): { x: number; y: number; r: number; gx: number; gy: number; a: number } {
    if (u <= 1) return { ...this.ballAt(s, u), a: 1 };
    const e = (u - 1) * s.T; // soniya
    const o = this.outcome;
    if (o === 'goal') {
      const k = Math.min(1, e * 4);
      const fall = Math.min(1, Math.max(0, e - 0.2) * 2);
      return { x: s.x + (180 - s.x) * 0.06 * k, y: s.y - 10 * k + (GOAL.GROUND - 22 - (s.y - 10)) * fall * fall, r: 6 - k, gx: s.x, gy: GOAL.GROUND - 20, a: 1 };
    }
    if ((o === 'saved' || o === 'post') && this.savePoint) {
      const sp = this.savePoint;
      const x = sp.x + sp.vx * e;
      const y = sp.y + sp.vy * e * 0.4 + 260 * e * e * 0.3;
      const r = 6 + e * 6;
      void pose;
      void now;
      return { x, y: Math.min(y, GOAL.GROUND + e * 120), r, gx: x, gy: GOAL.GROUND + e * 130, a: 1 };
    }
    // oshib/yonidan ketdi — tribunaga
    const k = 1 + e * 1.4;
    const b = this.ballAt(s, 1);
    const dx = s.x - SPOT.x;
    return { x: b.x + dx * 0.35 * (k - 1), y: b.y - 60 * (k - 1), r: Math.max(2, 6 - (k - 1) * 4), gx: b.x, gy: GOAL.GROUND - 30, a: Math.max(0, 1 - (k - 1) * 1.2) };
  }

  // ------------------------------------------------------------------ HUD, pauza, natija

  private updateHud(): void {
    const m = this.match;
    if (!m) return;
    const dots = (arr: boolean[]) => {
      const n = Math.max(5, arr.length);
      return Array.from({ length: n }, (_, i) => `<i class="${i < arr.length ? (arr[i] ? 'g' : 'x') : ''}"></i>`).join('');
    };
    const set = (id: string, html: string) => {
      const el = this.ui.querySelector<HTMLElement>('#' + id);
      if (el) el.innerHTML = html;
    };
    set('d-me', dots(m.me));
    set('d-them', dots(m.them));
    set('g-me', String(m.goalsMe));
    set('g-them', String(m.goalsThem));
    set('p-score', fmtNum(m.score));
  }

  private showPause = (): void => {
    if (!this.match || this.phase === 'end' || this.phase === 'intro') return;
    this.paused = true;
    this.swiping = false;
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
      restart: () => this.start(this.match!.level),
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

  private endMatch(): void {
    const m = this.match!;
    this.setPhase('end');
    telegram.closingConfirmation(false);
    const { won, stars, bonus } = m.finish();
    const level = m.level;
    const record = recordMatch(level, this.day, stars, m.score, m.goalsMe);
    sfx.whistle(true);
    if (won) {
      setTimeout(() => sfx.win(), 700);
      this.celebrate(performance.now(), ME);
      telegram.haptic('success');
    } else {
      sfx.lose();
      telegram.haptic('error');
    }
    const timeMs = Math.min(MAX_TIME_MS, Math.round(performance.now() - this.startedAt));
    const hasNext = won && level > 0 && level < MATCHES;
    const champion = won && level === MATCHES;
    setTimeout(() => {
      if (!this.alive || this.match !== m) return;
      overlay(
        this.ui,
        `<h2>${champion ? '🏆 JAHON CHEMPIONI!' : won ? 'G‘alaba! 🎉' : 'Mag‘lubiyat'}</h2>
         <div class="pn-final"><span class="pn-badge" style="${badgeStyle(ME)}"></span><b>${m.goalsMe} : ${m.goalsThem}</b><span class="pn-badge" style="${badgeStyle(m.opp)}"></span></div>
         ${level > 0 ? `<div class="big-stars">${starsHtml(stars)}</div>` : ''}
         ${won && bonus ? `<p class="muted">G‘alaba bonusi +${fmtNum(bonus)}</p>` : ''}
         <div class="stats">
           <div><b>${fmtNum(m.score)}</b><span>${record ? 'rekord!' : 'ochko'}</span></div>
           <div><b>${m.saves}</b><span>seyv</span></div>
           <div><b id="rank">…</b><span>o‘rin</span></div>
         </div>
         <div class="menu">
           ${hasNext ? `<button class="btn primary" data-act="next">▶ Keyingi o‘yin · ${esc(opponentOf(level + 1).name)}</button>` : ''}
           <button class="btn ${hasNext ? '' : 'primary'}" data-act="again">↻ ${won ? 'Yana o‘ynash' : 'Qayta urinish'}</button>
           <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
           <button class="btn ghost" data-act="menu">☰ Menyu</button>
         </div>`,
      );
      telegram.backButton(this.showMenu);
      bind(this.ui, {
        next: () => this.start(level + 1),
        again: () => this.start(level),
        menu: this.showMenu,
        share: () =>
          telegram.share(
            deepLink(level === 0 ? 'penalty_daily' : 'penalty'),
            won
              ? `⚽ Penalti: ${m.opp.name}ni ${m.goalsMe}:${m.goalsThem} hisobida yutdim! ${champion ? 'Jahon chempioniman! 🏆' : 'Sen-chi?'}`
              : `⚽ Penalti: ${m.opp.name} bilan ${m.goalsMe}:${m.goalsThem}. Revansh kerak — sen ham sinab ko‘r!`,
          ),
      });
      void this.submit(m, stars, timeMs);
    }, 1300);
  }

  private async submit(m: Match, stars: number, timeMs: number): Promise<void> {
    const rankEl = this.ui.querySelector('#rank');
    if (!inTelegram || m.score === 0 || timeMs < 3000) {
      if (rankEl) rankEl.textContent = '—';
      return;
    }
    const res = await api.submitScore({ game: GAME_ID, level: m.level, daily: this.day ?? undefined, score: m.score, timeMs, stars, cleared: 0 });
    if (rankEl?.isConnected) rankEl.textContent = res?.rank ? `#${res.rank}` : '—';
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new PenaltyApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
