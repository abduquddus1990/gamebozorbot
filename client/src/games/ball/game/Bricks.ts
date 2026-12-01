import { Sprite, Texture } from 'pixi.js';
import { CELL, GRID_COLS, GRID_ROWS, GRID_X, GRID_Y } from '../config';
import { HP_METAL, type BrickLayout } from '../levels';

const PX = 14; // teksturada bitta katak = 14x14 piksel (13x13 g'isht + 1 piksel oraliq)

function abgr(rgb: number, f: number): number {
  const r = Math.min(255, ((rgb >> 16) & 255) * f) | 0;
  const g = Math.min(255, ((rgb >> 8) & 255) * f) | 0;
  const b = Math.min(255, (rgb & 255) * f) | 0;
  return (0xff << 24) | (b << 16) | (g << 8) | r;
}

const HP_SHADE = [1, 1, 0.82, 0.66];

/**
 * Minglab g'ishtni bitta tekstura sifatida saqlaydi.
 * Zarba tekkanda faqat 4x4 piksel o'zgaradi, kadr oxirida faqat "iflos" to'rtburchak GPU'ga yuklanadi.
 */
export class Bricks {
  readonly hp: Uint8Array;
  readonly color: Uint32Array;
  readonly breakable: number;
  remaining: number;
  readonly sprite: Sprite;

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private image: ImageData;
  private buf: Uint32Array;
  private texture: Texture;
  private dx0 = Infinity;
  private dy0 = Infinity;
  private dx1 = -1;
  private dy1 = -1;

  constructor(layout: BrickLayout) {
    this.hp = layout.hp;
    this.color = layout.color;
    this.breakable = layout.breakable;
    this.remaining = layout.breakable;

    this.canvas = document.createElement('canvas');
    this.canvas.width = GRID_COLS * PX;
    this.canvas.height = GRID_ROWS * PX;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false })!;
    this.image = this.ctx.createImageData(this.canvas.width, this.canvas.height);
    this.buf = new Uint32Array(this.image.data.buffer);

    for (let i = 0; i < this.hp.length; i++) this.paint(i);
    this.ctx.putImageData(this.image, 0, 0);

    this.texture = Texture.from(this.canvas);
    this.texture.source.scaleMode = 'nearest';
    this.sprite = new Sprite(this.texture);
    this.sprite.position.set(GRID_X, GRID_Y);
    this.sprite.scale.set(CELL / PX);
  }

  /** Dunyo koordinatasidagi nuqtada qattiq g'isht bo'lsa — uning indeksi, aks holda -1. */
  solidAt(x: number, y: number): number {
    const c = ((x - GRID_X) / CELL) | 0;
    const r = ((y - GRID_Y) / CELL) | 0;
    if (x < GRID_X || y < GRID_Y || c >= GRID_COLS || r >= GRID_ROWS) return -1;
    const i = r * GRID_COLS + c;
    return this.hp[i] ? i : -1;
  }

  /** Zarba. Qaytaradi: 0 = metall/zarar yo'q, 1 = shikastlandi, 2 = buzildi. */
  hit(i: number, dmg = 1): 0 | 1 | 2 {
    const h = this.hp[i];
    if (h === 0 || h === HP_METAL) return 0;
    if (h <= dmg) {
      this.hp[i] = 0;
      this.remaining--;
      this.paint(i);
      return 2;
    }
    this.hp[i] = h - dmg;
    this.paint(i);
    return 1;
  }

  /** G'alaba kaskadi uchun: berilgan qatordagi barcha buziladigan g'ishtlarni olib tashlaydi. */
  clearRow(r: number): number {
    let n = 0;
    for (let c = 0; c < GRID_COLS; c++) {
      const i = r * GRID_COLS + c;
      const h = this.hp[i];
      if (h && h !== HP_METAL) {
        this.hp[i] = 0;
        this.remaining--;
        this.paint(i);
        n++;
      }
    }
    return n;
  }

  cellCenter(i: number): [number, number] {
    const c = i % GRID_COLS;
    const r = (i / GRID_COLS) | 0;
    return [GRID_X + (c + 0.5) * CELL, GRID_Y + (r + 0.5) * CELL];
  }

  private paint(i: number): void {
    const c = i % GRID_COLS;
    const r = (i / GRID_COLS) | 0;
    const W = GRID_COLS * PX;
    const base = r * PX * W + c * PX;
    const h = this.hp[i];
    let fill = 0;
    let hi = 0;
    if (h === HP_METAL) {
      fill = abgr(this.color[i], 1);
      hi = abgr(this.color[i], 1.35);
    } else if (h > 0) {
      fill = abgr(this.color[i], HP_SHADE[h]);
      hi = h > 1 ? abgr(this.color[i], HP_SHADE[h] * 1.25) : fill;
    }
    const S = PX - 1;
    const metal = h === HP_METAL;
    const lo = h ? abgr(this.color[i], metal ? 0.55 : HP_SHADE[h] * 0.72) : 0;
    for (let y = 0; y < S; y++) {
      const row = base + y * W;
      for (let x = 0; x < S; x++) {
        let px = fill;
        if (h) {
          // bo'rtiq qirra: yuqori-chap yorug', past-o'ng soya
          if (y === 0 || x === 0) px = metal ? hi : abgr(this.color[i], HP_SHADE[h] * 1.18);
          else if (y === S - 1 || x === S - 1) px = lo;
          // devor: o'rtada mix (parchin) — g'ishtdan aniq ajralib tursin
          if (metal && Math.abs(x - S / 2 + 0.5) < 1.6 && Math.abs(y - S / 2 + 0.5) < 1.6) px = hi;
          // ko'p zarbali g'isht: ichida kichik romb belgi
          if (!metal && h > 1 && Math.abs(x - (S - 1) / 2) + Math.abs(y - (S - 1) / 2) === (h === 2 ? 3 : 2)) px = hi;
        }
        this.buf[row + x] = px;
      }
    }
    // iflos sohani kengaytiramiz
    const px = c * PX;
    const py = r * PX;
    if (px < this.dx0) this.dx0 = px;
    if (py < this.dy0) this.dy0 = py;
    if (px + PX > this.dx1) this.dx1 = px + PX;
    if (py + PX > this.dy1) this.dy1 = py + PX;
  }

  /** Kadrda bir marta: o'zgargan sohani GPU teksturasiga yuklash. */
  flush(): void {
    if (this.dx1 < 0) return;
    this.ctx.putImageData(this.image, 0, 0, this.dx0, this.dy0, this.dx1 - this.dx0, this.dy1 - this.dy0);
    this.texture.source.update();
    this.dx0 = this.dy0 = Infinity;
    this.dx1 = this.dy1 = -1;
  }

  destroy(): void {
    this.sprite.destroy();
    this.texture.destroy(true);
  }
}
