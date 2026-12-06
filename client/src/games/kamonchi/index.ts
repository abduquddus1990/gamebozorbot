/* Kamonchi — 3D kamondan otish (Three.js). Darajalar, kunlik challenge, do'st bilan online duel. */
import './kamonchi.css';
import { Vector3 } from 'three';
import { CENTER_Y, EYE, GRAV, LEVELS, SPEED, aimAtCenter, dailyLevel, duelLevel, fly, predict, starsFor, targetX, type Aim, type Flight, type Level } from './logic';
import { RangeScene } from './scene';
import { progress, recordLevel } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { tashkentToday } from '../../shared/rng';
import { deepLink } from '../../shared/env';
import { isAdmin } from '../../shared/admin';
import { Room, type RoomData } from '../../shared/room';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render, starsHtml } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'kamonchi';
const ROOM_KEY = 'gh_kamonchi_room_v1';
const DRAW_MS = 650;
const DUEL_ARROWS = 5;

type Mode = { kind: 'level'; lv: Level } | { kind: 'daily'; lv: Level; day: string } | { kind: 'duel'; lv: Level };
type Phase = 'aim' | 'draw' | 'fly' | 'hit' | 'wait' | 'over';

interface DuelShot {
  a: [number, number, number];
  s: number;
  h: string;
  x: number;
  y: number;
}
interface DuelState {
  n: number;
  shots: [DuelShot[], DuelShot[]];
}

const RING_COLORS = ['#ffffff', '#ffffff', '#ffffff', '#2d2d2d', '#2d2d2d', '#2d8fe0', '#2d8fe0', '#e23b2e', '#e23b2e', '#f7c531', '#f7c531'];
const SCORE_WORD: Record<number, string> = { 10: 'Markaz! 🎯', 9: 'Zo‘r!', 8: 'Yaxshi!', 7: 'Yaxshi' };

class KamonchiApp implements GameHandle {
  private alive = true;
  private sc: RangeScene | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private raf = 0;
  private paused = false;

  private mode: Mode = { kind: 'level', lv: LEVELS[0] };
  private phase: Phase = 'aim';
  private aim: Aim = { yaw: 0, pitch: 0, power: 0 };
  private drawStart = 0;
  private lastX = 0;
  private lastY = 0;
  private clock0 = 0; // nishon harakati soati boshlanishi
  private arrowIdx = 0;
  private scores: number[] = [];
  private flight: Flight | null = null;
  private flightStart = 0;
  private flightMine = true;
  private hitAt = 0;
  private startedAt = 0;
  private fov = 20;
  private room: Room<DuelState> | null = null;
  private duel: DuelState = { n: 0, shots: [[], []] };
  private replayQueue: { seat: number; shot: DuelShot; idx: number }[] = [];
  private boardTab: 'daily' | 'top' = 'daily';

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud();
    const p = this.ctx.param;
    if (p === 'daily') this.startDaily();
    else if (p.startsWith('r') && p.length > 3) void this.joinRoom(p.slice(1));
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    if (this.sc && this.mode.kind !== 'duel' && this.phase !== 'over' && !this.paused) this.showPause();
  }

  destroy(): void {
    this.alive = false;
    this.stop();
    telegram.backButton(null);
    this.ui.innerHTML = '';
  }

  // ===================================================================== menyu

  private showMenu = (): void => {
    this.stop();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const next = Math.min(15, p.unlocked);
    const stars = Object.values(p.stars).reduce((a, b) => a + b, 0);
    const today = tashkentToday();
    const saved = localStorage.getItem(ROOM_KEY);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="km-logo">
         <div class="km-hero"><span class="km-target"></span><span class="km-arrow">➶</span></div>
         <h1>KAMONCHI</h1>
         <p class="sub">⭐ ${stars}/45 · ${LEVELS[next - 1].dist} m gacha yetding</p>
       </div>
       <div class="menu">
         ${saved ? '<button class="btn primary" data-act="resume">▶ Duelni davom ettirish</button>' : ''}
         <button class="btn ${saved ? '' : 'primary'}" data-act="play">🏹 ${next}-daraja · ${LEVELS[next - 1].dist} m</button>
         <button class="btn" data-act="levels">🎯 Darajalar</button>
         <button class="btn gold" data-act="daily">📅 Kunlik challenge${p.daily[today] ? ` · ${p.daily[today]}` : ''}</button>
         <button class="btn" data-act="duel">👥 Do‘st bilan duel (online)</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint">Barmoqni bosib tur — kamon tortiladi. Barmoqni yurgizib nishonga ol, qo‘yib yubor — o‘q uchadi. Uzoqda o‘q pastga egiladi, shamol (bayroqqa qara) yon tomonga suradi — biroz yuqoriroq va shamolga qarshi ol.</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('km-bg');
    bind(this.ui, {
      exit: this.ctx.exit,
      resume: () => void this.joinRoom(saved!),
      play: () => this.start({ kind: 'level', lv: LEVELS[next - 1] }),
      levels: this.showLevels,
      daily: () => this.startDaily(),
      duel: () => void this.createRoom(),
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
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Darajalar</h2></div>
       ${isAdmin() ? '<p class="muted">👑 Admin: barcha darajalar ochiq</p>' : ''}
       <div class="grid">${LEVELS.map((l) => {
         const locked = l.id > p.unlocked && !isAdmin();
         return `<button class="tile km-tile ${locked ? 'locked' : ''}" data-lvl="${l.id}" ${locked ? 'disabled' : ''}>
           <span class="num">${locked ? '🔒' : l.id}</span><small>${l.dist} m</small><span class="stars">${locked ? '' : starsHtml(p.stars[String(l.id)] ?? 0)}</span></button>`;
       }).join('')}</div>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('km-bg');
    bind(this.ui, { back: this.showMenu });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-lvl]').forEach((b) => b.addEventListener('click', () => this.start({ kind: 'level', lv: LEVELS[Number(b.dataset.lvl) - 1] })));
  };

  private async showBoard(): Promise<void> {
    telegram.backButton(this.showMenu);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs">
         <button class="${this.boardTab === 'daily' ? 'on' : ''}" data-act="td">📅 Bugun</button>
         <button class="${this.boardTab === 'top' ? 'on' : ''}" data-act="tt">🏹 15-daraja (90 m)</button>
       </div>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('km-bg');
    bind(this.ui, { back: this.showMenu, td: () => ((this.boardTab = 'daily'), void this.showBoard()), tt: () => ((this.boardTab = 'top'), void this.showBoard()) });
    const box = this.ui.querySelector('.board')!;
    if (!inTelegram) {
      box.innerHTML = `<p class="muted">Reyting faqat Telegram ichida ochilganda ishlaydi.</p>`;
      return;
    }
    const data: Board | null = await api.leaderboard(GAME_ID, this.boardTab === 'daily' ? { daily: tashkentToday() } : { level: 15 });
    if (!this.alive || !box.isConnected) return;
    if (!data || !data.top.length) {
      box.innerHTML = `<p class="muted">${data ? 'Hali hech kim o‘ynamagan — birinchi bo‘l! 🏁' : 'Server bilan aloqa yo‘q.'}</p>`;
      return;
    }
    const row = (r: { rank: number; name: string; score: number; timeMs: number }, me = false) =>
      `<div class="row ${me ? 'me' : ''}"><span class="rk">${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span>
       <span class="nm">${esc(r.name)}</span><span class="sc">${fmtNum(r.score)}</span><span class="tm">${fmtTime(r.timeMs / 1000)}</span></div>`;
    box.innerHTML = data.top.map((r) => row(r, !!r.me)).join('') + (data.me && !data.top.some((r) => r.me) ? `<div class="sep">…</div>${row(data.me, true)}` : '');
  }

  private startDaily(): void {
    const day = tashkentToday();
    this.start({ kind: 'daily', lv: dailyLevel(day), day });
  }

  // ===================================================================== duel (online)

  private async createRoom(): Promise<void> {
    if (!Room.available) {
      overlay(this.ui, `<h2>Duel</h2><p class="muted">Do‘st bilan o‘ynash faqat Telegram ichida ishlaydi.</p><div class="menu"><button class="btn" data-act="ok">OK</button></div>`);
      bind(this.ui, { ok: () => closeOverlay(this.ui) });
      return;
    }
    const room = await Room.create<DuelState>(GAME_ID, { n: 0, shots: [[], []] });
    if (!room || !this.alive) return;
    localStorage.setItem(ROOM_KEY, room.data.id);
    this.enterRoom(room);
  }

  private async joinRoom(id: string): Promise<void> {
    render(this.ui, `<div class="head"></div><p class="muted">Duelga ulanmoqda…</p>`);
    const room = inTelegram ? await Room.join<DuelState>(id) : null;
    if (!this.alive) return;
    if (!room || room.data.seat < 0) {
      if (!room) localStorage.removeItem(ROOM_KEY);
      overlay(this.ui, `<h2>${room ? 'Duel band' : 'Duel topilmadi'}</h2><p class="muted">${room ? 'Bu duelda allaqachon ikki kishi bor.' : 'Havola eskirgan yoki duel tugagan.'}</p><div class="menu"><button class="btn primary" data-act="ok">Menyu</button></div>`);
      bind(this.ui, { ok: this.showMenu });
      return;
    }
    localStorage.setItem(ROOM_KEY, room.data.id);
    this.enterRoom(room);
  }

  private enterRoom(room: Room<DuelState>): void {
    this.room = room;
    this.duel = room.data.state ?? { n: 0, shots: [[], []] };
    // avval otilgan o'qlarni darhol nishonga qo'yamiz (animatsiyasiz)
    this.start({ kind: 'duel', lv: duelLevel(room.data.id) }, true);
    this.placePast();
    this.applyRoom(room.data);
    room.listen((d) => this.applyRoom(d));
  }

  private placePast(): void {
    const lv = this.mode.lv;
    for (const seat of [0, 1]) {
      this.duel.shots[seat].forEach((s, i) => {
        const f = fly(lv, { yaw: s.a[0], pitch: s.a[1], power: s.a[2] }, lv.wind[i % lv.wind.length], 0);
        const last = f.pts[f.pts.length - 1];
        const prev = f.pts[f.pts.length - 2] ?? last;
        const dir = new Vector3(last[0] - prev[0], last[1] - prev[1], last[2] - prev[2]).normalize();
        this.sc?.stick(new Vector3(last[0], last[1], last[2]), dir, s.h === 'face');
      });
    }
  }

  private get seat(): number {
    return this.room?.data.seat ?? 0;
  }

  private applyRoom(d: RoomData<DuelState>): void {
    if (!this.alive || !this.sc || this.mode.kind !== 'duel') return;
    const st = d.state;
    if (st && st.n > this.duel.n) {
      // yangi zarbalar: raqibnikini qayta o'ynatamiz
      for (const seat of [0, 1]) {
        const mine = this.duel.shots[seat].length;
        st.shots[seat].slice(mine).forEach((shot, k) => {
          if (seat !== this.seat) this.replayQueue.push({ seat, shot, idx: mine + k });
        });
      }
      this.duel = st;
    }
    this.updateHud();
    if (d.status === 'wait') {
      this.phase = 'wait';
      overlay(
        this.ui,
        `<h2>Do‘stingni chaqir</h2><p class="muted">Har biringiz ${DUEL_ARROWS} tadan o‘q otasiz, navbat bilan. Shamol ikkalangiz uchun bir xil.</p>
         <div class="menu"><button class="btn gold" data-act="inv">📣 Taklif yuborish</button><button class="btn ghost" data-act="menu">☰ Menyu</button></div>
         <p class="muted small">⏳ kutilmoqda…</p>`,
      );
      bind(this.ui, { inv: () => this.room?.invite('🏹 Kamondan otishda bellashamizmi? Kim aniqroq — ko‘ramiz!'), menu: this.showMenu });
      return;
    }
    closeOverlay(this.ui);
    this.nextDuelStep();
  }

  private nextDuelStep(): void {
    if (this.phase === 'fly' || this.phase === 'hit') return; // animatsiya tugagach chaqiriladi
    const q = this.replayQueue.shift();
    if (q) {
      this.replay(q.shot, q.idx);
      return;
    }
    const d = this.room!.data;
    if (d.status === 'done') {
      this.duelOver();
      return;
    }
    if (d.turn === this.seat) {
      this.arrowIdx = this.duel.shots[this.seat].length;
      this.toAim();
      this.setMsg('🏹 Sening navbating');
    } else {
      this.phase = 'wait';
      this.setMsg(`⏳ ${esc(d.names[1 - this.seat] || 'Do‘st')} otyapti…`);
    }
  }

  private replay(shot: DuelShot, idx: number): void {
    const lv = this.mode.lv;
    const f = fly(lv, { yaw: shot.a[0], pitch: shot.a[1], power: shot.a[2] }, lv.wind[idx % lv.wind.length], 0);
    f.score = shot.s; // hisob — otgan o'yinchiniki
    this.setMsg('');
    this.launch(f, false, shot.a[2]);
  }

  // ===================================================================== o'yin

  private start(mode: Mode, keepRoom = false): void {
    unlockAudio();
    this.stop(keepRoom);
    this.mode = mode;
    const lv = mode.lv;
    this.arrowIdx = 0;
    this.scores = [];
    this.paused = false;
    this.replayQueue = [];
    this.startedAt = performance.now();
    render(
      this.ui,
      `<div class="hud km-hud">
         <div class="hud-l"><button class="icon small" data-act="pause">❚❚</button><span class="lvl">${mode.kind === 'level' ? `${lv.id}-daraja` : mode.kind === 'daily' ? 'Kunlik' : 'Duel'} · ${lv.dist} m</span></div>
         <div class="hud-c"><span id="k-score">0</span></div>
         <div class="hud-r km-wind" id="k-wind"></div>
       </div>
       <div class="km-arrows" id="k-arrows"></div>
       <div class="km-msg" id="k-msg"></div>
       <div class="km-cross" id="k-cross"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="40"/><circle class="pw" id="k-pw" cx="50" cy="50" r="40"/><path d="M50 22v14M50 64v14M22 50h14M64 50h14"/><circle cx="50" cy="50" r="2.5"/></svg></div>
       <div class="km-pop" id="k-pop"></div>
       <div class="km-hint" id="k-hint">👆 Bosib tur — tort, yurgizib nishonga ol, qo‘yib yubor</div>`,
      'screen game km-game',
    );
    bind(this.ui, { pause: this.showPause });
    telegram.backButton(this.showPause);
    const cv = document.createElement('canvas');
    this.canvas = cv;
    this.ctx.stage.appendChild(cv);
    this.sc = new RangeScene(cv);
    this.sc.setLevel(lv);
    this.layout();
    // ko'rish burchagi: nishon + o'qning pasayishi sig'adigan "durbin"
    const T = lv.dist / SPEED;
    const drop = 0.5 * GRAV * T * T + 0.5 * 3 * T * T;
    this.fov = Math.max(lv.dist < 40 ? 16 : 9, Math.min(34, (2 * Math.atan((0.61 * 3.2 + drop * 1.2) / lv.dist) * 180) / Math.PI));
    cv.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('resize', this.onResize);
    this.clock0 = performance.now();
    this.toAim();
    this.updateHud();
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) (window as unknown as { __kam: unknown }).__kam = this;
  }

  private stop(keepRoom = false): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!keepRoom) {
      this.room?.close();
      this.room = null;
    }
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onDown);
      window.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
      window.removeEventListener('resize', this.onResize);
      this.sc?.dispose();
      this.sc = null;
      this.canvas.remove();
      this.canvas = null;
    }
    this.ctx.stage.innerHTML = '';
    telegram.closingConfirmation(false);
  }

  private layout(): void {
    const host = this.ctx.stage;
    this.canvas!.style.width = host.clientWidth + 'px';
    this.canvas!.style.height = host.clientHeight + 'px';
    this.sc!.resize(host.clientWidth, host.clientHeight, Math.min(window.devicePixelRatio || 1, 2));
  }

  private onResize = (): void => {
    requestAnimationFrame(() => this.sc && this.layout());
  };

  private get wind(): number {
    const lv = this.mode.lv;
    return lv.wind[this.arrowIdx % lv.wind.length] ?? 0;
  }

  private clock(now = performance.now()): number {
    return (now - this.clock0) / 1000;
  }

  private toAim(): void {
    this.phase = 'aim';
    const a = aimAtCenter(this.mode.lv);
    this.aim = { yaw: a.yaw, pitch: a.pitch, power: 0 };
    this.updateHud();
  }

  // ------------------------------------------------------------------ boshqaruv

  private onDown = (e: PointerEvent): void => {
    if (this.phase !== 'aim' || this.paused) return;
    unlockAudio();
    this.phase = 'draw';
    this.drawStart = performance.now();
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.ui.querySelector('#k-hint')?.classList.add('off');
    telegram.haptic('light');
  };

  private onMove = (e: PointerEvent): void => {
    if (this.phase !== 'draw') return;
    const k = ((this.fov * Math.PI) / 180 / Math.max(200, this.ctx.stage.clientHeight)) * 0.9;
    this.aim.yaw += (e.clientX - this.lastX) * k;
    this.aim.pitch -= (e.clientY - this.lastY) * k;
    this.aim.pitch = Math.max(-0.2, Math.min(0.35, this.aim.pitch));
    this.aim.yaw = Math.max(-0.3, Math.min(0.3, this.aim.yaw));
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private onUp = (): void => {
    if (this.phase !== 'draw') return;
    const power = Math.min(1, (performance.now() - this.drawStart) / DRAW_MS);
    if (power < 0.3) {
      // juda erta qo'yib yubordi — otilmaydi (nishonni qayta to'g'rilash mumkin)
      this.phase = 'aim';
      return;
    }
    const [sy, sp] = this.sway(performance.now());
    const a: Aim = { yaw: this.aim.yaw + sy, pitch: this.aim.pitch + sp, power };
    this.shoot(a);
  };

  /** Uzoq ushlab tursang — qo'l titraydi. */
  private sway(now: number): [number, number] {
    if (this.phase !== 'draw') return [0, 0];
    const hold = now - this.drawStart - DRAW_MS;
    const amp = 0.00035 + Math.max(0, hold - 1800) * 0.0000012;
    return [Math.sin(now * 0.0021) * amp + Math.sin(now * 0.0053) * amp * 0.5, Math.cos(now * 0.0016) * amp * 0.8];
  }

  private shoot(a: Aim): void {
    const lv = this.mode.lv;
    const f = fly(lv, a, this.wind, this.mode.kind === 'duel' ? 0 : this.clock());
    if (this.mode.kind === 'duel' && this.room) {
      const shot: DuelShot = { a: [a.yaw, a.pitch, a.power], s: f.score, h: f.hit, x: f.x, y: f.y };
      const st: DuelState = { n: this.duel.n + 1, shots: [[...this.duel.shots[0]], [...this.duel.shots[1]]] };
      st.shots[this.seat].push(shot);
      const done = duelDone(st);
      const turn = done ? this.seat : 1 - this.seat;
      this.duel = st;
      void this.room.send(st, turn, done).then((ok) => {
        if (!ok && this.alive) this.setMsg('⚠️ Aloqa yo‘q — o‘q yuborilmadi');
      });
    }
    this.launch(f, true, a.power);
  }

  private launch(f: Flight, mine: boolean, power: number): void {
    this.flight = f;
    this.flightMine = mine;
    this.flightStart = performance.now();
    this.phase = 'fly';
    sfx.twang(power);
    telegram.haptic('medium');
    telegram.closingConfirmation(true);
  }

  private land(now: number): void {
    const f = this.flight!;
    const sc = this.sc!;
    const last = f.pts[f.pts.length - 1];
    const prev = f.pts[f.pts.length - 2] ?? last;
    const dir = new Vector3(last[0] - prev[0], last[1] - prev[1], last[2] - prev[2]).normalize();
    if (f.hit === 'face') {
      sc.stick(new Vector3(f.x + f.tx, f.y + CENTER_Y, -this.mode.lv.dist), dir, true);
      sfx.thunk();
      if (f.score >= 9) sfx.win();
      telegram.haptic(f.score >= 9 ? 'success' : 'light');
    } else if (f.hit === 'bonus') {
      sc.popBonus(f.bonusIdx, now);
      sfx.pop();
      sfx.powerup();
      telegram.haptic('success');
    } else {
      sc.stick(new Vector3(last[0], Math.max(0.05, last[1]), last[2]), dir, false);
      sfx.groan();
      telegram.haptic('error');
    }
    if (this.flightMine) {
      this.scores.push(f.score);
      this.arrowIdx++;
    }
    this.popup(f);
    this.updateHud();
    this.phase = 'hit';
    this.hitAt = now;
  }

  private popup(f: Flight): void {
    const el = this.ui.querySelector<HTMLElement>('#k-pop');
    if (!el) return;
    let text: string;
    let color: string;
    if (f.hit === 'bonus') {
      const b = this.mode.lv.bonus[f.bonusIdx];
      text = b.kind === 'qovun' ? '🍈 Qovun! +15' : '🎈 Shar! +15';
      color = '#7cff9a';
    } else if (f.hit === 'face') {
      text = `${f.score}${SCORE_WORD[f.score] ? ' · ' + SCORE_WORD[f.score] : ''}`;
      color = RING_COLORS[f.score] === '#ffffff' ? '#f4f4f4' : RING_COLORS[f.score] === '#2d2d2d' ? '#bbbbbb' : RING_COLORS[f.score];
    } else {
      text = f.hit === 'ground' ? 'Yerga tushdi' : 'Tegmadi';
      color = '#ff8a8a';
    }
    el.textContent = text;
    el.style.color = color;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  private afterHit(): void {
    if (this.mode.kind === 'duel') {
      this.phase = 'wait';
      this.nextDuelStep();
      return;
    }
    if (this.arrowIdx >= this.mode.lv.arrows) {
      this.finish();
      return;
    }
    this.toAim();
  }

  // ------------------------------------------------------------------ sikl

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const sc = this.sc;
    if (!sc) return;
    const lv = this.mode.lv;
    const cam = sc.camera;
    const tx = this.mode.kind === 'duel' ? 0 : targetX(lv, this.clock(now));
    if (this.phase === 'fly' && this.flight) {
      const f = this.flight;
      const t = (now - this.flightStart) / 1000;
      const k = Math.max(0, Math.min(f.pts.length - 1, t * 60));
      const i = Math.floor(k);
      const a = f.pts[i];
      const b = f.pts[Math.min(f.pts.length - 1, i + 1)];
      const fr = k - i;
      const p = new Vector3(a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr, a[2] + (b[2] - a[2]) * fr);
      const v = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (v.lengthSq() < 1e-9) v.set(0, 0, -1);
      v.normalize();
      sc.flying.visible = true;
      sc.flying.position.copy(p);
      sc.flying.lookAt(p.clone().sub(v));
      // kamera o'q ortidan
      const back = p.clone().add(v.clone().multiplyScalar(-1.6)).add(new Vector3(0.25, 0.35, 0));
      cam.position.lerp(back, t < 0.05 ? 1 : 0.35);
      cam.lookAt(p.clone().add(v.clone().multiplyScalar(4)));
      cam.fov += (40 - cam.fov) * 0.2;
      cam.updateProjectionMatrix();
      sc.setBow(0, false);
      if (k >= f.pts.length - 1) {
        sc.flying.visible = false;
        this.land(now);
      }
    } else if (this.phase === 'hit') {
      // nishonga yaqindan qarash
      const f = this.flight!;
      const focus = f.hit === 'face' || f.hit === 'bonus' ? new Vector3(f.hit === 'face' ? f.x + f.tx : f.pts[f.pts.length - 1][0], f.hit === 'face' ? f.y + CENTER_Y : f.pts[f.pts.length - 1][1], -lv.dist) : new Vector3(tx, CENTER_Y, -lv.dist);
      const pos = new Vector3(focus.x * 0.6 + 0.4, CENTER_Y + 0.3, -lv.dist + 3.6);
      cam.position.lerp(pos, 0.12);
      cam.lookAt(new Vector3(tx * 0.5 + focus.x * 0.5, CENTER_Y, -lv.dist));
      cam.fov += (38 - cam.fov) * 0.15;
      cam.updateProjectionMatrix();
      sc.setBow(0, false);
      if (now - this.hitAt > 1500) this.afterHit();
    } else {
      // nishonga olish: kamonchi ko'zidan
      const draw = this.phase === 'draw' ? Math.min(1, (now - this.drawStart) / DRAW_MS) : 0;
      const [sy, sp] = this.sway(now);
      const yaw = this.aim.yaw + sy;
      const pitch = this.aim.pitch + sp;
      cam.position.set(0, EYE, 0);
      cam.lookAt(new Vector3(Math.sin(yaw) * Math.cos(pitch), EYE + Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)));
      const fov = this.fov * (1 - draw * 0.25); // tortganda biroz yaqinlashadi
      cam.fov += (fov - cam.fov) * 0.25;
      cam.updateProjectionMatrix();
      sc.setBow(draw, this.phase === 'aim' || this.phase === 'draw');
      const pw = this.ui.querySelector<SVGCircleElement>('#k-pw');
      if (pw) pw.style.strokeDashoffset = String(251 * (1 - draw));
      const cross = this.ui.querySelector<HTMLElement>('#k-cross');
      cross?.classList.toggle('on', this.phase === 'aim' || this.phase === 'draw');
      cross?.classList.toggle('full', draw >= 1);
      sc.setGuide(lv.guide && (this.phase === 'aim' || this.phase === 'draw') ? predict(lv, { yaw, pitch, power: Math.max(0.3, draw || 1) }, this.wind) : null, -lv.dist);
    }
    if (this.phase !== 'aim' && this.phase !== 'draw') {
      this.ui.querySelector('#k-cross')?.classList.remove('on');
      sc.setGuide(null, 0);
    }
    sc.update(now, this.wind, tx);
    sc.render();
  };

  // ------------------------------------------------------------------ HUD, natija

  private updateHud(): void {
    const lv = this.mode.lv;
    const set = (id: string, html: string) => {
      const el = this.ui.querySelector<HTMLElement>('#' + id);
      if (el) el.innerHTML = html;
    };
    if (this.mode.kind === 'duel' && this.room) {
      const d = this.room.data;
      const sum = (i: number) => this.duel.shots[i].reduce((a, b) => a + b.s, 0);
      const me = this.seat;
      set('k-score', `${sum(me)} : ${sum(1 - me)}`);
      const dots = (i: number) => Array.from({ length: Math.max(DUEL_ARROWS, this.duel.shots[i].length) }, (_, k) => `<i class="${k < this.duel.shots[i].length ? 'used' : ''}">${this.duel.shots[i][k]?.s ?? ''}</i>`).join('');
      set('k-arrows', `<div><b>Sen</b>${dots(me)}</div><div><b>${esc(d.names[1 - me] || 'Do‘st')}</b>${dots(1 - me)}</div>`);
    } else {
      set('k-score', String(this.scores.reduce((a, b) => a + b, 0)));
      set('k-arrows', `<div>${Array.from({ length: lv.arrows }, (_, k) => `<i class="${k < this.scores.length ? 'used' : ''}">${this.scores[k] ?? '➶'}</i>`).join('')}</div>`);
    }
    const w = this.wind;
    set('k-wind', w === 0 ? '🍃 shamol yo‘q' : `💨 <b style="display:inline-block;transform:scaleX(${w > 0 ? 1 : -1})">➜</b> ${Math.abs(w).toFixed(1)}`);
  }

  private setMsg(html: string): void {
    const el = this.ui.querySelector<HTMLElement>('#k-msg');
    if (!el) return;
    el.innerHTML = html;
    el.classList.toggle('on', !!html);
  }

  private showPause = (): void => {
    if (!this.sc || this.phase === 'over') return;
    if (this.mode.kind === 'duel') {
      overlay(this.ui, `<h2>Duel</h2><p class="muted">Duel saqlanadi — navbating kelganda bot xabar beradi.</p><div class="menu"><button class="btn primary" data-act="r">▶ Qaytish</button><button class="btn ghost" data-act="m">☰ Menyu</button></div>`);
      bind(this.ui, { r: () => closeOverlay(this.ui), m: this.showMenu });
      return;
    }
    this.paused = true;
    if (this.phase === 'draw') this.phase = 'aim';
    overlay(
      this.ui,
      `<h2>Pauza</h2><div class="menu"><button class="btn primary" data-act="resume">▶ Davom etish</button><button class="btn" data-act="restart">↻ Qaytadan</button><button class="btn ghost" data-act="menu">☰ Menyu</button></div>`,
    );
    telegram.backButton(this.resume);
    bind(this.ui, { resume: this.resume, restart: () => this.start(this.mode), menu: this.showMenu });
  };

  private resume = (): void => {
    closeOverlay(this.ui);
    this.paused = false;
    telegram.backButton(this.showPause);
  };

  private finish(): void {
    this.phase = 'over';
    telegram.closingConfirmation(false);
    const mode = this.mode;
    const total = this.scores.reduce((a, b) => a + b, 0);
    const timeMs = Math.round(performance.now() - this.startedAt);
    let stars = 0;
    let record = false;
    if (mode.kind === 'level') {
      stars = starsFor(mode.lv, total);
      record = recordLevel(mode.lv.id, stars, total);
    } else if (mode.kind === 'daily') record = recordLevel(0, 0, total, mode.day);
    if (stars > 0 || mode.kind === 'daily') sfx.win();
    else sfx.lose();
    const next = mode.kind === 'level' && stars > 0 && mode.lv.id < 15 ? LEVELS[mode.lv.id] : null;
    overlay(
      this.ui,
      `<h2>${mode.kind === 'daily' ? 'Kunlik natija' : stars ? (record ? 'Yangi rekord! 🎉' : 'Barakalla! 🏹') : 'Yana urinib ko‘r'}</h2>
       ${mode.kind === 'level' ? `<div class="big-stars">${starsHtml(stars)}</div>` : ''}
       <div class="stats">
         <div><b>${total}</b><span>ochko</span></div>
         <div><b>${this.scores.filter((s) => s >= 9).length}</b><span>9–10 lar</span></div>
         <div><b id="rank">…</b><span>o‘rin</span></div>
       </div>
       ${mode.kind === 'level' && !stars ? `<p class="muted">Keyingi daraja uchun kamida ${mode.lv.stars[0]} ochko kerak.</p>` : ''}
       <div class="menu">
         ${next ? `<button class="btn primary" data-act="next">▶ ${next.id}-daraja · ${next.dist} m</button>` : ''}
         <button class="btn ${next ? '' : 'primary'}" data-act="again">↻ Qaytadan</button>
         <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
         <button class="btn ghost" data-act="menu">☰ Menyu</button>
       </div>`,
    );
    telegram.backButton(this.showMenu);
    bind(this.ui, {
      next: () => this.start({ kind: 'level', lv: next! }),
      again: () => this.start(mode.kind === 'daily' ? { ...mode, lv: dailyLevel(mode.day) } : mode),
      menu: this.showMenu,
      share: () =>
        telegram.share(deepLink(mode.kind === 'daily' ? 'kamonchi_daily' : 'kamonchi'), `🏹 Kamonchi: ${mode.lv.dist} metrdan ${total} ochko urdim! Sen-chi? 🎯`),
    });
    const rankEl = () => this.ui.querySelector('#rank');
    if (inTelegram && total > 0 && timeMs > 5000) {
      const daily = mode.kind === 'daily' ? mode.day : undefined;
      void api
        .submitScore({ game: GAME_ID, level: daily ? 0 : mode.lv.id, daily, score: total, timeMs: Math.min(timeMs, 3_600_000), stars, cleared: 0 })
        .then((r) => {
          const el = rankEl();
          if (el) el.textContent = r?.rank ? `#${r.rank}` : '—';
        });
    } else {
      const el = rankEl();
      if (el) el.textContent = '—';
    }
  }

  private duelOver(): void {
    this.phase = 'over';
    this.setMsg('');
    localStorage.removeItem(ROOM_KEY);
    const me = this.seat;
    const sum = (i: number) => this.duel.shots[i].reduce((a, b) => a + b.s, 0);
    const a = sum(me);
    const b = sum(1 - me);
    const name = esc(this.room?.data.names[1 - me] || 'Do‘st');
    if (a > b) sfx.win();
    else sfx.lose();
    overlay(
      this.ui,
      `<h2>${a > b ? 'G‘alaba! 🏆' : a < b ? `${name} yutdi` : 'Durang 🤝'}</h2>
       <div class="km-final"><b>${a} : ${b}</b></div>
       <div class="menu"><button class="btn primary" data-act="re">↻ Revansh (yangi duel)</button><button class="btn ghost" data-act="menu">☰ Menyu</button></div>`,
    );
    telegram.backButton(this.showMenu);
    bind(this.ui, { re: () => void this.createRoom(), menu: this.showMenu });
  }
}

/** Duel tugadimi: ikkalasi ham 5 tadan otgan va teng emas (teng bo'lsa — yana bittadan, ko'pi bilan 3 marta). */
function duelDone(st: DuelState): boolean {
  const [a, b] = st.shots;
  if (a.length !== b.length || a.length < DUEL_ARROWS) return false;
  const sa = a.reduce((x, y) => x + y.s, 0);
  const sb = b.reduce((x, y) => x + y.s, 0);
  return sa !== sb || a.length >= DUEL_ARROWS + 3;
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new KamonchiApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
