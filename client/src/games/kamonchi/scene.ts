/* Kamonchi 3D sahnasi (Three.js): dala, Samarqand silueti, nishon, bayroq, kamon va o'qlar. */
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import { CENTER_Y, EYE, FACE_R, type Bonus, type Level } from './logic';

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const faceTex = () =>
  canvasTex(512, 512, (c) => {
    const cols = ['#f4f4f4', '#f4f4f4', '#1c1c1c', '#1c1c1c', '#2d8fe0', '#2d8fe0', '#e23b2e', '#e23b2e', '#f7c531', '#f7c531'];
    for (let i = 0; i < 10; i++) {
      const r = 256 * (1 - i / 10);
      c.fillStyle = cols[i];
      c.beginPath();
      c.arc(256, 256, r, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = i === 2 || i === 3 ? '#ffffff88' : '#00000055';
      c.lineWidth = 2;
      c.stroke();
    }
    c.strokeStyle = '#00000066';
    c.beginPath();
    c.moveTo(250, 256);
    c.lineTo(262, 256);
    c.moveTo(256, 250);
    c.lineTo(256, 262);
    c.stroke();
  });

const skyTex = () =>
  canvasTex(16, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#2f7fe0');
    g.addColorStop(0.42, '#7fc4ff');
    g.addColorStop(0.5, '#ffe7c2');
    g.addColorStop(1, '#ffe7c2');
    c.fillStyle = g;
    c.fillRect(0, 0, 16, 256);
  });

const grassTex = () => {
  const t = canvasTex(256, 256, (c) => {
    c.fillStyle = '#5cb848';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#52ad40';
    c.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 2500; i++) {
      c.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,40,0,0.06)';
      c.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(30, 60);
  return t;
};

const qovunTex = () =>
  canvasTex(256, 128, (c) => {
    c.fillStyle = '#e2c25a';
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = '#8a9a2a';
    c.lineWidth = 3;
    for (let x = 0; x < 256; x += 16) {
      c.beginPath();
      c.moveTo(x, 0);
      for (let y = 0; y <= 128; y += 8) c.lineTo(x + Math.sin(y / 9 + x) * 3, y);
      c.stroke();
    }
  });

function textSprite(text: string, color = '#ffffff', bg = 'rgba(0,0,0,0.45)'): Sprite {
  const t = canvasTex(128, 64, (c) => {
    c.fillStyle = bg;
    c.beginPath();
    if (c.roundRect) c.roundRect(4, 8, 120, 48, 10);
    else c.rect(4, 8, 120, 48);
    c.fill();
    c.fillStyle = color;
    c.font = 'bold 30px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 64, 33);
  });
  const s = new Sprite(new SpriteMaterial({ map: t, depthWrite: false }));
  s.scale.set(1.6, 0.8, 1);
  return s;
}

/** O'q modeli (uchi −z tomonga qaragan). */
export function arrowMesh(fletch = '#e23b2e'): Group {
  const g = new Group();
  const shaft = new Mesh(new CylinderGeometry(0.012, 0.012, 0.8, 6), new MeshLambertMaterial({ color: '#c9a26a' }));
  shaft.rotation.x = Math.PI / 2;
  const head = new Mesh(new ConeGeometry(0.03, 0.1, 6), new MeshStandardMaterial({ color: '#9aa3b5', metalness: 0.8, roughness: 0.3 }));
  head.rotation.x = -Math.PI / 2;
  head.position.z = -0.45;
  g.add(shaft, head);
  for (let k = 0; k < 3; k++) {
    const f = new Mesh(new PlaneGeometry(0.1, 0.05), new MeshLambertMaterial({ color: k ? '#ffffff' : fletch, side: DoubleSide }));
    f.rotation.set(0, Math.PI / 2, (k * Math.PI * 2) / 3);
    f.position.z = 0.34;
    const holder = new Group();
    holder.rotation.z = (k * Math.PI * 2) / 3;
    f.position.y = 0.03;
    holder.add(f);
    holder.position.z = 0;
    g.add(holder);
  }
  return g;
}

export class RangeScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, 0.05, 1500);
  private hud = new Scene();
  private hudCam = new PerspectiveCamera(50, 1, 0.01, 10);
  readonly target = new Group();
  private targetStand = new Group();
  private bonuses: Group[] = [];
  private flag: Mesh;
  private flagGeo: BufferGeometry;
  private flagBase: Float32Array;
  private bow = new Group();
  private bowString: Line;
  private nocked: Group;
  private guide: Mesh;
  private stuck: Group[] = [];
  readonly flying: Group;
  private distSigns: Sprite[] = [];
  private bits: { m: Mesh; v: Vector3; t0: number }[] = [];
  private lv: Level | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.autoClear = false;
    this.scene.background = new Color('#9fd4ff');
    this.scene.fog = new Fog('#d9ecff', 260, 1500);

    this.scene.add(new HemisphereLight('#cfe8ff', '#5a7a30', 1.1));
    const sun = new DirectionalLight('#fff1d6', 2.2);
    sun.position.set(-40, 80, 30);
    this.scene.add(sun);

    // osmon gumbazi
    const sky = new Mesh(new SphereGeometry(900, 24, 16), new MeshBasicMaterial({ map: skyTex(), side: BackSide, fog: false }));
    this.scene.add(sky);
    const sunSpr = new Sprite(
      new SpriteMaterial({
        map: canvasTex(128, 128, (c) => {
          const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
          g.addColorStop(0, 'rgba(255,255,240,1)');
          g.addColorStop(0.2, 'rgba(255,240,190,0.8)');
          g.addColorStop(1, 'rgba(255,230,180,0)');
          c.fillStyle = g;
          c.fillRect(0, 0, 128, 128);
        }),
        fog: false,
        depthWrite: false,
      }),
    );
    sunSpr.position.set(-260, 230, -700);
    sunSpr.scale.set(220, 220, 1);
    this.scene.add(sunSpr);

    // maysa
    const ground = new Mesh(new PlaneGeometry(1400, 2400), new MeshLambertMaterial({ map: grassTex() }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -500;
    this.scene.add(ground);

    // o'q uchadigan yo'lak (ochroq)
    const lane = new Mesh(new PlaneGeometry(6, 200), new MeshLambertMaterial({ color: '#7acb5a', transparent: true, opacity: 0.5 }));
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.01, -100);
    this.scene.add(lane);

    this.buildCity();
    this.buildTrees();

    // nishon
    const face = new Mesh(new CircleGeometry(FACE_R, 48), new MeshLambertMaterial({ map: faceTex() }));
    face.position.z = 0.16;
    const boss = new Mesh(new CylinderGeometry(FACE_R + 0.1, FACE_R + 0.1, 0.3, 32), new MeshLambertMaterial({ color: '#d9b76a' }));
    boss.rotation.x = Math.PI / 2;
    this.target.add(boss, face);
    const wood = new MeshLambertMaterial({ color: '#7a4a24' });
    for (const x of [-0.5, 0.5]) {
      const leg = new Mesh(new BoxGeometry(0.08, CENTER_Y + 0.9, 0.08), wood);
      leg.position.set(x, -(CENTER_Y + 0.9) / 2 + 0.6, -0.1);
      leg.rotation.x = 0.12;
      this.targetStand.add(leg);
    }
    this.target.add(this.targetStand);
    this.scene.add(this.target);

    // bayroq (shamol ko'rsatkichi)
    const pole = new Mesh(new CylinderGeometry(0.04, 0.05, 6, 8), new MeshLambertMaterial({ color: '#dddddd' }));
    pole.position.set(-4.5, 3, -14);
    this.scene.add(pole);
    this.flagGeo = new PlaneGeometry(1.8, 1.0, 12, 4);
    this.flagBase = Float32Array.from(this.flagGeo.attributes.position.array as Float32Array);
    this.flag = new Mesh(
      this.flagGeo,
      new MeshLambertMaterial({
        side: DoubleSide,
        map: canvasTex(128, 64, (c) => {
          // uch rangli bayroqcha (havorang-oq-yashil) — umumiy bezak
          c.fillStyle = '#1eb2e8';
          c.fillRect(0, 0, 128, 21);
          c.fillStyle = '#ffffff';
          c.fillRect(0, 21, 128, 22);
          c.fillStyle = '#1eb53a';
          c.fillRect(0, 43, 128, 21);
          c.fillStyle = '#ce1126';
          c.fillRect(0, 20, 128, 2);
          c.fillRect(0, 42, 128, 2);
        }),
      }),
    );
    this.flag.position.set(-4.5, 5.4, -14);
    this.scene.add(this.flag);

    // o'rgatuvchi: tushish nuqtasi
    this.guide = new Mesh(new RingGeometry(0.05, 0.08, 24), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false }));
    this.guide.renderOrder = 10;
    this.guide.visible = false;
    this.scene.add(this.guide);

    this.flying = arrowMesh();
    this.flying.visible = false;
    this.scene.add(this.flying);

    // kamon (alohida HUD sahnasida — kamera FOV o'zgarsa ham bir xil ko'rinadi)
    this.hud.add(new AmbientLight('#ffffff', 1.2));
    const hl = new DirectionalLight('#fff1d6', 1.5);
    hl.position.set(-1, 2, 1);
    this.hud.add(hl);
    // birinchi shaxs: yoy tik turadi (oldinga bo'rtgan), o'q ko'z yo'nalishida
    const limbMat = new MeshStandardMaterial({ color: '#7a3a16', roughness: 0.45 });
    const R0 = 0.7;
    const ARC = Math.PI * 0.62;
    const limb = new Mesh(new TorusGeometry(R0, 0.028, 8, 40, ARC), limbMat);
    limb.rotation.z = -ARC / 2;
    const limbHolder = new Group();
    limbHolder.add(limb);
    limbHolder.rotation.y = Math.PI / 2; // +X -> −Z
    const grip = new Mesh(new BoxGeometry(0.06, 0.16, 0.06), new MeshStandardMaterial({ color: '#c9a24a', metalness: 0.6, roughness: 0.35 }));
    grip.position.z = -R0;
    for (const sgn of [1, -1]) {
      const tipCap = new Mesh(new SphereGeometry(0.035, 8, 6), new MeshStandardMaterial({ color: '#f2d27a', metalness: 0.5, roughness: 0.3 }));
      tipCap.position.set(0, sgn * Math.sin(ARC / 2) * R0, -Math.cos(ARC / 2) * R0);
      this.bow.add(tipCap);
    }
    this.bow.add(limbHolder, grip);
    const tipY = Math.sin(ARC / 2) * R0;
    const tipZ = -Math.cos(ARC / 2) * R0;
    this.bowString = new Line(new BufferGeometry().setFromPoints([new Vector3(0, tipY, tipZ), new Vector3(0, 0, tipZ), new Vector3(0, -tipY, tipZ)]), new LineBasicMaterial({ color: '#fbf6ea' }));
    this.bow.add(this.bowString);
    this.nocked = arrowMesh();
    this.bow.add(this.nocked);
    this.bow.position.set(-0.2, -0.22, -0.55);
    this.bow.rotation.set(0.03, 0.04, 0.18);
    this.hud.add(this.bow);
    const tipX = tipZ;
    this.bowTip = [tipX, tipY];
  }

  private bowTip: [number, number];

  private buildCity(): void {
    const city = new Group();
    const sand = new MeshLambertMaterial({ color: '#e0c08a', flatShading: true });
    const sandDark = new MeshLambertMaterial({ color: '#c49a5e', flatShading: true });
    const tile = new MeshStandardMaterial({ color: '#1fb0c2', roughness: 0.35, metalness: 0.2, flatShading: true });
    const blue = new MeshLambertMaterial({ color: '#1d4fa8' });
    const dome = (x: number, z: number, r: number, h: number) => {
      const drum = new Mesh(new CylinderGeometry(r * 0.95, r * 0.95, h * 0.5, 16), sand);
      drum.position.set(x, h + h * 0.25, z);
      const d = new Mesh(new SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), tile);
      d.scale.y = 1.25;
      d.position.set(x, h + h * 0.5, z);
      city.add(drum, d);
    };
    const minaret = (x: number, z: number, h: number) => {
      const m = new Mesh(new CylinderGeometry(1.1, 1.6, h, 12), sandDark);
      m.position.set(x, h / 2, z);
      const top = new Mesh(new CylinderGeometry(1.7, 1.3, 2, 12), sand);
      top.position.set(x, h + 1, z);
      const cap = new Mesh(new SphereGeometry(1.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), tile);
      cap.position.set(x, h + 2, z);
      for (const k of [0.45, 0.7]) {
        const band = new Mesh(new CylinderGeometry(1.4, 1.4, 0.6, 12), tile);
        band.position.set(x, h * k, z);
        city.add(band);
      }
      city.add(m, top, cap);
    };
    const portal = (x: number, z: number, w: number, h: number) => {
      const b = new Mesh(new BoxGeometry(w, h, 3), sand);
      b.position.set(x, h / 2, z);
      const arch = new Mesh(new PlaneGeometry(w * 0.45, h * 0.7), blue);
      arch.position.set(x, h * 0.35, z + 1.51);
      city.add(b, arch);
    };
    // Registonga o'xshash uch peshtoqli maydon (umumiy uslub)
    const Z = -640;
    portal(-38, Z, 20, 26);
    minaret(-50, Z, 34);
    minaret(-26, Z, 34);
    portal(0, Z - 15, 26, 30);
    dome(0, Z - 26, 9, 22);
    minaret(-15, Z - 15, 38);
    minaret(15, Z - 15, 38);
    portal(38, Z, 20, 26);
    minaret(26, Z, 34);
    minaret(50, Z, 34);
    dome(-70, Z - 20, 7, 12);
    dome(72, Z - 25, 8, 14);
    const wall = new Mesh(new BoxGeometry(260, 8, 2), sandDark);
    wall.position.set(0, 4, Z - 40);
    city.add(wall);
    city.scale.setScalar(1.2);
    city.position.z = 130; // masshtab markazini to'g'rilash
    this.scene.add(city);
  }

  private buildTrees(): void {
    const leaf = new MeshLambertMaterial({ color: '#2f7d32', flatShading: true });
    const leaf2 = new MeshLambertMaterial({ color: '#3f9a3a', flatShading: true });
    const trunk = new MeshLambertMaterial({ color: '#6b4423' });
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? 1 : -1;
      const z = -8 - i * 5.5 - Math.random() * 3;
      const x = side * (9 + Math.random() * 14);
      const h = 4 + Math.random() * 4;
      const t = new Mesh(new CylinderGeometry(0.15, 0.22, h * 0.4, 6), trunk);
      t.position.set(x, h * 0.2, z);
      // terak (tik, ingichka) yoki yong'oq (yumaloq)
      const poplar = Math.random() < 0.6;
      const c = poplar ? new Mesh(new ConeGeometry(0.9, h, 7), leaf) : new Mesh(new SphereGeometry(h * 0.35, 7, 5), leaf2);
      c.position.set(x, poplar ? h * 0.6 : h * 0.55, z);
      this.scene.add(t, c);
    }
  }

  setLevel(lv: Level): void {
    this.lv = lv;
    for (const s of this.stuck) s.parent?.remove(s);
    this.stuck = [];
    this.target.position.set(0, CENTER_Y, -lv.dist);
    for (const g of this.bonuses) this.scene.remove(g);
    this.bonuses = lv.bonus.map((b) => this.bonusMesh(b));
    // pichan uyumlari nishon ortida
    for (const s of this.distSigns) this.scene.remove(s);
    this.distSigns = [];
    for (let d = 10; d < lv.dist; d += 10) {
      const s = textSprite(`${d} m`);
      s.position.set(3.4, 0.6, -d);
      this.scene.add(s);
      this.distSigns.push(s);
    }
    const bales = new Group();
    const hay = new MeshLambertMaterial({ color: '#d8b25a', flatShading: true });
    for (let k = -2; k <= 2; k++) {
      for (let j = 0; j < 2; j++) {
        const b = new Mesh(new BoxGeometry(1.3, 0.8, 1), hay);
        b.position.set(k * 1.35 + (j ? 0.6 : 0), 0.4 + j * 0.8, -lv.dist - 2.2);
        bales.add(b);
      }
    }
    this.distSigns.push(bales as unknown as Sprite);
    this.scene.add(bales);
  }

  private bonusMesh(b: Bonus): Group {
    const g = new Group();
    if (b.kind === 'qovun') {
      const m = new Mesh(new SphereGeometry(b.r, 20, 14), new MeshLambertMaterial({ map: qovunTex() }));
      m.scale.set(1.25, 1, 1);
      const post = new Mesh(new CylinderGeometry(0.03, 0.03, b.y - b.r, 6), new MeshLambertMaterial({ color: '#7a4a24' }));
      post.position.y = -(b.y - b.r) / 2 - b.r;
      g.add(m, post);
    } else {
      const m = new Mesh(new SphereGeometry(b.r, 20, 14), new MeshStandardMaterial({ color: b.color, roughness: 0.25 }));
      m.scale.set(1, 1.2, 1);
      const str = new Line(new BufferGeometry().setFromPoints([new Vector3(0, -b.r * 1.2, 0), new Vector3(0.05, -b.r * 1.2 - 1.2, 0)]), new LineBasicMaterial({ color: '#ffffff' }));
      g.add(m, str);
    }
    g.position.set(b.x, b.y, -(this.lv?.dist ?? 30) + 0.2);
    this.scene.add(g);
    return g;
  }

  popBonus(i: number, now: number): void {
    const g = this.bonuses[i];
    if (!g || !g.visible) return;
    g.visible = false;
    const b = this.lv!.bonus[i];
    const cols = b.kind === 'qovun' ? ['#f2d36b', '#e8c04a', '#fff3b0', '#8a9a2a'] : [b.color, '#ffffff', b.color];
    for (let k = 0; k < 26; k++) {
      const m = new Mesh(new BoxGeometry(0.06, 0.06, 0.06), new MeshBasicMaterial({ color: cols[k % cols.length] }));
      m.position.copy(g.position);
      this.scene.add(m);
      this.bits.push({ m, v: new Vector3((Math.random() - 0.5) * 4, Math.random() * 4, (Math.random() - 0.5) * 4), t0: now });
    }
  }

  /** O'q tegdi: nishonda (nishon bilan birga harakatlanadi) yoki yerda qoladi. */
  stick(pos: Vector3, dir: Vector3, onTarget: boolean): void {
    const a = arrowMesh();
    if (onTarget) {
      this.target.add(a);
      a.position.set(pos.x - this.target.position.x, pos.y - this.target.position.y, 0.16 + 0.3);
    } else {
      this.scene.add(a);
      a.position.copy(pos);
    }
    // uchi (−z) uchish yo'nalishiga qarasin
    const wp = a.getWorldPosition(new Vector3());
    a.lookAt(wp.sub(dir));
    this.stuck.push(a);
  }

  setGuide(p: { x: number; y: number } | null, z: number): void {
    this.guide.visible = !!p;
    if (p) this.guide.position.set(p.x, p.y, z + 0.4);
  }

  /** Kamon: tortish (0..1) va ko'rinish. */
  setBow(draw: number, visible: boolean): void {
    this.bow.visible = visible;
    const [tz, ty] = this.bowTip; // [z, y] yoy uchlari
    const nockZ = tz + 0.08 + draw * 0.42; // tortilganda tetiva ko'zga yaqinlashadi
    const pos = this.bowString.geometry.attributes.position as Float32BufferAttribute;
    pos.setXYZ(0, 0, ty, tz);
    pos.setXYZ(1, 0, 0, nockZ);
    pos.setXYZ(2, 0, -ty, tz);
    pos.needsUpdate = true;
    this.nocked.position.set(0, 0, nockZ - 0.38);
    this.nocked.visible = visible;
  }

  update(now: number, wind: number, tx: number): void {
    this.target.position.x = tx;
    // bayroq: shamolga qarab yo'nalish va hilpirash
    const pos = this.flagGeo.attributes.position as Float32BufferAttribute;
    const t = now / 1000;
    const dir = wind >= 0 ? 1 : -1;
    const strength = Math.min(1, Math.abs(wind) / 3);
    for (let i = 0; i < pos.count; i++) {
      const bx = this.flagBase[i * 3];
      const by = this.flagBase[i * 3 + 1];
      const u = bx + 0.9; // 0 — ustun, 1.8 — uchi
      const droop = (1 - strength) * u * 0.55;
      pos.setXYZ(i, dir * u * (0.35 + 0.65 * strength), by - droop, Math.sin(u * 3 - t * (4 + strength * 6)) * 0.12 * u * (0.3 + strength));
    }
    pos.needsUpdate = true;
    this.flagGeo.computeVertexNormals();
    this.flag.position.x = -4.5;
    for (const [k, g] of this.bonuses.entries()) {
      if (this.lv?.bonus[k].kind === 'shar') g.position.y = this.lv.bonus[k].y + Math.sin(t * 1.5 + k) * 0.04;
    }
    for (const b of this.bits) {
      const dt = (now - b.t0) / 1000;
      b.m.position.x += b.v.x * 0.016;
      b.m.position.y += (b.v.y - 9.8 * dt) * 0.016;
      b.m.position.z += b.v.z * 0.016;
      b.m.rotation.x += 0.2;
      if (dt > 1.2) b.m.visible = false;
    }
  }

  resize(w: number, h: number, dpr: number): void {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.hudCam.aspect = w / h;
    this.hudCam.updateProjectionMatrix();
  }

  render(): void {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth();
    if (this.bow.visible) this.renderer.render(this.hud, this.hudCam);
  }

  dispose(): void {
    const kill = (s: Scene) =>
      s.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose();
        const mat = m.material as Material & { map?: { dispose(): void } };
        if (mat) {
          mat.map?.dispose();
          mat.dispose();
        }
      });
    kill(this.scene);
    kill(this.hud);
    this.renderer.dispose();
  }
}

export { EYE };
