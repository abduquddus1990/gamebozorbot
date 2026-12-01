import { Container, Graphics, Sprite, Text, type Renderer, type Texture } from 'pixi.js';
import { POWERUP_R } from '../config';

export enum PU {
  Plus3 = 0, // platformadan 3 ta yangi to'p
  X3 = 1, // har bir to'p 3 taga bo'linadi
  Wide = 2, // platforma kengayadi
  Fire = 3, // olovli to'plar: g'ishtdan qaytmay, teshib o'tadi
  Life = 4, // +1 jon
  Shrink = 5, // SALBIY: platforma kichrayadi
  Half = 6, // SALBIY: to'plarning yarmi yo'qoladi
  Magnet = 7, // magnit: to'plar platformaga yopishadi, qo'yib yuborganda birga uchadi
}

// weight — odatiy ehtimol; few — to'p kam bo'lganda (<=5), many — juda ko'p bo'lganda (>=300)
const DEFS: { label: string; color: number; text: number; weight: number; few: number; many: number }[] = [
  { label: '+3', color: 0x16b6d9, text: 0xffffff, weight: 26, few: 40, many: 14 },
  { label: '×3', color: 0x9ccc2c, text: 0x1d2a05, weight: 18, few: 24, many: 8 },
  { label: '↔', color: 0x2e9d4f, text: 0xffffff, weight: 10, few: 8, many: 10 },
  { label: '★', color: 0xf5a524, text: 0x3a2200, weight: 8, few: 6, many: 8 },
  { label: '♥', color: 0xf06a7a, text: 0xffffff, weight: 4, few: 4, many: 3 },
  { label: '→←', color: 0x5a1f1f, text: 0xff8a7a, weight: 10, few: 6, many: 14 },
  { label: '÷2', color: 0x3a1f4a, text: 0xd9a8ff, weight: 10, few: 2, many: 18 },
  { label: 'U', color: 0xb0b6c2, text: 0xc0262d, weight: 14, few: 10, many: 25 },
];

/** Qaysi bonus tushadi: to'p kam bo'lsa — ko'proq +3/×3, ko'p bo'lsa — ko'proq salbiy va magnit. */
export function randomPowerUp(r: number, balls: number): PU {
  const k = balls <= 5 ? 'few' : balls >= 300 ? 'many' : 'weight';
  const total = DEFS.reduce((s, d) => s + d[k], 0);
  let acc = 0;
  const t = r * total;
  for (let i = 0; i < DEFS.length; i++) {
    acc += DEFS[i][k];
    if (t < acc) return i as PU;
  }
  return PU.Plus3;
}

/** Salbiy bonus (yomon) — boshqacha ko'rinadi. */
export const isNegative = (t: PU): boolean => t === PU.Shrink || t === PU.Half;

export function makePowerUpTextures(renderer: Renderer): Texture[] {
  const S = 4; // retina uchun 4x katta chizib, keyin kichraytiramiz
  return DEFS.map((d) => {
    const c = new Container();
    // Salbiy bonuslar — qizil uchli chegara, magnit — oltin; qolganlari oq
    const ring = d.label === '→←' || d.label === '÷2' ? 0xff3b30 : d.label === 'U' ? 0xf5c84a : 0xffffff;
    const g = new Graphics()
      .circle(0, 0, POWERUP_R * S)
      .fill(d.color)
      .circle(0, 0, POWERUP_R * S)
      .stroke({ width: 2 * S, color: ring, alpha: 0.9 });
    const t = new Text({
      text: d.label,
      style: { fontFamily: 'system-ui, sans-serif', fontWeight: '900', fontSize: (d.label.length > 1 ? 9 : 10) * S, fill: d.text },
    });
    t.anchor.set(0.5);
    t.position.set(0, d.label === '♥' || d.label === '★' ? 0 : -0.5 * S);
    c.addChild(g, t);
    const tex = renderer.generateTexture({ target: c, resolution: 1, antialias: true });
    c.destroy({ children: true });
    return tex;
  });
}

export interface Drop {
  type: PU;
  x: number;
  y: number;
  sprite: Sprite;
}

export class PowerUps {
  readonly view = new Container();
  readonly items: Drop[] = [];
  private pool: Sprite[] = [];

  constructor(private textures: Texture[]) {}

  spawn(type: PU, x: number, y: number): void {
    if (this.items.length > 60) return;
    const s = this.pool.pop() ?? new Sprite();
    s.texture = this.textures[type];
    s.anchor.set(0.5);
    s.scale.set(0.25);
    s.position.set(x, y);
    s.visible = true;
    this.view.addChild(s);
    this.items.push({ type, x, y, sprite: s });
  }

  removeAt(i: number): void {
    const d = this.items[i];
    this.view.removeChild(d.sprite);
    this.pool.push(d.sprite);
    this.items[i] = this.items[this.items.length - 1];
    this.items.pop();
  }

  clear(): void {
    while (this.items.length) this.removeAt(this.items.length - 1);
  }
}
