/* Nard (uzun nard) 3D — botga qarshi, bitta telefonda ikki kishi, do'st bilan online. */
import './nard.css';
import { BOTS, CHECKERS, OFF, absOf, apply, botPick, clonePos, endTurn, initial, isMars, nextMoves, pathOf, pips, planTurn, restDice, roll, winner, type Move, type Pos, type TurnPlan } from './logic';
import { BoardView, OFF_ID } from './render';
import { progress, recordWin } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { deepLink } from '../../shared/env';
import { Room, type RoomData } from '../../shared/room';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'nard';
const ROOM_KEY = 'gh_nard_room_v1';
const PAD_TOP = 0;
const PAD_BOTTOM = 84;

type Mode = { kind: 'bot'; level: number } | { kind: 'local' } | { kind: 'online' };
type Phase = 'roll' | 'move' | 'confirm' | 'bot' | 'wait' | 'replay' | 'over';

interface NetState {
  n: number;
  pos: Pos;
  last?: { by: 0 | 1; dice: [number, number]; moves: Move[]; before: Pos };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class NardApp implements GameHandle {
  private alive = true;
  private view: BoardView | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private raf = 0;

  private mode: Mode = { kind: 'bot', level: 0 };
  private pos: Pos = initial();
  private phase: Phase = 'roll';
  private dice: [number, number] | null = null;
  private rest: number[] = [];
  private head = 0;
  private done: Move[] = [];
  private plan: TurnPlan = { need: 0, needDie: 0, limit: 1 };
  private startPos: Pos = initial();
  private sel: number | null = null;
  private names: [string, string] = ['Sen', 'Bot'];
  private room: Room<NetState> | null = null;
  private netN = 0;
  private turns = 0;
  private startedAt = 0;
  private boardTab = 0;
  private epoch = 0; // eski asinxron animatsiyalarni to'xtatish uchun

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
       <div class="nd-logo">
         <div class="nd-dice"><i>⚃</i><i>⚅</i></div>
         <h1>NARD</h1>
         <p class="sub">Uzun nard · 15 tadan dona</p>
       </div>
       <div class="menu">
         ${saved ? '<button class="btn primary" data-act="resume">▶ Online o‘yinni davom ettirish</button>' : ''}
         <div class="nd-bots">${BOTS.map((b, i) => `<button class="btn ${i === 0 && !saved ? 'primary' : ''}" data-bot="${i}">🤖 ${esc(b.name)}<small>${p.wins[i] ? `🏆 ${p.wins[i]}` : ''}</small></button>`).join('')}</div>
         <button class="btn gold" data-act="online">👥 Do‘st bilan (online)</button>
         <button class="btn" data-act="local">📱 Bitta telefonda ikki kishi</button>
         <button class="btn" data-act="board">🏆 Reyting</button>
         <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇 Tovush o‘chiq' : '🔊 Tovush yoqiq'}</button>
       </div>
       <p class="hint"><b>Qoidalar:</b> ikkalangiz bir tomonga (soat miliga qarshi) yurasiz. Raqib donasi turgan nuqtaga tushib bo‘lmaydi. Boshdan bir yurishda bitta dona chiqadi (birinchi yurishda 6-6, 4-4, 3-3 — ikkita). 6 ta ketma-ket to‘siq qurib raqibni butunlay qamab bo‘lmaydi. Hamma dona uyga yig‘ilgach — chiqariladi. Birinchi bo‘lib 15 tasini chiqargan yutadi; raqib birorta ham chiqarmagan bo‘lsa — <b>mars</b>.</p>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('nd-bg');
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
       <p class="muted">Botni yutganlar: mars va tez g‘alaba — ko‘proq ochko.</p>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
    );
    (this.ui.firstElementChild as HTMLElement).classList.add('nd-bg');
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
    const room = await Room.create<NetState>(GAME_ID, { n: 0, pos: initial() });
    if (!room || !this.alive) return;
    localStorage.setItem(ROOM_KEY, room.data.id);
    this.enterRoom(room);
  }

  private async joinRoom(id: string): Promise<void> {
    render(this.ui, `<div class="head"></div><p class="muted">Xonaga ulanmoqda…</p>`);
    const room = inTelegram ? await Room.join<NetState>(id) : null;
    if (!this.alive) return;
    if (!room || room.data.seat < 0) {
      if (!room) localStorage.removeItem(ROOM_KEY);
      overlay(this.ui, `<h2>${room ? 'Xona band' : 'Xona topilmadi'}</h2><p class="muted">${room ? 'Bu o‘yinda allaqachon ikki kishi bor.' : 'Havola eskirgan yoki o‘yin tugagan.'}</p><div class="menu"><button class="btn primary" data-act="ok">Menyu</button></div>`);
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
    this.start({ kind: 'online' }, st.pos);
    this.applyRoom(room.data, true);
    room.listen((d) => this.applyRoom(d, false));
  }

  private applyRoom(d: RoomData<NetState>, first: boolean): void {
    if (!this.alive || !this.view) return;
    const me = d.seat;
    this.names = [me === 0 ? 'Sen' : d.names[0] || 'Do‘st', me === 1 ? 'Sen' : d.names[1] || 'Do‘st'];
    const st = d.state;
    if (st && st.n > this.netN) {
      const prevN = this.netN;
      this.netN = st.n;
      if (!first && st.last && st.last.by !== me && prevN === st.n - 1) {
        void this.replay(st);
        this.updateHud();
        return;
      }
      this.pos = st.pos;
      this.view.layout(this.pos, false, performance.now());
    }
    this.updateHud();
    if (d.status === 'wait') {
      this.phase = 'wait';
      overlay(
        this.ui,
        `<h2>Do‘stingni chaqir</h2><p class="muted">Havolani yubor — do‘sting ochishi bilan o‘yin boshlanadi. Sen oq donalar bilan birinchi yurasan.</p>
         <div class="menu"><button class="btn gold" data-act="inv">📣 Taklif yuborish</button><button class="btn ghost" data-act="menu">☰ Menyu</button></div>
         <p class="muted small">⏳ kutilmoqda…</p>`,
      );
      bind(this.ui, { inv: () => this.room?.invite('🎲 Nard o‘ynaymizmi? Men kutayapman — bos va boshla!'), menu: this.showMenu });
      return;
    }
    closeOverlay(this.ui);
    if (this.phase !== 'replay') this.beginTurn();
  }

  private async replay(st: NetState): Promise<void> {
    const last = st.last!;
    const ep = this.epoch;
    this.phase = 'replay';
    this.pos = clonePos(last.before);
    this.view!.layout(this.pos, false, performance.now());
    this.setMsg(`🎲 ${esc(this.names[last.by])}: ${last.dice[0]} va ${last.dice[1]}`);
    this.view!.rollDice(last.dice, performance.now());
    sfx.clack(20);
    await sleep(900);
    for (const m of last.moves) {
      if (ep !== this.epoch || !this.view) return;
      this.pos = apply(this.pos, last.by, m);
      this.view.layout(this.pos, true, performance.now());
      sfx.place();
      await sleep(480);
    }
    if (ep !== this.epoch || !this.view) return;
    this.pos = st.pos;
    this.view.layout(this.pos, true, performance.now());
    this.view.hideDice();
    this.phase = 'wait';
    this.updateHud();
    this.beginTurn();
  }

  // ===================================================================== o'yin

  private start(mode: Mode, pos?: Pos): void {
    unlockAudio();
    this.stop(mode.kind === 'online');
    this.epoch++;
    this.mode = mode;
    this.pos = pos ? clonePos(pos) : initial();
    this.turns = 0;
    this.startedAt = performance.now();
    if (mode.kind === 'bot') this.names = ['Sen', `Bot · ${BOTS[mode.level].name}`];
    else if (mode.kind === 'local') this.names = ['Oq', 'Qora'];
    render(
      this.ui,
      `<div class="hud nd-hud">
         <button class="icon small" data-act="pause">❚❚</button>
         <div class="nd-players">
           <div class="nd-p" id="np0"><i class="nd-chip w"></i><b></b><small></small></div>
           <div class="nd-p" id="np1"><i class="nd-chip b"></i><b></b><small></small></div>
         </div>
       </div>
       <div class="nd-msg" id="n-msg"></div>
       <div class="nd-bar">
         <button class="btn ghost nd-undo" data-act="undo">↶</button>
         <div class="nd-rest" id="n-rest"></div>
         <button class="btn primary nd-main" data-act="main" id="n-main">🎲 Zar tashlash</button>
       </div>`,
      'screen game nd-game',
    );
    bind(this.ui, { pause: this.showPause, undo: this.undo, main: this.mainBtn });
    telegram.backButton(this.showPause);
    const cv = document.createElement('canvas');
    this.canvas = cv;
    this.ctx.stage.appendChild(cv);
    this.view = new BoardView(cv);
    this.layout();
    this.view.layout(this.pos, false, performance.now());
    cv.addEventListener('pointerdown', this.onTap);
    window.addEventListener('resize', this.onResize);
    this.raf = requestAnimationFrame(this.frame);
    this.updateHud();
    if (mode.kind !== 'online') this.beginTurn();
    if (import.meta.env.DEV) (window as unknown as { __nard: unknown }).__nard = this;
  }

  private stop(keepRoom = false): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.epoch++;
    if (!keepRoom) {
      this.room?.close();
      this.room = null;
    }
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onTap);
      window.removeEventListener('resize', this.onResize);
      this.view?.dispose();
      this.view = null;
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
    this.view!.resize(host.clientWidth, host.clientHeight, Math.min(window.devicePixelRatio || 1, 2), PAD_TOP, PAD_BOTTOM);
  }

  private onResize = (): void => {
    requestAnimationFrame(() => this.view && this.layout());
  };

  private get myTurn(): boolean {
    if (this.mode.kind === 'local') return true;
    if (this.mode.kind === 'bot') return this.pos.turn === 0;
    return !!this.room && this.room.data.seat === this.pos.turn && this.room.data.status === 'play';
  }

  private beginTurn(): void {
    if (!this.view) return;
    const w = winner(this.pos);
    if (w >= 0) {
      this.gameOver(w as 0 | 1);
      return;
    }
    this.dice = null;
    this.done = [];
    this.sel = null;
    this.view.hideDice();
    this.view.setHints(this.pos, null, [], this.pos.turn, []);
    if (this.mode.kind === 'bot' && this.pos.turn === 1) {
      void this.botTurn();
      return;
    }
    if (!this.myTurn) {
      this.phase = 'wait';
      this.setMsg(`⏳ ${esc(this.names[this.pos.turn])} yuryapti…`);
      this.updateButtons();
      return;
    }
    this.phase = 'roll';
    this.setMsg(this.mode.kind === 'local' ? `${this.pos.turn === 0 ? '⚪' : '⚫'} ${this.names[this.pos.turn]} yuradi` : '');
    this.updateButtons();
  }

  private mainBtn = (): void => {
    if (this.phase === 'roll') this.doRoll();
    else if (this.phase === 'confirm') void this.finishTurn();
  };

  private doRoll(): void {
    if (!this.view || this.phase !== 'roll') return;
    unlockAudio();
    const d = roll(Math.random);
    this.dice = d;
    this.view.rollDice(d, performance.now());
    sfx.clack(25);
    setTimeout(() => sfx.clack(12), 180);
    telegram.haptic('medium');
    this.phase = 'move';
    this.updateButtons();
    const ep = this.epoch;
    setTimeout(() => {
      if (ep !== this.epoch || !this.view) return;
      this.startPos = clonePos(this.pos);
      this.rest = restDice(d);
      this.head = 0;
      this.done = [];
      this.plan = planTurn(this.pos, d);
      if (this.plan.need === 0) {
        this.setMsg(`🎲 ${d[0]}-${d[1]}: yurish imkoni yo‘q`);
        this.phase = 'confirm';
        this.updateButtons();
        return;
      }
      this.setMsg(d[0] === d[1] ? `🎲 Juft ${d[0]}! — 4 ta yurish` : '');
      this.refreshHints();
    }, 800);
  }

  private movesNow(): Move[] {
    if (!this.dice) return [];
    return nextMoves(this.pos, this.rest, this.head, this.done.length, this.plan);
  }

  private refreshHints(): void {
    if (!this.view) return;
    const p = this.pos.turn;
    const moves = this.movesNow();
    if (!moves.length && this.dice) {
      this.phase = 'confirm';
      this.view.setHints(this.pos, null, [], p, []);
      this.updateButtons();
      return;
    }
    const sources = [...new Set(moves.map((m) => absOf(p, m.from)))];
    let dests: number[] = [];
    if (this.sel !== null) {
      const sp = pathOf(p, this.sel);
      dests = [...new Set(moves.filter((m) => m.from === sp).map((m) => (m.to === OFF ? OFF_ID : absOf(p, m.to))))];
    }
    this.view.setHints(this.pos, this.sel, dests, p, sources);
    this.updateButtons();
  }

  private onTap = (e: PointerEvent): void => {
    if (!this.view || this.phase !== 'move' || !this.myTurn || this.view.busy) return;
    const abs = this.view.pick(e.clientX, e.clientY, this.canvas!.getBoundingClientRect());
    if (abs === null) return;
    const p = this.pos.turn;
    const moves = this.movesNow();
    if (this.sel !== null) {
      const sp = pathOf(p, this.sel);
      const cands = moves.filter((m) => m.from === sp && (abs === OFF_ID ? m.to === OFF : m.to !== OFF && absOf(p, m.to) === abs));
      if (cands.length) {
        // chiqarishda — eng kichik mos zar
        const m = cands.sort((a, b) => a.die - b.die)[0];
        this.makeMove(m);
        return;
      }
    }
    if (abs !== OFF_ID && moves.some((m) => absOf(p, m.from) === abs)) {
      this.sel = abs;
      telegram.haptic('light');
    } else this.sel = null;
    this.refreshHints();
  };

  private makeMove(m: Move): void {
    const p = this.pos.turn;
    this.pos = apply(this.pos, p, m);
    this.done.push(m);
    this.rest.splice(this.rest.indexOf(m.die), 1);
    if (m.from === 0) this.head++;
    this.sel = null;
    this.view!.layout(this.pos, true, performance.now());
    sfx.place();
    telegram.haptic('light');
    if (m.to === OFF) sfx.powerup();
    // bitta joyda qolgan donaning keyingi yurishini darhol tanlab qo'yamiz (qulaylik)
    this.refreshHints();
  }

  private undo = (): void => {
    if (!this.done.length || !this.dice || (this.phase !== 'move' && this.phase !== 'confirm') || !this.myTurn) return;
    this.pos = clonePos(this.startPos);
    this.rest = restDice(this.dice);
    this.head = 0;
    this.done = [];
    this.sel = null;
    this.phase = 'move';
    this.view!.layout(this.pos, true, performance.now());
    this.refreshHints();
  };

  private async finishTurn(): Promise<void> {
    if (this.phase !== 'confirm' || !this.dice) return;
    const by = this.pos.turn;
    const before = this.startPos;
    const moves = [...this.done];
    const dice = this.dice;
    const w = winner(this.pos);
    const next = w >= 0 ? this.pos : endTurn(this.pos);
    this.turns++;
    if (this.mode.kind === 'online' && this.room) {
      const n = this.netN + 1;
      this.netN = n;
      const ok = await this.room.send({ n, pos: next, last: { by, dice, moves, before } }, next.turn, w >= 0);
      if (!ok) {
        this.netN--;
        this.setMsg('⚠️ Aloqa yo‘q — qayta urinib ko‘r');
        return;
      }
    }
    this.pos = next;
    this.updateHud();
    this.beginTurn();
  }

  private async botTurn(): Promise<void> {
    const ep = this.epoch;
    this.phase = 'bot';
    this.updateButtons();
    this.setMsg('🤖 Bot zar tashlayapti…');
    await sleep(500);
    if (ep !== this.epoch || !this.view) return;
    const d = roll(Math.random);
    this.view.rollDice(d, performance.now());
    sfx.clack(25);
    await sleep(950);
    if (ep !== this.epoch || !this.view) return;
    const pick = botPick(this.pos, d, BOTS[(this.mode as { level: number }).level], Math.random);
    this.setMsg(pick ? '' : `🤖 ${d[0]}-${d[1]}: yurish yo‘q`);
    for (const m of pick?.moves ?? []) {
      this.pos = apply(this.pos, 1, m);
      this.view.layout(this.pos, true, performance.now());
      sfx.place();
      await sleep(520);
      if (ep !== this.epoch || !this.view) return;
    }
    await sleep(350);
    if (ep !== this.epoch) return;
    if (winner(this.pos) < 0) this.pos = endTurn(this.pos);
    this.updateHud();
    this.beginTurn();
  }

  // ------------------------------------------------------------------ sikl

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.view) return;
    this.view.update(now);
    this.view.render();
  };

  // ------------------------------------------------------------------ HUD

  private updateHud(): void {
    for (const i of [0, 1] as const) {
      const el = this.ui.querySelector<HTMLElement>(`#np${i}`);
      if (!el) continue;
      el.classList.toggle('on', this.pos.turn === i && winner(this.pos) < 0);
      el.querySelector('b')!.textContent = this.names[i];
      el.querySelector('small')!.textContent = `${pips(this.pos, i)} pip · ⬆ ${this.pos.off[i]}/${CHECKERS}`;
    }
  }

  private updateButtons(): void {
    const main = this.ui.querySelector<HTMLButtonElement>('#n-main');
    const undo = this.ui.querySelector<HTMLButtonElement>('.nd-undo');
    const rest = this.ui.querySelector<HTMLElement>('#n-rest');
    if (!main || !undo || !rest) return;
    const mine = this.myTurn;
    main.style.visibility = mine && (this.phase === 'roll' || this.phase === 'confirm') ? 'visible' : 'hidden';
    main.textContent = this.phase === 'roll' ? '🎲 Zar tashlash' : '✓ Tayyor';
    main.classList.toggle('pulse', this.phase === 'roll' || this.phase === 'confirm');
    undo.style.visibility = mine && this.done.length > 0 && (this.phase === 'move' || this.phase === 'confirm') ? 'visible' : 'hidden';
    rest.innerHTML = this.phase === 'move' ? this.rest.map((v) => `<i>${v}</i>`).join('') : '';
  }

  private setMsg(html: string): void {
    const el = this.ui.querySelector<HTMLElement>('#n-msg');
    if (!el) return;
    el.innerHTML = html;
    el.classList.toggle('on', !!html);
  }

  private showPause = (): void => {
    if (!this.view || this.phase === 'over') return;
    overlay(
      this.ui,
      `<h2>${this.mode.kind === 'online' ? 'Online o‘yin' : 'Pauza'}</h2>
       ${this.mode.kind === 'online' ? '<p class="muted">O‘yin saqlanadi — navbating kelganda bot xabar beradi.</p>' : ''}
       <div class="menu"><button class="btn primary" data-act="r">▶ Davom etish</button>
       ${this.mode.kind !== 'online' ? '<button class="btn" data-act="re">↻ Qaytadan</button>' : ''}
       <button class="btn ghost" data-act="m">☰ Menyu</button></div>`,
    );
    telegram.backButton(() => closeOverlay(this.ui));
    bind(this.ui, {
      r: () => {
        closeOverlay(this.ui);
        telegram.backButton(this.showPause);
      },
      re: () => this.start(this.mode),
      m: this.showMenu,
    });
  };

  private gameOver(w: 0 | 1): void {
    this.phase = 'over';
    this.setMsg('');
    this.updateButtons();
    const mode = this.mode;
    const mars = isMars(this.pos, w);
    let iWon = false;
    let title: string;
    if (mode.kind === 'bot') {
      iWon = w === 0;
      title = iWon ? (mars ? 'MARS! 🏆🏆' : 'G‘alaba! 🏆') : mars ? 'Bot mars qildi 😬' : 'Bot yutdi';
    } else if (mode.kind === 'online') {
      iWon = w === this.room?.data.seat;
      title = iWon ? (mars ? 'MARS! 🏆🏆' : 'G‘alaba! 🏆') : `${esc(this.names[w])} yutdi${mars ? ' (mars)' : ''}`;
      localStorage.removeItem(ROOM_KEY);
    } else title = `${this.names[w]} yutdi${mars ? ' — MARS!' : '!'} 🏆`;
    if (iWon || mode.kind === 'local') sfx.win();
    else sfx.lose();
    const timeMs = Math.round(performance.now() - this.startedAt);
    const score = mode.kind === 'bot' && iWon ? (mars ? 500 : 300) + Math.max(0, 200 - this.turns * 3) : 0;
    if (mode.kind === 'bot' && iWon) recordWin(mode.level);
    overlay(
      this.ui,
      `<h2>${title}</h2>
       <p class="muted">Chiqarilgan donalar: ${this.pos.off[0]} : ${this.pos.off[1]}</p>
       ${score ? `<div class="stats"><div><b>${fmtNum(score)}</b><span>ochko</span></div><div><b>${this.turns}</b><span>yurish</span></div><div><b id="rank">…</b><span>o‘rin</span></div></div>` : ''}
       <div class="menu">
         ${mode.kind === 'online' ? '<button class="btn primary" data-act="re">↻ Revansh (yangi xona)</button>' : '<button class="btn primary" data-act="again">↻ Yana o‘ynash</button>'}
         <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
         <button class="btn ghost" data-act="menu">☰ Menyu</button>
       </div>`,
    );
    telegram.backButton(this.showMenu);
    bind(this.ui, {
      again: () => this.start(mode),
      re: () => void this.createRoom(),
      menu: this.showMenu,
      share: () => telegram.share(deepLink('nard'), iWon ? `🎲 Nardda ${mars ? 'MARS qildim' : 'yutdim'}! Kel, bir o‘yin o‘ynaymiz 😎` : '🎲 Nard o‘ynaymizmi? 3D taxta, haqiqiy zarlar!'),
    });
    if (score && inTelegram && timeMs > 20_000 && mode.kind === 'bot')
      void api.submitScore({ game: GAME_ID, level: mode.level + 1, score, timeMs: Math.min(timeMs, 3_600_000), stars: 0, cleared: 0 }).then((r) => {
        const el = this.ui.querySelector('#rank');
        if (el) el.textContent = r?.rank ? `#${r.rank}` : '—';
      });
    else {
      const el = this.ui.querySelector('#rank');
      if (el) el.textContent = '—';
    }
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new NardApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
