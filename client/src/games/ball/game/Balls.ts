import { Particle, ParticleContainer, type Texture } from 'pixi.js';
import { BALL_CAPACITY, BALL_R } from '../config';

/**
 * To'plar "Structure of Arrays" ko'rinishida: Float32Array'lar — GC yo'q, kesh uchun qulay.
 * Har bir to'pga bitta Pixi Particle mos keladi (indeks bir xil), hammasi bitta draw call'da chiziladi.
 */
export class Balls {
  readonly x = new Float32Array(BALL_CAPACITY);
  readonly y = new Float32Array(BALL_CAPACITY);
  readonly vx = new Float32Array(BALL_CAPACITY);
  readonly vy = new Float32Array(BALL_CAPACITY);
  count = 0;
  cap: number;

  readonly view: ParticleContainer;
  private pool: Particle[] = [];
  private shown = 0;
  private tint = 0xffffff;

  constructor(texture: Texture, cap: number) {
    this.cap = Math.min(cap, BALL_CAPACITY);
    this.view = new ParticleContainer({
      texture,
      dynamicProperties: { position: true, vertex: false, rotation: false, uvs: false, color: false },
    });
    const scale = (BALL_R * 2) / texture.width;
    for (let i = 0; i < BALL_CAPACITY; i++) {
      this.pool.push(new Particle({ texture, anchorX: 0.5, anchorY: 0.5, scaleX: scale, scaleY: scale }));
    }
  }

  /** Yangi to'p. Chegaraga yetgan bo'lsa false qaytaradi. */
  add(x: number, y: number, vx: number, vy: number): boolean {
    if (this.count >= this.cap) return false;
    const i = this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    return true;
  }

  /** O(1) o'chirish: oxirgi to'p shu joyga ko'chiriladi. */
  remove(i: number): void {
    const last = --this.count;
    if (i !== last) {
      this.x[i] = this.x[last];
      this.y[i] = this.y[last];
      this.vx[i] = this.vx[last];
      this.vy[i] = this.vy[last];
    }
  }

  clear(): void {
    this.count = 0;
  }

  setCap(cap: number): void {
    this.cap = Math.min(cap, BALL_CAPACITY);
    // Ortiqcha to'plar (sifat pasaytirilganda) — tasodifiy emas, oxiridan olib tashlanadi
    if (this.count > this.cap) this.count = this.cap;
  }

  setTint(t: number): void {
    if (t === this.tint) return;
    this.tint = t;
    for (const p of this.pool) p.tint = t;
    this.view.update();
  }

  /** Kadr oxirida: Pixi particle'larni ma'lumot bilan tenglash. */
  sync(): void {
    const n = this.count;
    const kids = this.view.particleChildren;
    if (n !== this.shown) {
      if (n > this.shown) for (let i = this.shown; i < n; i++) kids.push(this.pool[i]);
      else kids.length = n;
      this.shown = n;
      this.view.update();
    }
    for (let i = 0; i < n; i++) {
      const p = this.pool[i];
      p.x = this.x[i];
      p.y = this.y[i];
    }
  }

  destroy(): void {
    this.view.destroy();
  }
}
