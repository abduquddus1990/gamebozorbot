/*
 * Qizil To'p darajalari generatori: npm run gen:qizil
 * Har daraja "bo'laklar"dan (tikan, jarlik, hovuz, tunnel, batut, muz, lava...) qo'lda tuzilgan retsept bo'yicha quriladi.
 * Keyin avtomatik o'yinchi har darajani o'tib ko'radi va maqsad vaqtini (par) o'lchaydi.
 * Natija: src/games/qizil-top/levels.ts va count.ts.
 *
 * Belgilar: # g'isht, / \ qiyalik, 7 F shift-qiyalik, ~ suv, ^ v tikan, I muz, J batut, = lava,
 *           S start, O halqa, C checkpoint, L jon, E chiqish, H/V dushman.
 */
import { writeFileSync } from 'node:fs';
import type { LevelData, Theme } from '../src/games/qizil-top/world';
import { ORIGINALS } from './qizil-originals';
import { playLevel } from './qizil-bot';

interface Opts {
  depth?: number; // yer osti qatlami (plitka)
  ceil?: number; // g'or shifti qalinligi
}

class L {
  readonly g = 9; // yer sathi (to'p shu qatorda yuradi)
  readonly H: number;
  x = 5;
  private grid: string[][];
  private sinceCheck = 0;

  constructor(
    readonly name: string,
    readonly theme: Theme,
    private o: Opts = {},
  ) {
    this.H = this.g + 1 + (o.depth ?? 3);
    this.grid = Array.from({ length: this.H }, () => Array(700).fill('.'));
    for (let x = 0; x < 700; x++) {
      for (let y = 0; y < (o.ceil ?? 1); y++) this.grid[y][x] = '#';
      for (let y = this.g + 1; y < this.H; y++) this.grid[y][x] = '#';
    }
    this.put(2, this.g, 'S');
  }

  put(x: number, y: number, ch: string): this {
    this.grid[y][x] = ch;
    return this;
  }
  rect(x0: number, y0: number, x1: number, y1: number, ch = '#'): this {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.grid[y][x] = ch;
    return this;
  }
  private adv(n: number): this {
    this.x += n;
    this.sinceCheck += n;
    return this;
  }
  /** Jarlik: shu ustunlarda yer yo'q — tushgan to'p yo'qoladi. */
  private hole(x0: number, x1: number): void {
    this.rect(x0, this.g + 1, x1, this.H - 1, '.');
  }

  // ------------------------------------------------------------------ bo'laklar
  flat(n = 2): this {
    return this.adv(n);
  }
  rings(n = 1, up = 0): this {
    for (let i = 0; i < n; i++) this.put(this.x + i * 2, this.g - up, 'O');
    return this.adv(n * 2 + 1);
  }
  /** h balandlikdagi blok, ustida halqa. */
  step(h: number, w = 2, ring = true): this {
    this.rect(this.x, this.g - h + 1, this.x + w - 1, this.g);
    if (ring) this.put(this.x + (w >> 1), this.g - h, 'O');
    return this.adv(w + 3);
  }
  /** Zinapoya: 1..h va yana pastga. */
  stairs(h: number): this {
    for (let i = 0; i < h; i++) this.rect(this.x + i, this.g - i, this.x + i, this.g);
    this.put(this.x + h - 1, this.g - h, 'O');
    for (let i = 0; i < h - 1; i++) this.rect(this.x + h + i, this.g - (h - 2 - i), this.x + h + i, this.g);
    return this.adv(h * 2 + 2);
  }
  /** Qiyalikli tepalik. */
  hill(w = 3): this {
    this.put(this.x, this.g, '/');
    this.rect(this.x + 1, this.g, this.x + w, this.g);
    this.put(this.x + w + 1, this.g, '\\');
    this.put(this.x + 1 + (w >> 1), this.g - 1, 'O');
    return this.adv(w + 4);
  }
  spikes(n: number, ring = true): this {
    this.rect(this.x + 1, this.g, this.x + n, this.g, '^');
    if (ring) this.put(this.x + 1 + (n >> 1), this.g - 3, 'O'); // sakrash cho'qqisi
    return this.adv(n + 4);
  }
  pit(n: number, ring = true): this {
    this.hole(this.x + 1, this.x + n);
    if (ring) this.put(this.x + 1 + (n >> 1), this.g - 3, 'O'); // sakrash cho'qqisi
    return this.adv(n + 4);
  }
  lava(n: number, ring = true): this {
    this.rect(this.x + 1, this.g + 1, this.x + n, this.g + 1, '=');
    if (ring) this.put(this.x + 1 + (n >> 1), this.g - 3, 'O'); // sakrash cho'qqisi
    return this.adv(n + 4);
  }
  /** Tosh ustunlar ustidan sakrash: gaps — oraliqlar, pillar — ustun eni. */
  pillars(gaps: number[], pillar = 0, hazard: 'pit' | 'lava' = 'pit'): this {
    // 0 = avtomatik: oraliq + ustun ≈ 5 plitka (to'liq tezlikdagi sakrash uzunligi)
    let x = this.x + 1;
    gaps.forEach((gw, i) => {
      if (hazard === 'pit') this.hole(x, x + gw - 1);
      else this.rect(x, this.g + 1, x + gw - 1, this.g + 1, '=');
      if (i % 2 === 0) this.put(x + (gw >> 1), this.g - 3, 'O'); // jarlik ustida, sakrash cho'qqisida
      x += gw;
      if (i < gaps.length - 1) x += pillar || Math.max(2, 5 - gw);
    });
    return this.adv(x - this.x + 4); // oxirgi jarlikdan keyin yugurish uchun joy
  }
  enemy(): this {
    this.put(this.x + 4, this.g, 'H');
    return this.adv(9);
  }
  /** Tikan (yoki jarlik) ustida tepaga-pastga uchuvchi dushman. */
  guard(n: number, base: 'spikes' | 'pit' = 'spikes'): this {
    if (base === 'spikes') this.rect(this.x + 1, this.g, this.x + n, this.g, '^');
    else this.hole(this.x + 1, this.x + n);
    this.put(this.x + 1 + (n >> 1), this.g - 2, 'V');
    return this.adv(n + 4);
  }
  /** Past tunnel: faqat bitta qator o'tadi; spikes — shiftda tikan (sakrama!). */
  tunnel(n: number, spikes = false): this {
    const top = this.o.ceil ?? 1;
    this.rect(this.x + 1, top, this.x + n, this.g - (spikes ? 2 : 1));
    if (spikes) this.rect(this.x + 1, this.g - 1, this.x + n, this.g - 1, 'v');
    this.put(this.x + 1 + (n >> 1), this.g, 'O');
    return this.adv(n + 3);
  }
  /** Hovuz: yer ichidagi suv; ichida dushman bo'lishi mumkin. */
  pool(w: number, d: number, foe: '' | 'V' | 'H' = ''): this {
    this.rect(this.x + 1, this.g + 1, this.x + w, this.g + d, '~');
    this.put(this.x + 2, this.g, 'O');
    this.put(this.x + w - 1, this.g, 'O');
    if (foe === 'V') this.put(this.x + 1 + (w >> 1), this.g + d, 'V');
    if (foe === 'H') this.put(this.x + 1 + (w >> 1), this.g + 1, 'H');
    return this.adv(w + 3);
  }
  /** Batut + baland devor, devor ustida halqalar. */
  springWall(h: number, w = 4): this {
    this.put(this.x + 1, this.g + 1, 'J');
    const x0 = this.x + 3;
    this.rect(x0, this.g - h + 1, x0 + w - 1, this.g);
    this.put(x0 + 1, this.g - h, 'O');
    if (w > 3) this.put(x0 + w - 2, this.g - h, 'O');
    return this.adv(w + 8); // devordan keyin qo'nish uchun bo'sh joy
  }
  /** Batut bilan keng jarlik (yoki lava) ustidan uchish. */
  springOver(n: number, hazard: 'pit' | 'lava' = 'pit'): this {
    n = Math.min(n, 6); // batut ~7,5 plitka uchiradi — 6 dan keng bo'lsa qo'nib bo'lmaydi
    this.put(this.x + 1, this.g + 1, 'J');
    if (hazard === 'pit') this.hole(this.x + 2, this.x + 1 + n);
    else this.rect(this.x + 2, this.g + 1, this.x + 1 + n, this.g + 1, '=');
    this.put(this.x + 5, this.g - 6, 'O'); // batut cho'qqisi
    return this.adv(n + 6);
  }
  /** Muz yo'lak, oxirida tikanlar (to'xtash qiyin!). */
  ice(n: number, spikes = 0): this {
    this.rect(this.x, this.g + 1, this.x + n - 1, this.g + 1, 'I');
    if (spikes) this.rect(this.x + n - spikes - 2, this.g, this.x + n - 3, this.g, '^');
    this.put(this.x + 2, this.g - 1, 'O');
    return this.adv(n + 1);
  }
  /** Muz ustidagi gorizontal dushman. */
  iceEnemy(n = 9): this {
    this.rect(this.x, this.g + 1, this.x + n - 1, this.g + 1, 'I');
    this.put(this.x + (n >> 1), this.g, 'H');
    return this.adv(n + 1);
  }
  check(): this {
    this.put(this.x + 1, this.g, 'C');
    this.sinceCheck = 0;
    return this.adv(3);
  }
  life(): this {
    this.rect(this.x + 1, this.g - 1, this.x + 1, this.g);
    this.put(this.x + 1, this.g - 2, 'L');
    return this.adv(4);
  }

  build(extra: Partial<LevelData>): LevelData {
    const W = this.x + 6;
    this.put(this.x + 3, this.g, 'E');
    const map = this.grid.map((row) => {
      const r = row.slice(0, W);
      r[0] = '#';
      r[W - 1] = '#';
      return r.join('');
    });
    return { name: this.name, par: 0, theme: this.theme, map, ...extra };
  }
}

/** Dushman tezligi va yo'li daraja raqami bilan oshib boradi. */
const foe = (n: number) => ({ enemySpeed: Math.round(30 + n * 2.4), enemyRange: n <= 8 ? 3 : n <= 16 ? 4 : 5 });

const RECIPES: (() => LevelData)[] = [
  // ================================================ 1-olam: Shahar
  () => ({ ...ORIGINALS[0], theme: 'city', ...foe(1) }),
  () =>
    new L('Bozor ko‘chasi', 'city')
      .rings(2).step(1).spikes(1).step(2).hill(3).check()
      .spikes(2).pit(2).rings(2).enemy().stairs(3).rings(2)
      .build(foe(2)),
  () =>
    new L('Ko‘prik', 'city')
      .hill(2).pit(2).spikes(2).enemy().check()
      .pit(3).stairs(3).spikes(3).life().rings(2).check()
      .pillars([2, 2]).enemy().spikes(2).rings(3)
      .build(foe(3)),
  () =>
    new L('Minoralar', 'city')
      .stairs(2).guard(2).pit(3).enemy().check()
      .tunnel(5).pillars([2, 2, 2], 2).spikes(3).check()
      .enemy().enemy().stairs(3).guard(3).pit(3).rings(2)
      .build(foe(4)),
  // ================================================ 2-olam: G'or
  () => ({ ...ORIGINALS[1], theme: 'cave', ...foe(5) }),
  () =>
    new L('Yer osti yo‘li', 'cave', { ceil: 3 })
      .rings(1).tunnel(4, true).pit(2).enemy().check()
      .spikes(2).tunnel(6, true).guard(2).step(2).check()
      .pit(3).enemy().tunnel(5, true).rings(2)
      .build(foe(6)),
  () =>
    new L('Ko‘rshapalaklar', 'cave', { ceil: 2 })
      .guard(2, 'pit').rings(1).guard(3).check()
      .pillars([2, 2, 2]).enemy().guard(2, 'pit').check()
      .tunnel(4, true).guard(3, 'pit').enemy().life().pillars([3, 2]).rings(2)
      .build(foe(7)),
  () =>
    new L('Chuqur g‘or', 'cave', { ceil: 2, depth: 4 })
      .pit(3).tunnel(5, true).enemy().check()
      .pillars([2, 3, 2]).guard(3, 'pit').spikes(3).check()
      .enemy().enemy().tunnel(7, true).pit(3).check()
      .guard(2).pillars([3, 3], 1).stairs(3).enemy().rings(2)
      .build(foe(8)),
  // ================================================ 3-olam: Suv osti
  () => ({ ...ORIGINALS[2], theme: 'sea', ...foe(9) }),
  () =>
    new L('Marjonlar', 'sea', { depth: 5 })
      .pool(5, 3).spikes(2).pool(6, 4, 'V').check()
      .enemy().pool(7, 4, 'H').step(2).pit(2).check()
      .pool(6, 4, 'V').spikes(3).rings(2)
      .build(foe(10)),
  () =>
    new L('Cho‘kkan kema', 'sea', { depth: 5 })
      .stairs(3).pool(6, 4, 'V').guard(2).check()
      .pool(8, 4, 'H').pit(3).enemy().life().check()
      .pool(5, 4, 'V').pool(5, 4, 'V').flat(3).pillars([2, 2]).spikes(3).rings(2)
      .build(foe(11)),
  () =>
    new L('Okean tubi', 'sea', { depth: 5 })
      .pool(7, 4, 'V').enemy().pit(3).check()
      .pool(6, 4, 'H').guard(3).pool(6, 4, 'V').check()
      .pillars([2, 3, 2]).pool(8, 4, 'H').enemy().check()
      .guard(3, 'pit').pool(6, 4, 'V').spikes(3).rings(2)
      .build(foe(12)),
  // ================================================ 4-olam: Batut bog'i
  () =>
    new L('Sakrovchi bog‘', 'garden')
      .rings(1).springWall(3).spikes(2).springWall(4).check()
      .pit(3).springWall(4, 5).enemy().rings(2)
      .build(foe(13)),
  () =>
    new L('Bulutlar', 'garden')
      .springOver(5).springWall(4).enemy().check()
      .pillars([2, 2]).springOver(6).guard(2).check()
      .springWall(5).spikes(3).springOver(6).rings(2)
      .build(foe(14)),
  () =>
    new L('Daraxtzor', 'garden', { depth: 4 })
      .springWall(4).guard(3, 'pit').enemy().check()
      .springOver(6).pit(3).springWall(5).life().check()
      .guard(3).pillars([3, 2, 3]).springOver(6).enemy().rings(2)
      .build(foe(15)),
  () =>
    new L('Osmon zinasi', 'garden')
      .springOver(6).springWall(5).springOver(6).check()
      .guard(3, 'pit').enemy().enemy().springWall(5, 3).check()
      .pillars([3, 3, 3], 1).springOver(7).guard(3).check()
      .springWall(5).spikes(3).enemy().rings(2)
      .build(foe(16)),
  // ================================================ 5-olam: Muz tog'lari
  () =>
    new L('Sirpanchiq yo‘l', 'ice')
      .ice(8).rings(1).ice(10, 2).check()
      .ice(10, 2).pit(2).iceEnemy().check()
      .ice(12, 3).rings(2)
      .build(foe(17)),
  () =>
    new L('Muz g‘ori', 'ice', { ceil: 3 })
      .ice(8, 1).tunnel(5, true).iceEnemy().check()
      .ice(10, 2).pit(3).tunnel(6, true).check()
      .iceEnemy(11).guard(3).ice(12, 3).rings(2)
      .build(foe(18)),
  () =>
    new L('Qor ko‘chkisi', 'ice', { depth: 4 })
      .ice(10, 2).pit(3).iceEnemy().check()
      .pillars([2, 3, 2]).ice(12, 3).guard(3, 'pit').check()
      .springWall(4).iceEnemy(11).life().pit(3).ice(12, 3).check()
      .enemy().rings(2)
      .build(foe(19)),
  () =>
    new L('Muz qal‘asi', 'ice', { depth: 4 })
      .stairs(3).ice(12, 3).guard(3).check()
      .iceEnemy(11).pillars([3, 3], 1).springOver(6).check()
      .ice(12, 3).tunnel(6, true).iceEnemy(11).check()
      .guard(3, 'pit').ice(14, 3).enemy().rings(2)
      .build(foe(20)),
  // ================================================ 6-olam: Vulqon
  () =>
    new L('Issiq tosh', 'volcano')
      .lava(2).rings(1).lava(3).enemy().check()
      .spikes(2).lava(3).pillars([2, 2], 2, 'lava').check()
      .guard(3).lava(3).rings(2)
      .build(foe(21)),
  () =>
    new L('Olov daryosi', 'volcano')
      .springOver(6, 'lava').lava(3).enemy().check()
      .pillars([3, 2, 3], 1, 'lava').springWall(4).check()
      .springOver(7, 'lava').guard(3).life().lava(3).enemy().rings(2)
      .build(foe(22)),
  () =>
    new L('Vulqon ichi', 'volcano', { ceil: 2, depth: 4 })
      .lava(3).tunnel(5, true).enemy().check()
      .pillars([3, 3, 3], 1, 'lava').guard(3, 'pit').check()
      .enemy().enemy().lava(3).tunnel(6, true).check()
      .pillars([3, 2, 3], 1, 'lava').guard(3).spikes(3).rings(2)
      .build(foe(23)),
  () =>
    new L('Olov qal‘asi', 'volcano', { depth: 4 })
      .stairs(3).lava(3).guard(3).check()
      .springOver(7, 'lava').enemy().enemy().check()
      .pillars([3, 3, 3, 3], 1, 'lava').tunnel(6, true).check()
      .ice(12, 3).springWall(5).guard(3, 'pit').life().check()
      .lava(3).pillars([3, 3], 1).enemy().enemy().springOver(7, 'lava').check()
      .guard(3).spikes(3).rings(3)
      .build(foe(24)),
];

let failed = false;
const levels: LevelData[] = [];
const only = Number(process.env.QL || 0); // QL=13 — faqat shu darajani xaritasi bilan ko'rsatish
for (const [i, make] of RECIPES.entries()) {
  const lvl = make();
  if (only && only !== i + 1) {
    levels.push(lvl);
    continue;
  }
  const lines: string[] = [];
  const run = playLevel(lvl, 400, only ? (l) => lines.length < 4000 && lines.push(l) : undefined);
  if (only && process.env.QX) {
    const [a, z] = process.env.QX.split('-').map(Number);
    console.log(lines.filter((l) => { const x = Number(/x=([\d.]+)/.exec(l)![1]); return x >= a && x <= z; }).slice(0, 120).join('\n'));
  }
  if (!run.won) failed = true;
  // maqsad vaqt: bot vaqtidan bemalol ko'p (bot ko'p o'ladi va kutadi)
  lvl.par = Math.round(run.time * 1.3 + 10);
  levels.push(lvl);
  const w = Math.max(...lvl.map.map((r) => r.length));
  console.log(
    `${run.won ? '✅' : '❌'} ${String(i + 1).padStart(2)}. ${lvl.name.padEnd(18)} ${lvl.theme?.padEnd(7)} ${w}×${lvl.map.length}` +
      `  bot: ${run.time.toFixed(1)}s, o'lim ${run.deaths}, halqa ${run.rings}/${run.ringsTotal}, par ${lvl.par}s` +
      (run.won ? '' : `  ← to'xtadi x=${run.at[0]} y=${run.at[1]} (eng uzoq ${run.maxX})`),
  );
  if (only) {
    console.log('     ' + Array.from({ length: w }, (_, k) => (k % 10 === 0 ? String(k / 10 % 10) : ' ')).join(''));
    lvl.map.forEach((r, y) => console.log(String(y).padStart(4) + ' ' + r));
    console.log("o'lim joylari:", JSON.stringify(Object.entries(run.deathSpots).sort((a, b) => b[1] - a[1]).slice(0, 8)));
  }
}
if (only) process.exit(0);

const header =
  "/* Avtomatik yaratilgan: client/scripts/qizil-levels.ts (npm run gen:qizil). Qo'lda tahrirlama — retseptni o'zgartir.\n" +
  "   Belgilar: # g'isht, / \\ qiyalik, 7 F shift-qiyalik, ~ suv, ^ v tikan, I muz, J batut, = lava,\n" +
  '   S start, O halqa, C checkpoint, L jon, E chiqish, H/V dushman (gorizontal/vertikal). */\n';
writeFileSync(
  'src/games/qizil-top/levels.ts',
  header + "import type { LevelData } from './world';\n\nexport const LEVELS: LevelData[] = " + JSON.stringify(levels, null, 2) + ';\n',
);
writeFileSync(
  'src/games/qizil-top/count.ts',
  `/** Darajalar soni — katalog bu raqamni o'yin kodini yuklamasdan ko'rsatadi. levels.ts bilan bir xil bo'lsin (generator yozadi). */\nexport const LEVEL_COUNT = ${levels.length};\n`,
);
console.log(failed ? '\n⚠️  Ba’zi darajalarni bot o‘ta olmadi' : `\n${levels.length} ta daraja yozildi`);
process.exit(failed ? 1 : 0);
