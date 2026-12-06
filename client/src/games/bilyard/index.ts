/* Bilyard — "Erkin piramida" 3D (Three.js). Botga qarshi, bitta telefonda ikki kishi, do'st bilan online. */
import './bilyard.css';
import {
  BOTS,
  DT,
  KITCHEN_Y,
  R,
  W,
  WIN_SCORE,
  aimTrace,
  applyRules,
  botShot,
  clone,
  freeSpot,
  newGame,
  pack,
  placeNear,
  strike,
  step,
  unpack,
  type Ball,
  type Game,
  type Packed,
  type Shot,
  type ShotResult,
} from './logic';
import { TableView } from './render';
import { progress, recordWin } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { deepLink } from '../../shared/env';
import { Room, type RoomData } from '../../shared/room';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'bilyard';
const ROOM_KEY = 'gh_bilyard_room_v1';
const PAD_R = 64; // o'ng tomonda kuch paneli
const PAD_B = 70; // pastda aniq nishon paneli

type Mode = { kind: 'bot'; level: number } | { kind: 'local' } | { kind: 'online' };
type Phase = 'aim' | 'roll' | 'think' | 'wait' | 'over';

interface NetState {
  g: { b: Packed; s: [number, number]; t: 0 | 1; h: boolean; sh: [number, number]; w: -1 | 0 | 1; pb: [number[], number[]] };
  last?: { by: 0 | 1; shot: Shot; before: Packed; n: number };
  n: number;
}

const toNet = (g: Game, n: number, last?: NetState['last']): NetState => ({
  g: { b: pack(g.balls), s: [...g.score], t: g.turn, h: g.hand, sh: [...g.shots], w: g.winner, pb: [[...g.pottedBy[0]], [...g.pottedBy[1]]] },
  last,
  n,
});

function fromNet(s: NetState['g']): Game {
  return { balls: unpack(s.b), score: [...s.s], turn: s.t, hand: s.h, shots: [...s.sh], winner: s.w, pottedBy: [[...s.pb[0]], [...s.pb[1]]] };
}

class BilyardApp implements GameHandle {
  private alive = true;
  private view: TableView | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private raf = 0;
  private last = 0;
  private paused = false;

  private mode: Mode = { kind: 'bot', level: 0 };
  private g: Game = newGame();
  private phase: Phase = 'aim';
  private ang = Math.PI / 2; // nishon burchagi (stol koordinatalarida)
  private power = 0;
  private rollRes: ShotResult | null = null;
  private rollAcc = 0;
  private rollShot: Shot | null = null;
  private after: (() => void) | null = null;
  private sinking = new Map<number, number>();
  private startedAt = 0;
  private names: [string, string] = ['Sen', 'Bot'];
  private room: Room<NetState> | null = null;
  private netN = 0;
  private drag: 'aim' | 'place' | 'fine' | 'power' | null = null;
  private dragX = 0;
  private powerTop = 0;
  private powerH = 1;
  private boardTab = 0;

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud();
    const p = this.ctx.param;
    if (p.startsWith('r') && p.length > 3) void this.joinRoom(p.slice(1));
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    if (this.view && this.mode.kind !== 'online' && this.phase !== 'over' && !this.paused) this.showPause();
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
    const saved = localStorage.getItem(ROOM_KEY);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="bl-logo">
         <div class="bl-rack">${[1, 2, 3, 4, 5, 6].map((n) => `<i>${n}</i>`).join('')}<b></b></div>
         <h1>BILYARD</h1>
         <p class="sub">Erkin piramida · ${WIN_SCORE} ta shar — g‘alaba</p>
       </div>
       <div class="menu">
         ${saved ? `<button class="btn primary" data-act="resume">▶ Online o‘yinni davom ettirish</button>` : ''}
         <div class="bl-bots">${BOTS.map((b, i) => `<button class="btn ${i === 0 && !saved ? 'primary' : ''}" data-bot="${i}">🤖 ${esc(b.name)}<small>${p.wins[i] ? `🏆 ${p.wins[i]}` : ''}</small></button>`).join('')}</div>
         <button class="btn gold" data-act="online">👥 Do‘st bilan (online)</button>
         <button class="btn" data-act="local">📱 Bitta telefonda ikki kishi</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint"><b>Qoidalar:</b> qizil biton bilan istalgan sharni urib, istalgan luzaga tushir — har biri 1 ochko. Tushirsang — yana urasan. Biton tushsa yoki hech narsaga tegmasa — jarima: bitta sharing stolga qaytadi, raqib bitonni "uy"ga qo‘yadi.<br/><b>Boshqaruv:</b> stolga barmoq qo‘yib nishon ol, pastdagi lentada aniq to‘g‘rila, o‘ngdagi kuch panelini pastga tortib qo‘yib yubor.</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('bl-bg');
    bind(this.ui, {
      exit: this.ctx.exit,
      resume: () => void this.joinRoom(saved!),
      online: () => void this.createRoom(),
      local: () => this.start({ kind: 'local' }),
      board: () => void this.showBoard(),
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        this.showMenu();
      },
    });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-bot]').forEach((b) => b.addEventListener('click', () => this.start({ kind: 'bot', level: Number(b.dataset.bot) })));
  };

  private async showBoard(): Promise<void> {
    telegram.backButton(this.showMenu);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs">${BOTS.map((b, i) => `<button class="${this.boardTab === i ? 'on' : ''}" data-tab="${i}">🤖 ${esc(b.name)}</button>`).join('')}</div>
       <p class="muted">Botni yutganlar: tezroq va kam ochko berib yutsang — yuqoriroq.</p>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('bl-bg');
    bind(this.ui, { back: this.showMenu });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => ((this.boardTab = Number(b.dataset.tab)), void this.showBoard())));
    const box = this.ui.querySelector('.board')!;
    if (!inTelegram) {
      box.innerHTML = `<p class="muted">Reyting faqat Telegram ichida ochilganda ishlaydi.</p>`;
      return;
    }
    const data: Board | null = await api.leaderboard(GAME_ID, { level: this.boardTab + 1 });
    if (!this.alive || !box.isConnected) return;
    if (!data || !data.top.length) {
      box.innerHTML = `<p class="muted">${data ? 'Hali hech kim yutmagan — birinchi bo‘l! 🏁' : 'Server bilan aloqa yo‘q.'}</p>`;
      return;
    }
    const row = (r: { rank: number; name: string; score: number; timeMs: number }, me = false) =>
      `<div class="row ${me ? 'me' : ''}"><span class="rk">${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span>
       <span class="nm">${esc(r.name)}</span><span class="sc">${fmtNum(r.score)}</span><span class="tm">${fmtTime(r.timeMs / 1000)}</span></div>`;
    box.innerHTML = data.top.map((r) => row(r, !!r.me)).join('') + (data.me && !data.top.some((r) => r.me) ? `<div class="sep">…</div>${row(data.me, true)}` : '');
  }

  // ===================================================================== online

  private async createRoom(): Promise<void> {
    if (!Room.available) {
      overlay(this.ui, `<h2>Online</h2><p class="muted">Do‘st bilan o‘ynash faqat Telegram ichida ishlaydi.</p><div class="menu"><button class="btn" data-act="ok">OK</button></div>`);
      bind(this.ui, { ok: () => closeOverlay(this.ui) });
      return;
    }
    const g = newGame();
    const room = await Room.create<NetState>(GAME_ID, toNet(g, 0));
    if (!room || !this.alive) return;
    localStorage.setItem(ROOM_KEY, room.data.id);
    this.enterRoom(room);
  }

  private async joinRoom(id: string): Promise<void> {
    render(this.ui, `<div class="head"></div><p class="muted">Xonaga ulanmoqda…</p>`);
    const room = inTelegram ? await Room.join<NetState>(id) : null;
    if (!this.alive) return;
    if (!room) {
      localStorage.removeItem(ROOM_KEY);
      overlay(this.ui, `<h2>Xona topilmadi</h2><p class="muted">Havola eskirgan yoki o‘yin tugagan.</p><div class="menu"><button class="btn primary" data-act="ok">Menyu</button></div>`);
      bind(this.ui, { ok: this.showMenu });
      return;
    }
    if (room.data.seat < 0) {
      overlay(this.ui, `<h2>Xona band</h2><p class="muted">Bu o‘yinda allaqachon ikki kishi bor.</p><div class="menu"><button class="btn primary" data-act="ok">Menyu</button></div>`);
      bind(this.ui, { ok: this.showMenu });
      return;
    }
    localStorage.setItem(ROOM_KEY, room.data.id);
    this.enterRoom(room);
  }

  private enterRoom(room: Room<NetState>): void {
    this.room = room;
    const st = room.data.state!;
    this.netN = st.n;
    this.start({ kind: 'online' }, fromNet(st.g));
    this.applyRoom(room.data, true);
    room.listen((d) => this.applyRoom(d, false));
  }

  private applyRoom(d: RoomData<NetState>, first: boolean): void {
    if (!this.alive || !this.view) return;
    const me = d.seat;
    const nm = (i: number) => (i === me ? 'Sen' : d.names[i] || 'Do‘st');
    this.names = [nm(0), nm(1)];
    const st = d.state;
    if (st && st.n > this.netN) {
      const prev = this.netN;
      this.netN = st.n;
      // raqib zarbasi: oldingi holatdan qayta o'ynatamiz, oxirida server holatiga tenglashtiramiz
      if (st.last && st.last.by !== me && st.last.n === st.n && !first && prev === st.n - 1) {
        this.g.balls = unpack(st.last.before);
        const target = fromNet(st.g);
        this.roll(st.last.shot, () => {
          this.g = target;
          this.afterTurn();
        }, false);
        this.updateHud();
        return;
      }
      this.g = fromNet(st.g);
    }
    if (d.status === 'wait') {
      this.phase = 'wait';
      this.showInvite();
    } else if (this.phase !== 'roll') {
      closeOverlay(this.ui);
      this.afterTurn();
    }
    this.updateHud();
  }

  private showInvite(): void {
    const room = this.room!;
    overlay(
      this.ui,
      `<h2>Do‘stingni chaqir</h2>
       <p class="muted">Havolani yubor — do‘sting ochishi bilan o‘yin boshlanadi. Sen birinchi urasan.</p>
       <div class="menu">
         <button class="btn gold" data-act="inv">📣 Taklif yuborish</button>
         <button class="btn ghost" data-act="menu">☰ Menyu</button>
       </div>
       <p class="muted small">Xona: ${esc(room.data.id)} · ⏳ kutilmoqda…</p>`,
    );
    bind(this.ui, {
      inv: () => room.invite('🎱 Bilyard o‘ynaymizmi? Men kutayapman — bos va boshla!'),
      menu: this.showMenu,
    });
  }

  // ===================================================================== o'yin

  private start(mode: Mode, game?: Game): void {
    unlockAudio();
    this.stop(mode.kind === 'online');
    this.mode = mode;
    this.g = game ?? newGame();
    this.sinking.clear();
    this.paused = false;
    this.startedAt = performance.now();
    this.names = mode.kind === 'bot' ? ['Sen', `Bot · ${BOTS[mode.level].name}`] : mode.kind === 'local' ? ['1-o‘yinchi', '2-o‘yinchi'] : this.names;

    render(
      this.ui,
      `<div class="hud bl-hud">
         <button class="icon small" data-act="pause">❚❚</button>
         <div class="bl-score">
           <div class="bl-p" id="p0"><b class="bl-n"></b><span class="bl-dots"></span></div>
           <div class="bl-p" id="p1"><b class="bl-n"></b><span class="bl-dots"></span></div>
         </div>
       </div>
       <div class="bl-msg" id="b-msg"></div>
       <div class="bl-power" id="b-power"><div class="bl-pfill"></div><small>KUCH</small></div>
       <div class="bl-fine" id="b-fine"><span>◀</span><i></i><span>▶</span></div>`,
      'screen game bl-game',
    );
    bind(this.ui, { pause: this.showPause });
    telegram.backButton(this.showPause);

    const cv = document.createElement('canvas');
    this.canvas = cv;
    this.ctx.stage.appendChild(cv);
    this.view = new TableView(cv);
    this.layout();
    cv.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('resize', this.onResize);
    const pw = this.ui.querySelector<HTMLElement>('#b-power')!;
    pw.addEventListener('pointerdown', this.onPowerDown);
    const fine = this.ui.querySelector<HTMLElement>('#b-fine')!;
    fine.addEventListener('pointerdown', (e) => {
      if (!this.canAim()) return;
      this.drag = 'fine';
      this.dragX = e.clientX;
    });
    this.aimAtNearest();
    this.phase = mode.kind === 'online' ? 'wait' : 'aim';
    this.updateHud();
    if (mode.kind !== 'online') this.afterTurn();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) (window as unknown as { __bil: unknown }).__bil = this;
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
      this.view?.dispose();
      this.view = null;
      this.canvas.remove();
      this.canvas = null;
    }
    this.ctx.stage.innerHTML = '';
    this.after = null;
    this.rollRes = null;
    telegram.closingConfirmation(false);
  }

  private layout(): void {
    const host = this.ctx.stage;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas!.style.width = host.clientWidth + 'px';
    this.canvas!.style.height = host.clientHeight + 'px';
    this.view!.resize(host.clientWidth, host.clientHeight, dpr, PAD_R, PAD_B);
  }

  private onResize = (): void => {
    requestAnimationFrame(() => this.view && this.layout());
  };

  private get myTurn(): boolean {
    if (this.mode.kind === 'local') return true;
    if (this.mode.kind === 'bot') return this.g.turn === 0;
    return !!this.room && this.room.data.seat === this.g.turn && this.room.data.status === 'play';
  }

  private canAim(): boolean {
    return this.phase === 'aim' && this.myTurn && !this.paused;
  }

  private get dir(): { dx: number; dy: number } {
    return { dx: Math.cos(this.ang), dy: Math.sin(this.ang) };
  }

  private aimAtNearest(): void {
    const c = this.g.balls[0];
    let best: Ball | null = null;
    for (const b of this.g.balls) if (b.on && b.id && (!best || Math.hypot(b.x - c.x, b.y - c.y) < Math.hypot(best.x - c.x, best.y - c.y))) best = b;
    if (best) this.ang = Math.atan2(best.y - c.y, best.x - c.x);
  }

  // ------------------------------------------------------------------ boshqaruv

  private onDown = (e: PointerEvent): void => {
    if (!this.canAim() || !this.view) return;
    unlockAudio();
    const p = this.view.pick(e.clientX, e.clientY, this.canvas!.getBoundingClientRect());
    if (!p) return;
    const c = this.g.balls[0];
    if (this.g.hand && Math.hypot(p.x - c.x, p.y - c.y) < 3.2) {
      this.drag = 'place';
    } else {
      this.drag = 'aim';
      this.aimTo(p);
    }
  };

  private aimTo(p: { x: number; y: number }): void {
    const c = this.g.balls[0];
    if (Math.hypot(p.x - c.x, p.y - c.y) > 0.4) this.ang = Math.atan2(p.y - c.y, p.x - c.x);
  }

  private onMove = (e: PointerEvent): void => {
    if (!this.drag || !this.view) return;
    if (this.drag === 'fine') {
      this.ang -= (e.clientX - this.dragX) * 0.0022;
      this.dragX = e.clientX;
      return;
    }
    if (this.drag === 'power') {
      this.power = Math.max(0, Math.min(1, (e.clientY - this.powerTop) / this.powerH));
      this.updatePower();
      return;
    }
    const p = this.view.pick(e.clientX, e.clientY, this.canvas!.getBoundingClientRect());
    if (!p) return;
    if (this.drag === 'aim') this.aimTo(p);
    else if (this.drag === 'place') {
      const x = Math.max(R, Math.min(W - R, p.x));
      const y = Math.max(R, Math.min(KITCHEN_Y, p.y));
      if (freeSpot(this.g.balls, x, y, 0)) {
        this.g.balls[0].x = x;
        this.g.balls[0].y = y;
      }
    }
  };

  private onUp = (): void => {
    const d = this.drag;
    this.drag = null;
    if (d === 'power') {
      const pw = this.power;
      this.power = 0;
      this.updatePower();
      if (pw > 0.03 && this.canAim()) this.shoot(pw);
    }
  };

  private onPowerDown = (e: PointerEvent): void => {
    if (!this.canAim()) return;
    unlockAudio();
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    this.powerTop = r.top + 8;
    this.powerH = r.height - 16;
    this.drag = 'power';
    this.power = Math.max(0, Math.min(1, (e.clientY - this.powerTop) / this.powerH));
    this.updatePower();
  };

  private updatePower(): void {
    const f = this.ui.querySelector<HTMLElement>('.bl-pfill');
    if (f) f.style.height = `${this.power * 100}%`;
  }

  // ------------------------------------------------------------------ zarba

  private shoot(power: number): void {
    const { dx, dy } = this.dir;
    const shot: Shot = { dx, dy, power };
    const by = this.g.turn;
    const before = pack(this.g.balls);
    if (this.mode.kind === 'online' && this.room) {
      // natijani darhol hisoblab yuboramiz — raqib kutib qolmasin
      const sim = { ...this.g, balls: clone(this.g.balls), score: [...this.g.score] as [number, number], shots: [...this.g.shots] as [number, number], pottedBy: [[...this.g.pottedBy[0]], [...this.g.pottedBy[1]]] as [number[], number[]] };
      const res: ShotResult = { firstHit: -1, potted: [], steps: 0 };
      strike(sim.balls, shot);
      while (step(sim.balls, res) && res.steps < 240 * 25);
      applyRules(sim, res);
      const n = this.netN + 1;
      this.netN = n;
      void this.room.send(toNet(sim, n, { by, shot, before, n }), sim.turn, sim.winner >= 0).then((ok) => {
        if (!ok && this.alive) this.toast('⚠️ Aloqa yo‘q — zarba yuborilmadi', 2500);
      });
    }
    this.roll(shot, () => {
      const v = applyRules(this.g, this.rollRes!);
      this.verdict(v.foul, v.gained, by);
      this.afterTurn();
    }, true);
  }

  /** Zarbani real vaqtda o'ynatish. */
  private roll(shot: Shot, done: () => void, mine: boolean): void {
    this.phase = 'roll';
    this.rollShot = shot;
    this.rollRes = { firstHit: -1, potted: [], steps: 0, ev: [] };
    this.rollAcc = 0;
    this.after = () => {
      this.rollShot = null;
      done();
    };
    // kiy oldinga — keyin zarba
    this.cueAnim = { t0: performance.now(), power: shot.power };
    void mine;
    telegram.closingConfirmation(true);
  }

  private cueAnim: { t0: number; power: number } | null = null;

  private verdict(foul: string, gained: number, by: number): void {
    const who = this.mode.kind === 'online' ? (by === this.room?.data.seat ? 'Sen' : this.names[by]) : this.names[by];
    if (foul === 'cue') this.toast('❌ Jarima: biton tushdi', 1800);
    else if (foul === 'miss') this.toast('❌ Jarima: hech bir sharga tegmadi', 1800);
    else if (gained > 0) {
      this.toast(gained > 1 ? `🔥 ${who}: +${gained}!` : `✅ ${who}: +1`, 1200);
      telegram.haptic(gained > 1 ? 'heavy' : 'success');
    }
  }

  private afterTurn(): void {
    this.updateHud();
    const g = this.g;
    if (g.winner >= 0) {
      this.gameOver();
      return;
    }
    if (this.mode.kind === 'bot' && g.turn === 1) {
      this.phase = 'think';
      this.toast('🤖 Bot o‘ylayapti…', 900);
      const lvl = BOTS[this.mode.level];
      setTimeout(() => {
        if (!this.alive || this.phase !== 'think' || !this.view) return;
        if (g.hand) {
          // bot bitonni qulay joyga qo'yadi
          const c = g.balls[0];
          const spot = placeNear(g.balls, W / 2, KITCHEN_Y * 0.6, 0);
          c.x = spot.x;
          c.y = spot.y;
        }
        const s = botShot(g, lvl, Math.random);
        this.ang = Math.atan2(s.dy, s.dx);
        this.phase = 'think';
        setTimeout(() => {
          if (!this.alive || !this.view) return;
          const by = this.g.turn;
          this.roll(s, () => {
            const v = applyRules(this.g, this.rollRes!);
            this.verdict(v.foul, v.gained, by);
            this.afterTurn();
          }, false);
        }, 550);
      }, 700);
      return;
    }
    if (this.mode.kind === 'online' && !this.myTurn) {
      this.phase = 'wait';
      this.setMsg(`⏳ ${esc(this.names[g.turn])} uryapti…`);
      return;
    }
    this.phase = 'aim';
    this.aimAtNearest();
    this.setMsg(g.hand ? '✋ Bitonni "uy"ga qo‘yishing mumkin' : this.mode.kind === 'local' ? `🎯 ${esc(this.names[g.turn])} uradi` : '');
  }

  // ------------------------------------------------------------------ sikl

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const v = this.view;
    if (!v) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    let pull = 0;
    if (this.drag === 'power') pull = this.power;
    if (this.cueAnim) {
      const k = (now - this.cueAnim.t0) / 1000;
      if (k < 0.12) pull = this.cueAnim.power * (1 - k / 0.12);
      else {
        // kiy bitonga tegdi — zarba boshlanadi
        sfx.cue(this.cueAnim.power);
        strike(this.g.balls, this.rollShot!);
        this.cueAnim = null;
      }
    } else if (this.phase === 'roll' && this.rollRes && !this.paused) {
      this.rollAcc += dt;
      let moving = true;
      let n = 0;
      while (this.rollAcc >= DT && n < 240) {
        moving = step(this.g.balls, this.rollRes);
        this.rollAcc -= DT;
        n++;
        if (!moving) break;
      }
      this.sounds(now);
      if (!moving || this.rollRes.steps > 240 * 25) {
        for (const b of this.g.balls) (b.vx = 0), (b.vy = 0);
        const fn = this.after;
        this.after = null;
        telegram.closingConfirmation(false);
        setTimeout(() => fn?.(), 250);
        this.phase = 'think';
      }
    }
    const showAim = (this.phase === 'aim' && this.myTurn) || this.cueAnim !== null || (this.phase === 'think' && this.mode.kind === 'bot' && this.g.turn === 1);
    const { dx, dy } = this.dir;
    const c = this.g.balls[0];
    v.setBalls(this.g.balls, this.sinking, now);
    v.setAim(showAim && c.on, c, dx, dy, pull, this.phase === 'aim' && this.myTurn ? aimTrace(this.g.balls, dx, dy) : null, this.g.hand && this.phase === 'aim');
    v.render();
  };

  private sounds(now: number): void {
    const ev = this.rollRes?.ev;
    if (!ev || !ev.length) return;
    for (let i = 0; i < ev.length; i += 2) {
      const k = ev[i];
      const val = ev[i + 1];
      if (k === 1) sfx.clack(val);
      else if (k === 2 && val > 3) sfx.rail(val);
      else if (k === 3) {
        sfx.pocket();
        this.sinking.set(val, now);
        telegram.haptic('medium');
        // tushgan sharni bir zum ko'rsatamiz (luzaga botish), keyin yashiriladi
        const b = this.g.balls.find((q) => q.id === val);
        if (b) b.on = false;
        setTimeout(() => this.sinking.delete(val), 400);
      }
    }
    ev.length = 0;
  }

  // ------------------------------------------------------------------ HUD

  private updateHud(): void {
    const g = this.g;
    for (const i of [0, 1] as const) {
      const el = this.ui.querySelector<HTMLElement>(`#p${i}`);
      if (!el) continue;
      el.classList.toggle('on', g.turn === i && g.winner < 0);
      el.querySelector('.bl-n')!.textContent = `${this.names[i]} · ${g.score[i]}`;
      el.querySelector('.bl-dots')!.innerHTML = Array.from({ length: WIN_SCORE }, (_, k) => `<i class="${k < g.score[i] ? 'on' : ''}"></i>`).join('');
    }
  }

  private msgTimer = 0;

  private setMsg(html: string): void {
    const el = this.ui.querySelector<HTMLElement>('#b-msg');
    if (!el) return;
    el.innerHTML = html;
    el.classList.toggle('on', !!html);
  }

  private toast(text: string, ms: number): void {
    this.setMsg(esc(text));
    clearTimeout(this.msgTimer);
    this.msgTimer = window.setTimeout(() => {
      if (this.phase === 'aim' && this.g.hand) this.setMsg('✋ Bitonni "uy"ga qo‘yishing mumkin');
      else if (this.phase !== 'wait') this.setMsg('');
    }, ms);
  }

  private showPause = (): void => {
    if (!this.view || this.phase === 'over') return;
    if (this.mode.kind === 'online') {
      overlay(
        this.ui,
        `<h2>Online o‘yin</h2><p class="muted">O‘yin saqlanadi — keyin davom ettirsang bo‘ladi. Navbating kelganda bot xabar beradi.</p>
         <div class="menu"><button class="btn primary" data-act="resume">▶ Qaytish</button>
         ${this.room?.data.status === 'wait' ? '<button class="btn gold" data-act="inv">📣 Taklif yuborish</button>' : ''}
         <button class="btn ghost" data-act="menu">☰ Menyu</button></div>`,
      );
      bind(this.ui, { resume: () => closeOverlay(this.ui), inv: () => this.room?.invite('🎱 Bilyard o‘ynaymizmi? Bos va boshla!'), menu: this.showMenu });
      return;
    }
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
    bind(this.ui, { resume: this.resume, restart: () => this.start(this.mode), menu: this.showMenu });
  };

  private resume = (): void => {
    closeOverlay(this.ui);
    this.paused = false;
    this.last = performance.now();
    telegram.backButton(this.showPause);
  };

  private gameOver(): void {
    this.phase = 'over';
    this.setMsg('');
    const g = this.g;
    const mode = this.mode;
    let title: string;
    let iWon = false;
    if (mode.kind === 'bot') {
      iWon = g.winner === 0;
      title = iWon ? 'G‘alaba! 🏆' : 'Bot yutdi';
    } else if (mode.kind === 'online') {
      iWon = g.winner === this.room?.data.seat;
      title = iWon ? 'G‘alaba! 🏆' : `${esc(this.names[g.winner as 0 | 1])} yutdi`;
      localStorage.removeItem(ROOM_KEY);
    } else title = `${esc(this.names[g.winner as 0 | 1])} yutdi! 🏆`;
    if (iWon || mode.kind === 'local') {
      sfx.win();
      telegram.haptic('success');
    } else {
      sfx.lose();
      telegram.haptic('error');
    }
    const timeMs = Math.round(performance.now() - this.startedAt);
    const score = mode.kind === 'bot' && iWon ? 100 * (WIN_SCORE - g.score[1]) + Math.max(0, 300 - 10 * g.shots[0]) : 0;
    if (mode.kind === 'bot' && iWon) recordWin(mode.level);
    setTimeout(() => {
      if (!this.alive || !this.view) return;
      overlay(
        this.ui,
        `<h2>${title}</h2>
         <div class="bl-final"><b>${g.score[0]} : ${g.score[1]}</b></div>
         ${score ? `<div class="stats"><div><b>${fmtNum(score)}</b><span>ochko</span></div><div><b>${g.shots[0]}</b><span>zarba</span></div><div><b id="rank">…</b><span>o‘rin</span></div></div>` : ''}
         <div class="menu">
           ${mode.kind === 'online' ? '<button class="btn primary" data-act="rematch">↻ Revansh (yangi xona)</button>' : '<button class="btn primary" data-act="again">↻ Yana o‘ynash</button>'}
           <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
           <button class="btn ghost" data-act="menu">☰ Menyu</button>
         </div>`,
      );
      telegram.backButton(this.showMenu);
      bind(this.ui, {
        again: () => this.start(mode),
        rematch: () => void this.createRoom(),
        menu: this.showMenu,
        share: () =>
          telegram.share(
            deepLink('bilyard'),
            iWon ? `🎱 Bilyardda ${g.score[0]}:${g.score[1]} hisobida yutdim! Kel, o‘ynaymiz 😎` : '🎱 Bilyard o‘ynaymizmi? 3D stol, haqiqiy fizika!',
          ),
      });
      if (score && mode.kind === 'bot' && inTelegram && timeMs > 10_000)
        void api.submitScore({ game: GAME_ID, level: mode.level + 1, score, timeMs: Math.min(timeMs, 3_600_000), stars: 0, cleared: 0 }).then((r) => {
          const el = this.ui.querySelector('#rank');
          if (el) el.textContent = r?.rank ? `#${r.rank}` : '—';
        });
      else {
        const el = this.ui.querySelector('#rank');
        if (el) el.textContent = '—';
      }
    }, 900);
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new BilyardApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
