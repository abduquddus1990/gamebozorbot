/* "Bu qaysi davlat?" — bayroq, xarita silueti va poytaxt bo'yicha viktorina. DOM + kichik canvas (globus). */
import './davlat.css';
import { REGIONS, type Country } from './data';
import { LIVES, QUESTIONS, Quiz, TIME_S, genitive, type Question } from './logic';
import { SHAPES, centerOf, drawGlobe, flagUrl, worldSvg } from './geo';
import { progress, recordRun } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { tashkentToday } from '../../shared/rng';
import { deepLink } from '../../shared/env';
import { isAdmin } from '../../shared/admin';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render, starsHtml } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'davlat';
const PROMPT: Record<Question['type'], string> = {
  flag: 'Bu qaysi davlat bayrog‘i?',
  shape: 'Xaritada qaysi davlat?',
  pickFlag: 'Qaysi biri — bu davlat bayrog‘i?',
  capital: 'Poytaxtni top!',
};
const PRAISE = ['To‘g‘ri!', 'Zo‘r!', 'Barakalla!', 'Ajoyib!', 'Daho!', 'Geograf!'];

class DavlatApp implements GameHandle {
  private alive = true;
  private quiz: Quiz | null = null;
  private day: string | null = null;
  private qStart = 0;
  private pausedAt = 0;
  private answered = false;
  private timerRaf = 0;
  private nextTimer = 0;
  private globeRaf = 0;
  private startedAt = 0;
  private lastTick = 0;
  private boardTab: 'daily' | 'world' = 'daily';

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud().then((changed) => {
      if (changed && this.alive && !this.quiz && this.ui.querySelector('.dv-logo')) this.showMenu();
    });
    if (this.ctx.param === 'daily') this.start(0);
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    if (this.quiz && !this.quiz.over && !this.pausedAt) this.showPause();
  }

  destroy(): void {
    this.alive = false;
    this.stopLoops();
    telegram.backButton(null);
    this.ui.innerHTML = '';
  }

  private stopLoops(): void {
    cancelAnimationFrame(this.timerRaf);
    cancelAnimationFrame(this.globeRaf);
    clearTimeout(this.nextTimer);
    this.timerRaf = this.globeRaf = 0;
    telegram.closingConfirmation(false);
  }

  // ===================================================================== menyu

  private showMenu = (): void => {
    this.stopLoops();
    this.quiz = null;
    this.ctx.stage.innerHTML = '';
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const today = tashkentToday();
    const cards = REGIONS.map((r) => {
      const locked = r.id > p.unlocked && !isAdmin();
      const s = p.stars[String(r.id)] ?? 0;
      return `<button class="dv-reg r${r.id} ${locked ? 'locked' : ''}" data-reg="${r.id}" ${locked ? 'disabled' : ''}>
        <span class="dv-ri">${locked ? '🔒' : r.icon}</span>
        <span class="dv-rt"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span>
        <span class="stars">${locked ? '' : starsHtml(s)}</span></button>`;
    }).join('');
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="dv-logo">
         <canvas class="dv-globe" width="10" height="10"></canvas>
         <h1>BU QAYSI <b>DAVLAT?</b></h1>
         <p class="sub">🌍 ${p.known.length}/102 davlat topilgan</p>
       </div>
       ${isAdmin() ? '<p class="muted">👑 Admin: barcha hududlar ochiq</p>' : ''}
       <div class="dv-regs">${cards}</div>
       <div class="menu">
         <button class="btn gold" data-act="daily">📅 Kunlik challenge${p.daily[today] ? ` · ${fmtNum(p.daily[today])}` : ''}</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint">Bayroq, xarita va poytaxt — 15 savol, 3 ta jon. Tez javob — ko‘proq ochko, ketma-ket to‘g‘ri javob — 🔥 bonus.</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('dv-bg');
    bind(this.ui, {
      exit: this.ctx.exit,
      daily: () => this.start(0),
      board: () => void this.showBoard(),
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        this.showMenu();
      },
    });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-reg]').forEach((b) => b.addEventListener('click', () => this.start(Number(b.dataset.reg))));
    this.spinGlobe();
  };

  private spinGlobe(): void {
    const cv = this.ui.querySelector<HTMLCanvasElement>('.dv-globe');
    if (!cv) return;
    const css = 150;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = cv.height = Math.round(css * dpr);
    cv.style.width = cv.style.height = css + 'px';
    const c = cv.getContext('2d')!;
    const t0 = performance.now();
    const loop = (now: number) => {
      if (!cv.isConnected) return;
      this.globeRaf = requestAnimationFrame(loop);
      // O'zbekistondan boshlab sekin aylanadi
      const lon = 64 - ((now - t0) / 1000) * 14;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, css, css);
      drawGlobe(c, css / 2, css / 2, css / 2 - 4, lon, 25, 'uz');
    };
    this.globeRaf = requestAnimationFrame(loop);
  }

  private async showBoard(): Promise<void> {
    this.stopLoops();
    telegram.backButton(this.showMenu);
    const today = tashkentToday();
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs">
         <button class="${this.boardTab === 'daily' ? 'on' : ''}" data-act="tdaily">📅 Bugun</button>
         <button class="${this.boardTab === 'world' ? 'on' : ''}" data-act="tworld">🌎 Butun dunyo</button>
       </div>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('dv-bg');
    bind(this.ui, {
      back: this.showMenu,
      tdaily: () => ((this.boardTab = 'daily'), void this.showBoard()),
      tworld: () => ((this.boardTab = 'world'), void this.showBoard()),
    });
    const box = this.ui.querySelector('.board')!;
    if (!inTelegram) {
      box.innerHTML = `<p class="muted">Reyting faqat Telegram ichida ochilganda ishlaydi.</p>`;
      return;
    }
    const data: Board | null = await api.leaderboard(GAME_ID, this.boardTab === 'daily' ? { daily: today } : { level: 4 });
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

  // ===================================================================== viktorina

  private start(level: number): void {
    unlockAudio();
    this.stopLoops();
    this.day = level === 0 ? tashkentToday() : null;
    this.quiz = Quiz.forLevel(level, this.day ?? undefined);
    this.pausedAt = 0;
    this.startedAt = performance.now();
    const reg = level ? REGIONS[level - 1] : null;
    render(
      this.ui,
      `<div class="hud dv-hud">
         <div class="hud-l"><button class="icon small" data-act="pause">❚❚</button><span class="lvl">${reg ? `${reg.icon} ${esc(reg.name)}` : '📅 Kunlik'}</span></div>
         <div class="hud-c"><span id="d-score">0</span></div>
         <div class="hud-r dv-lives" id="d-lives"></div>
       </div>
       <div class="dv-play">
         <div class="dv-meta"><span id="d-num"></span><span class="dv-streak" id="d-streak"></span></div>
         <div class="dv-timer"><i id="d-bar"></i></div>
         <div class="dv-card" id="d-card"></div>
         <div class="dv-opts" id="d-opts"></div>
         <div class="dv-reveal" id="d-rev"></div>
       </div>`,
      `screen game dv-bg r${level || 0}`,
    );
    bind(this.ui, { pause: this.showPause });
    telegram.backButton(this.showPause);
    telegram.closingConfirmation(true);
    // xaritani oldindan tayyorlab qo'yamiz
    worldSvg();
    this.showQuestion();
    if (import.meta.env.DEV) (window as unknown as { __davlat: unknown }).__davlat = { app: this, quiz: this.quiz };
  }

  private showQuestion(): void {
    const z = this.quiz!;
    const q = z.q;
    this.answered = false;
    const card = this.ui.querySelector<HTMLElement>('#d-card')!;
    const opts = this.ui.querySelector<HTMLElement>('#d-opts')!;
    const rev = this.ui.querySelector<HTMLElement>('#d-rev')!;
    rev.className = 'dv-reveal';
    rev.innerHTML = '';
    rev.onclick = null;
    let visual = '';
    if (q.type === 'flag') visual = `<img class="dv-flag" src="${flagUrl(q.target.code)}" alt="" draggable="false" />`;
    else if (q.type === 'shape')
      visual = `<svg class="dv-shape" viewBox="0 0 100 100"><defs><linearGradient id="dvg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cf3ff"/><stop offset="1" stop-color="#3a7bff"/></linearGradient></defs><path d="${SHAPES[q.target.code]}" fill="url(#dvg)" stroke="#e8fbff" stroke-width="0.8" stroke-linejoin="round"/></svg>`;
    else if (q.type === 'pickFlag') visual = `<div class="dv-name">${esc(q.target.name)}</div>`;
    else visual = `<div class="dv-name small"><img src="${flagUrl(q.target.code)}" alt="" /><span>${esc(genitive(q.target.name))}<br/>poytaxti qaysi?</span></div>`;
    card.innerHTML = `<p class="dv-prompt">${PROMPT[q.type]}</p><div class="dv-vis">${visual}</div>`;
    card.className = 'dv-card in';
    opts.className = 'dv-opts' + (q.type === 'pickFlag' ? ' flags' : '');
    opts.innerHTML = q.options
      .map((c, i) =>
        q.type === 'pickFlag'
          ? `<button class="dv-opt" data-i="${i}"><img src="${flagUrl(c.code)}" alt="" draggable="false" /></button>`
          : `<button class="dv-opt" data-i="${i}">${esc(q.type === 'capital' ? c.capital : c.name)}</button>`,
      )
      .join('');
    opts.querySelectorAll<HTMLButtonElement>('.dv-opt').forEach((b, i) => {
      b.style.animationDelay = `${0.05 + i * 0.06}s`;
      b.addEventListener('click', () => this.pick(q.options[i], b));
    });
    this.updateHud();
    this.qStart = performance.now();
    this.lastTick = 0;
    cancelAnimationFrame(this.timerRaf);
    this.timerRaf = requestAnimationFrame(this.tickTimer);
  }

  private timeLeft(now = performance.now()): number {
    return TIME_S - (now - this.qStart) / 1000;
  }

  private tickTimer = (now: number): void => {
    if (!this.quiz || this.answered) return;
    this.timerRaf = requestAnimationFrame(this.tickTimer);
    if (this.pausedAt) return;
    const left = this.timeLeft(now);
    const bar = this.ui.querySelector<HTMLElement>('#d-bar');
    if (bar) {
      const k = Math.max(0, left / TIME_S);
      bar.style.transform = `scaleX(${k})`;
      bar.style.background = k > 0.5 ? '#3ddc6a' : k > 0.25 ? '#ffc53d' : '#ff4d5e';
    }
    const sec = Math.ceil(left);
    if (left < 3.5 && sec !== this.lastTick && sec > 0) {
      this.lastTick = sec;
      sfx.swap();
      telegram.haptic('light');
    }
    if (left <= 0) this.pick(null, null);
  };

  private pick(c: Country | null, btn: HTMLButtonElement | null): void {
    const z = this.quiz;
    if (!z || this.answered || this.pausedAt) return;
    this.answered = true;
    cancelAnimationFrame(this.timerRaf);
    const q = z.q;
    const { ok, gained } = z.answer(c, this.timeLeft());
    const opts = [...this.ui.querySelectorAll<HTMLButtonElement>('.dv-opt')];
    opts.forEach((b, i) => {
      b.disabled = true;
      if (q.options[i] === q.target) b.classList.add('ok');
    });
    if (ok) {
      btn?.classList.add('ok', 'pop');
      this.burst(btn);
      this.floatText(`+${gained}`, btn);
      sfx.match(z.streak);
      telegram.haptic(z.streak >= 3 ? 'heavy' : 'success');
    } else {
      btn?.classList.add('bad');
      this.ui.querySelector('#d-card')?.classList.add('shake');
      sfx.bad();
      telegram.haptic('error');
    }
    this.reveal(q, ok, c === null);
    this.updateHud();
    this.nextTimer = window.setTimeout(this.advance, ok ? 1700 : 2600);
  }

  private advance = (): void => {
    clearTimeout(this.nextTimer);
    const z = this.quiz;
    if (!z || !this.alive) return;
    if (this.pausedAt) {
      // pauza paytida o'tmaymiz — davom etilganda o'tadi
      this.nextTimer = window.setTimeout(this.advance, 400);
      return;
    }
    if (z.next()) this.showQuestion();
    else this.finish();
  };

  /** Javobdan keyin: dunyo xaritasida joyi + nomi va poytaxti. */
  private reveal(q: Question, ok: boolean, timeout: boolean): void {
    const rev = this.ui.querySelector<HTMLElement>('#d-rev')!;
    const t = q.target;
    const z = this.quiz!;
    const head = ok ? PRAISE[Math.min(z.streak - 1, PRAISE.length - 1)] + (z.streak >= 3 ? ` 🔥${z.streak}` : '') : timeout ? '⏰ Vaqt tugadi' : '✗ Noto‘g‘ri';
    rev.innerHTML = `<div class="dv-rv-head ${ok ? 'ok' : 'bad'}">${head}</div>
      <div class="dv-rv-body">
        <div class="dv-map">${worldSvg()}</div>
        <div class="dv-rv-info"><img src="${flagUrl(t.code)}" alt="" /><b>${esc(t.name)}</b>${t.capital ? `<span>Poytaxti: ${esc(t.capital)}</span>` : ''}</div>
      </div>
      <small class="dv-skip">bosing — keyingisi ›</small>`;
    const svg = rev.querySelector('svg')!;
    svg.querySelector(`[data-c="${t.code}"]`)?.classList.add('hl');
    const [x, y] = centerOf(t.code);
    for (const el of svg.querySelectorAll('circle')) {
      el.setAttribute('cx', String(x));
      el.setAttribute('cy', String(y));
    }
    // xaritani davlat atrofiga yaqinlashtiramiz
    const w = 150;
    const h = 72;
    const vx = Math.max(0, Math.min(360 - w, x - w / 2));
    const vy = Math.max(0, Math.min(145 - h, y - h / 2));
    svg.setAttribute('viewBox', `${vx} ${vy} ${w} ${h}`);
    rev.className = 'dv-reveal on';
    rev.onclick = () => this.advance();
  }

  private burst(btn: HTMLElement | null): void {
    if (!btn) return;
    const b = btn.getBoundingClientRect();
    const host = this.ui.getBoundingClientRect();
    const cols = ['#ffd23f', '#3ddc6a', '#5ad1ff', '#ff7ae8', '#ffffff'];
    for (let i = 0; i < 18; i++) {
      const s = document.createElement('i');
      s.className = 'dv-spark';
      const a = (i / 18) * Math.PI * 2;
      const d = 50 + Math.random() * 50;
      s.style.left = `${b.left - host.left + b.width / 2}px`;
      s.style.top = `${b.top - host.top + b.height / 2}px`;
      s.style.background = cols[i % cols.length];
      s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
      s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
      this.ui.appendChild(s);
      setTimeout(() => s.remove(), 700);
    }
  }

  private floatText(text: string, btn: HTMLElement | null): void {
    if (!btn) return;
    const b = btn.getBoundingClientRect();
    const host = this.ui.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'dv-float';
    el.textContent = text;
    el.style.left = `${b.left - host.left + b.width / 2}px`;
    el.style.top = `${b.top - host.top}px`;
    this.ui.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  private updateHud(): void {
    const z = this.quiz;
    if (!z) return;
    const set = (id: string, html: string) => {
      const el = this.ui.querySelector<HTMLElement>('#' + id);
      if (el) el.innerHTML = html;
    };
    set('d-score', fmtNum(z.score));
    set('d-lives', Array.from({ length: LIVES }, (_, i) => `<i class="${i < z.lives ? '' : 'off'}">❤️</i>`).join(''));
    set('d-num', `${z.idx + 1} / ${QUESTIONS}`);
    set('d-streak', z.streak >= 2 ? `🔥 ${z.streak}` : '');
  }

  private showPause = (): void => {
    if (!this.quiz || this.quiz.over) return;
    this.pausedAt = performance.now();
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
      restart: () => this.start(this.quiz!.level),
      menu: this.showMenu,
    });
  };

  private resume = (): void => {
    closeOverlay(this.ui);
    if (this.pausedAt) this.qStart += performance.now() - this.pausedAt;
    this.pausedAt = 0;
    unlockAudio();
    telegram.backButton(this.showPause);
  };

  private finish(): void {
    const z = this.quiz!;
    this.stopLoops();
    const stars = z.stars;
    const level = z.level;
    const record = recordRun(level, this.day, stars, z.score, z.known);
    const won = level === 0 ? z.lives > 0 : stars > 0;
    if (won) {
      sfx.win();
      telegram.haptic('success');
    } else {
      sfx.lose();
      telegram.haptic('error');
    }
    const timeMs = Math.min(3600_000, Math.round(performance.now() - this.startedAt));
    const hasNext = level > 0 && level < 4 && stars > 0;
    overlay(
      this.ui,
      `<h2>${record && z.score > 0 ? 'Yangi rekord! 🎉' : won ? 'Barakalla! 🌍' : z.lives <= 0 ? 'Jonlar tugadi' : 'Yana urinib ko‘r'}</h2>
       ${level ? `<div class="big-stars">${starsHtml(stars)}</div>` : ''}
       <div class="stats">
         <div><b>${z.correct}/${QUESTIONS}</b><span>to‘g‘ri</span></div>
         <div><b>${fmtNum(z.score)}</b><span>ochko</span></div>
         <div><b id="rank">…</b><span>o‘rin</span></div>
       </div>
       ${z.bestStreak >= 3 ? `<p class="muted">🔥 Eng uzun seriya: ${z.bestStreak}</p>` : ''}
       ${level && !stars ? '<p class="muted">Keyingi hudud uchun kamida 10 ta to‘g‘ri javob kerak.</p>' : ''}
       <div class="menu">
         ${hasNext ? `<button class="btn primary" data-act="next">▶ ${REGIONS[level].icon} ${esc(REGIONS[level].name)}</button>` : ''}
         <button class="btn ${hasNext ? '' : 'primary'}" data-act="again">↻ Yana o‘ynash</button>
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
          deepLink(level === 0 ? 'davlat_daily' : 'davlat'),
          `🌍 "Bu qaysi davlat?": ${z.correct}/${QUESTIONS} to‘g‘ri, ${fmtNum(z.score)} ochko! Geografiyani sen yaxshiroq bilasanmi? 🤓`,
        ),
    });
    void this.submit(z, stars, timeMs);
  }

  private async submit(z: Quiz, stars: number, timeMs: number): Promise<void> {
    const rankEl = this.ui.querySelector('#rank');
    if (!inTelegram || z.score === 0 || timeMs < 3000) {
      if (rankEl) rankEl.textContent = '—';
      return;
    }
    const res = await api.submitScore({ game: GAME_ID, level: z.level, daily: this.day ?? undefined, score: z.score, timeMs, stars, cleared: 0 });
    if (rankEl?.isConnected) rankEl.textContent = res?.rank ? `#${res.rank}` : '—';
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new DavlatApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
