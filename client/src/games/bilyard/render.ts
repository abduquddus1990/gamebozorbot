/* Bilyard 3D sahnasi (Three.js). Stol koordinatalari (x, y) -> dunyo (X = x − W/2, Z = L/2 − y), shar markazi Y = R. */
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  ACESFilmicToneMapping,
  Plane,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { KITCHEN_Y, L, POCKETS, R, W, type Ball } from './logic';

const RAIL = 1.3; // bort (yumshoq qism) qalinligi
const FRAME = 2.6; // yog'och ramka

export const CUE_COLOR = '#d8342c';

function ballTexture(id: number): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  if (id === 0) {
    c.fillStyle = CUE_COLOR;
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#ffffff';
    for (const [x, y] of [
      [64, 64],
      [192, 64],
      [128, 20],
      [0, 108],
    ]) {
      c.beginPath();
      c.arc(x, y, 7, 0, Math.PI * 2);
      c.fill();
    }
  } else {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#f3ead3');
    g.addColorStop(1, '#e8dcbc');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 128);
    for (const x of [64, 192]) {
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.ellipse(x, 64, 22, 30, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#b8a77d';
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = '#2a1e10';
      c.font = 'bold 34px system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(id), x, 66);
      if (id === 6 || id === 9) c.fillRect(x - 9, 84, 18, 3);
    }
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function clothTexture(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 512;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(128, 256, 40, 128, 256, 320);
  g.addColorStop(0, '#1d8a4a');
  g.addColorStop(1, '#0f5a31');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 512);
  // movut tolasi
  for (let i = 0; i < 5000; i++) {
    c.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    c.fillRect(Math.random() * 256, Math.random() * 512, 1, 2);
  }
  // "uy" chizig'i va nuqtalar
  const ky = 512 - (KITCHEN_Y / L) * 512;
  c.strokeStyle = 'rgba(255,255,255,0.35)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(0, ky);
  c.lineTo(256, ky);
  c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.6)';
  for (const y of [0.28, 0.5, 0.72]) {
    c.beginPath();
    c.arc(128, 512 - y * 512, 2.5, 0, Math.PI * 2);
    c.fill();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function woodTexture(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#6b3a1c';
  c.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 40; i++) {
    c.strokeStyle = `rgba(${Math.random() < 0.5 ? '40,18,6' : '150,90,45'},${0.15 + Math.random() * 0.25})`;
    c.lineWidth = 1 + Math.random() * 2;
    c.beginPath();
    const y = Math.random() * 64;
    c.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) c.lineTo(x, y + Math.sin(x / 40 + i) * 3);
    c.stroke();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function blobTexture(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new CanvasTexture(cv);
}

const toX = (x: number) => x - W / 2;
const toZ = (y: number) => L / 2 - y;

export class TableView {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 1, 400);
  private balls = new Map<number, Mesh>();
  private shadows = new Map<number, Mesh>();
  private last = new Map<number, [number, number]>();
  private cue = new Group();
  private aimLine: Line;
  private objLine: Line;
  private cueLine: Line;
  private ghost: Mesh;
  private kitchen: Mesh;
  private ray = new Raycaster();
  private plane = new Plane(new Vector3(0, 1, 0), -R);
  private cw = 1;
  private ch = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const pm = new PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.background = new Color('#120c08');

    this.scene.add(new AmbientLight('#ffffff', 0.35));
    const lamp = new DirectionalLight('#fff3dc', 1.6);
    lamp.position.set(-6, 40, 12);
    this.scene.add(lamp);
    const warm = new PointLight('#ffcf8a', 120, 90, 1.6);
    warm.position.set(0, 22, 0);
    this.scene.add(warm);

    this.buildTable();

    const blob = blobTexture();
    const sphere = new SphereGeometry(R, 32, 20);
    for (let id = 0; id <= 15; id++) {
      const m = new Mesh(sphere, new MeshStandardMaterial({ map: ballTexture(id), roughness: 0.18, metalness: 0, envMapIntensity: 0.9 }));
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.balls.set(id, m);
      this.scene.add(m);
      const sh = new Mesh(new PlaneGeometry(2.6 * R, 2.6 * R), new MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      this.shadows.set(id, sh);
      this.scene.add(sh);
    }

    // kiy
    const shaft = new Mesh(new CylinderGeometry(0.16, 0.42, 30, 16, 1), new MeshStandardMaterial({ color: '#e2c38e', roughness: 0.45 }));
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = -15;
    const butt = new Mesh(new CylinderGeometry(0.42, 0.5, 10, 16, 1), new MeshStandardMaterial({ map: woodTexture(), roughness: 0.4, color: '#5a2a12' }));
    butt.rotation.z = Math.PI / 2;
    butt.position.x = -30 - 5;
    const tip = new Mesh(new CylinderGeometry(0.15, 0.16, 0.4, 12), new MeshStandardMaterial({ color: '#2b6cc4', roughness: 0.7 }));
    tip.rotation.z = Math.PI / 2;
    tip.position.x = 0.2;
    const ferrule = new Mesh(new CylinderGeometry(0.16, 0.16, 0.6, 12), new MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.3 }));
    ferrule.rotation.z = Math.PI / 2;
    ferrule.position.x = -0.3;
    const inner = new Group();
    inner.add(shaft, butt, tip, ferrule);
    inner.rotation.z = -0.06; // ozgina qiya (orqa tomoni balandroq)
    this.cue.add(inner);
    this.scene.add(this.cue);

    // nishon
    this.aimLine = new Line(new BufferGeometry(), new LineDashedMaterial({ color: '#ffffff', dashSize: 0.8, gapSize: 0.5, transparent: true, opacity: 0.85 }));
    this.objLine = new Line(new BufferGeometry(), new LineBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.9 }));
    this.cueLine = new Line(new BufferGeometry(), new LineBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.6 }));
    this.ghost = new Mesh(new RingGeometry(R * 0.86, R, 32), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
    this.ghost.rotation.x = -Math.PI / 2;
    this.scene.add(this.aimLine, this.objLine, this.cueLine, this.ghost);

    // "uy" zonasi (biton qo'lda bo'lganda)
    this.kitchen = new Mesh(new PlaneGeometry(W, KITCHEN_Y), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, depthWrite: false }));
    this.kitchen.rotation.x = -Math.PI / 2;
    this.kitchen.position.set(0, 0.03, toZ(KITCHEN_Y / 2));
    this.scene.add(this.kitchen);
  }

  private buildTable(): void {
    const cloth = new Mesh(new PlaneGeometry(W + 2 * RAIL, L + 2 * RAIL), new MeshStandardMaterial({ map: clothTexture(), roughness: 0.95 }));
    cloth.rotation.x = -Math.PI / 2;
    this.scene.add(cloth);
    const railMat = new MeshStandardMaterial({ color: '#13693a', roughness: 0.9 });
    const wood = new MeshStandardMaterial({ map: woodTexture(), roughness: 0.35, metalness: 0.05, color: '#a0582a' });
    const H = 1.4 * R;
    const addBox = (x0: number, y0: number, x1: number, y1: number, h: number, mat: MeshStandardMaterial, lift = 0) => {
      const m = new Mesh(new BoxGeometry(Math.abs(x1 - x0), h, Math.abs(y1 - y0)), mat);
      m.position.set(toX((x0 + x1) / 2), h / 2 + lift, toZ((y0 + y1) / 2));
      this.scene.add(m);
    };
    // bortlar (luza tirqishlari bilan)
    const cg = 2.5;
    const mg = 1.85;
    addBox(-RAIL, cg, 0, L / 2 - mg, H, railMat);
    addBox(-RAIL, L / 2 + mg, 0, L - cg, H, railMat);
    addBox(W, cg, W + RAIL, L / 2 - mg, H, railMat);
    addBox(W, L / 2 + mg, W + RAIL, L - cg, H, railMat);
    addBox(cg, -RAIL, W - cg, 0, H, railMat);
    addBox(cg, L, W - cg, L + RAIL, H, railMat);
    // yog'och ramka
    const o = RAIL + FRAME;
    addBox(-o, -o, -RAIL, L + o, H + 0.3, wood);
    addBox(W + RAIL, -o, W + o, L + o, H + 0.3, wood);
    addBox(-RAIL, -o, W + RAIL, -RAIL, H + 0.3, wood);
    addBox(-RAIL, L + RAIL, W + RAIL, L + o, H + 0.3, wood);
    // oyoqlar soyasi / tag
    const base = new Mesh(new BoxGeometry(W + 2 * o + 1, 6, L + 2 * o + 1), new MeshStandardMaterial({ color: '#3a1d0c', roughness: 0.6 }));
    base.position.set(0, -3.2, 0);
    this.scene.add(base);
    // olmos belgilar
    const dot = new MeshStandardMaterial({ color: '#f6e7b8', roughness: 0.3, metalness: 0.4 });
    for (let k = 1; k < 8; k++) {
      if (k === 4) continue;
      for (const x of [-RAIL - FRAME / 2, W + RAIL + FRAME / 2]) {
        const d = new Mesh(new CircleGeometry(0.28, 4), dot);
        d.rotation.x = -Math.PI / 2;
        d.position.set(toX(x), H + 0.31, toZ((L * k) / 8));
        this.scene.add(d);
      }
    }
    // luzalar
    const hole = new MeshBasicMaterial({ color: '#050403' });
    const rim = new MeshStandardMaterial({ color: '#c9a24a', roughness: 0.3, metalness: 0.8 });
    for (const p of POCKETS) {
      const h = new Mesh(new CircleGeometry(p.r + 0.25, 28), hole);
      h.rotation.x = -Math.PI / 2;
      h.position.set(toX(p.x), 0.02, toZ(p.y));
      this.scene.add(h);
      const t = new Mesh(new TorusGeometry(p.r + 0.55, 0.32, 8, 28), rim);
      t.rotation.x = -Math.PI / 2;
      t.position.set(toX(p.x), H + 0.05, toZ(p.y));
      this.scene.add(t);
    }
  }

  resize(w: number, h: number, dpr: number, padR: number, padB: number): void {
    this.cw = w;
    this.ch = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    // stol (ramka bilan) tik ekranga sig'sin; o'ng va pastki boshqaruv paneli uchun joy
    const fw = w + padR;
    const fh = h + padB;
    this.camera.aspect = fw / fh;
    const tw = W + 2 * (RAIL + FRAME) + 1;
    const tl = L + 2 * (RAIL + FRAME) + 1;
    const t = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const needW = (tw * fw) / Math.max(50, w - padR - 8);
    const needH = (tl * fh) / Math.max(50, h - padB - 8);
    const d = Math.max(needW / (2 * t * this.camera.aspect), needH / (2 * t));
    const tilt = 0.16;
    this.camera.position.set(0, d * Math.cos(tilt), d * Math.sin(tilt));
    this.camera.lookAt(0, 0, 0);
    this.camera.setViewOffset(fw, fh, padR, padB, w, h);
    this.camera.updateProjectionMatrix();
  }

  /** Ekran nuqtasidan stol koordinatasi. */
  pick(clientX: number, clientY: number, rect: DOMRect): { x: number; y: number } | null {
    const v = new Vector2(((clientX - rect.left) / this.cw) * 2 - 1, -((clientY - rect.top) / this.ch) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hit = new Vector3();
    if (!this.ray.ray.intersectPlane(this.plane, hit)) return null;
    return { x: hit.x + W / 2, y: L / 2 - hit.z };
  }

  /** Sharlar o'rni; yurgan masofaga qarab aylantiradi. */
  setBalls(balls: Ball[], sinking: Map<number, number>, now: number): void {
    const q = new Quaternion();
    const axis = new Vector3();
    for (const b of balls) {
      const m = this.balls.get(b.id)!;
      const sh = this.shadows.get(b.id)!;
      const sinkT = sinking.get(b.id);
      if (!b.on && sinkT === undefined) {
        m.visible = sh.visible = false;
        this.last.delete(b.id);
        continue;
      }
      m.visible = sh.visible = true;
      const prev = this.last.get(b.id);
      if (prev) {
        const dx = b.x - prev[0];
        const dy = b.y - prev[1];
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-5 && dist < 5) {
          // dunyoda harakat (dx, −dy) -> o'q = yuqori × yo'nalish
          axis.set(-dy, 0, -dx).normalize();
          q.setFromAxisAngle(axis, dist / R);
          m.quaternion.premultiply(q);
        }
      }
      this.last.set(b.id, [b.x, b.y]);
      let y = R;
      let s = 1;
      if (sinkT !== undefined) {
        const k = Math.min(1, (now - sinkT) / 350);
        y = R - k * 1.6;
        s = 1 - k * 0.5;
        if (k >= 1) m.visible = sh.visible = false;
      }
      m.position.set(toX(b.x), y, toZ(b.y));
      m.scale.setScalar(s);
      sh.position.set(toX(b.x) + 0.35, 0.015, toZ(b.y) - 0.25);
    }
  }

  /** Nishon: kiy, chiziq, "arvoh" shar, urilgandan keyingi yo'nalishlar. */
  setAim(
    show: boolean,
    cue: Ball,
    dx: number,
    dy: number,
    pull: number,
    trace: { x: number; y: number; hit: Ball | null } | null,
    hand: boolean,
  ): void {
    this.kitchen.visible = hand && show;
    this.cue.visible = show;
    this.aimLine.visible = this.ghost.visible = this.objLine.visible = this.cueLine.visible = show && !!trace;
    if (!show) return;
    const ang = Math.atan2(-dy, dx); // dunyoda (X, Z=−y)
    this.cue.position.set(toX(cue.x) - dx * (R + 0.15 + pull * 7), R + 0.15, toZ(cue.y) + dy * (R + 0.15 + pull * 7));
    this.cue.rotation.set(0, -ang, 0);
    if (!trace) return;
    const p0 = new Vector3(toX(cue.x), R * 0.6, toZ(cue.y));
    const p1 = new Vector3(toX(trace.x), R * 0.6, toZ(trace.y));
    this.aimLine.geometry.setFromPoints([p0, p1]);
    this.aimLine.computeLineDistances();
    this.ghost.position.set(toX(trace.x), 0.04, toZ(trace.y));
    if (trace.hit) {
      const h = trace.hit;
      let nx = h.x - trace.x;
      let ny = h.y - trace.y;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      const len = 7;
      this.objLine.geometry.setFromPoints([new Vector3(toX(h.x), R * 0.6, toZ(h.y)), new Vector3(toX(h.x + nx * len), R * 0.6, toZ(h.y + ny * len))]);
      // biton tangensial yo'nalishda ketadi
      const dot = dx * nx + dy * ny;
      let tx = dx - dot * nx;
      let ty = dy - dot * ny;
      const tl = Math.hypot(tx, ty);
      if (tl > 0.05) {
        tx /= tl;
        ty /= tl;
        this.cueLine.geometry.setFromPoints([p1, new Vector3(toX(trace.x + tx * 4 * tl), R * 0.6, toZ(trace.y + ty * 4 * tl))]);
        this.cueLine.visible = true;
      } else this.cueLine.visible = false;
    } else {
      this.objLine.visible = false;
      this.cueLine.visible = false;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as MeshStandardMaterial | undefined;
      if (mat) {
        mat.map?.dispose();
        mat.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
