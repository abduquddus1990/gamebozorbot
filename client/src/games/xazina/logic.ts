/*
 * Samarqand Xazinasi — match-3 mantiqi (DOM/canvas'siz, alohida test qilinadi).
 *
 * Ekran bilan aloqa: har bir harakat `Phase[]` qaytaradi — har bosqichdan keyingi maydon nusxasi.
 * Ekran ikki nusxa orasidagi farqni animatsiya qiladi: yo'qolgan tosh — "portlaydi",
 * joyi o'zgargan — tushadi/suriladi, yangi paydo bo'lgan — yuqoridan tushadi.
 */
import { mulberry32 } from '../../shared/rng';

export const W = 9;
export const H = 9;

/** Maxsus toshlar. */
export const Sp = {
  None: 0,
  Row: 1, // butun qatorni tozalaydi (4 ta gorizontal)
  Col: 2, // butun ustunni tozalaydi (4 ta vertikal)
  Bomb: 3, // atrofdagi 3x3 + xoch (L/T shakl)
  Color: 4, // bir rangdagi hamma toshlar (5 ta)
} as const;
export type Sp = (typeof Sp)[keyof typeof Sp];

export interface Gem {
  id: number;
  c: number; // rang 0..5 (rang bombasida -1)
  s: Sp;
  ch: boolean; // zanjirlangan: suriladi ham, tushadi ham emas
}

export interface Snap {
  cells: (Gem | null)[];
  crates: number[]; // 0 = yo'q, 1..2 = sandiq jon
}

export type Fx =
  | { t: 'row'; y: number }
  | { t: 'col'; x: number }
  | { t: 'bomb'; x: number; y: number }
  | { t: 'color'; x: number; y: number; c: number }
  | { t: 'all' };

export interface Phase {
  kind: 'swap' | 'unswap' | 'clear' | 'fall' | 'shuffle';
  snap: Snap;
  fx?: Fx[];
  gained?: number;
  combo?: number;
  at?: [number, number]; // ochko yozuvi joyi
  created?: number[]; // shu bosqichda maxsus toshga aylanganlar (id)
  got?: number[]; // shu bosqichdan keyingi maqsadlar holati (HUD asta-sekin yangilansin)
  score?: number;
}

export type Goal = { kind: 'gem'; c: number; need: number; got: number } | { kind: 'crate' | 'chain'; need: number; got: number };

export interface LevelDef {
  id: number; // 1..N, kunlik — 0
  name: string;
  theme: 0 | 1; // 0 — Registon, 1 — Buxoro
  map: string[]; // H ta qator, W ta belgi: '.' yo'q, 'o' tosh, 'c'/'C' sandiq (1/2 jon), 'z' zanjirli tosh
  colors: number; // 5 yoki 6
  moves: number;
  gems: [number, number][]; // [rang, soni]
  daily?: string;
}

export const SCORE_GEM = 10;
export const SCORE_SPECIAL = [0, 60, 60, 100, 200];
export const SCORE_CRATE = 30;
export const SCORE_CHAIN = 20;
export const SCORE_MOVE_LEFT = 60;

const idx = (x: number, y: number) => y * W + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

export class Match3 {
  mask: boolean[] = [];
  cells: (Gem | null)[] = [];
  crates: number[] = [];
  goals: Goal[] = [];
  moves: number;
  score = 0;
  readonly colors: number;
  private nextId = 1;
  private rnd: () => number;

  constructor(
    readonly def: LevelDef,
    seed: number,
  ) {
    this.rnd = mulberry32(seed);
    this.colors = def.colors;
    this.moves = def.moves;
    let crates = 0;
    let chains = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const ch = def.map[y]?.[x] ?? '.';
        this.mask.push(ch !== '.');
        this.crates.push(ch === 'c' ? 1 : ch === 'C' ? 2 : 0);
        this.cells.push(null);
        if (ch === 'c' || ch === 'C') crates++;
        if (ch === 'z') chains++;
      }
    }
    this.goals = def.gems.map(([c, need]) => ({ kind: 'gem' as const, c, need, got: 0 }));
    if (crates) this.goals.push({ kind: 'crate', need: crates, got: 0 });
    if (chains) this.goals.push({ kind: 'chain', need: chains, got: 0 });
    this.fillInitial();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (def.map[y]?.[x] === 'z') this.cells[idx(x, y)]!.ch = true;
    if (!this.hasMove()) this.shuffleInPlace();
  }

  // ------------------------------------------------------------------ yordamchilar

  playable(x: number, y: number): boolean {
    return inside(x, y) && this.mask[idx(x, y)];
  }

  gem(x: number, y: number): Gem | null {
    return inside(x, y) ? this.cells[idx(x, y)] : null;
  }

  movable(x: number, y: number): boolean {
    const g = this.gem(x, y);
    return !!g && !g.ch;
  }

  snap(): Snap {
    return { cells: this.cells.map((g) => (g ? { ...g } : null)), crates: this.crates.slice() };
  }

  get won(): boolean {
    return this.goals.every((g) => g.got >= g.need);
  }

  get lost(): boolean {
    return !this.won && this.moves <= 0;
  }

  /** Yulduzlar: g'alaba = 1, yurishlarning 20%+ qolsa = 2, 35%+ = 3. */
  stars(): number {
    if (!this.won) return 0;
    const left = this.moves / this.def.moves;
    return left >= 0.35 ? 3 : left >= 0.2 ? 2 : 1;
  }

  private newGem(c?: number): Gem {
    return { id: this.nextId++, c: c ?? Math.floor(this.rnd() * this.colors), s: Sp.None, ch: false };
  }

  private fillInitial(): void {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        if (!this.mask[i] || this.crates[i]) continue;
        let c = 0;
        for (let t = 0; t < 20; t++) {
          c = Math.floor(this.rnd() * this.colors);
          const l1 = this.gem(x - 1, y);
          const l2 = this.gem(x - 2, y);
          const u1 = this.gem(x, y - 1);
          const u2 = this.gem(x, y - 2);
          if (!(l1 && l2 && l1.c === c && l2.c === c) && !(u1 && u2 && u1.c === c && u2.c === c)) break;
        }
        this.cells[i] = this.newGem(c);
      }
    }
  }

  // ------------------------------------------------------------------ moslik qidirish

  private colorAt(x: number, y: number): number {
    const g = this.gem(x, y);
    return g && g.s !== Sp.Color ? g.c : -1;
  }

  /** Qator/ustundagi 3+ bir xil toshlar, kesishganlari bitta guruhga birlashtiriladi. */
  findGroups(): { cells: number[]; hMax: number; vMax: number; hRuns: number[][]; vRuns: number[][] }[] {
    const runs: { cells: number[]; h: boolean }[] = [];
    for (let y = 0; y < H; y++) {
      let x = 0;
      while (x < W) {
        const c = this.colorAt(x, y);
        let e = x + 1;
        if (c >= 0) while (e < W && this.colorAt(e, y) === c) e++;
        if (c >= 0 && e - x >= 3) runs.push({ cells: Array.from({ length: e - x }, (_, k) => idx(x + k, y)), h: true });
        x = e;
      }
    }
    for (let x = 0; x < W; x++) {
      let y = 0;
      while (y < H) {
        const c = this.colorAt(x, y);
        let e = y + 1;
        if (c >= 0) while (e < H && this.colorAt(x, e) === c) e++;
        if (c >= 0 && e - y >= 3) runs.push({ cells: Array.from({ length: e - y }, (_, k) => idx(x, y + k)), h: false });
        y = e;
      }
    }
    // Union-find: umumiy katakka ega run'lar — bitta guruh (L, T shakllar)
    const parent = runs.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const owner = new Map<number, number>();
    runs.forEach((r, ri) =>
      r.cells.forEach((c) => {
        const o = owner.get(c);
        if (o !== undefined) parent[find(ri)] = find(o);
        else owner.set(c, ri);
      }),
    );
    const groups = new Map<number, { cells: Set<number>; hRuns: number[][]; vRuns: number[][] }>();
    runs.forEach((r, ri) => {
      const k = find(ri);
      if (!groups.has(k)) groups.set(k, { cells: new Set(), hRuns: [], vRuns: [] });
      const g = groups.get(k)!;
      r.cells.forEach((c) => g.cells.add(c));
      (r.h ? g.hRuns : g.vRuns).push(r.cells);
    });
    return [...groups.values()].map((g) => ({
      cells: [...g.cells],
      hRuns: g.hRuns,
      vRuns: g.vRuns,
      hMax: Math.max(0, ...g.hRuns.map((r) => r.length)),
      vMax: Math.max(0, ...g.vRuns.map((r) => r.length)),
    }));
  }

  /** Shu almashtirish moslik beradimi (maydonni o'zgartirmaydi). */
  private swapMakesMatch(a: number, b: number): boolean {
    const ga = this.cells[a]!;
    const gb = this.cells[b]!;
    if (ga.s === Sp.Color || gb.s === Sp.Color) return true;
    if (ga.s !== Sp.None && gb.s !== Sp.None) return true;
    this.cells[a] = gb;
    this.cells[b] = ga;
    const ok = this.lineAt(a) || this.lineAt(b);
    this.cells[a] = ga;
    this.cells[b] = gb;
    return ok;
  }

  private lineAt(i: number): boolean {
    const x = i % W;
    const y = (i / W) | 0;
    const c = this.colorAt(x, y);
    if (c < 0) return false;
    let h = 1;
    for (let k = x - 1; k >= 0 && this.colorAt(k, y) === c; k--) h++;
    for (let k = x + 1; k < W && this.colorAt(k, y) === c; k++) h++;
    if (h >= 3) return true;
    let v = 1;
    for (let k = y - 1; k >= 0 && this.colorAt(x, k) === c; k--) v++;
    for (let k = y + 1; k < H && this.colorAt(x, k) === c; k++) v++;
    return v >= 3;
  }

  /** Mumkin bo'lgan bitta yurish (yo'q bo'lsa null) — maslahat uchun ham. */
  findMove(): [number, number] | null {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!this.movable(x, y)) continue;
        const a = idx(x, y);
        if (this.movable(x + 1, y) && this.swapMakesMatch(a, idx(x + 1, y))) return [a, idx(x + 1, y)];
        if (this.movable(x, y + 1) && this.swapMakesMatch(a, idx(x, y + 1))) return [a, idx(x, y + 1)];
      }
    }
    return null;
  }

  hasMove(): boolean {
    return this.findMove() !== null;
  }

  // ------------------------------------------------------------------ yurish

  /** Almashtirish. ok=false — moslik yo'q (toshlar qaytadi, yurish sarflanmaydi). */
  swap(a: number, b: number): { ok: boolean; phases: Phase[] } {
    const ax = a % W;
    const ay = (a / W) | 0;
    const bx = b % W;
    const by = (b / W) | 0;
    if (Math.abs(ax - bx) + Math.abs(ay - by) !== 1 || !this.movable(ax, ay) || !this.movable(bx, by) || this.won || this.moves <= 0) {
      return { ok: false, phases: [] };
    }
    const ga = this.cells[a]!;
    const gb = this.cells[b]!;
    this.cells[a] = gb;
    this.cells[b] = ga;
    const swapPhase: Phase = { kind: 'swap', snap: this.snap() };

    // Maxsus kombinatsiyalar
    const colorA = ga.s === Sp.Color;
    const colorB = gb.s === Sp.Color;
    let initial: Clear | null = null;
    if (colorA || colorB) {
      const other = colorA ? gb : ga;
      const bombAt = colorA ? b : a; // rang bombasi hozir turgan joy
      const fx: Fx[] = [];
      let cells: number[];
      if (colorA && colorB) {
        cells = this.cells.map((g, i) => (g ? i : -1)).filter((i) => i >= 0);
        fx.push({ t: 'all' });
      } else {
        cells = this.cells.map((g, i) => (g && g.c === other.c && g.s !== Sp.Color ? i : -1)).filter((i) => i >= 0);
        cells.push(bombAt);
        fx.push({ t: 'color', x: bombAt % W, y: (bombAt / W) | 0, c: other.c });
      }
      // Rang bombasining o'zi qayta portlamasin
      this.cells[bombAt]!.s = Sp.None;
      if (colorA && colorB) this.cells[bombAt === a ? b : a]!.s = Sp.None;
      initial = { clear: new Set(cells), create: [], fx };
    } else if (ga.s !== Sp.None && gb.s !== Sp.None) {
      initial = { clear: new Set([a, b]), create: [], fx: [] };
    } else if (!this.lineAt(a) && !this.lineAt(b)) {
      this.cells[a] = ga;
      this.cells[b] = gb;
      return { ok: false, phases: [swapPhase, { kind: 'unswap', snap: this.snap() }] };
    }

    this.moves--;
    const phases = [swapPhase, ...this.resolve(initial, [a, b])];
    return { ok: true, phases };
  }

  // ------------------------------------------------------------------ yordamchilar (booster)

  /** Bolg'a: bitta katak (tosh yoki sandiqqa 1 zarba). */
  hammer(i: number): Phase[] {
    if (!this.mask[i]) return [];
    if (!this.cells[i] && !this.crates[i]) return [];
    return this.resolve({ clear: new Set([i]), create: [], fx: [] }, []);
  }

  /** Bomba: tanlangan joy atrofi. */
  bomb(i: number): Phase[] {
    if (!this.mask[i]) return [];
    const x = i % W;
    const y = (i / W) | 0;
    return this.resolve({ clear: new Set(this.bombArea(x, y)), create: [], fx: [{ t: 'bomb', x, y }] }, []);
  }

  /** Sehrli tayoqcha: tanlangan toshning rangidagi hamma toshlar. */
  wand(i: number): Phase[] {
    const g = this.cells[i];
    if (!g) return [];
    const c = g.s === Sp.Color ? Math.floor(this.rnd() * this.colors) : g.c;
    const cells = this.cells.map((q, k) => (q && q.c === c ? k : -1)).filter((k) => k >= 0);
    return this.resolve({ clear: new Set(cells), create: [], fx: [{ t: 'color', x: i % W, y: (i / W) | 0, c }] }, []);
  }

  /** Aralashtirish (yordamchi yoki yurish qolmaganda avtomatik). */
  shuffle(): Phase[] {
    this.shuffleInPlace();
    return [{ kind: 'shuffle', snap: this.snap() }];
  }

  private shuffleInPlace(): void {
    const slots: number[] = [];
    const gems: Gem[] = [];
    this.cells.forEach((g, i) => {
      if (g && !g.ch) {
        slots.push(i);
        gems.push(g);
      }
    });
    for (let attempt = 0; attempt < 60; attempt++) {
      for (let k = gems.length - 1; k > 0; k--) {
        const j = Math.floor(this.rnd() * (k + 1));
        [gems[k], gems[j]] = [gems[j], gems[k]];
      }
      slots.forEach((s, k) => (this.cells[s] = gems[k]));
      if (this.findGroups().length === 0 && this.hasMove()) return;
    }
    // Juda tiqilinch maydon: oddiy toshlarning rangini yangilaymiz
    for (let attempt = 0; attempt < 60; attempt++) {
      for (const s of slots) if (this.cells[s]!.s === Sp.None) this.cells[s]!.c = Math.floor(this.rnd() * this.colors);
      if (this.findGroups().length === 0 && this.hasMove()) return;
    }
  }

  // ------------------------------------------------------------------ zanjirli reaksiya

  private bombArea(x: number, y: number): number[] {
    const out: number[] = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const d = Math.abs(dx) + Math.abs(dy);
        if ((Math.abs(dx) <= 1 && Math.abs(dy) <= 1) || (d === 2 && (dx === 0 || dy === 0))) {
          if (this.playable(x + dx, y + dy)) out.push(idx(x + dx, y + dy));
        }
      }
    }
    return out;
  }

  private damageCrate(i: number): void {
    if (!this.crates[i]) return;
    this.crates[i]--;
    if (!this.crates[i]) {
      this.score += SCORE_CRATE;
      this.bump('crate');
    }
  }

  private bump(kind: 'crate' | 'chain' | 'gem', c = -1): void {
    for (const g of this.goals) {
      if (g.kind === kind && (kind !== 'gem' || (g as { c: number }).c === c) && g.got < g.need) {
        g.got++;
        return;
      }
    }
  }

  /** Mosliklarni topib, tozalab, toshlarni tushirib — maydon tinchlanguncha. */
  private resolve(initial: Clear | null, prefer: number[]): Phase[] {
    const phases: Phase[] = [];
    let combo = 0;
    let preferCells = prefer;
    for (let guard = 0; guard < 60; guard++) {
      const plan = initial ?? this.planFromMatches(preferCells);
      initial = null;
      if (!plan) break;
      combo++;
      const { gained, fx, created, at } = this.applyClear(plan, combo);
      phases.push({ kind: 'clear', snap: this.snap(), fx, gained, combo, created, at, got: this.goals.map((g) => g.got), score: this.score });
      const moved = this.gravity();
      phases.push({ kind: 'fall', snap: this.snap() });
      preferCells = moved;
      if (this.won) break;
    }
    if (!this.won && this.moves > 0 && !this.hasMove()) phases.push(...this.shuffle());
    return phases;
  }

  private planFromMatches(prefer: number[]): Clear | null {
    const groups = this.findGroups();
    if (!groups.length) return null;
    const clear = new Set<number>();
    const create: { i: number; s: Sp; c: number }[] = [];
    for (const g of groups) {
      let s: Sp = Sp.None;
      let at = -1;
      if (g.hMax >= 5 || g.vMax >= 5) s = Sp.Color;
      else if (g.hRuns.length && g.vRuns.length) s = Sp.Bomb;
      else if (g.hMax === 4) s = Sp.Row;
      else if (g.vMax === 4) s = Sp.Col;
      if (s !== Sp.None) {
        const free = g.cells.filter((i) => this.cells[i]!.s === Sp.None && !this.cells[i]!.ch);
        at = free.find((i) => prefer.includes(i)) ?? -1;
        if (at < 0 && s === Sp.Bomb) {
          // L/T: kesishgan katak
          const h = new Set(g.hRuns.flat());
          at = g.vRuns.flat().find((i) => h.has(i) && free.includes(i)) ?? -1;
        }
        if (at < 0 && free.length) {
          const run = g.hMax >= g.vMax ? g.hRuns.find((r) => r.length === g.hMax)! : g.vRuns.find((r) => r.length === g.vMax)!;
          const mid = run[Math.floor(run.length / 2)];
          at = free.includes(mid) ? mid : free[0];
        }
        if (at >= 0) create.push({ i: at, s, c: this.cells[at]!.c });
      }
      for (const i of g.cells) if (i !== at) clear.add(i);
      // matchga yondosh sandiqlar
      for (const i of g.cells) {
        const x = i % W;
        const y = (i / W) | 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          if (this.playable(x + dx, y + dy) && this.crates[idx(x + dx, y + dy)]) clear.add(idx(x + dx, y + dy));
        }
      }
    }
    return { clear, create, fx: [] };
  }

  /** Tozalash: maxsus toshlar portlaydi (zanjirli), sandiqlar zarba oladi, maqsadlar hisoblanadi. */
  private applyClear(plan: Clear, combo: number): { gained: number; fx: Fx[]; created: number[]; at: [number, number] } {
    const before = this.score;
    const fx = plan.fx.slice();
    const queue = [...plan.clear];
    const seen = new Set<number>();
    const crateHit = new Set<number>();
    let sx = 0;
    let sy = 0;
    let n = 0;
    while (queue.length) {
      const i = queue.shift()!;
      if (seen.has(i)) continue;
      seen.add(i);
      const x = i % W;
      const y = (i / W) | 0;
      sx += x;
      sy += y;
      n++;
      if (this.crates[i]) {
        if (!crateHit.has(i)) {
          crateHit.add(i);
          this.damageCrate(i);
        }
        continue;
      }
      const g = this.cells[i];
      if (!g) continue;
      if (plan.create.some((c) => c.i === i)) continue;
      // Maxsus tosh — o'z hududini qo'shadi
      if (g.s === Sp.Row) {
        fx.push({ t: 'row', y });
        for (let k = 0; k < W; k++) if (this.playable(k, y)) queue.push(idx(k, y));
      } else if (g.s === Sp.Col) {
        fx.push({ t: 'col', x });
        for (let k = 0; k < H; k++) if (this.playable(x, k)) queue.push(idx(x, k));
      } else if (g.s === Sp.Bomb) {
        fx.push({ t: 'bomb', x, y });
        queue.push(...this.bombArea(x, y));
      } else if (g.s === Sp.Color) {
        const c = this.mostCommonColor();
        fx.push({ t: 'color', x, y, c });
        this.cells.forEach((q, k) => q && q.c === c && queue.push(k));
      }
      if (g.ch) {
        this.score += SCORE_CHAIN;
        this.bump('chain');
      }
      if (g.c >= 0) this.bump('gem', g.c);
      this.score += SCORE_GEM * combo;
      this.cells[i] = null;
    }
    const created: number[] = [];
    for (const c of plan.create) {
      const g = this.cells[c.i];
      if (!g) continue;
      g.s = c.s;
      if (c.s === Sp.Color) g.c = -1;
      this.score += SCORE_SPECIAL[c.s];
      created.push(g.id);
    }
    return { gained: this.score - before, fx, created, at: n ? [sx / n, sy / n] : [W / 2, H / 2] };
  }

  private mostCommonColor(): number {
    const cnt = new Array(this.colors).fill(0);
    for (const g of this.cells) if (g && g.c >= 0 && g.s !== Sp.Color) cnt[g.c]++;
    return cnt.indexOf(Math.max(...cnt));
  }

  /** Tushish: avval tik, keyin kerak bo'lsa qiya (to'siq ostidagi bo'sh joylarga). Qaytaradi: harakatlangan kataklar. */
  private gravity(): number[] {
    const moved = new Set<number>();
    const isEmpty = (x: number, y: number) => this.playable(x, y) && !this.crates[idx(x, y)] && !this.cells[idx(x, y)];
    const isSpawn = (x: number, y: number) => {
      for (let k = y - 1; k >= 0; k--) if (this.mask[idx(x, k)]) return false;
      return true;
    };
    for (let guard = 0; guard < 400; guard++) {
      // 1) tik tushish va yuqoridan yangi toshlar
      let changed = true;
      while (changed) {
        changed = false;
        for (let y = H - 1; y >= 0; y--) {
          for (let x = 0; x < W; x++) {
            if (!isEmpty(x, y)) continue;
            if (isSpawn(x, y)) {
              this.cells[idx(x, y)] = this.newGem();
              moved.add(idx(x, y));
              changed = true;
            } else if (this.movable(x, y - 1)) {
              this.cells[idx(x, y)] = this.cells[idx(x, y - 1)];
              this.cells[idx(x, y - 1)] = null;
              moved.add(idx(x, y));
              changed = true;
            }
          }
        }
      }
      // 2) qiya: tepasi to'siq bo'lgan bo'sh katakka yon tomondan bitta tosh
      let slid = false;
      for (let y = H - 1; y >= 0 && !slid; y--) {
        for (let x = 0; x < W && !slid; x++) {
          if (!isEmpty(x, y)) continue;
          for (const dx of [-1, 1]) {
            const sx = x + dx;
            if (this.movable(sx, y - 1) && !isEmpty(sx, y)) {
              this.cells[idx(x, y)] = this.cells[idx(sx, y - 1)];
              this.cells[idx(sx, y - 1)] = null;
              moved.add(idx(x, y));
              slid = true;
              break;
            }
          }
        }
      }
      if (!slid) break;
    }
    return [...moved];
  }

  /** G'alabadan keyin: qolgan yurishlar ochkoga aylanadi. */
  finishBonus(): number {
    const b = this.won ? this.moves * SCORE_MOVE_LEFT : 0;
    this.score += b;
    return b;
  }
}

interface Clear {
  clear: Set<number>;
  create: { i: number; s: Sp; c: number }[];
  fx: Fx[];
}
