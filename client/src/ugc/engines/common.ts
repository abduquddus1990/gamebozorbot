/* Foydalanuvchi o'yinlari dvigatellari uchun umumiy: mavzular, canvas, sikl, emoji chizish. */
import type { GameCfg } from '../api';

export interface RunResult {
  win: boolean;
  score: number;
}

export interface RunCtx {
  el: HTMLElement; // dvigatel to'liq egallaydigan konteyner
  cfg: GameCfg;
  level: number; // 0 dan
  extraHeroes?: boolean;
}

export interface Run {
  result: Promise<RunResult>;
  destroy(): void;
  pause(): void;
}

export type Engine = (ctx: RunCtx) => Run;

export interface Theme {
  top: string;
  bottom: string;
  ground: string;
  accent: string;
  text: string;
  deco: string; // fondagi bezak emoji
}

export const THEMES: Record<string, Theme> = {
  kun: { top: '#7ec8ff', bottom: '#d9f1ff', ground: '#5bb04a', accent: '#ff7a45', text: '#10324a', deco: '☁️' },
  tun: { top: '#0b1030', bottom: '#2a2f6b', ground: '#2d3a5c', accent: '#ffd257', text: '#eef', deco: '⭐' },
  qish: { top: '#9fc6e8', bottom: '#eef6ff', ground: '#f4fbff', accent: '#3a86d6', text: '#123', deco: '❄️' },
  chol: { top: '#ffb36b', bottom: '#ffe3a8', ground: '#d9a85b', accent: '#c2491d', text: '#3a210a', deco: '🌵' },
  orman: { top: '#4f9a6b', bottom: '#b9e3b0', ground: '#3d7a3a', accent: '#ffcc33', text: '#0e2a14', deco: '🌲' },
  dengiz: { top: '#0b5c8e', bottom: '#45b6d8', ground: '#e8d29a', accent: '#ff6b6b', text: '#eaffff', deco: '🐟' },
  koinot: { top: '#05030f', bottom: '#1f1145', ground: '#4a3b7a', accent: '#36e0ff', text: '#f3eaff', deco: '✨' },
  shahar: { top: '#5d7fa8', bottom: '#c9d6e6', ground: '#555c66', accent: '#ffb400', text: '#142030', deco: '🏢' },
  vulqon: { top: '#2b0a0a', bottom: '#7a1f0e', ground: '#3b2a26', accent: '#ff8a00', text: '#ffe9d6', deco: '🔥' },
  konfet: { top: '#ff9ed2', bottom: '#ffe6f4', ground: '#c77dff', accent: '#ff4d8d', text: '#4a1036', deco: '🍬' },
};

export const theme = (id?: string): Theme => THEMES[id ?? ''] ?? THEMES.kun;

export function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** Konteynerni to'ldiruvchi, retina'ga moslangan canvas. */
export function makeCanvas(el: HTMLElement): { cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D; w: number; h: number; resize(): void } {
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
  el.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  const o = { cv, ctx, w: 0, h: 0, resize };
  function resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    o.w = el.clientWidth || 360;
    o.h = el.clientHeight || 640;
    cv.width = Math.round(o.w * dpr);
    cv.height = Math.round(o.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  return o;
}

/** requestAnimationFrame sikli: dt soniyada (ko'pi bilan 1/20). pause() — to'xtatadi, resume() — davom. */
export function loop(step: (dt: number) => void): { stop(): void; pause(): void; resume(): void; paused(): boolean } {
  let raf = 0;
  let last = 0;
  let on = true;
  let stopped = false;
  const frame = (t: number): void => {
    if (stopped) return;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
    last = t;
    if (on) step(dt);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
    },
    pause: () => {
      on = false;
    },
    resume: () => {
      on = true;
      last = 0;
    },
    paused: () => !on,
  };
}

const emojiCache = new Map<string, HTMLCanvasElement>();

/** Emoji'ni oldindan chizib keshlaymiz — har kadrda fillText qilishdan ancha tez. */
export function emoji(ctx: CanvasRenderingContext2D, ch: string, x: number, y: number, size: number, flip = false): void {
  const s = Math.max(8, Math.round(size));
  const key = `${ch}|${s}`;
  let c = emojiCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = Math.ceil(s * 1.3);
    const g = c.getContext('2d')!;
    g.font = `${s}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, c.width / 2, c.height / 2 + s * 0.06);
    if (emojiCache.size > 300) emojiCache.clear();
    emojiCache.set(key, c);
  }
  if (flip) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.drawImage(c, -c.width / 2, -c.height / 2);
    ctx.restore();
  } else ctx.drawImage(c, x - c.width / 2, y - c.height / 2);
}

export function sky(ctx: CanvasRenderingContext2D, w: number, h: number, th: Theme): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, th.top);
  g.addColorStop(1, th.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** O'yin ustidagi HUD (HTML) — chap/o'ng matn. */
export function hud(el: HTMLElement): { set(left: string, right: string): void; remove(): void } {
  const d = document.createElement('div');
  d.className = 'ugc-hud';
  d.innerHTML = '<span></span><span></span>';
  el.appendChild(d);
  const [l, r] = Array.from(d.children) as HTMLElement[];
  let pl = '';
  let pr = '';
  return {
    set(left, right) {
      if (left !== pl) l.textContent = pl = left;
      if (right !== pr) r.textContent = pr = right;
    },
    remove: () => d.remove(),
  };
}

/** Bir martalik ko'rsatma ("Bos — sakra") — birinchi bosishda yo'qoladi. */
export function hint(el: HTMLElement, text: string): () => void {
  const d = document.createElement('div');
  d.className = 'ugc-hint';
  d.textContent = text;
  el.appendChild(d);
  return () => d.remove();
}

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
