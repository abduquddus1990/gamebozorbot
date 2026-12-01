import { Container, Graphics, Text, type Application, type Texture, type Ticker } from 'pixi.js';
import {
  BALL_LOST_Y,
  BALL_R,
  FINGER_ZONE_TOP,
  FIRE_DURATION,
  HELP_AFTER,
  HELP_MAX_BALLS,
  GRID_BOTTOM,
  GRID_ROWS,
  GRID_X,
  GRID_Y,
  MAX_LIVES,
  MAX_STEPS_PER_FRAME,
  PADDLE_H,
  PADDLE_MIN_W,
  PADDLE_WIDE_MULT,
  PADDLE_Y,
  PHYSICS_HZ,
  DROP_EVERY,
  MAGNET_DURATION,
  PADDLE_SHRINK_MULT,
  SHRINK_DURATION,
  POWERUP_FALL_SPEED,
  POWERUP_R,
  QUALITY_CAPS,
  SCORE_BRICK,
  SCORE_LIFE_BONUS,
  SCORE_TIME_BONUS,
  START_LIVES,
  WALL_L,
  WALL_R,
  WALL_T,
  WIDE_DURATION,
  X3_MAX_SPLIT,
  WIN_THRESHOLD,
  WORLD_H,
  WORLD_W,
} from '../config';
import { HP_METAL, buildLayout, type LevelDef } from '../levels';
import { mulberry32 } from '../../../shared/rng';
import { sfx, unlockAudio } from '../../../shared/audio';
import { telegram } from '../../../shared/telegram';
import { Balls } from './Balls';
import { Bricks } from './Bricks';
import { PU, PowerUps, randomPowerUp } from './PowerUps';

export interface HudState {
  score: number;
  lives: number;
  balls: number;
  progress: number; // 0..1
  time: number; // soniya
  fire: number; // qolgan soniya
  wide: number;
  shrink: number;
  magnet: number;
}

export interface GameResult {
  win: boolean;
  score: number;
  timeMs: number;
  stars: number;
  lives: number;
  cleared: number; // 0..1
}

export interface GameCallbacks {
  onHud(s: HudState): void;
  onEnd(r: GameResult): void;
  onQuality(q: number): void;
}

type State = 'ready' | 'play' | 'clearing' | 'ended';

const DT = 1 / PHYSICS_HZ;
const MAX_ANGLE = 1.05; // ~60 daraja: to'p hech qachon deyarli gorizontal uchmaydi
const STUCK_NUDGE_AFTER = 4; // soniya

export class Game {
  private root = new Container();
  private bricks!: Bricks;
  private balls: Balls;
  private pups: PowerUps;
  private paddle = new Graphics();
  private progressBar = new Graphics();
  private def!: LevelDef;
  private rnd = mulberry32(1);

  private state: State = 'ready';
  private paused = false;
  private acc = 0;
  private score = 0;
  private lives = START_LIVES;
  private livesLost = 0;
  private time = 0;
  private fireT = 0;
  private wideT = 0;
  private shrinkT = 0;
  private magnetT = 0;
  private speed = 280;
  private paddleX = WORLD_W / 2;
  private paddleTarget = WORLD_W / 2;
  private paddleDrawnW = -1;
  private clearRowIdx = 0;
  private shakeT = 0;
  private hudT = 0;
  private keyDir = 0;
  private sinceDrop = 0;
  private fewBallsT = 0;
  private sinceHit = 0;
  /** Avtopilot: platforma o'zi to'plarni ushlaydi (sinov va reklama videolari yozish uchun). */
  autopilot = false;

  private quality: number;
  private lowFpsT = 0;
  private fpsEma = 60;

  private scale = 1;
  private drag: { id: number; startX: number; startPaddle: number; moved: number; t: number } | null = null;

  constructor(
    private app: Application,
    ballTex: Texture,
    puTex: Texture[],
    private cb: GameCallbacks,
    quality: number,
  ) {
    this.quality = Math.min(quality, QUALITY_CAPS.length - 1);
    this.balls = new Balls(ballTex, QUALITY_CAPS[this.quality]);
    this.pups = new PowerUps(puTex);
  }

  async load(def: LevelDef): Promise<void> {
    this.def = def;
    this.rnd = mulberry32(def.seed ^ 0x9e3779b9);
    this.speed = def.speed;
    const layout = await buildLayout(def);
    this.bricks = new Bricks(layout);

    const field = new Graphics()
      .rect(0, 0, WORLD_W, WORLD_H)
      .fill(0x141416)
      .rect(WALL_L - 2, WALL_T - 2, WALL_R - WALL_L + 4, GRID_BOTTOM - WALL_T + 2)
      .fill(0x0e0e10)
      .rect(WALL_L - 2, WALL_T - 2, WALL_R - WALL_L + 4, GRID_BOTTOM - WALL_T + 2)
      .stroke({ width: 1.5, color: 0x5a5a64 })
      .moveTo(WALL_L - 2, WALL_T - 2)
      .lineTo(WALL_L - 2, BALL_LOST_Y)
      .moveTo(WALL_R + 2, WALL_T - 2)
      .lineTo(WALL_R + 2, BALL_LOST_Y)
      .stroke({ width: 1.5, color: 0x3a3a42 })
      // Barmoq zonasi: taxta ostidagi bo'sh joy
      .roundRect(WALL_L + 4, FINGER_ZONE_TOP, WALL_R - WALL_L - 8, WORLD_H - FINGER_ZONE_TOP - 8, 14)
      .fill({ color: 0xffffff, alpha: 0.035 });
    const hint = new Text({
      text: '‹   barmoqni shu yerda sur   ›',
      style: { fill: 0x5c5c68, fontSize: 12, fontFamily: 'system-ui, sans-serif', fontWeight: '600' },
      resolution: 3,
    });
    hint.anchor.set(0.5);
    hint.position.set(WORLD_W / 2, (FINGER_ZONE_TOP + WORLD_H - 8) / 2);
    field.addChild(hint);

    this.root.addChild(field, this.bricks.sprite, this.progressBar, this.pups.view, this.balls.view, this.paddle);
    this.app.stage.addChild(this.root);

    this.resetBallOnPaddle();
    this.layout();
    this.bindInput();
    this.app.ticker.add(this.tick, this);
    window.addEventListener('resize', this.onResize);
    this.emitHud();
  }

  // ------------------------------------------------------------------ boshqaruv

  pause(): void {
    if (this.state === 'ended') return;
    this.paused = true;
  }
  resume(): void {
    this.paused = false;
    this.acc = 0;
  }
  get isPaused(): boolean {
    return this.paused;
  }

  destroy(): void {
    this.app.ticker.remove(this.tick, this);
    window.removeEventListener('resize', this.onResize);
    this.unbindInput();
    this.bricks?.destroy();
    this.balls.destroy();
    this.root.destroy({ children: true });
  }

  private onResize = (): void => {
    // Pixi resizeTo o'z ishini qilgandan keyin
    requestAnimationFrame(() => this.layout());
  };

  private layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.scale = Math.min(w / WORLD_W, h / WORLD_H);
    this.root.scale.set(this.scale);
    this.root.position.set((w - WORLD_W * this.scale) / 2, (h - WORLD_H * this.scale) / 2);
  }

  // ------------------------------------------------------------------ kiritish

  private bindInput(): void {
    const el = this.app.canvas;
    el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
  }

  private unbindInput(): void {
    const el = this.app.canvas;
    el.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
  }

  private onDown = (e: PointerEvent): void => {
    unlockAudio();
    if (this.paused) return;
    this.drag = { id: e.pointerId, startX: e.clientX, startPaddle: this.paddleTarget, moved: 0, t: performance.now() };
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const dx = (e.clientX - this.drag.startX) / this.scale;
    this.drag.moved = Math.max(this.drag.moved, Math.abs(e.clientX - this.drag.startX));
    // Nisbiy boshqaruv: barmoq platformani yopmaydi, 1.3x sezgirlik
    this.paddleTarget = this.drag.startPaddle + dx * 1.3;
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    this.drag = null;
    if (this.state === 'ready' && !this.paused) this.launch();
    // Magnit: barmoqni qo'yib yuborsang — yopishgan to'plar uchadi
    else if (this.state === 'play' && !this.paused && this.magnetT > 0) this.releaseStuck();
  };

  private onKey = (e: KeyboardEvent): void => {
    const down = e.type === 'keydown';
    if (e.key === 'ArrowLeft' || e.key === 'a') this.keyDir = down ? -1 : this.keyDir === -1 ? 0 : this.keyDir;
    else if (e.key === 'ArrowRight' || e.key === 'd') this.keyDir = down ? 1 : this.keyDir === 1 ? 0 : this.keyDir;
    else if (down && (e.key === ' ' || e.key === 'ArrowUp') && this.state === 'ready' && !this.paused) {
      unlockAudio();
      this.launch();
    }
  };

  // ------------------------------------------------------------------ o'yin mantiqi

  private get paddleW(): number {
    const base = Math.max(PADDLE_MIN_W, this.def.paddleW);
    return base * (this.wideT > 0 ? PADDLE_WIDE_MULT : 1) * (this.shrinkT > 0 ? PADDLE_SHRINK_MULT : 1);
  }

  private resetBallOnPaddle(): void {
    this.balls.clear();
    this.balls.add(this.paddleX, PADDLE_Y - BALL_R - 0.5, 0, 0);
    this.state = 'ready';
  }

  private launch(): void {
    const a = (this.rnd() - 0.5) * 0.6;
    this.balls.vx[0] = this.speed * Math.sin(a);
    this.balls.vy[0] = -this.speed * Math.cos(a);
    this.state = 'play';
    telegram.closingConfirmation(true);
  }

  private tick(ticker: Ticker): void {
    const frameDt = Math.min(ticker.deltaMS / 1000, 0.1);
    this.watchFps(ticker.deltaMS);

    if (!this.paused && this.state !== 'ended') {
      this.acc += frameDt;
      let steps = 0;
      while (this.acc >= DT && steps < MAX_STEPS_PER_FRAME) {
        this.step(DT);
        this.acc -= DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0; // sekin qurilmada "spiral of death" bo'lmasin
    }
    this.render(frameDt);
  }

  private step(dt: number): void {
    // Platforma
    if (this.keyDir) this.paddleTarget += this.keyDir * 420 * dt;
    if (this.autopilot) this.autopilotStep();
    const half = this.paddleW / 2;
    this.paddleTarget = Math.min(WALL_R - half, Math.max(WALL_L + half, this.paddleTarget));
    this.paddleX = this.paddleTarget;

    if (this.state === 'ready') {
      this.balls.x[0] = this.paddleX;
      this.balls.y[0] = PADDLE_Y - BALL_R - 0.5;
      return;
    }

    this.time += dt;
    if (this.fireT > 0) {
      this.fireT -= dt;
      if (this.fireT <= 0) this.balls.setTint(0xffffff);
    }
    if (this.wideT > 0) this.wideT -= dt;
    if (this.shrinkT > 0) this.shrinkT -= dt;
    if (this.magnetT > 0) {
      this.magnetT -= dt;
      if (this.magnetT <= 0) this.releaseStuck();
    }

    this.stepBalls(dt);
    this.stepPowerUps(dt);

    // Tuzoqqa qarshi: to'p metall to'siq ustida (g'ishtsiz yopiq yo'lda) abadiy aylanib qolmasin —
    // 4 soniya hech bir g'ishtga tegilmasa, maydondagi to'plarning yo'nalishi biroz buriladi
    this.sinceHit += dt;
    if (this.state === 'play' && this.sinceHit > STUCK_NUDGE_AFTER) {
      this.sinceHit = 0;
      this.nudgeBalls();
    }

    if (this.state === 'play' && this.balls.count > 0 && this.balls.count <= HELP_MAX_BALLS) {
      this.fewBallsT += dt;
      if (this.fewBallsT >= HELP_AFTER) {
        this.fewBallsT = 0;
        this.apply(PU.Plus3);
      }
    } else {
      this.fewBallsT = 0;
    }

    if (this.state === 'play') {
      if (this.balls.count === 0) this.loseLife();
      else if ((this.bricks.breakable - this.bricks.remaining) / this.bricks.breakable >= WIN_THRESHOLD) {
        this.state = 'clearing';
        this.clearRowIdx = 0;
      }
    } else if (this.state === 'clearing') {
      // G'alaba kaskadi: qolgan g'ishtlar yuqoridan pastga "eriydi"
      for (let k = 0; k < 3 && this.clearRowIdx < GRID_ROWS; k++) {
        this.score += this.bricks.clearRow(this.clearRowIdx++) * SCORE_BRICK;
      }
      if (this.clearRowIdx >= GRID_ROWS) this.finish(true);
    }
  }

  private stepBalls(dt: number): void {
    const b = this.balls;
    const bricks = this.bricks;
    const hp = bricks.hp;
    const fire = this.fireT > 0;
    const R = BALL_R;
    const px = this.paddleX;
    const pw = this.paddleW / 2 + R;
    const speed = this.speed;

    const magnet = this.magnetT > 0;
    for (let i = b.count - 1; i >= 0; i--) {
      const x = b.x[i];
      const y = b.y[i];
      let vx = b.vx[i];
      let vy = b.vy[i];

      // Magnit: yopishgan to'p (vy === 0, vx — platformaga nisbatan joyi) platforma bilan yuradi
      if (vy === 0) {
        b.x[i] = Math.min(WALL_R - R, Math.max(WALL_L + R, px + vx));
        b.y[i] = PADDLE_Y - R - 0.5;
        continue;
      }

      // --- X o'qi
      let nx = x + vx * dt;
      if (nx < WALL_L + R) {
        nx = WALL_L + R;
        vx = Math.abs(vx);
      } else if (nx > WALL_R - R) {
        nx = WALL_R - R;
        vx = -Math.abs(vx);
      } else if (y < GRID_BOTTOM + R) {
        const idx = bricks.solidAt(vx > 0 ? nx + R : nx - R, y);
        if (idx >= 0) {
          const metal = hp[idx] === HP_METAL;
          this.onBrickHit(idx, fire);
          if (!fire || metal) {
            vx = -vx;
            nx = x;
          }
        }
      }

      // --- Y o'qi
      let ny = y + vy * dt;
      if (ny < WALL_T + R) {
        ny = WALL_T + R;
        vy = Math.abs(vy);
      } else if (ny < GRID_BOTTOM + R) {
        const idx = bricks.solidAt(nx, vy > 0 ? ny + R : ny - R);
        if (idx >= 0) {
          const metal = hp[idx] === HP_METAL;
          this.onBrickHit(idx, fire);
          if (!fire || metal) {
            vy = -vy;
            ny = y;
          }
        }
      }

      // --- Platforma
      if (vy > 0 && ny + R >= PADDLE_Y && y + R <= PADDLE_Y + PADDLE_H && Math.abs(nx - px) <= pw) {
        if (magnet) {
          // yopishdi: keyinroq hammasi birga uchadi
          b.x[i] = nx;
          b.y[i] = PADDLE_Y - R - 0.5;
          b.vx[i] = Math.max(-pw, Math.min(pw, nx - px)) || 0.01;
          b.vy[i] = 0;
          continue;
        }
        const off = Math.max(-1, Math.min(1, (nx - px) / pw));
        const a = off * MAX_ANGLE;
        vx = speed * Math.sin(a);
        vy = -speed * Math.cos(a);
        ny = PADDLE_Y - R;
        if (b.count < 40) sfx.paddle();
      }

      // --- Pastga tushib ketdi
      if (ny > BALL_LOST_Y) {
        b.remove(i);
        continue;
      }

      b.x[i] = nx;
      b.y[i] = ny;
      b.vx[i] = vx;
      b.vy[i] = vy;
    }
  }

  /** Yo'nalishni chegaralash: tik o'qdan MAX_ANGLE dan ko'p og'masin (gorizontal uchish bo'lmasin). */
  private clampDir(vx: number, vy: number, turn = 0): [number, number] {
    const up = vy < 0;
    // a — tik o'qdan og'ish (yuqoriga yoki pastga uchishidan qat'i nazar)
    let a = Math.atan2(vx, up ? -vy : vy) + turn;
    a = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, a));
    const s = this.speed;
    return [s * Math.sin(a), (up ? -1 : 1) * s * Math.cos(a)];
  }

  private addClamped(x: number, y: number, vx: number, vy: number): boolean {
    const [cx, cy] = this.clampDir(vx, vy);
    return this.balls.add(x, y, cx, cy);
  }

  private nudgeBalls(): void {
    const b = this.balls;
    for (let i = 0; i < b.count; i++) {
      if (b.vy[i] === 0) continue; // magnitdagi to'pga tegmaymiz
      [b.vx[i], b.vy[i]] = this.clampDir(b.vx[i], b.vy[i], (this.rnd() - 0.5) * 0.9);
    }
  }

  private onBrickHit(idx: number, fire: boolean): void {
    const res = this.bricks.hit(idx, fire ? 99 : 1);
    if (res) this.sinceHit = 0; // metallga urilish hisoblanmaydi (tuzoq aynan shunday bo'ladi)
    if (res === 2) {
      this.score += SCORE_BRICK;
      sfx.brick();
      if (this.state === 'play') {
        // Har DROP_EVERY-g'ishtda bitta bonus: jami g'ishtlarning o'ndan biri
        if (++this.sinceDrop >= DROP_EVERY) {
          this.sinceDrop = 0;
          const [cx, cy] = this.bricks.cellCenter(idx);
          this.pups.spawn(randomPowerUp(this.rnd(), this.balls.count), cx, cy);
        }
      }
    } else if (res === 1) {
      this.score += 1;
    }
  }

  private stepPowerUps(dt: number): void {
    const items = this.pups.items;
    const half = this.paddleW / 2 + POWERUP_R;
    for (let i = items.length - 1; i >= 0; i--) {
      const d = items[i];
      d.y += POWERUP_FALL_SPEED * dt;
      if (d.y + POWERUP_R >= PADDLE_Y && d.y - POWERUP_R <= PADDLE_Y + PADDLE_H && Math.abs(d.x - this.paddleX) <= half) {
        this.apply(d.type);
        this.pups.removeAt(i);
      } else if (d.y > BALL_LOST_Y + POWERUP_R) {
        this.pups.removeAt(i);
      }
    }
  }

  private autopilotStep(): void {
    if (this.state === 'ready') return this.launch();
    const b = this.balls;
    // Eng birinchi yetib keladigan obyektga (to'p yoki bonus) boramiz
    let tBest = Infinity;
    let xBest = this.paddleTarget;
    for (let i = 0; i < b.count; i++) {
      if (b.vy[i] <= 0 || b.y[i] > PADDLE_Y) continue;
      const t = (PADDLE_Y - b.y[i]) / b.vy[i];
      if (t < tBest) {
        tBest = t;
        xBest = b.x[i];
      }
    }
    for (const d of this.pups.items) {
      const t = (PADDLE_Y - d.y) / POWERUP_FALL_SPEED;
      if (t > 0 && t < tBest * 0.8) {
        tBest = t;
        xBest = d.x;
      }
    }
    if (tBest < Infinity) this.paddleTarget = xBest + (this.rnd() - 0.5) * this.paddleW * 0.5;
  }

  private apply(type: PU): void {
    if (this.state === 'ready') this.launch();
    const b = this.balls;
    const s = this.speed;
    switch (type) {
      case PU.Plus3: {
        for (const a of [-0.45, 0, 0.45]) b.add(this.paddleX, PADDLE_Y - 3, s * Math.sin(a), -s * Math.cos(a));
        sfx.powerup();
        telegram.haptic('light');
        break;
      }
      case PU.X3: {
        // Tasodifiy joydan boshlab (har doim bir xil to'plar bo'linmasin)
        const total = b.count;
        const n = Math.min(total, X3_MAX_SPLIT);
        const start = Math.floor(this.rnd() * total);
        const ca = Math.cos(0.35);
        const sa = Math.sin(0.35);
        for (let k = 0; k < n; k++) {
          const i = (start + k) % total;
          const vx = b.vx[i];
          const vy = b.vy[i];
          if (vy === 0) continue; // magnitdagi to'p bo'linmaydi
          // burilgan yo'nalish gorizontalga yaqinlashib ketmasin (aks holda to'p devordan-devorga abadiy uchadi)
          if (!this.addClamped(b.x[i], b.y[i], vx * ca - vy * sa, vx * sa + vy * ca)) break;
          if (!this.addClamped(b.x[i], b.y[i], vx * ca + vy * sa, -vx * sa + vy * ca)) break;
        }
        this.shakeT = 0.18;
        sfx.multiply();
        telegram.haptic('medium');
        break;
      }
      case PU.Wide:
        this.wideT = WIDE_DURATION;
        sfx.powerup();
        telegram.haptic('light');
        break;
      case PU.Fire:
        this.fireT = FIRE_DURATION;
        b.setTint(0xffa63d);
        sfx.multiply();
        telegram.haptic('medium');
        break;
      case PU.Life:
        this.lives = Math.min(MAX_LIVES, this.lives + 1);
        sfx.powerup();
        telegram.haptic('success');
        break;
      case PU.Shrink:
        this.shrinkT = SHRINK_DURATION;
        sfx.lifeLost();
        telegram.haptic('warning');
        break;
      case PU.Half: {
        // to'plarning yarmi yo'qoladi (kamida 1 tasi qoladi)
        const remove = Math.floor(b.count / 2);
        for (let k = 0; k < remove && b.count > 1; k++) b.remove(Math.floor(this.rnd() * b.count));
        this.shakeT = 0.15;
        sfx.lifeLost();
        telegram.haptic('warning');
        break;
      }
      case PU.Magnet:
        this.magnetT = MAGNET_DURATION;
        sfx.powerup();
        telegram.haptic('medium');
        break;
    }
  }

  /** Magnitga yopishgan to'plarni uchirish (barmoq qo'yib yuborilganda yoki magnit tugaganda). */
  private releaseStuck(): number {
    const b = this.balls;
    const pw = this.paddleW / 2 + BALL_R;
    let n = 0;
    for (let i = 0; i < b.count; i++) {
      if (b.vy[i] !== 0) continue;
      const off = Math.max(-1, Math.min(1, b.vx[i] / pw));
      const a = off * MAX_ANGLE + (this.rnd() - 0.5) * 0.25;
      b.vx[i] = this.speed * Math.sin(a);
      b.vy[i] = -this.speed * Math.cos(a);
      n++;
    }
    if (n) {
      sfx.multiply();
      telegram.haptic('medium');
    }
    return n;
  }

  private loseLife(): void {
    this.lives--;
    this.livesLost++;
    this.pups.clear();
    this.fireT = 0;
    this.wideT = 0;
    this.shrinkT = 0;
    this.magnetT = 0;
    this.balls.setTint(0xffffff);
    if (this.lives <= 0) {
      sfx.lose();
      telegram.haptic('error');
      this.finish(false);
      return;
    }
    sfx.lifeLost();
    telegram.haptic('warning');
    this.resetBallOnPaddle();
  }

  private finish(win: boolean): void {
    this.state = 'ended';
    telegram.closingConfirmation(false);
    const cleared = (this.bricks.breakable - this.bricks.remaining) / this.bricks.breakable;
    let stars = 0;
    if (win) {
      stars = 1 + (this.livesLost === 0 ? 1 : 0) + (this.time <= this.def.par ? 1 : 0);
      this.score += this.lives * SCORE_LIFE_BONUS + Math.max(0, Math.round(this.def.par - this.time)) * SCORE_TIME_BONUS;
      sfx.win();
      telegram.haptic('success');
    }
    this.emitHud();
    setTimeout(
      () =>
        this.cb.onEnd({
          win,
          score: this.score,
          timeMs: Math.round(this.time * 1000),
          stars,
          lives: this.lives,
          cleared,
        }),
      win ? 500 : 300,
    );
  }

  // ------------------------------------------------------------------ chizish

  private render(dt: number): void {
    this.bricks.flush();
    this.balls.sync();

    const w = this.paddleW;
    const color = this.magnetT > 0 ? 0xc0262d : this.shrinkT > 0 ? 0x8a3a3a : this.wideT > 0 ? 0x34c26a : 0xf26b5b;
    // eni yoki rangi o'zgarganda qayta chizamiz
    if (w * 0x1000000 + color !== this.paddleDrawnW) {
      this.paddleDrawnW = w * 0x1000000 + color;
      this.paddle.clear().roundRect(-w / 2, 0, w, PADDLE_H, 3).fill(color);
      if (this.magnetT > 0) this.paddle.roundRect(-w / 2, -1.5, w, 2, 1).fill(0xb0b6c2); // magnit qutblari
    }
    this.paddle.position.set(this.paddleX, PADDLE_Y);
    if (this.wideT > 0 && this.wideT < 2) this.paddle.alpha = Math.sin(this.wideT * 20) > 0 ? 1 : 0.4;
    else this.paddle.alpha = 1;

    for (const d of this.pups.items) d.sprite.position.set(d.x, d.y);

    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const m = this.scale * 1.5;
      this.root.pivot.set((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    } else this.root.pivot.set(0, 0);

    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const progress = this.bricks.breakable ? 1 - this.bricks.remaining / this.bricks.breakable : 0;
    const barW = WALL_R - WALL_L;
    this.progressBar
      .clear()
      .rect(GRID_X, GRID_Y - 10, barW, 3)
      .fill(0x2a2a30)
      .rect(GRID_X, GRID_Y - 10, barW * Math.min(1, progress / WIN_THRESHOLD), 3)
      .fill(0xf26b5b);
    this.cb.onHud({
      score: this.score,
      lives: this.lives,
      balls: this.balls.count,
      progress,
      time: this.time,
      fire: Math.max(0, this.fireT),
      wide: Math.max(0, this.wideT),
      shrink: Math.max(0, this.shrinkT),
      magnet: Math.max(0, this.magnetT),
    });
  }

  /** FPS past bo'lsa — to'plar chegarasini avtomatik kamaytiramiz (Redmi/Samsung A uchun). */
  private watchFps(deltaMs: number): void {
    const fps = 1000 / Math.max(1, deltaMs);
    this.fpsEma = this.fpsEma * 0.95 + fps * 0.05;
    if (this.state !== 'play' || this.balls.count < 200) {
      this.lowFpsT = 0;
      return;
    }
    if (this.fpsEma < 42) this.lowFpsT += deltaMs / 1000;
    else this.lowFpsT = Math.max(0, this.lowFpsT - deltaMs / 2000);
    if (this.lowFpsT > 1.5 && this.quality < QUALITY_CAPS.length - 1) {
      this.quality++;
      this.balls.setCap(QUALITY_CAPS[this.quality]);
      this.lowFpsT = 0;
      this.fpsEma = 60;
      this.cb.onQuality(this.quality);
    }
  }
}
