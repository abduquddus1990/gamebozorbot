/* Blok Puzzle — katalog ichidagi o'yin moduli (Canvas 2D, kutubxonasiz). */
import './blocks.css';
import { BlocksGame, COLORS, SIZE, canPlace, fitsAnywhere, linesAfter, type MoveResult, type Piece, type Snapshot } from './logic';
import { progress, recordGame } from './progress';
import { api, type Board as BoardData } from '../../shared/api';
import { inTelegram, telegram } from '../../shared/telegram';
import { sfx, suspendAudio, unlockAudio, setMuted } from '../../shared/audio';
import { settings } from '../../shared/storage';
import { tashkentToday } from '../../shared/rng';
import { deepLink } from '../../shared/env';
import { bind, closeOverlay, esc, fmtNum, fmtTime, overlay, render } from '../../shared/ui';
import type { GameContext, GameHandle, GameModule } from '../types';

const GAME_ID = 'blocks';
const MAX_TIME_MS = 6 * 3600 * 1000; // server/app/games.py bilan bir xil
const SAVE_KEY = 'gh_blocks_save_v1';
const IDLE_CAP_MS = 30_000; // bir yurish orasidagi "o'ylash" vaqti shundan ko'p hisoblanmaydi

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

/** Davom ettirsa bo'ladigan saqlangan o'yin (kunlik — faqat bugungisi). */
function savedGame(mode: Mode): BlocksGame | null {
  const s = loadSaves()[mode];
  if (!s || s.over) return null;
  if (mode === 'daily' && s.mode !== 'daily:' + tashkentToday()) return null;
  return BlocksGame.restore(s);
}

// ============================================================================ chizish

interface Layout {
  W: number;
  H: number;
  cell: number;
  bx: number;
  by: number;
  trayY: number;
  trayH: number;
  slotW: number;
  trayCell: number;
}

interface Drag {
  slot: number;
  piece: Piece;
  px: number; // barmoq (CSS px)
  py: number;
  gx: number; // maydondagi joy (-1 = sig'maydi)
  gy: number;
  pointer: number;
}

interface Flash {
  cells: number[];
  colors: number[];
  t0: number;
}

interface Popup {
  text: string;
  x: number;
  y: number;
  t0: number;
}

const FLASH_MS = 320;
const POPUP_MS = 900;

class Renderer {
  readonly canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!;
  L!: Layout;
  private dpr = 1;

  constructor(private host: HTMLElement) {
    host.appendChild(this.canvas);
    this.resize();
  }

  resize(): void {
    const W = this.host.clientWidth;
    const H = this.host.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.canvas.style.width = W + 'px';
    this.canvas.style.height = H + 'px';
    // Maydon + pastda shakllar qatori. Maydon iloji boricha katta, lekin shakllar uchun joy qolsin.
    const pad = 14;
    const size = Math.min(W - pad * 2, (H - 24) / 1.48, 520);
    const cell = Math.floor(size / SIZE);
    const boardPx = cell * SIZE;
    const trayH = Math.round(boardPx * 0.42);
    const total = boardPx + 18 + trayH;
    const by = Math.max(8, Math.round((H - total) * 0.4));
    this.L = {
      W,
      H,
      cell,
      bx: Math.round((W - boardPx) / 2),
      by,
      trayY: by + boardPx + 18,
      trayH,
      slotW: W / 3,
      trayCell: Math.min(cell * 0.55, trayH / 5.4, W / 3 / 5.6),
    };
  }

  /** Shakl joylashgan slot markazi va o'lchami (tray). */
  slotRect(slot: number, p: Piece): { x: number; y: number; cs: number } {
    const L = this.L;
    const cs = L.trayCell;
    return {
      x: L.slotW * slot + L.slotW / 2 - (p.w * cs) / 2,
      y: L.trayY + L.trayH / 2 - (p.h * cs) / 2,
      cs,
    };
  }

  draw(g: BlocksGame, drag: Drag | null, flash: Flash | null, popups: Popup[], now: number): void {
    const { c, L } = this;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, L.W, L.H);

    // Maydon foni
    const bp = L.cell * SIZE;
    c.fillStyle = '#18181d';
    roundRect(c, L.bx - 6, L.by - 6, bp + 12, bp + 12, 14);
    c.fill();

    // Qo'yish oldidan: to'ladigan qator/ustunlar
    let hlRows: number[] = [];
    let hlCols: number[] = [];
    if (drag && drag.gx >= 0) {
      const l = linesAfter(g.board, drag.piece, drag.gx, drag.gy);
      hlRows = l.rows;
      hlCols = l.cols;
    }

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = g.board[y * SIZE + x];
        const px = L.bx + x * L.cell;
        const py = L.by + y * L.cell;
        if (v) {
          const hl = hlRows.includes(y) || hlCols.includes(x);
          drawCell(c, px, py, L.cell, hl ? COLORS[drag!.piece.color - 1] : COLORS[v - 1], 1);
          if (hl) {
            c.fillStyle = '#ffffff40';
            c.fillRect(px + 1, py + 1, L.cell - 2, L.cell - 2);
          }
        } else {
          c.fillStyle = (x + y) % 2 ? '#202027' : '#1d1d23';
          roundRect(c, px + 1.5, py + 1.5, L.cell - 3, L.cell - 3, 4);
          c.fill();
        }
      }
    }

    // Soya: shakl qayerga tushadi
    if (drag && drag.gx >= 0) {
      for (const [cx, cy] of drag.piece.cells) {
        drawCell(c, L.bx + (drag.gx + cx) * L.cell, L.by + (drag.gy + cy) * L.cell, L.cell, COLORS[drag.piece.color - 1], 0.45);
      }
    }

    // O'chayotgan kataklar animatsiyasi
    if (flash) {
      const t = Math.min(1, (now - flash.t0) / FLASH_MS);
      flash.cells.forEach((i, k) => {
        const x = i % SIZE;
        const y = (i / SIZE) | 0;
        const s = L.cell * (1 - t * 0.6);
        const off = (L.cell - s) / 2;
        c.globalAlpha = 1 - t;
        drawCell(c, L.bx + x * L.cell + off, L.by + y * L.cell + off, s, COLORS[flash.colors[k] - 1] ?? '#fff', 1);
        c.globalAlpha = 1;
      });
    }

    // Pastdagi 3 ta shakl
    g.tray.forEach((p, s) => {
      if (!p || (drag && drag.slot === s)) return;
      const r = this.slotRect(s, p);
      const alpha = fitsAnywhere(g.board, p) ? 1 : 0.3; // sig'maydigan shakl xira
      for (const [cx, cy] of p.cells) drawCell(c, r.x + cx * r.cs, r.y + cy * r.cs, r.cs, COLORS[p.color - 1], alpha);
    });

    // Sudralayotgan shakl — barmoqdan yuqorida, maydon o'lchamida
    if (drag) {
      const { ox, oy } = dragOrigin(drag, L);
      for (const [cx, cy] of drag.piece.cells) drawCell(c, ox + cx * L.cell, oy + cy * L.cell, L.cell, COLORS[drag.piece.color - 1], 0.95);
    }

    // Ochko yozuvlari
    for (const p of popups) {
      const t = (now - p.t0) / POPUP_MS;
      if (t >= 1) continue;
      c.globalAlpha = 1 - t * t;
      c.fillStyle = '#fff';
      c.font = `900 ${Math.round(L.cell * 0.62)}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 4;
      c.strokeStyle = '#000a';
      c.strokeText(p.text, p.x, p.y - t * L.cell);
      c.fillText(p.text, p.x, p.y - t * L.cell);
      c.globalAlpha = 1;
    }
  }
}

/** Sudralayotgan shaklning chap-yuqori burchagi: barmoqdan bir oz yuqorida, markazlashgan. */
function dragOrigin(d: Drag, L: Layout): { ox: number; oy: number } {
  const lift = L.cell * 1.6 + d.piece.h * L.cell * 0.5;
  return { ox: d.px - (d.piece.w * L.cell) / 2, oy: d.py - lift - (d.piece.h * L.cell) / 2 };
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawCell(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, alpha: number): void {
  const g = Math.max(1, s * 0.06);
  c.globalAlpha = alpha;
  c.fillStyle = color;
  roundRect(c, x + g, y + g, s - g * 2, s - g * 2, s * 0.16);
  c.fill();
  // yengil hajm: yuqori yorug', pastki to'q chiziq
  c.fillStyle = '#ffffff38';
  c.fillRect(x + g * 2.5, y + g * 1.8, s - g * 5, Math.max(1.5, s * 0.1));
  c.fillStyle = '#00000030';
  c.fillRect(x + g * 2.5, y + s - g - Math.max(1.5, s * 0.1), s - g * 5, Math.max(1.5, s * 0.08));
  c.globalAlpha = 1;
}

// ============================================================================ ilova

class BlocksApp implements GameHandle {
  private r: Renderer | null = null;
  private game: BlocksGame | null = null;
  private mode: Mode = 'endless';
  private drag: Drag | null = null;
  private flash: Flash | null = null;
  private popups: Popup[] = [];
  private raf = 0;
  private lastMoveAt = 0;
  private boardTab: Mode = 'daily';
  private alive = true;

  constructor(private ctx: GameContext) {}

  private get ui(): HTMLElement {
    return this.ctx.ui;
  }

  init(): void {
    void progress.syncCloud().then((changed) => {
      if (changed && this.alive && !this.game && this.ui.querySelector('.blk-logo')) this.showMenu();
    });
    if (this.ctx.param === 'daily') this.start('daily', true);
    else this.showMenu();
  }

  onHide(): void {
    suspendAudio();
    this.save();
  }

  destroy(): void {
    this.alive = false;
    this.save();
    this.stop();
    telegram.backButton(null);
    this.ui.innerHTML = '';
  }

  // ------------------------------------------------------------------ menyu

  private showMenu = (): void => {
    this.save();
    this.stop();
    telegram.backButton(this.ctx.exit);
    const p = progress.data;
    const today = tashkentToday();
    const endlessSave = savedGame('endless');
    const dailySave = savedGame('daily');
    const dailyBest = p.daily[today] ?? 0;
    render(
      this.ui,
      `<div class="head"><button class="icon" data-act="exit">‹</button></div>
       <div class="blk-logo">
         <div class="blk-mini"><i style="--c:${COLORS[3]}"></i><i style="--c:${COLORS[1]}"></i><i style="--c:${COLORS[0]}"></i><i style="--c:${COLORS[2]}"></i></div>
         <h1>BLOK<br/><b>PUZZLE</b></h1>
         <p class="sub">🏆 Rekord: ${fmtNum(p.best)}</p>
       </div>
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
       <p class="hint">Shaklni barmoq bilan maydonga sur. Qator yoki ustun to‘lsa — o‘chadi. Ketma-ket o‘chirsang — kombo!</p>`,
    );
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
    const data: BoardData | null = await api.leaderboard(GAME_ID, this.boardTab === 'daily' ? { daily: today } : { level: 1 });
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

  // ------------------------------------------------------------------ o'yin

  private start(mode: Mode, resume: boolean): void {
    unlockAudio();
    this.stop();
    this.mode = mode;
    const modeKey = mode === 'daily' ? 'daily:' + tashkentToday() : 'endless';
    this.game = (resume && savedGame(mode)) || BlocksGame.forMode(modeKey);
    if (!resume) writeSave(mode, null);
    this.lastMoveAt = performance.now();

    render(
      this.ui,
      `<div class="hud">
         <div class="hud-l"><button class="icon small" data-act="menu">☰</button><span class="lvl">${mode === 'daily' ? 'Kunlik challenge' : 'Blok Puzzle'}</span></div>
         <div class="hud-c"><span id="b-score">0</span></div>
         <div class="hud-r blk-best">🏆 <span id="b-best">${fmtNum(this.bestFor(mode))}</span></div>
       </div>
       <div class="hud2"><span id="b-combo"></span><span id="b-lines"></span></div>`,
      'screen game',
    );
    bind(this.ui, { menu: this.showMenu });
    telegram.backButton(this.showMenu);

    this.r = new Renderer(this.ctx.stage);
    const cv = this.r.canvas;
    cv.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('resize', this.onResize);
    this.updateHud();
    this.redraw();
    if (this.game.over) this.showResult();
    // Faqat `npm run dev`: konsoldan sinash uchun (prod build'ga kirmaydi)
    if (import.meta.env.DEV) (window as unknown as { __blocks: unknown }).__blocks = { app: this, game: this.game };
  }

  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.r) {
      this.r.canvas.removeEventListener('pointerdown', this.onDown);
      window.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
      window.removeEventListener('pointercancel', this.onCancel);
      window.removeEventListener('resize', this.onResize);
      this.r.canvas.remove();
      this.r = null;
    }
    this.ctx.stage.innerHTML = '';
    this.game = null;
    this.drag = null;
    this.flash = null;
    this.popups = [];
  }

  private save(): void {
    if (this.game && !this.game.over && this.game.moves > 0) writeSave(this.mode, this.game.snapshot());
  }

  private bestFor(mode: Mode): number {
    return mode === 'daily' ? (progress.data.daily[tashkentToday()] ?? 0) : progress.data.best;
  }

  private onResize = (): void => {
    requestAnimationFrame(() => {
      this.r?.resize();
      this.redraw();
    });
  };

  // ------------------------------------------------------------------ boshqaruv

  private local(e: PointerEvent): [number, number] {
    const b = this.r!.canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }

  private onDown = (e: PointerEvent): void => {
    const g = this.game;
    const r = this.r;
    if (!g || !r || g.over || this.drag) return;
    unlockAudio();
    const [x, y] = this.local(e);
    const L = r.L;
    if (y < L.trayY - 10) return;
    const slot = Math.max(0, Math.min(2, Math.floor(x / L.slotW)));
    const piece = g.tray[slot];
    if (!piece) return;
    this.drag = { slot, piece, px: x, py: y, gx: -1, gy: -1, pointer: e.pointerId };
    this.updateTarget();
    telegram.haptic('light');
    this.redraw();
  };

  private onMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer || !this.r) return;
    [d.px, d.py] = this.local(e);
    const gx = d.gx;
    const gy = d.gy;
    this.updateTarget();
    if ((d.gx !== gx || d.gy !== gy) && d.gx >= 0) telegram.haptic('light');
    this.redraw();
  };

  private onUp = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.drag = null;
    if (d.gx >= 0) this.place(d.slot, d.gx, d.gy);
    else this.redraw();
  };

  private onCancel = (): void => {
    this.drag = null;
    this.redraw();
  };

  /** Barmoq ostidagi eng yaqin to'g'ri joy (yarim katak "magnit" bilan). */
  private updateTarget(): void {
    const d = this.drag!;
    const L = this.r!.L;
    const { ox, oy } = dragOrigin(d, L);
    const fx = (ox - L.bx) / L.cell;
    const fy = (oy - L.by) / L.cell;
    const gx0 = Math.round(fx);
    const gy0 = Math.round(fy);
    d.gx = d.gy = -1;
    // Avval aniq joy, keyin 1 katak atrofi — eng yaqini
    let best = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const gx = gx0 + dx;
        const gy = gy0 + dy;
        const dist = Math.hypot(gx - fx, gy - fy);
        if (dist < 0.75 && dist < best && canPlace(this.game!.board, d.piece, gx, gy)) {
          best = dist;
          d.gx = gx;
          d.gy = gy;
        }
      }
    }
  }

  private place(slot: number, x: number, y: number): void {
    const g = this.game!;
    const before = g.board.slice();
    const color = g.tray[slot]?.color ?? 1;
    const res = g.place(slot, x, y);
    if (!res) return this.redraw();
    const now = performance.now();
    g.timeMs = Math.min(MAX_TIME_MS, g.timeMs + Math.min(IDLE_CAP_MS, now - this.lastMoveAt));
    this.lastMoveAt = now;
    this.effects(res, before, color, x, y);
    this.updateHud();
    this.save();
    if (res.gameOver) {
      writeSave(this.mode, null);
      setTimeout(() => this.alive && this.game === g && this.showResult(), res.cleared.length ? 700 : 450);
    }
  }

  private effects(res: MoveResult, before: Uint8Array, color: number, x: number, y: number): void {
    const L = this.r!.L;
    const now = performance.now();
    if (res.cleared.length) {
      // o'chgan kataklarning rangi (yangi qo'yilganlari — shakl rangida)
      const colors = res.cleared.map((i) => before[i] || color);
      this.flash = { cells: res.cleared, colors, t0: now };
      const n = res.rows.length + res.cols.length;
      sfx.clear(n, res.combo);
      telegram.haptic(n >= 2 || res.combo >= 3 ? 'heavy' : 'medium');
      const label = res.cleanBoard ? `TOZA! +${res.gained}` : res.combo >= 2 ? `KOMBO ×${res.combo}  +${res.gained}` : `+${res.gained}`;
      this.popups.push({ text: label, x: L.bx + (L.cell * SIZE) / 2, y: L.by + (L.cell * SIZE) / 2, t0: now });
    } else {
      sfx.place();
      telegram.haptic('light');
      this.popups.push({ text: `+${res.gained}`, x: L.bx + (x + 1) * L.cell, y: L.by + y * L.cell, t0: now });
    }
    if (res.gameOver) {
      sfx.lose();
      telegram.haptic('error');
    }
    this.redraw();
  }

  private updateHud(): void {
    const g = this.game;
    if (!g) return;
    const $ = (id: string) => this.ui.querySelector<HTMLElement>('#' + id);
    const sc = $('b-score');
    if (sc) sc.textContent = fmtNum(g.score);
    const best = $('b-best');
    if (best) best.textContent = fmtNum(Math.max(this.bestFor(this.mode), g.score));
    const combo = $('b-combo');
    if (combo) combo.textContent = g.combo >= 2 ? `🔥 Kombo ×${g.combo}` : '';
    const lines = $('b-lines');
    if (lines) lines.textContent = `${g.lines} qator`;
  }

  /** Animatsiya bor paytda kadrma-kadr, aks holda faqat o'zgarishda chiziladi. */
  private redraw(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    this.raf = 0;
    if (!this.r || !this.game) return;
    if (this.flash && now - this.flash.t0 > FLASH_MS) this.flash = null;
    this.popups = this.popups.filter((p) => now - p.t0 < POPUP_MS);
    this.r.draw(this.game, this.drag, this.flash, this.popups, now);
    if (this.flash || this.popups.length) this.raf = requestAnimationFrame(this.frame);
  };

  // ------------------------------------------------------------------ natija

  private showResult(): void {
    const g = this.game;
    if (!g || !this.alive) return;
    const mode = this.mode;
    const today = tashkentToday();
    const prevBest = this.bestFor(mode);
    recordGame(mode === 'daily' ? today : null, g.score);
    const record = g.score > prevBest && g.score > 0;
    overlay(
      this.ui,
      `<h2>${record ? 'Yangi rekord! 🎉' : 'Joy qolmadi'}</h2>
       <p class="muted">${mode === 'daily' ? 'Kunlik challenge' : 'Blok Puzzle'}</p>
       <div class="stats">
         <div><b>${fmtNum(g.score)}</b><span>ochko</span></div>
         <div><b>${g.lines}</b><span>qator</span></div>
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
          deepLink(mode === 'daily' ? 'blocks_daily' : 'blocks'),
          `🧩 Blok Puzzle${mode === 'daily' ? ' (kunlik challenge)' : ''}: ${fmtNum(g.score)} ochko! Meni yenga olasanmi? 🔥`,
        ),
    });
    void this.submit(g, mode, today);
  }

  private async submit(g: BlocksGame, mode: Mode, today: string): Promise<void> {
    const rankEl = this.ui.querySelector('#rank');
    // Server 3 soniyadan qisqa o'yinni qabul qilmaydi
    if (!inTelegram || g.score === 0 || g.timeMs < 3000) {
      if (rankEl) rankEl.textContent = '—';
      return;
    }
    // Yarim tunda boshlangan kunlik o'yin — o'zining sanasi bilan (server kechagi kunni ham qabul qiladi)
    const daily = mode === 'daily' ? (g.mode.startsWith('daily:') ? g.mode.slice(6) : today) : undefined;
    const res = await api.submitScore({
      game: GAME_ID,
      level: daily ? 0 : 1,
      daily,
      score: g.score,
      timeMs: Math.round(g.timeMs),
      stars: 0,
      cleared: 0,
    });
    if (rankEl?.isConnected) rankEl.textContent = res?.rank ? `#${res.rank}` : '—';
  }
}

const mod: GameModule = {
  async mount(ctx) {
    const b = new BlocksApp(ctx);
    b.init();
    return b;
  },
};

export const mount = mod.mount;
