/*
 * Nard 3D taxtasi (Three.js), tik ekran uchun: uzun tomoni — vertikal.
 * O'ng ustun: mutlaq nuqtalar 0..11 (pastdan tepaga), chap ustun: 12..23 (tepadan pastga).
 * Oq (0) bosh — o'ng-past (0), uyi — chap-past (18..23). Qora (1) bosh — chap-tepa (12), uyi — o'ng-tepa (6..11).
 */
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Euler,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CHECKERS, N, type Pos } from './logic';

export const PW = 1.7; // nuqta kengligi
const GAP = 1.25; // o'rtadagi "bar" (nuqta kengliklarida)
export const TRI = 5.6; // uchburchak uzunligi
const SPINE = 0.5;
const HALF_W = TRI + SPINE / 2;
const COL_LEN = (12 + GAP) * PW;
const TRAY = 2.2;
const FRAME = 0.9;
const CR = 0.76; // dona radiusi
const CH = 0.32; // dona qalinligi
export const OFF_ID = 99;

function tex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const woodTex = () =>
  tex(512, 128, (c) => {
    c.fillStyle = '#5a2a14';
    c.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 60; i++) {
      c.strokeStyle = `rgba(${Math.random() < 0.5 ? '30,10,4' : '140,70,34'},${0.15 + Math.random() * 0.3})`;
      c.lineWidth = 1 + Math.random() * 2;
      c.beginPath();
      const y = Math.random() * 128;
      c.moveTo(0, y);
      for (let x = 0; x <= 512; x += 32) c.lineTo(x, y + Math.sin(x / 50 + i) * 4);
      c.stroke();
    }
  });

/** O'yin maydoni: charm rang, girih naqshli hoshiya. */
const fieldTex = () =>
  tex(256, 512, (c) => {
    const g = c.createRadialGradient(128, 256, 30, 128, 256, 330);
    g.addColorStop(0, '#f1dfb8');
    g.addColorStop(1, '#d8bd8a');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 3000; i++) {
      c.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(90,50,10,0.05)';
      c.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
    }
  });

const borderTex = () => {
  const t = tex(256, 32, (c) => {
    c.fillStyle = '#123a5c';
    c.fillRect(0, 0, 256, 32);
    c.fillStyle = '#d9a63a';
    for (let x = 16; x < 256; x += 32) {
      // sakkiz qirrali yulduzcha
      for (const rot of [0, Math.PI / 4]) {
        c.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = rot + (k * Math.PI) / 2;
          const px = x + Math.cos(a) * 10;
          const py = 16 + Math.sin(a) * 10;
          if (k) c.lineTo(px, py);
          else c.moveTo(px, py);
        }
        c.closePath();
        c.fill();
      }
      c.fillStyle = '#1fb0c2';
      c.beginPath();
      c.arc(x, 16, 3.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#d9a63a';
    }
    c.fillRect(0, 0, 256, 2);
    c.fillRect(0, 30, 256, 2);
  });
  return t;
};

const checkerTex = (light: boolean) =>
  tex(128, 128, (c) => {
    const base = light ? '#f6ecd6' : '#2a1410';
    const ring = light ? '#c9b48a' : '#c9a24a';
    c.fillStyle = base;
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = ring;
    for (const [r, w] of [
      [58, 4],
      [44, 2],
      [30, 2],
    ]) {
      c.lineWidth = w;
      c.beginPath();
      c.arc(64, 64, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = ring;
    c.beginPath();
    c.arc(64, 64, 8, 0, Math.PI * 2);
    c.fill();
  });

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.25, 0.25], [0.75, 0.75]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.25, 0.22], [0.75, 0.22], [0.25, 0.5], [0.75, 0.5], [0.25, 0.78], [0.75, 0.78]],
};

const dieFace = (v: number) =>
  tex(128, 128, (c) => {
    c.fillStyle = '#fbf8f0';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = v === 1 ? '#c8102e' : '#1a1a1a';
    for (const [x, y] of PIPS[v]) {
      c.beginPath();
      c.arc(x * 128, y * 128, v === 1 ? 16 : 11, 0, Math.PI * 2);
      c.fill();
    }
  });

/** Material tartibi: +x, −x, +y, −y, +z, −z → qiymatlar (qarama-qarshi tomonlar yig'indisi 7). */
const FACE_VAL = [3, 4, 1, 6, 2, 5];

/** Shu qiymat tepaga qarashi uchun aylanish. */
function upQuat(v: number, yaw: number): Quaternion {
  const q = new Quaternion();
  const e = new Vector3();
  if (v === 1) e.set(0, 0, 0);
  else if (v === 6) e.set(Math.PI, 0, 0);
  else if (v === 2) e.set(-Math.PI / 2, 0, 0);
  else if (v === 5) e.set(Math.PI / 2, 0, 0);
  else if (v === 3) e.set(0, 0, Math.PI / 2);
  else e.set(0, 0, -Math.PI / 2);
  q.setFromEuler(new Euler(e.x, e.y, e.z));
  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(q);
}

/** Mutlaq nuqta markazi (uchburchak asosi tomonidagi chet) va ichkariga yo'nalish. */
export function pointGeom(abs: number): { x0: number; z: number; dir: number } {
  const zb = COL_LEN / 2 - PW / 2;
  if (abs < 12) {
    const i = abs;
    const z = zb - (i + (i >= 6 ? GAP : 0)) * PW;
    return { x0: HALF_W, z, dir: -1 };
  }
  const j = abs - 12;
  const z = -zb + (j + (j >= 6 ? GAP : 0)) * PW;
  return { x0: -HALF_W, z, dir: 1 };
}

/** Uchburchakdagi k-chi dona o'rni (n — jami). */
export function slot(abs: number, k: number, n: number): Vector3 {
  const g = pointGeom(abs);
  const step = n <= 6 ? 2 * CR * 0.98 : (TRI - 2 * CR) / (n - 1);
  const x = g.x0 + g.dir * (CR + 0.08 + k * step);
  return new Vector3(x, CH / 2 + 0.02 + (n > 6 ? k * 0.002 : 0), g.z);
}

/** Chiqarilgan donalar: oq — pastki "lotok", qora — yuqori. */
function traySlot(p: 0 | 1, k: number): Vector3 {
  const z = p === 0 ? COL_LEN / 2 + TRAY / 2 : -COL_LEN / 2 - TRAY / 2;
  const x = (p === 0 ? -1 : 1) * (HALF_W - 0.3 - k * 0.36);
  return new Vector3(x, 0.35, z);
}

interface Piece {
  m: Mesh;
  p: 0 | 1;
  from?: Vector3;
  to?: Vector3;
  t0?: number;
}

export class BoardView {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  readonly camera = new PerspectiveCamera(36, 1, 1, 300);
  private pieces: Piece[] = [];
  private hitPlanes: Mesh[] = [];
  private markers: Mesh[] = [];
  private markerMat = new MeshBasicMaterial({ color: '#3ddc6a', transparent: true, opacity: 0.85, depthWrite: false });
  private selMat = new MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.9, depthWrite: false });
  private dice: Mesh[] = [];
  private diceAnim: { t0: number; vals: [number, number]; from: Vector3[]; to: Vector3[]; q: Quaternion[]; spin: Vector3[] } | null = null;
  private counts: Sprite[] = [];
  private ray = new Raycaster();
  private cw = 1;
  private ch = 1;
  private sel: Mesh;
  private moving = new Set<Piece>();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    const pm = new PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.background = new Color('#1a0f0a');
    this.scene.add(new AmbientLight('#ffffff', 0.35));
    const lamp = new DirectionalLight('#fff1d6', 1.7);
    lamp.position.set(-8, 30, 10);
    this.scene.add(lamp);
    this.buildBoard();

    const lightMat = new MeshStandardMaterial({ map: checkerTex(true), roughness: 0.35 });
    const darkMat = new MeshStandardMaterial({ map: checkerTex(false), roughness: 0.3, metalness: 0.1 });
    const sideL = new MeshStandardMaterial({ color: '#e8dcc0', roughness: 0.4 });
    const sideD = new MeshStandardMaterial({ color: '#1e0e0b', roughness: 0.35 });
    const geo = new CylinderGeometry(CR, CR, CH, 32);
    for (const p of [0, 1] as const) {
      for (let k = 0; k < CHECKERS; k++) {
        const m = new Mesh(geo, p === 0 ? [sideL, lightMat, sideL] : [sideD, darkMat, sideD]);
        this.scene.add(m);
        this.pieces.push({ m, p });
      }
    }
    this.sel = new Mesh(new RingGeometry(CR * 1.02, CR * 1.25, 32), this.selMat);
    this.sel.rotation.x = -Math.PI / 2;
    this.sel.visible = false;
    this.scene.add(this.sel);

    const faces = FACE_VAL.map((v) => new MeshStandardMaterial({ map: dieFace(v), roughness: 0.3 }));
    for (let i = 0; i < 2; i++) {
      const d = new Mesh(new BoxGeometry(1.15, 1.15, 1.15), faces);
      d.visible = false;
      this.scene.add(d);
      this.dice.push(d);
    }
  }

  private buildBoard(): void {
    const wood = new MeshStandardMaterial({ map: woodTex(), roughness: 0.45, color: '#b06a3a' });
    const fullL = COL_LEN + 2 * TRAY;
    const W = 2 * HALF_W;
    const base = new Mesh(new BoxGeometry(W + 2 * FRAME, 0.6, fullL + 2 * FRAME), wood);
    base.position.y = -0.32;
    this.scene.add(base);
    // hoshiya (girih naqsh)
    const bmat = new MeshStandardMaterial({ map: borderTex(), roughness: 0.5 });
    const bt = bmat.map!;
    bt.wrapS = RepeatWrapping;
    bt.repeat.set(6, 1);
    for (const sgn of [-1, 1]) {
      const side = new Mesh(new BoxGeometry(FRAME, 0.35, fullL + 2 * FRAME), wood);
      side.position.set(sgn * (W / 2 + FRAME / 2), 0.1, 0);
      const end = new Mesh(new BoxGeometry(W + 2 * FRAME, 0.35, FRAME), wood);
      end.position.set(0, 0.1, sgn * (fullL / 2 + FRAME / 2));
      this.scene.add(side, end);
      const strip = new Mesh(new PlaneGeometry(fullL + 2 * FRAME - 0.3, FRAME * 0.55), bmat);
      strip.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      strip.position.set(sgn * (W / 2 + FRAME / 2), 0.29, 0);
      this.scene.add(strip);
    }
    // maydon
    const field = new Mesh(new PlaneGeometry(W, COL_LEN), new MeshStandardMaterial({ map: fieldTex(), roughness: 0.85 }));
    field.rotation.x = -Math.PI / 2;
    this.scene.add(field);
    // lotoklar (chiqarilganlar)
    for (const sgn of [-1, 1]) {
      const tray = new Mesh(new PlaneGeometry(W, TRAY - 0.2), new MeshStandardMaterial({ color: '#3a1c0e', roughness: 0.9 }));
      tray.rotation.x = -Math.PI / 2;
      tray.position.set(0, 0.005, sgn * (COL_LEN / 2 + TRAY / 2));
      this.scene.add(tray);
    }
    // o'rta "bar" va umurtqa
    const bar = new Mesh(new BoxGeometry(W, 0.18, GAP * PW * 0.8), wood);
    bar.position.set(0, 0.09, 0); // ikki yarim orasidagi bo'shliq aynan z = 0 da
    this.scene.add(bar);
    const spine = new Mesh(new BoxGeometry(SPINE * 0.6, 0.12, COL_LEN), wood);
    spine.position.y = 0.06;
    this.scene.add(spine);
    // uchburchaklar
    const colA = new MeshStandardMaterial({ color: '#8f1f16', roughness: 0.7 });
    const colB = new MeshStandardMaterial({ color: '#1d4a3a', roughness: 0.7 });
    const gold = new MeshStandardMaterial({ color: '#d9a63a', roughness: 0.4, metalness: 0.5 });
    for (let a = 0; a < N; a++) {
      const g = pointGeom(a);
      const sh = new Shape();
      sh.moveTo(0, -PW / 2 + 0.06);
      sh.lineTo(TRI, 0);
      sh.lineTo(0, PW / 2 - 0.06);
      sh.closePath();
      const tri = new Mesh(new ShapeGeometry(sh), a % 2 ? colA : colB);
      tri.rotation.x = -Math.PI / 2;
      tri.rotation.z = g.dir > 0 ? 0 : Math.PI;
      tri.position.set(g.x0, 0.01, g.z);
      this.scene.add(tri);
      const tip = new Mesh(new CylinderGeometry(0.09, 0.09, 0.03, 10), gold);
      tip.position.set(g.x0 + g.dir * TRI, 0.02, g.z);
      this.scene.add(tip);
      // bosish uchun ko'rinmas zona
      const hit = new Mesh(new PlaneGeometry(TRI, PW), new MeshBasicMaterial({ visible: false }));
      hit.rotation.x = -Math.PI / 2;
      hit.position.set(g.x0 + (g.dir * TRI) / 2, 0.4, g.z);
      hit.userData.abs = a;
      this.scene.add(hit);
      this.hitPlanes.push(hit);
    }
    for (const sgn of [-1, 1]) {
      const hit = new Mesh(new PlaneGeometry(W, TRAY), new MeshBasicMaterial({ visible: false }));
      hit.rotation.x = -Math.PI / 2;
      hit.position.set(0, 0.4, sgn * (COL_LEN / 2 + TRAY / 2));
      hit.userData.abs = OFF_ID;
      this.scene.add(hit);
      this.hitPlanes.push(hit);
    }
  }

  resize(w: number, h: number, dpr: number, padTop: number, padBottom: number): void {
    this.cw = w;
    this.ch = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const fh = h + padTop + padBottom;
    this.camera.aspect = w / fh;
    const bw = 2 * HALF_W + 2 * FRAME + 0.6;
    const bl = COL_LEN + 2 * TRAY + 2 * FRAME + 0.6;
    const t = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const needH = (bl * fh) / Math.max(50, h - padTop - padBottom - 6);
    const d = Math.max(bw / (2 * t * this.camera.aspect), needH / (2 * t));
    const tilt = 0.14;
    this.camera.position.set(0, d * Math.cos(tilt), d * Math.sin(tilt));
    this.camera.lookAt(0, 0, 0);
    // yuqori va pastki panellar uchun joy: ko'rinish oynasini siljitamiz
    // oynani pastga siljitsak — taxta yuqoriga ko'tariladi (pastdagi tugmalar uni yopmaydi)
    this.camera.setViewOffset(w, fh, 0, padBottom, w, h);
    this.camera.updateProjectionMatrix();
  }

  pick(clientX: number, clientY: number, rect: DOMRect): number | null {
    const v = new Vector2(((clientX - rect.left) / this.cw) * 2 - 1, -((clientY - rect.top) / this.ch) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hit = this.ray.intersectObjects(this.hitPlanes, false)[0];
    return hit ? (hit.object.userData.abs as number) : null;
  }

  /** Donalarni pozitsiyaga joylash. animate — siljiganlarni yoy bo'ylab olib boradi. */
  layout(s: Pos, animate: boolean, now: number): void {
    const targets: { p: 0 | 1; v: Vector3 }[] = [];
    for (let a = 0; a < N; a++) {
      const v = s.pts[a];
      const n = Math.abs(v);
      const p: 0 | 1 = v > 0 ? 0 : 1;
      for (let k = 0; k < n; k++) targets.push({ p, v: slot(a, k, n) });
    }
    for (const p of [0, 1] as const) for (let k = 0; k < s.off[p]; k++) targets.push({ p, v: traySlot(p, k) });
    // har o'yinchi donalarini eng yaqin maqsadga (ochko'z tarzda) biriktiramiz — kam harakat
    for (const p of [0, 1] as const) {
      const mineP = this.pieces.filter((q) => q.p === p);
      const tg = targets.filter((t) => t.p === p).map((t) => t.v);
      const used = new Set<number>();
      // avval o'z joyida turganlar
      const assign = new Map<Piece, Vector3>();
      for (const q of mineP) {
        const cur = q.to ?? q.m.position;
        let bi = -1;
        let bd = 0.05;
        tg.forEach((t, i) => {
          if (used.has(i)) return;
          const d = t.distanceTo(cur);
          if (d < bd) {
            bd = d;
            bi = i;
          }
        });
        if (bi >= 0) {
          used.add(bi);
          assign.set(q, tg[bi]);
        }
      }
      const restT = tg.map((t, i) => ({ t, i })).filter((x) => !used.has(x.i));
      for (const q of mineP) {
        if (assign.has(q)) continue;
        const cur = q.to ?? q.m.position;
        let best = 0;
        let bd = Infinity;
        restT.forEach((x, k) => {
          const d = x.t.distanceTo(cur);
          if (d < bd) {
            bd = d;
            best = k;
          }
        });
        const x = restT.splice(best, 1)[0];
        if (x) assign.set(q, x.t);
      }
      for (const [q, v] of assign) {
        if (animate && q.m.position.distanceTo(v) > 0.05) {
          q.from = q.m.position.clone();
          q.to = v.clone();
          q.t0 = now;
          this.moving.add(q);
        } else {
          q.m.position.copy(v);
          q.to = undefined;
        }
      }
    }
    // 6 dan ko'p bo'lsa — son yorlig'i
    for (const s2 of this.counts) this.scene.remove(s2);
    this.counts = [];
    for (let a = 0; a < N; a++) {
      const n = Math.abs(s.pts[a]);
      if (n <= 6) continue;
      const v = slot(a, n - 1, n);
      const spr = new Sprite(
        new SpriteMaterial({
          map: tex(64, 64, (c) => {
            c.fillStyle = '#ffd23f';
            c.beginPath();
            c.arc(32, 32, 28, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = '#2a1410';
            c.font = 'bold 34px system-ui, sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(String(n), 32, 34);
          }),
          depthTest: false,
        }),
      );
      spr.position.set(v.x, 1.2, v.z);
      spr.scale.set(0.9, 0.9, 1);
      spr.renderOrder = 5;
      this.scene.add(spr);
      this.counts.push(spr);
    }
  }

  /** Tanlangan nuqta (dona halqasi) va mumkin bo'lgan manzillar. */
  setHints(s: Pos, selAbs: number | null, dests: number[], player: 0 | 1, sources: number[]): void {
    for (const m of this.markers) this.scene.remove(m);
    this.markers = [];
    if (selAbs !== null) {
      const n = Math.abs(s.pts[selAbs]);
      const v = slot(selAbs, n - 1, n);
      this.sel.position.set(v.x, 0.06 + CH, v.z);
      this.sel.visible = true;
    } else this.sel.visible = false;
    const ringGeo = new RingGeometry(CR * 0.55, CR * 0.85, 28);
    for (const a of sources) {
      if (a === selAbs) continue;
      const n = Math.abs(s.pts[a]);
      const v = slot(a, n - 1, n);
      const m = new Mesh(ringGeo, new MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.55, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(v.x, CH + 0.08, v.z);
      this.scene.add(m);
      this.markers.push(m);
    }
    for (const a of dests) {
      let v: Vector3;
      if (a === OFF_ID) v = traySlot(player, 0).setY(0.1);
      else {
        const n = Math.abs(s.pts[a]);
        v = slot(a, n, n + 1);
      }
      const m = new Mesh(new CylinderGeometry(CR * 0.9, CR * 0.9, 0.06, 28), this.markerMat);
      m.position.set(v.x, 0.05, v.z);
      this.scene.add(m);
      this.markers.push(m);
    }
  }

  rollDice(vals: [number, number], now: number): void {
    const from = [new Vector3(-6, 6, 12), new Vector3(6, 6, 12)];
    const to = [new Vector3(-1.1, 0.58, 0), new Vector3(1.1, 0.58, 0.15)];
    const q = vals.map((v) => upQuat(v, (Math.random() - 0.5) * 0.8));
    const spin = [0, 1].map(() => new Vector3(Math.random() * 14 + 8, Math.random() * 10, Math.random() * 14 + 8));
    this.diceAnim = { t0: now, vals, from, to, q, spin };
    for (const d of this.dice) d.visible = true;
  }

  setDiceDim(used: boolean[]): void {
    this.dice.forEach((d, i) => {
      const mats = d.material as MeshStandardMaterial[];
      for (const m of mats) m.color.set(used[i] ? '#8a8378' : '#ffffff');
    });
  }

  hideDice(): void {
    for (const d of this.dice) d.visible = false;
    this.diceAnim = null;
  }

  get busy(): boolean {
    return this.moving.size > 0 || (this.diceAnim !== null && performance.now() - this.diceAnim.t0 < 750);
  }

  update(now: number): void {
    for (const q of [...this.moving]) {
      const k = Math.min(1, (now - (q.t0 ?? now)) / 380);
      const e = k * k * (3 - 2 * k);
      q.m.position.lerpVectors(q.from!, q.to!, e);
      q.m.position.y += Math.sin(Math.PI * k) * 1.4;
      if (k >= 1) {
        q.m.position.copy(q.to!);
        q.to = undefined;
        this.moving.delete(q);
      }
    }
    const da = this.diceAnim;
    if (da) {
      const k = Math.min(1, (now - da.t0) / 750);
      const e = 1 - Math.pow(1 - k, 3);
      this.dice.forEach((d, i) => {
        d.position.lerpVectors(da.from[i], da.to[i], e);
        d.position.y = da.to[i].y + Math.abs(Math.sin(k * Math.PI * 2.2)) * (1 - k) * 3;
        if (k < 1) {
          const r = 1 - e;
          d.rotation.set(da.spin[i].x * r, da.spin[i].y * r, da.spin[i].z * r);
          d.quaternion.slerp(da.q[i], e * e);
        } else d.quaternion.copy(da.q[i]);
      });
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as (Material & { map?: { dispose(): void } })[];
      for (const mat of mats) {
        mat.map?.dispose();
        mat.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}

