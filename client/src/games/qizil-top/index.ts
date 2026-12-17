/* Qizil To'p — katalog ichidagi o'yin moduli. Retro platformer, eski tugmali telefon ko'rinishida. */
import './qt.css';
import { World, type GameEvent, type Input, type Theme } from './world';
import { Renderer, SH, SW } from './render';
import { LEVELS } from './levels';
import { progress, recordResult } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, suspendAudio, tone, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { deepLink } from '../../shared/env';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render, starsHtml } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'qizil';
const DT = 1 / 120;

/** Tugmali telefon klaviaturasi: har bir tugma qaysi harakatni bosadi. */
const KEYS: { k: string; sub: string; act?: Partial<Input> }[] = [
  { k: '1', sub: '↖', act: { left: true, jump: true } },
  { k: '2', sub: '▲', act: { jump: true } },
  { k: '3', sub: '↗', act: { right: true, jump: true } },
  { k: '4', sub: '◀', act: { left: true } },
  { k: '5', sub: '▲', act: { jump: true } },
  { k: '6', sub: '▶', act: { right: true } },
  { k: '7', sub: '' },
  { k: '8', sub: '' },
  { k: '9', sub: '' },
  { k: '*', sub: '' },
  { k: '0', sub: '' },
  { k: '#', sub: '' },
];

/** Olamlar: har 4 daraja — yangi joy va yangi to'siq. */
const WORLDS: Record<Theme, { name: string; icon: string; tip: string }> = {
  city: { name: 'Shahar', icon: '🏙', tip: 'Tikan, jarlik va ustunlar' },
  cave: { name: 'G‘or', icon: '🦇', tip: 'Past tunnel — shiftdagi tikanga sakrama!' },
  sea: { name: 'Suv osti', icon: '🐠', tip: 'Suvda to‘p qalqiydi — sakrab chiq' },
  garden: { name: 'Batut bog‘i', icon: '🌳', tip: 'Batut seni baland otadi' },
  ice: { name: 'Muz tog‘lari', icon: '❄️', tip: 'Muzda to‘xtash qiyin — oldindan tormoz ber' },
  volcano: { name: 'Vulqon', icon: '🌋', tip: 'Lavaga tegma, dushmanlar tez!' },
};
const themeOf = (i: number): Theme => LEVELS[i].theme ?? 'city';

const sfx = {
  spring: () => tone(260, 0.18, 'square', 0.12, 0, 3),
  jump: () => tone(420, 0.07, 'square', 0.12, 0, 1.6),
  bounce: () => tone(220, 0.05, 'square', 0.08),
  ring: () => {
    tone(880, 0.07, 'square', 0.12);
    tone(1320, 0.09, 'square', 0.1, 0.06);
  },
  check: () => [523, 784].forEach((f, i) => tone(f, 0.09, 'square', 0.12, i * 0.07)),
  life: () => [659, 880, 1046].forEach((f, i) => tone(f, 0.08, 'square', 0.12, i * 0.06)),
  open: () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.08, 'triangle', 0.15, i * 0.07)),
  die: () => tone(500, 0.5, 'sawtooth', 0.15, 0, 0.2),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.12, 'square', 0.12, i * 0.09)),
  over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.2, 'triangle', 0.18, i * 0.16)),
};

class QizilTop implements GameHandle {
  private alive = true;
  private raf = 0;
  private world: World | null = null;
  private renderer: Renderer | null = null;
  private levelIdx = 0;
  private paused = false;
  private pressed = new Map<number, Partial<Input>>(); // pointerId -> harakat
  private keyboard: Input = { left: false, right: false, jump: false };
  private last = 0;
  private acc = 0;

  constructor(private ctx: GameContext) {}

  private get ui() {
    return this.ctx.ui;
  }

  init(): void {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    void progress.syncCloud().then((ch) => {
      if (ch && this.alive && !this.world && this.ui.querySelector('.qt-logo')) this.showMenu();
    });
    const lvl = Number(this.ctx.param);
    if (lvl >= 1 && lvl <= Math.min(progress.data.unlocked, LEVELS.length)) this.start(lvl - 1);
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    if (this.world && !this.paused && this.world.state === 'play') this.showPause();
  }

  destroy(): void {
    this.alive = false;
    this.stopLoop();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    telegram.backButton(null);
    telegram.closingConfirmation(false);
    this.ui.innerHTML = '';
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.world = null;
    this.renderer = null;
    this.pressed.clear();
  }

  // ===================================================================== menyu

  private showMenu = (): void => {
    this.stopLoop();
    telegram.closingConfirmation(false);
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const total = Object.values(p.stars).reduce((a, b) => a + b, 0);
    const next = Math.min(p.unlocked, LEVELS.length);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="qt-logo">
         <div class="qt-logo-ball"></div>
         <h1>QIZIL <b>TO‘P</b></h1>
         <p class="sub">${LEVELS.length} daraja · 6 olam · ⭐ ${total} / ${LEVELS.length * 3}</p>
       </div>
       <div class="menu">
         <button class="btn primary" data-act="play">▶ O'ynash · ${next}-daraja ${WORLDS[themeOf(next - 1)].icon}</button>
         <button class="btn" data-act="levels">🗂 Darajalar</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint">Barcha halqalarni yig‘ — darvoza ochiladi. Tikan va dushmanlardan ehtiyot bo‘l!</p>`,
      'screen qt-menu',
    );
    bind(this.ui, {
      exit: this.ctx.exit,
      play: () => this.start(next - 1),
      levels: this.showLevels,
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
    let html = '';
    LEVELS.forEach((l, i) => {
      const id = i + 1;
      const th = themeOf(i);
      if (i === 0 || themeOf(i - 1) !== th) {
        if (i) html += '</div>';
        const wd = WORLDS[th];
        html += `<div class="qt-world qt-w-${th}"><b>${wd.icon} ${esc(wd.name)}</b><small>${esc(wd.tip)}</small></div><div class="grid qt-grid">`;
      }
      const locked = id > p.unlocked;
      html += `<button class="tile ${locked ? 'locked' : ''}" data-lvl="${id}" ${locked ? 'disabled' : ''}>
        <span class="num">${locked ? '🔒' : id}</span>
        <span class="stars">${locked ? '' : starsHtml(p.stars[String(id)] ?? 0)}</span>
        <span class="lname">${esc(l.name)}</span>
      </button>`;
    });
    html += '</div>';
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Darajalar</h2></div>${html}`,
      'screen qt-menu',
    );
    bind(this.ui, { back: this.showMenu });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-lvl]').forEach((b) =>
      b.addEventListener('click', () => this.start(Number(b.dataset.lvl) - 1)),
    );
    this.ui.querySelector(`[data-lvl="${Math.min(p.unlocked, LEVELS.length)}"]`)?.scrollIntoView({ block: 'center' });
  };

  private async showBoard(): Promise<void> {
    telegram.backButton(this.showMenu);
    const lvl = Math.min(progress.data.unlocked, LEVELS.length);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting · ${lvl}-daraja</h2></div>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
      'screen qt-menu',
    );
    bind(this.ui, { back: this.showMenu });
    const box = this.ui.querySelector('.board')!;
    if (!inTelegram) {
      box.innerHTML = `<p class="muted">Reyting faqat Telegram ichida ochilganda ishlaydi.</p>`;
      return;
    }
    const data: Board | null = await api.leaderboard(GAME_ID, { level: lvl });
    if (!this.alive || !box.isConnected) return;
    if (!data) return void (box.innerHTML = `<p class="muted">Server bilan aloqa yo‘q.</p>`);
    if (!data.top.length) return void (box.innerHTML = `<p class="muted">Hali hech kim o‘tmagan — birinchi bo‘l! 🏁</p>`);
    const row = (r: { rank: number; name: string; score: number; timeMs: number }, me = false) =>
      `<div class="row ${me ? 'me' : ''}"><span class="rk">${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span>
       <span class="nm">${esc(r.name)}</span><span class="sc">${fmtNum(r.score)}</span>
       <span class="tm">${fmtTime(r.timeMs / 1000)}</span></div>`;
    box.innerHTML =
      data.top.map((r) => row(r, !!r.me)).join('') +
      (data.me && !data.top.some((r) => r.me) ? `<div class="sep">…</div>${row(data.me, true)}` : '');
  }

  // ===================================================================== o'yin

  private start(idx: number): void {
    unlockAudio();
    this.stopLoop();
    this.levelIdx = idx;
    const lvl = LEVELS[idx];
    const keys = KEYS.map(
      (key, i) =>
        `<button class="qt-key ${key.act ? 'on' : ''}" data-key="${i}" aria-label="${key.k}">
           <b>${key.k}</b><small>${key.sub}</small></button>`,
    ).join('');
    render(
      this.ui,
      `<div class="qt-phone">
         <div class="qt-top"><span class="qt-speaker"></span><span class="qt-brand">QIZIL TO‘P</span></div>
         <div class="qt-bezel"><canvas class="qt-screen" width="${SW}" height="${SH}"></canvas>
           <div class="qt-banner" id="qt-banner"><small>${WORLDS[themeOf(idx)].icon} ${esc(WORLDS[themeOf(idx)].name)}</small>${idx + 1}. ${esc(lvl.name)}${idx === 0 || themeOf(idx - 1) !== themeOf(idx) ? `<em>${esc(WORLDS[themeOf(idx)].tip)}</em>` : ''}</div></div>
         <div class="qt-soft">
           <button class="qt-softkey" data-act="pause">Pauza</button>
           <span class="qt-nav"></span>
           <button class="qt-softkey" data-act="mute">${settings.data.muted ? 'Ovoz: yo‘q' : 'Ovoz: bor'}</button>
         </div>
         <div class="qt-keys">${keys}</div>
       </div>`,
      'screen qt-game',
    );
    bind(this.ui, {
      pause: this.showPause,
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        const b = this.ui.querySelector('[data-act=mute]');
        if (b) b.textContent = settings.data.muted ? 'Ovoz: yo‘q' : 'Ovoz: bor';
      },
    });
    this.bindKeys();
    telegram.backButton(this.showPause);
    telegram.closingConfirmation(true);

    const world = new World(lvl);
    this.world = world;
    this.renderer = new Renderer(this.ui.querySelector<HTMLCanvasElement>('.qt-screen')!, world);
    this.paused = false;
    this.acc = 0;
    this.last = performance.now();
    const banner = this.ui.querySelector<HTMLElement>('#qt-banner')!;
    setTimeout(() => banner.classList.add('hide'), banner.querySelector('em') ? 2600 : 1600);
    if (import.meta.env.DEV) (window as unknown as { __qt: World }).__qt = world;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    if (!this.alive || !this.world || !this.renderer) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      this.acc += dt;
      const input = this.input();
      let steps = 0;
      while (this.acc >= DT && steps < 12) {
        this.handle(this.world.step(DT, input));
        this.acc -= DT;
        steps++;
        if (!this.world) return; // daraja tugadi
      }
      this.renderer.draw(dt);
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  private input(): Input {
    const inp: Input = { ...this.keyboard };
    for (const a of this.pressed.values()) {
      if (a.left) inp.left = true;
      if (a.right) inp.right = true;
      if (a.jump) inp.jump = true;
    }
    return inp;
  }

  private handle(ev: GameEvent[]): void {
    for (const e of ev) {
      switch (e) {
        case 'jump':
          sfx.jump();
          break;
        case 'bounce':
          sfx.bounce();
          this.renderer?.burst('land');
          break;
        case 'spring':
          sfx.spring();
          telegram.haptic('medium');
          this.renderer?.burst('spring');
          break;
        case 'ring':
          sfx.ring();
          telegram.haptic('light');
          this.renderer?.burst('ring');
          break;
        case 'check':
          sfx.check();
          telegram.haptic('light');
          this.renderer?.burst('check');
          break;
        case 'life':
          sfx.life();
          this.renderer?.burst('life');
          telegram.haptic('success');
          break;
        case 'open':
          sfx.open();
          telegram.haptic('medium');
          break;
        case 'die':
          sfx.die();
          telegram.haptic('error');
          this.renderer?.pop();
          break;
        case 'respawn':
          this.renderer?.snapCamera();
          break;
        case 'win':
          sfx.win();
          telegram.haptic('success');
          this.finish(true);
          break;
        case 'over':
          sfx.over();
          this.finish(false);
          break;
      }
    }
  }

  // ---------------------------------------------------------------- boshqaruv

  private bindKeys(): void {
    this.ui.querySelectorAll<HTMLButtonElement>('.qt-key').forEach((el) => {
      const key = KEYS[Number(el.dataset.key)];
      if (!key.act) return;
      const down = (e: PointerEvent) => {
        e.preventDefault();
        unlockAudio();
        el.setPointerCapture(e.pointerId);
        this.pressed.set(e.pointerId, key.act!);
        el.classList.add('down');
      };
      const up = (e: PointerEvent) => {
        this.pressed.delete(e.pointerId);
        el.classList.remove('down');
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.world) return;
    const down = e.type === 'keydown';
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === '4') this.keyboard.left = down;
    else if (k === 'ArrowRight' || k === 'd' || k === '6') this.keyboard.right = down;
    else if (k === 'ArrowUp' || k === ' ' || k === 'w' || k === '2' || k === '5') this.keyboard.jump = down;
    else if (down && (k === 'Escape' || k === 'p')) this.showPause();
    else return;
    e.preventDefault();
  };

  // ---------------------------------------------------------------- pauza / natija

  private showPause = (): void => {
    if (!this.world || this.paused) return;
    this.paused = true;
    this.pressed.clear();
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
    bind(this.ui, { resume: this.resume, restart: () => this.start(this.levelIdx), menu: this.showMenu });
  };

  private resume = (): void => {
    closeOverlay(this.ui);
    unlockAudio();
    this.paused = false;
    this.last = performance.now();
    telegram.backButton(this.showPause);
  };

  private finish(win: boolean): void {
    const w = this.world!;
    const idx = this.levelIdx;
    const stars = w.stars();
    const score = w.score;
    const timeMs = Math.round(w.time * 1000);
    this.paused = true;
    this.pressed.clear();
    telegram.closingConfirmation(false);
    if (win) recordResult(idx + 1, stars, score);
    const hasNext = win && idx + 1 < LEVELS.length;
    const submit =
      win && inTelegram
        ? api.submitScore({ game: GAME_ID, level: idx + 1, score, timeMs, stars, cleared: 1 })
        : null;

    setTimeout(
      () => {
        if (!this.alive) return;
        overlay(
          this.ui,
          `<h2>${win ? (hasNext ? 'Daraja o‘tildi! 🎉' : 'Hammasini o‘tding! 🏆') : 'Jonlar tugadi'}</h2>
           ${win ? `<div class="big-stars">${starsHtml(stars)}</div>` : `<p class="muted">${w.rings.length - w.ringsLeft}/${w.rings.length} halqa yig‘ildi</p>`}
           <div class="stats">
             <div><b>${fmtNum(score)}</b><span>ball</span></div>
             <div><b>${fmtTime(w.time)}</b><span>vaqt</span></div>
             <div><b id="rank">${win && inTelegram ? '…' : '—'}</b><span>o‘rin</span></div>
           </div>
           <div class="menu">
             ${hasNext ? `<button class="btn primary" data-act="next">▶ Keyingi daraja</button>` : ''}
             <button class="btn ${hasNext ? '' : 'primary'}" data-act="again">↻ ${win ? 'Yana o‘ynash' : 'Qayta urinish'}</button>
             ${win ? `<button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>` : ''}
             <button class="btn ghost" data-act="menu">☰ Menyu</button>
           </div>`,
        );
        telegram.backButton(this.showMenu);
        bind(this.ui, {
          next: () => this.start(idx + 1),
          again: () => this.start(idx),
          menu: this.showMenu,
          share: () =>
            telegram.share(
              deepLink('qizil'),
              `Qizil To‘p: ${idx + 1}-darajani ${fmtNum(score)} ball bilan o‘tdim! Sen-chi? 🔴`,
            ),
        });
        void submit?.then((res) => {
          const el = this.ui.querySelector('#rank');
          if (el?.isConnected) el.textContent = res?.rank ? `#${res.rank}` : '—';
        });
      },
      win ? 400 : 900,
    );

  }
}

const mod: GameModule = {
  async mount(ctx) {
    const g = new QizilTop(ctx);
    g.init();
    return g;
  },
};

export const mount = mod.mount;
