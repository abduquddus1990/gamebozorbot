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

export function tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slide = 0): void {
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

let noiseBuf: AudioBuffer | null = null;

/** Oq shovqin (tribuna, to'r shitirlashi): filtr bilan rang beriladi. */
function noise(dur: number, vol: number, freq: number, when = 0, q = 0.7, attack = 0.02): void {
  if (!ctx || !master || muted) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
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
  /** Penalti: to'pga zarba. */
  kick(power = 0.5): void {
    tone(110 + power * 40, 0.12, 'sine', 0.5, 0, 0.5);
    noise(0.06, 0.25, 1800, 0, 1, 0.005);
  },
  /** Hakam hushtagi. */
  whistle(long = false): void {
    const d = long ? 0.7 : 0.28;
    tone(2350, d, 'sine', 0.16);
    tone(2480, d, 'sine', 0.1);
  },
  /** Gol: to'r shitirlashi + tribuna gulduragi. */
  goal(): void {
    noise(0.35, 0.3, 3500, 0, 0.5, 0.01);
    noise(2.2, 0.35, 700, 0.05, 0.4, 0.25);
    noise(1.6, 0.18, 1600, 0.15, 0.6, 0.3);
    [523, 659, 784].forEach((f, i) => tone(f, 0.25, 'triangle', 0.15, 0.2 + i * 0.08));
  },
  /** Seyv / mo'ljal o'tmadi: tribuna "oh". */
  groan(): void {
    noise(1.1, 0.22, 450, 0, 0.5, 0.15);
  },
  /** Shtanga: metall jarangi. */
  post(): void {
    tone(1250, 0.5, 'triangle', 0.22, 0, 0.98);
    tone(1890, 0.35, 'sine', 0.12, 0, 0.97);
    tone(620, 0.25, 'square', 0.06);
  },
  /** Bilyard: shar sharga urildi (kuchiga qarab). */
  clack(v: number): void {
    const now = performance.now();
    if (now - lastBrick < 25) return;
    lastBrick = now;
    const k = Math.min(1, v / 40);
    tone(1900 + Math.random() * 500, 0.035, 'triangle', 0.08 + k * 0.32);
    noise(0.03, 0.05 + k * 0.2, 4200, 0, 1.5, 0.002);
  },
  /** Bilyard: bort. */
  rail(v: number): void {
    tone(150, 0.08, 'sine', Math.min(0.3, 0.05 + v / 120));
  },
  /** Bilyard: luzaga tushdi. */
  pocket(): void {
    tone(180, 0.16, 'sine', 0.35, 0, 0.6);
    tone(120, 0.2, 'triangle', 0.2, 0.08, 0.7);
  },
  /** Bilyard: kiy bitonga tegdi. */
  cue(power: number): void {
    tone(900, 0.04, 'triangle', 0.12 + power * 0.25);
    noise(0.04, 0.1 + power * 0.2, 2500, 0, 1.2, 0.002);
  },
  /** Kamonchi: tetiva "jiringlashi" + o'q vizillashi. */
  twang(power: number): void {
    tone(140 + power * 60, 0.18, 'triangle', 0.3, 0, 0.7);
    noise(0.5, 0.12 + power * 0.1, 1800, 0.03, 0.6, 0.05);
  },
  /** O'q nishonga sanchildi. */
  thunk(): void {
    tone(110, 0.12, 'sine', 0.45, 0, 0.6);
    noise(0.06, 0.25, 900, 0, 1, 0.003);
  },
  /** Havo shari yorildi / qovun yorildi. */
  pop(): void {
    noise(0.12, 0.45, 2500, 0, 0.5, 0.002);
    tone(600, 0.08, 'square', 0.12, 0, 0.5);
  },
  lose(): void {
    [392, 330, 262].forEach((f, i) => tone(f, 0.25, 'triangle', 0.25, i * 0.15));
  },
};
