/* Tovushlar Web Audio orqali sintez qilinadi — fayl yuklash shart emas, o'yin tez ochiladi. */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let lastBrick = 0;

export function unlockAudio(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.35;
  master.connect(ctx.destination);
}

export function setMuted(m: boolean): void {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.35;
}

export function suspendAudio(): void {
  if (ctx && ctx.state === 'running') void ctx.suspend();
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slide = 0): void {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  /** Minglab zarba bo'ladi — shuning uchun sekundiga ~25 tadan oshmaydi. */
  brick(): void {
    const now = performance.now();
    if (now - lastBrick < 40) return;
    lastBrick = now;
    tone(700 + Math.random() * 900, 0.05, 'square', 0.08);
  },
  paddle(): void {
    tone(320, 0.06, 'triangle', 0.25);
  },
  powerup(): void {
    tone(660, 0.08, 'triangle', 0.25);
    tone(990, 0.1, 'triangle', 0.2, 0.06);
  },
  multiply(): void {
    tone(520, 0.08, 'sawtooth', 0.12);
    tone(780, 0.08, 'sawtooth', 0.12, 0.05);
    tone(1170, 0.12, 'sawtooth', 0.12, 0.1);
  },
  lifeLost(): void {
    tone(300, 0.35, 'sawtooth', 0.2, 0, 0.4);
  },
  win(): void {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.25, i * 0.1));
  },
  /** Xazina: toshlar almashdi. */
  swap(): void {
    tone(420, 0.06, 'triangle', 0.2);
  },
  /** Xazina: noto'g'ri almashtirish. */
  bad(): void {
    tone(180, 0.12, 'square', 0.12, 0, 0.7);
  },
  /** Xazina: moslik — kaskad oshgan sari balandroq. */
  match(combo: number): void {
    const f = 600 * Math.pow(1.12, Math.min(combo, 8));
    tone(f, 0.09, 'triangle', 0.22);
    tone(f * 1.5, 0.12, 'sine', 0.14, 0.05);
  },
  /** Xazina: maxsus tosh portladi. */
  boom(): void {
    tone(140, 0.3, 'sawtooth', 0.22, 0, 0.35);
    tone(900, 0.15, 'triangle', 0.12, 0.02, 0.5);
  },
  /** Blok qo'yildi. */
  place(): void {
    tone(240, 0.07, 'triangle', 0.28);
  },
  /** Qatorlar o'chdi: ko'proq qator / kombo — balandroq va uzunroq. */
  clear(lines: number, combo: number): void {
    const base = 523 * Math.pow(1.06, Math.min(combo, 10) * 2);
    const n = Math.min(2 + lines, 6);
    for (let i = 0; i < n; i++) tone(base * Math.pow(1.26, i), 0.12, 'triangle', 0.22, i * 0.06);
  },
  lose(): void {
    [392, 330, 262].forEach((f, i) => tone(f, 0.25, 'triangle', 0.25, i * 0.15));
  },
};
