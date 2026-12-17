/* Shaxmat — botga qarshi (5 daraja), bitta telefonda ikki kishi, do'st bilan online. */
import './shaxmat.css';
import {
  BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK, Position, colorOf, mFlag, mFrom, mPromo, mTo, replay, result, san, typeOf, uci,
  F_EP, type Result,
} from './logic';
import { LEVELS, search } from './ai';
import { DEFS, pieceSvg } from './pieces';
import { progress, recordGame } from './progress';
import { api, type Board } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { setMuted, sfx, suspendAudio, tone, unlockAudio } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { deepLink } from '../../shared/env';
import { Room, type RoomData } from '../../shared/room';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'shaxmat';
const ROOM_KEY = 'gh_shaxmat_room_v1';
export const SAVE_KEY = 'gh_shaxmat_save_v1';

type Mode = { kind: 'bot'; level: number; color: 0 | 1 } | { kind: 'local' } | { kind: 'online' };

interface NetState {
  n: number;
  moves: string[];
  /** Server qo'yadi: taslim bo'lgan o'rindiq (0/1). */
  resign?: number;
}

interface Save {
  level: number;
  color: 0 | 1;
  moves: string[];
  undos: number;
  hints: number;
  ms: number;
}

const REASON: Record<Result['reason'], string> = {
  mate: 'Mat',
  stalemate: 'Pat — durang',
  fifty: '50 yurish qoidasi — durang',
  repeat: 'Uch marta takrorlandi — durang',
  material: 'Mat qilishga kuch yetmaydi — durang',
  resign: 'Taslim bo‘ldi',
};

const VAL = [0, 1, 3, 3, 5, 9, 0];

class ChessApp implements GameHandle {
  private alive = true;
  private mode: Mode = { kind: 'local' };
  private pos = new Position();
  private moves: string[] = [];
  private sans: string[] = [];
  private lastMove: number | null = null;
  private sel = -1;
  private legal: number[] = [];
  private flipped = false;
  private over: Result | null = null;
  private busy = false; // bot o'ylayapti / yuborilmoqda
  private undos = 0;
  private hints = 0;
  private hintMove: number | null = null;
  private startedAt = 0;
  private baseMs = 0;
  private names: [string, string] = ['Oq', 'Qora'];
  private room: Room<NetState> | null = null;
  private netN = 0;
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<number, { resolve: (m: string) => void; moves: string[]; level: number }>();
  private noWorker = false;
  private els = new Map<number, HTMLElement>(); // katak -> dona elementi
  private shown = new Int8Array(64); // ekranda ko'rsatilgan holat
  private boardTab = 0;
  private epoch = 0;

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
    this.saveBot();
  }

  destroy(): void {
    this.alive = false;
    this.saveBot();
    this.room?.close();
    this.worker?.terminate();
    telegram.backButton(null);
    telegram.closingConfirmation(false);
    this.ui.innerHTML = '';
  }

  // ===================================================================== menyu

  private showMenu = (): void => {
    this.leave();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const save = loadSave();
    const room = localStorage.getItem(ROOM_KEY);
    const color = settings.data.chessColor ?? 0;
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="sx-logo">
         <div class="sx-logo-pcs">${pieceSvg(KNIGHT, 0)}${pieceSvg(KING, 1)}</div>
         <h1>SHAXMAT</h1>
         <p class="sub">🏆 ${p.wins.reduce((a, b) => a + b, 0)} g‘alaba · ${p.draws} durang</p>
       </div>
       ${DEFS}
       <div class="menu sx-menu">
         ${room ? '<button class="btn gold" data-act="room">▶ Online o‘yinni davom ettirish</button>' : ''}
         ${save ? `<button class="btn primary" data-act="resume">▶ Davom etish · 🤖 ${esc(LEVELS[save.level].name)}</button>` : ''}
         <div class="sx-sec">🤖 Botga qarshi</div>
         <div class="sx-color">
           <span>Rangim:</span>
           <button class="${color === 0 ? 'on' : ''}" data-color="0">⚪ Oq</button>
           <button class="${color === 1 ? 'on' : ''}" data-color="1">⚫ Qora</button>
         </div>
         <div class="sx-levels">${LEVELS.map(
           (l, i) => `<button class="btn" data-lvl="${i}"><b>${i + 1}</b><span>${esc(l.name)}</span><small>${p.wins[i] ? `🏆 ${p.wins[i]}` : ''}</small></button>`,
         ).join('')}</div>
         <div class="sx-sec">👥 Do‘st bilan</div>
         <button class="btn gold" data-act="online">🌐 Online — havola yuborish</button>
         <button class="btn" data-act="local">📱 Bitta telefonda ikki kishi</button>
         <div class="sx-row">
           <button class="btn" data-act="board">🏆 Reyting</button>
           <button class="btn ghost" data-act="mute">${settings.data.muted ? '🔇' : '🔊'}</button>
         </div>
       </div>
       <p class="hint">Donani bos — yurish mumkin bo‘lgan kataklar ko‘rinadi. Botni yutsang reytingga ochko yoziladi; qiyinroq bot — ko‘proq ochko.</p>`,
      'screen sx-bg',
    );
    bind(this.ui, {
      exit: this.ctx.exit,
      room: () => void this.joinRoom(room!),
      resume: () => save && this.startBot(save.level, save.color, save),
      online: () => void this.createRoom(),
      local: () => this.start({ kind: 'local' }, []),
      board: () => void this.showBoard(),
      mute: () => {
        settings.data.muted = !settings.data.muted;
        setMuted(settings.data.muted);
        settings.save();
        this.showMenu();
      },
    });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b) =>
      b.addEventListener('click', () => {
        settings.data.chessColor = Number(b.dataset.color) as 0 | 1;
        settings.save();
        telegram.haptic('light');
        this.showMenu();
      }),
    );
    this.ui.querySelectorAll<HTMLButtonElement>('[data-lvl]').forEach((b) =>
      b.addEventListener('click', () => {
        localStorage.removeItem(SAVE_KEY);
        this.startBot(Number(b.dataset.lvl), (settings.data.chessColor ?? 0) as 0 | 1);
      }),
    );
  };

  private async showBoard(): Promise<void> {
    telegram.backButton(this.showMenu);
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="back">‹</button><h2>Reyting</h2></div>
       <div class="tabs sx-tabs">${LEVELS.map((_, i) => `<button class="${this.boardTab === i ? 'on' : ''}" data-tab="${i}">${i + 1}</button>`).join('')}</div>
       <p class="muted">🤖 ${esc(LEVELS[this.boardTab].name)} — botni yutganlar. Tez g‘alaba = ko‘proq ochko.</p>
       <div class="board"><p class="muted">Yuklanmoqda…</p></div>`,
      'screen sx-bg',
    );
    bind(this.ui, { back: this.showMenu });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.boardTab = Number(b.dataset.tab);
        void this.showBoard();
      }),
    );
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
    box.innerHTML =
      data.top.map((r) => row(r, !!r.me)).join('') + (data.me && !data.top.some((r) => r.me) ? `<div class="sep">…</div>${row(data.me, true)}` : '');
  }

  // ===================================================================== online

  private async createRoom(): Promise<void> {
    if (!Room.available) {
      overlay(this.ui, `<h2>Online</h2><p class="muted">Do‘st bilan online o‘ynash faqat Telegram ichida ishlaydi.</p><div class="menu"><button class="btn" data-act="ok">OK</button></div>`);
      bind(this.ui, { ok: () => closeOverlay(this.ui) });
      return;
    }
    const room = await Room.create<NetState>(GAME_ID, { n: 0, moves: [] });
    if (!this.alive) return;
    if (!room) {
      overlay(this.ui, `<h2>Xatolik</h2><p class="muted">Server bilan aloqa yo‘q. Keyinroq urinib ko‘r.</p><div class="menu"><button class="btn" data-act="ok">OK</button></div>`);
      bind(this.ui, { ok: () => closeOverlay(this.ui) });
      return;
    }
    localStorage.setItem(ROOM_KEY, room.data.id);
    this.enterRoom(room);
  }

  private async joinRoom(id: string): Promise<void> {
    render(this.ui, `<div class="head"></div><p class="muted">Xonaga ulanmoqda…</p>`, 'screen sx-bg');
    const room = inTelegram ? await Room.join<NetState>(id) : null;
    if (!this.alive) return;
    if (!room || room.data.seat < 0) {
      if (!room || localStorage.getItem(ROOM_KEY) === id) localStorage.removeItem(ROOM_KEY);
      overlay(
        this.ui,
        `<h2>${room ? 'Xona band' : 'Xona topilmadi'}</h2><p class="muted">${room ? 'Bu o‘yinda allaqachon ikki kishi bor.' : 'Havola eskirgan yoki o‘yin tugagan.'}</p><div class="menu"><button class="btn primary" data-act="ok">Menyu</button></div>`,
      );
      bind(this.ui, { ok: this.showMenu });
      return;
    }
    localStorage.setItem(ROOM_KEY, room.data.id);
    this.enterRoom(room);
  }

  private enterRoom(room: Room<NetState>): void {
    this.room = room;
    const st = room.data.state ?? { n: 0, moves: [] };
    this.netN = st.n;
    this.start({ kind: 'online' }, st.moves, room.data.seat === 1);
    this.applyRoom(room.data);
    room.listen((d) => this.applyRoom(d));
  }

  private applyRoom(d: RoomData<NetState>): void {
    if (!this.alive || this.mode.kind !== 'online') return;
    const me = d.seat;
    this.names = [me === 0 ? 'Sen' : d.names[0] || 'Do‘st', me === 1 ? 'Sen' : d.names[1] || 'Do‘st'];
    const st = d.state;
    if (st && st.n > this.netN && st.moves.length >= this.moves.length) {
      this.netN = st.n;
      const fresh = st.moves.slice(this.moves.length);
      const r = replay(st.moves);
      if (r.ok) {
        this.pos = r.pos;
        this.moves = [...st.moves];
        this.sans = r.sans;
        this.lastMove = r.last;
        this.sel = -1;
        this.legal = this.pos.legal();
        this.syncBoard(true);
        if (fresh.length) this.moveSound(r.last);
      }
    }
    if (st?.resign !== undefined && !this.over) {
      this.finish({ winner: (1 - st.resign) as 0 | 1, reason: 'resign' });
      return;
    }
    this.updateHud();
    if (d.status === 'wait') {
      overlay(
        this.ui,
        `<h2>Do‘stingni chaqir</h2><p class="muted">Havolani yubor — do‘sting ochishi bilan o‘yin boshlanadi. Sen <b>oq</b> donalar bilan birinchi yurasan.</p>
         <div class="menu"><button class="btn gold" data-act="inv">📣 Taklif yuborish</button><button class="btn ghost" data-act="menu">☰ Menyu</button></div>
         <p class="muted small sx-wait">⏳ kutilmoqda…</p>`,
      );
      bind(this.ui, { inv: () => this.room?.invite('♞ Shaxmat o‘ynaymizmi? Men kutayapman — bos va boshla!'), menu: this.showMenu });
      return;
    }
    if (this.ui.querySelector('.sx-wait')) closeOverlay(this.ui);
    const res = result(this.pos, this.legal);
    if (res && !this.over) this.finish(res);
  }

  // ===================================================================== o'yin

  private startBot(level: number, color: 0 | 1, save?: Save): void {
    this.start({ kind: 'bot', level, color }, save?.moves ?? [], color === 1);
    if (save) {
      this.undos = save.undos;
      this.hints = save.hints;
      this.baseMs = save.ms;
    }
    this.maybeBot();
  }

  private start(mode: Mode, moves: string[], flipped = false): void {
    unlockAudio();
    this.leave(mode.kind === 'online');
    this.epoch++;
    this.mode = mode;
    const r = replay(moves);
    this.pos = r.pos;
    this.moves = r.ok ? [...moves] : [];
    if (!r.ok) this.pos = new Position();
    this.sans = r.ok ? r.sans : [];
    this.lastMove = r.ok ? r.last : null;
    this.legal = this.pos.legal();
    this.sel = -1;
    this.over = null;
    this.busy = false;
    this.undos = 0;
    this.hints = 0;
    this.hintMove = null;
    this.baseMs = 0;
    this.startedAt = performance.now();
    this.flipped = flipped;
    if (mode.kind === 'bot') this.names = mode.color === 0 ? ['Sen', `🤖 ${LEVELS[mode.level].name}`] : [`🤖 ${LEVELS[mode.level].name}`, 'Sen'];
    else if (mode.kind === 'local') this.names = ['Oq', 'Qora'];
    const files = 'abcdefgh';
    const coords = Array.from({ length: 8 }, (_, i) => `<i style="left:${i * 12.5}%">${files[i]}</i>`).join('');
    const ranks = Array.from({ length: 8 }, (_, i) => `<i style="top:${i * 12.5}%">${8 - i}</i>`).join('');
    render(
      this.ui,
      `${DEFS}
       <div class="sx-top">
         <button class="icon small" data-act="pause">❚❚</button>
         <div class="sx-player" id="sp-top"></div>
       </div>
       <div class="sx-wrap">
         <div class="sx-board" id="sx-board">
           <div class="sx-sq">${Array.from({ length: 64 }, (_, i) => `<div class="${((i >> 3) + (i & 7)) % 2 ? 'dk' : 'lt'}" data-i="${i}"></div>`).join('')}</div>
           <div class="sx-files">${coords}</div><div class="sx-ranks">${ranks}</div>
           <div class="sx-pcs" id="sx-pcs"></div>
           <div class="sx-think" id="sx-think"><span></span><span></span><span></span></div>
         </div>
         <div class="sx-player me" id="sp-bot"></div>
       </div>
       <div class="sx-moves" id="sx-moves"></div>
       <div class="sx-bar">
         ${mode.kind !== 'online' ? '<button class="btn ghost" data-act="undo">↶<small>Qaytarish</small></button>' : ''}
         ${mode.kind === 'bot' ? '<button class="btn ghost" data-act="hint">💡<small>Maslahat</small></button>' : ''}
         ${mode.kind === 'local' ? '<button class="btn ghost" data-act="flip">⇅<small>Burish</small></button>' : ''}
         <button class="btn ghost" data-act="resign">🏳️<small>Taslim</small></button>
       </div>`,
      'screen sx-game sx-bg',
    );
    bind(this.ui, { pause: this.showPause, undo: this.undo, hint: () => void this.hint(), flip: this.flip, resign: this.askResign });
    telegram.backButton(this.showPause);
    telegram.closingConfirmation(mode.kind !== 'online');
    const board = this.ui.querySelector<HTMLElement>('#sx-board')!;
    board.addEventListener('pointerdown', this.onTap);
    this.els.clear();
    this.shown.fill(0);
    this.syncBoard(false);
    this.updateHud();
    if (import.meta.env.DEV) (window as unknown as { __sx: unknown }).__sx = this;
  }

  /** Ekrandan chiqish: bot so'rovlarini bekor qilish, online xonani yopish. */
  private leave(keepRoom = false): void {
    this.epoch++;
    this.pending.clear();
    this.busy = false;
    if (!keepRoom) {
      this.room?.close();
      this.room = null;
    }
    telegram.closingConfirmation(false);
  }

  private get myColor(): number {
    if (this.mode.kind === 'bot') return this.mode.color;
    if (this.mode.kind === 'online') return this.room?.data.seat ?? -1;
    return this.pos.turn;
  }

  private get canMove(): boolean {
    if (this.over || this.busy) return false;
    if (this.mode.kind === 'local') return true;
    if (this.mode.kind === 'online') return !!this.room && this.room.data.status === 'play' && this.room.data.seat === this.pos.turn;
    return this.pos.turn === this.mode.color;
  }

  // ------------------------------------------------------------------ taxta

  private sqXY(sq: number): [number, number] {
    const f = sq & 7;
    const r = sq >> 3;
    return this.flipped ? [7 - f, r] : [f, 7 - r];
  }

  private place(el: HTMLElement, sq: number): void {
    const [x, y] = this.sqXY(sq);
    el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  /** Ekrandagi donalarni pos.b ga moslash: ko'chgan donalar suriladi, urilganlari yo'qoladi. */
  private syncBoard(animate: boolean): void {
    const layer = this.ui.querySelector<HTMLElement>('#sx-pcs');
    if (!layer) return;
    layer.classList.toggle('anim', animate);
    const next = this.pos.b;
    const gone: number[] = [];
    const born: number[] = [];
    for (let sq = 0; sq < 64; sq++) {
      if (this.shown[sq] === next[sq]) continue;
      if (this.shown[sq]) gone.push(sq);
      if (next[sq]) born.push(sq);
    }
    const moved = new Map<number, HTMLElement>();
    for (const to of born) {
      const code = next[to];
      // shu turdagi yo'qolgan donalardan eng yaqini
      let bestI = -1;
      let bestD = 99;
      gone.forEach((from, i) => {
        if (this.shown[from] !== code) return;
        const d = Math.abs((from & 7) - (to & 7)) + Math.abs((from >> 3) - (to >> 3));
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      });
      let el: HTMLElement;
      if (bestI >= 0) {
        const from = gone.splice(bestI, 1)[0];
        el = this.els.get(from)!;
        this.els.delete(from);
      } else {
        // yangi dona (o'yin boshi yoki aylanish): aylanishda piyoda elementini qayta ishlatamiz
        const pawnI = gone.findIndex((s) => typeOf(this.shown[s]) === PAWN && colorOf(this.shown[s]) === colorOf(code));
        if (animate && pawnI >= 0 && typeOf(code) !== PAWN) {
          const from = gone.splice(pawnI, 1)[0];
          el = this.els.get(from)!;
          this.els.delete(from);
        } else {
          el = document.createElement('div');
          el.className = 'sx-pc';
          this.place(el, to);
          if (animate) el.classList.add('born');
          layer.appendChild(el);
        }
        el.innerHTML = pieceSvg(typeOf(code), colorOf(code));
      }
      moved.set(to, el);
    }
    for (const sq of gone) {
      const el = this.els.get(sq);
      this.els.delete(sq);
      if (!el) continue;
      if (animate) {
        el.classList.add('dead');
        setTimeout(() => el.remove(), 260);
      } else el.remove();
    }
    for (const [to, el] of moved) {
      this.els.set(to, el);
      this.place(el, to);
    }
    // burilganda — hammasini qayta joylash
    for (const [sq, el] of this.els) this.place(el, sq);
    this.shown.set(next);
    this.paintSquares();
  }

  private paintSquares(): void {
    const cells = this.ui.querySelectorAll<HTMLElement>('.sx-sq > div');
    if (!cells.length) return;
    const targets = new Map<number, boolean>();
    if (this.sel >= 0) for (const m of this.legal) if (mFrom(m) === this.sel) targets.set(mTo(m), !!this.pos.b[mTo(m)] || !!(mFlag(m) & F_EP));
    const checkSq = this.pos.inCheck() ? this.pos.kings[this.pos.turn] : -1;
    const lf = this.lastMove !== null ? mFrom(this.lastMove) : -1;
    const lt = this.lastMove !== null ? mTo(this.lastMove) : -1;
    const hf = this.hintMove !== null ? mFrom(this.hintMove) : -1;
    const ht = this.hintMove !== null ? mTo(this.hintMove) : -1;
    cells.forEach((cell, i) => {
      // i — ekrandagi tartib (chapdan o'ngga, yuqoridan pastga)
      const x = i & 7;
      const y = i >> 3;
      const sq = this.flipped ? y * 8 + (7 - x) : (7 - y) * 8 + x;
      const light = ((sq >> 3) + (sq & 7)) % 2 === 1;
      let cls = light ? 'lt' : 'dk';
      if (sq === lf || sq === lt) cls += ' last';
      if (sq === this.sel) cls += ' sel';
      if (sq === checkSq) cls += ' check';
      if (sq === hf || sq === ht) cls += ' hint';
      if (targets.has(sq)) cls += targets.get(sq) ? ' cap' : ' dot';
      cell.className = cls;
    });
    const files = this.ui.querySelectorAll<HTMLElement>('.sx-files i');
    const ranks = this.ui.querySelectorAll<HTMLElement>('.sx-ranks i');
    files.forEach((el, i) => (el.textContent = 'abcdefgh'[this.flipped ? 7 - i : i]));
    ranks.forEach((el, i) => (el.textContent = String(this.flipped ? i + 1 : 8 - i)));
  }

  private onTap = (e: PointerEvent): void => {
    if (!this.canMove) return;
    const board = e.currentTarget as HTMLElement;
    const rc = board.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rc.left) / rc.width) * 8);
    const y = Math.floor(((e.clientY - rc.top) / rc.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return;
    const sq = this.flipped ? y * 8 + (7 - x) : (7 - y) * 8 + x;
    const p = this.pos.b[sq];
    if (this.sel >= 0) {
      const cands = this.legal.filter((m) => mFrom(m) === this.sel && mTo(m) === sq);
      if (cands.length) {
        if (cands.length > 1) this.askPromo(cands);
        else void this.userMove(cands[0]);
        return;
      }
    }
    if (p && colorOf(p) === this.pos.turn && this.legal.some((m) => mFrom(m) === sq)) {
      this.sel = this.sel === sq ? -1 : sq;
      telegram.haptic('light');
    } else this.sel = -1;
    this.paintSquares();
  };

  private askPromo(cands: number[]): void {
    const c = this.pos.turn;
    overlay(
      this.ui,
      `<h2>Qaysi donaga aylansin?</h2>
       <div class="sx-promo">${[QUEEN, ROOK, BISHOP, KNIGHT].map((t) => `<button data-pr="${t}">${pieceSvg(t, c)}</button>`).join('')}</div>
       <div class="menu"><button class="btn ghost" data-act="no">Bekor qilish</button></div>`,
    );
    bind(this.ui, {
      no: () => {
        closeOverlay(this.ui);
        this.sel = -1;
        this.paintSquares();
      },
    });
    this.ui.querySelectorAll<HTMLButtonElement>('[data-pr]').forEach((b) =>
      b.addEventListener('click', () => {
        closeOverlay(this.ui);
        const m = cands.find((x) => mPromo(x) === Number(b.dataset.pr));
        if (m !== undefined) void this.userMove(m);
      }),
    );
  }

  private applyMove(m: number): void {
    this.sans.push(san(this.pos, m, this.legal));
    this.moves.push(uci(m));
    this.pos.make(m);
    this.lastMove = m;
    this.sel = -1;
    this.hintMove = null;
    this.legal = this.pos.legal();
    this.syncBoard(true);
    this.moveSound(m);
    this.updateHud();
  }

  private moveSound(m: number | null): void {
    const capture = m !== null && this.sans[this.sans.length - 1]?.includes('x');
    if (this.pos.inCheck()) {
      tone(660, 0.08, 'triangle', 0.22);
      tone(990, 0.12, 'triangle', 0.18, 0.07);
      telegram.haptic('medium');
    } else if (capture) {
      sfx.clack(22);
      telegram.haptic('light');
    } else sfx.place();
  }

  private async userMove(m: number): Promise<void> {
    if (!this.canMove) return;
    const ep = this.epoch;
    const prev = { pos: this.pos.clone(), moves: [...this.moves], sans: [...this.sans], last: this.lastMove };
    this.applyMove(m);
    const res = result(this.pos, this.legal);
    if (this.mode.kind === 'online' && this.room) {
      this.busy = true;
      const n = this.netN + 1;
      const ok = await this.room.send({ n, moves: [...this.moves] }, this.pos.turn, !!res);
      if (ep !== this.epoch) return;
      this.busy = false;
      if (!ok) {
        // rad etildi — oldingi holatga qaytamiz
        this.pos = prev.pos;
        this.moves = prev.moves;
        this.sans = prev.sans;
        this.lastMove = prev.last;
        this.legal = this.pos.legal();
        this.syncBoard(true);
        this.updateHud();
        this.toast('⚠️ Aloqa yo‘q — qayta urinib ko‘r');
        return;
      }
      this.netN = n;
    }
    if (res) {
      this.finish(res);
      return;
    }
    this.saveBot();
    this.maybeBot();
  }

  // ------------------------------------------------------------------ bot

  /** Worker yo'q yoki ishlamadi (eski WebView) — asosiy oqimda, qisqaroq vaqt bilan. */
  private askLocal(moves: string[], level: number): string {
    const { pos } = replay(moves);
    const r = search(pos, { ...LEVELS[level], timeMs: Math.min(LEVELS[level].timeMs, 900) }, Math.random);
    return r.move ? uci(r.move) : '';
  }

  private ask(moves: string[], level: number): Promise<string> {
    if (!this.worker && !this.noWorker) {
      try {
        const w = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<{ id: number; move: string }>) => {
          const job = this.pending.get(e.data.id);
          this.pending.delete(e.data.id);
          job?.resolve(e.data.move);
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          w.terminate();
          this.worker = null;
          this.noWorker = true;
          // kutib turgan so'rovlarni shu yerning o'zida hisoblaymiz
          const jobs = [...this.pending.values()];
          this.pending.clear();
          for (const j of jobs) j.resolve(this.askLocal(j.moves, j.level));
        };
        this.worker = w;
      } catch {
        this.noWorker = true;
      }
    }
    const id = ++this.reqId;
    const w = this.worker;
    if (w) return new Promise((resolve) => {
      this.pending.set(id, { resolve, moves, level });
      w.postMessage({ id, moves, level });
    });
    return Promise.resolve(this.askLocal(moves, level));
  }

  private maybeBot(): void {
    if (this.mode.kind !== 'bot' || this.over || this.pos.turn === this.mode.color) return;
    void this.botTurn();
  }

  private async botTurn(): Promise<void> {
    if (this.mode.kind !== 'bot') return;
    const ep = this.epoch;
    this.busy = true;
    this.setThinking(true);
    const t0 = performance.now();
    const mv = await this.ask([...this.moves], this.mode.level);
    const wait = 450 - (performance.now() - t0);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (ep !== this.epoch || !this.alive) return;
    this.setThinking(false);
    this.busy = false;
    const m = this.legal.find((x) => uci(x) === mv) ?? this.legal[0];
    if (m === undefined) return;
    this.applyMove(m);
    const res = result(this.pos, this.legal);
    if (res) this.finish(res);
    else this.saveBot();
  }

  private setThinking(on: boolean): void {
    this.ui.querySelector('#sx-think')?.classList.toggle('on', on);
  }

  private async hint(): Promise<void> {
    if (!this.canMove || this.mode.kind !== 'bot') return;
    const ep = this.epoch;
    this.busy = true;
    this.setThinking(true);
    const mv = await this.ask([...this.moves], 3);
    if (ep !== this.epoch) return;
    this.busy = false;
    this.setThinking(false);
    const m = this.legal.find((x) => uci(x) === mv);
    if (m === undefined) return;
    this.hints++;
    this.hintMove = m;
    this.sel = mFrom(m);
    this.paintSquares();
    telegram.haptic('light');
  }

  private undo = (): void => {
    if (this.over || this.busy || !this.moves.length || this.mode.kind === 'online') return;
    let n = 1;
    if (this.mode.kind === 'bot') {
      // o'z yurishimizgacha qaytamiz (bot javobi bilan birga)
      n = this.pos.turn === this.mode.color ? 2 : 1;
      if (this.moves.length < n) return;
      this.undos++;
    }
    const moves = this.moves.slice(0, -n);
    const r = replay(moves);
    this.pos = r.pos;
    this.moves = moves;
    this.sans = r.sans;
    this.lastMove = r.last;
    this.legal = this.pos.legal();
    this.sel = -1;
    this.hintMove = null;
    this.syncBoard(true);
    this.updateHud();
    this.saveBot();
  };

  private flip = (): void => {
    this.flipped = !this.flipped;
    this.syncBoard(false);
  };

  // ------------------------------------------------------------------ HUD

  private updateHud(): void {
    const topColor = this.flipped ? 0 : 1;
    const botColor = 1 - topColor;
    const fill = (id: string, c: number) => {
      const el = this.ui.querySelector<HTMLElement>(id);
      if (!el) return;
      const capt = captured(this.pos, c); // c tomoni urgan donalar
      const diff = material(this.pos, c) - material(this.pos, 1 - c);
      el.classList.toggle('on', !this.over && this.pos.turn === c);
      el.innerHTML = `<i class="sx-chip ${c ? 'b' : 'w'}"></i><b>${esc(this.names[c])}</b>
        <span class="sx-capt">${capt.map((t) => pieceSvg(t, 1 - c)).join('')}${diff > 0 ? `<em>+${diff}</em>` : ''}</span>`;
    };
    fill('#sp-top', topColor);
    fill('#sp-bot', botColor);
    const list = this.ui.querySelector<HTMLElement>('#sx-moves');
    if (list) {
      let html = '';
      for (let i = 0; i < this.sans.length; i += 2) {
        html += `<span><i>${i / 2 + 1}.</i>${esc(this.sans[i])}${this.sans[i + 1] ? ` ${esc(this.sans[i + 1])}` : ''}</span>`;
      }
      list.innerHTML = html || '<span class="muted">Oqlar boshlaydi</span>';
      list.scrollLeft = list.scrollWidth;
    }
  }

  private toast(text: string): void {
    const old = this.ui.querySelector('.sx-toast');
    old?.remove();
    const el = document.createElement('div');
    el.className = 'sx-toast';
    el.textContent = text;
    this.ui.querySelector('.screen')?.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // ------------------------------------------------------------------ pauza / taslim / natija

  private showPause = (): void => {
    if (this.over) return this.showMenu();
    const online = this.mode.kind === 'online';
    overlay(
      this.ui,
      `<h2>${online ? 'Online o‘yin' : 'Pauza'}</h2>
       ${online ? '<p class="muted">O‘yin saqlanadi — navbating kelganda bot xabar beradi.</p>' : this.mode.kind === 'bot' ? '<p class="muted">O‘yin saqlanadi — keyin davom ettirasan.</p>' : ''}
       <div class="menu"><button class="btn primary" data-act="r">▶ Davom etish</button>
       ${online ? '<button class="btn gold" data-act="inv">📣 Do‘stga havola</button>' : ''}
       <button class="btn ghost" data-act="m">☰ Menyu</button></div>`,
    );
    telegram.backButton(() => {
      closeOverlay(this.ui);
      telegram.backButton(this.showPause);
    });
    bind(this.ui, {
      r: () => {
        closeOverlay(this.ui);
        telegram.backButton(this.showPause);
      },
      inv: () => this.room?.invite('♞ Shaxmat o‘yinimizga qayt — navbat kutyapti!'),
      m: () => {
        this.saveBot();
        this.showMenu();
      },
    });
  };

  private askResign = (): void => {
    if (this.over) return;
    if (this.mode.kind === 'online' && this.room?.data.status !== 'play') return;
    overlay(
      this.ui,
      `<h2>Taslim bo‘lasanmi?</h2><p class="muted">${this.mode.kind === 'local' ? `${this.pos.turn ? 'Qora' : 'Oq'} taslim bo‘ladi.` : 'O‘yin mag‘lubiyat bilan tugaydi.'}</p>
       <div class="menu"><button class="btn primary" data-act="y">🏳️ Ha, taslim</button><button class="btn ghost" data-act="n">Yo‘q, davom etamiz</button></div>`,
    );
    bind(this.ui, {
      n: () => closeOverlay(this.ui),
      y: () => void this.resign(),
    });
  };

  private async resign(): Promise<void> {
    closeOverlay(this.ui);
    const loser = this.mode.kind === 'local' ? this.pos.turn : this.myColor;
    if (this.mode.kind === 'online' && this.room) {
      const ok = await this.room.resign();
      if (!ok) return this.toast('⚠️ Aloqa yo‘q — qayta urinib ko‘r');
    }
    this.finish({ winner: (1 - loser) as 0 | 1, reason: 'resign' });
  }

  private finish(res: Result): void {
    if (this.over) return;
    this.over = res;
    this.busy = false;
    this.sel = -1;
    this.setThinking(false);
    this.paintSquares();
    this.updateHud();
    telegram.closingConfirmation(false);
    const mode = this.mode;
    const me = this.myColor;
    const draw = res.winner === -1;
    const iWon = mode.kind !== 'local' && res.winner === me;
    const loserName = res.winner >= 0 ? this.names[(1 - res.winner) as 0 | 1] : '';
    let title: string;
    if (draw) title = 'Durang 🤝';
    else if (mode.kind === 'local') title = `${res.winner ? 'Qora' : 'Oq'} yutdi! 🏆`;
    else title = iWon ? 'G‘alaba! 🏆' : mode.kind === 'bot' ? 'Bot yutdi' : `${esc(this.names[res.winner as 0 | 1])} yutdi`;
    const why = res.reason === 'resign' ? `${esc(loserName)} taslim bo‘ldi` : REASON[res.reason];
    if (iWon || mode.kind === 'local') sfx.win();
    else if (draw) sfx.place();
    else sfx.lose();
    telegram.haptic(iWon ? 'success' : draw ? 'light' : 'error');

    const ms = this.baseMs + (performance.now() - this.startedAt);
    const full = Math.ceil(this.moves.length / 2);
    let score = 0;
    if (mode.kind === 'bot') {
      localStorage.removeItem(SAVE_KEY);
      if (iWon) score = Math.max(50, 200 + mode.level * 150 + Math.max(0, 300 - full * 5) - this.undos * 60 - this.hints * 40);
      recordGame(mode.level, iWon ? 'win' : draw ? 'draw' : 'loss');
    }
    if (mode.kind === 'online') localStorage.removeItem(ROOM_KEY);

    setTimeout(() => {
      if (!this.alive || this.over !== res) return;
      overlay(
        this.ui,
        `<h2>${title}</h2><p class="muted">${why} · ${full} yurish</p>
         ${score ? `<div class="stats"><div><b>${fmtNum(score)}</b><span>ochko</span></div><div><b>${fmtTime(ms / 1000)}</b><span>vaqt</span></div><div><b id="rank">…</b><span>o‘rin</span></div></div>` : ''}
         <div class="menu">
           ${mode.kind === 'online' ? '<button class="btn primary" data-act="re">↻ Revansh (yangi xona)</button>' : '<button class="btn primary" data-act="again">↻ Yana o‘ynash</button>'}
           ${mode.kind === 'bot' && iWon && mode.level < LEVELS.length - 1 ? `<button class="btn" data-act="up">⬆ Keyingi bot: ${esc(LEVELS[mode.level + 1].name)}</button>` : ''}
           <button class="btn" data-act="view">👁 Taxtani ko‘rish</button>
           <button class="btn gold" data-act="share">📣 Do‘stlarga yuborish</button>
           <button class="btn ghost" data-act="menu">☰ Menyu</button>
         </div>`,
      );
      telegram.backButton(this.showMenu);
      bind(this.ui, {
        again: () => (mode.kind === 'bot' ? this.startBot(mode.level, mode.color) : this.start({ kind: 'local' }, [])),
        up: () => mode.kind === 'bot' && this.startBot(mode.level + 1, mode.color),
        re: () => void this.createRoom(),
        view: () => closeOverlay(this.ui),
        menu: this.showMenu,
        share: () =>
          telegram.share(
            deepLink(GAME_ID),
            iWon && mode.kind === 'bot'
              ? `♞ Shaxmatda “${LEVELS[mode.level].name}” botini yutdim! Sen-chi?`
              : '♞ Shaxmat o‘ynaymizmi? Bot bilan yoki men bilan online!',
          ),
      });
      const rankEl = () => this.ui.querySelector('#rank');
      if (score && inTelegram && mode.kind === 'bot' && ms > 15_000) {
        void api
          .submitScore({ game: GAME_ID, level: mode.level + 1, score, timeMs: Math.min(Math.round(ms), 3_600_000), stars: 0, cleared: 0 })
          .then((r) => {
            const el = rankEl();
            if (el) el.textContent = r?.rank ? `#${r.rank}` : '—';
          });
      } else {
        const el = rankEl();
        if (el) el.textContent = '—';
      }
    }, 700);
  }

  private saveBot(): void {
    if (this.mode.kind !== 'bot' || this.over || !this.moves.length) return;
    const s: Save = {
      level: this.mode.level,
      color: this.mode.color,
      moves: this.moves,
      undos: this.undos,
      hints: this.hints,
      ms: Math.round(this.baseMs + (performance.now() - this.startedAt)),
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    } catch {
      /* xotira to'la */
    }
  }
}

function loadSave(): Save | null {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') as Save | null;
    return s && Array.isArray(s.moves) && LEVELS[s.level] ? s : null;
  } catch {
    return null;
  }
}

const START_COUNT = [0, 8, 2, 2, 2, 1, 1];

/** c rangdagi tomon urgan raqib donalari (qimmatdan arzonga). */
function captured(pos: Position, c: number): number[] {
  const left = [0, 0, 0, 0, 0, 0, 0];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.b[sq];
    if (p && colorOf(p) !== c) left[typeOf(p)]++;
  }
  const out: number[] = [];
  for (const t of [QUEEN, ROOK, BISHOP, KNIGHT, PAWN]) for (let i = left[t]; i < START_COUNT[t]; i++) out.push(t);
  return out;
}

function material(pos: Position, c: number): number {
  let s = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.b[sq];
    if (p && colorOf(p) === c) s += VAL[typeOf(p)];
  }
  return s;
}

const mod: GameModule = {
  async mount(ctx) {
    const app = new ChessApp(ctx);
    app.init();
    return app;
  },
};

export const mount = mod.mount;
