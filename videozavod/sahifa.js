/* Brauzer ichida ishlaydi: virtual vaqt, ovoz yozish, avto-o'yinchilar, ilgak va chaqiriq grafikasi. */
(() => {
  // ------------------------------------------------ virtual vaqt
  let now = 0;
  const wall = Date.now();
  let seq = 1;
  const rafs = new Map();
  const timers = new Map();
  performance.now = () => now;
  Date.now = () => wall + now;
  window.requestAnimationFrame = (f) => (rafs.set(++seq, f), seq);
  window.cancelAnimationFrame = (i) => rafs.delete(i);
  window.setTimeout = (f, d = 0, ...a) => (timers.set(++seq, { f, a, at: now + (+d || 0) }), seq);
  window.setInterval = (f, d = 0, ...a) => (timers.set(++seq, { f, a, at: now + (+d || 1), every: +d || 1 }), seq);
  window.clearTimeout = window.clearInterval = (i) => timers.delete(i);
  const anims = new WeakMap();

  // bir xil video raqami => bir xil video
  let s = 1;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // ------------------------------------------------ ovoz: hammasi OfflineAudioContext'ga yoziladi
  let ac = null;
  let audio0 = 0; // yozuv boshlangan payt (ms)
  const MAXS = 100;
  function FakeAC() {
    if (ac) return ac;
    ac = new OfflineAudioContext(2, 44100 * MAXS, 44100);
    Object.defineProperty(ac, 'currentTime', { get: () => Math.max(0, (now - audio0) / 1000) });
    Object.defineProperty(ac, 'state', { get: () => 'running' });
    ac.resume = ac.suspend = () => Promise.resolve();
    return ac;
  }
  window.AudioContext = window.webkitAudioContext = FakeAC;

  function note(f, t, d, type, v) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + d + 0.02);
  }
  /** Sokin fon: 4 akkordli arpedjio. */
  function music(n) {
    FakeAC();
    const sets = [
      [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]],
      [[0, 3, 7, 10], [8, 12, 15, 19], [3, 7, 10, 14], [10, 14, 17, 20]],
      [[0, 4, 9, 12], [5, 9, 12, 14], [2, 5, 9, 12], [7, 11, 14, 16]],
    ];
    const ch = sets[n % 3];
    const root = [220, 196, 233.08][n % 3];
    const step = 0.27;
    for (let i = 0; i * step < MAXS - 2; i++) {
      const c = ch[(i >> 3) % 4];
      const hz = (k) => root * Math.pow(2, k / 12);
      note(hz(c[[0, 1, 2, 3, 2, 1, 2, 3][i % 8]] + 12), i * step, 0.5, 'triangle', 0.03);
      if (i % 8 === 0) note(hz(c[0]) / 2, i * step, 2, 'sine', 0.09);
      if (i % 4 === 2) note(hz(c[2] + 24), i * step, 0.3, 'sine', 0.012);
    }
  }

  // ------------------------------------------------ avto-o'yinchilar: har kadrda chaqiriladi, tugasa true
  const G = {};
  const click = (q) => document.querySelector(q)?.click();
  const cta = () => window.__SOZ.CHAQIRIQ;
  const ctaEnd = () => cta().boshlanish + cta().savol_davomi + cta().javob_davomi;

  G.ball = {
    def(n) {
      const names = ['heart', 'naqsh', 'diamond', 'rings', 'waves', 'pyramid', 'checker', 'clouds', 'columns'];
      const pal = [['#22d3ee', '#ff4f8b'], ['#ffd23f', '#3b6cff'], ['#7cf27c', '#ff7a2f'], ['#ff5d5d', '#5de1ff'], ['#b26bff', '#ffd23f']];
      return {
        id: n + 1, name: 'Ball ×3', pattern: names[n % names.length], seed: 1000 + n * 7919, palette: pal[n % pal.length],
        hp2: 0, hp3: 0, walls: [], speed: 360, paddleW: 96, par: 100,
      };
    },
    async start(n) {
      this.n = n;
      this.k = 0;
      this.at = 0; // shu daraja boshlangan payt
      await window.__app.startLevel(this.def(n));
    },
    ready: () => !!window.__game,
    tick(t) {
      if (this.loading) return false;
      const g = window.__game;
      const min = window.__SOZ.MIN || 0;
      // chaqiriqqacha sokin; portlash (to'plar ko'payib ketadi) — faqat oxirida, kulminatsiya
      const boom = Math.max(min - 9, ctaEnd() - 0.5);
      if (g.state === 'ended') {
        if (t >= boom) return true; // portlashdan keyin tugadi — video shu bilan tugaydi
        // portlashgacha tugab qoldi — keyingi naqsh bilan davom etamiz
        this.loading = true;
        this.k++;
        this.gift = false;
        window.__app.startLevel(this.def(this.n + this.k * 4)).then(() => {
          this.loading = false;
          this.at = t;
        });
        return false;
      }
      const u = t - this.at;
      if (u > 0.5) g.autopilot = true;
      if (u > 3 && !this.gift) this.gift = g.apply(0) ?? true; // +3: portlash boshlanadi
      g.balls.setCap(t < boom ? 9 : 260);
      const best = document.querySelector('#h-balls');
      if (best) best.style.fontSize = '17px';
      return false;
    },
    tail: 2.2, max: 80,
  };

  G.minora = {
    start: async () => window.__app.start('endless'),
    ready: () => !!window.__minora,
    plan: null,
    tick(t) {
      const { app, game } = window.__minora;
      if (game.over) return !!app.overAt;
      if (app.dropping || t < 1) return false;
      const d = game.cur.x - game.top.x;
      if (this.plan === null) {
        const r = Math.random();
        this.plan = t > ctaEnd() + 12 ? 999 : r < 0.72 ? 0 : (8 + Math.random() * 12) * (Math.random() < 0.5 ? -1 : 1);
      }
      const go = this.plan === 999 ? Math.abs(d) > game.top.w * 1.02 : Math.abs(d - this.plan) < 3.2;
      if (go) {
        this.plan = null;
        app.onDown(new PointerEvent('pointerdown'));
      }
      return false;
    },
    tail: 2.6, max: 55,
  };

  G.qizil = {
    // bot darajalarni oldindan "xayolida" o'tadi, keyin o'sha tugmalar o'yinda qayta bosiladi
    async start(n) {
      const { LEVELS } = await import('/src/games/qizil-top/levels.ts');
      const { World } = await import('/src/games/qizil-top/world.ts');
      const { playLevel } = await import('/scripts/qizil-bot.ts');
      const orig = World.prototype.step;
      let rec = [];
      World.prototype.step = function (dt, inp) {
        rec.push(inp);
        return orig.call(this, dt, inp);
      };
      const runs = LEVELS.map((lvl, i) => {
        rec = [];
        const r = playLevel(lvl, 90);
        return { i, ok: r.won && r.deaths <= 1, time: r.time, keys: rec };
      });
      World.prototype.step = orig;
      // ketma-ket toza o'tilgan darajalar zanjiri; birinchisi chaqiriq tugagach yutiladi
      const need = Math.max(window.__SOZ.MIN || 0, ctaEnd() + 2);
      const chains = [];
      for (let i = 0; i < runs.length; i++) {
        if (!runs[i].ok || runs[i].time < ctaEnd() + 1) continue;
        let sum = 0;
        const c = [];
        for (let j = i; j < runs.length && runs[j].ok; j++) {
          c.push(runs[j]);
          sum += runs[j].time + 2.2; // + "Daraja o'tildi" oynasi
          if (sum >= need) {
            chains.push(c);
            break;
          }
        }
      }
      if (!chains.length) throw new Error('Qizil To‘p: mos darajalar topilmadi');
      this.orig = orig;
      this.chain = chains[n % chains.length];
      this.k = 0;
      this.play();
    },
    play() {
      const self = this;
      const orig = this.orig;
      this.rec = this.chain[this.k].keys;
      this.i = 0;
      this.wonAt = 0;
      window.__app.start(this.chain[this.k].i);
      const w = window.__qt;
      w.lives = 9;
      w.step = function (dt) {
        const inp = self.rec[self.i++] ?? { left: false, right: false, jump: false };
        return orig.call(this, dt, inp);
      };
    },
    ready: () => !!window.__qt,
    tick(t) {
      if (window.__qt.state === 'won') {
        if (this.k >= this.chain.length - 1) return true;
        if (!this.wonAt) this.wonAt = t;
        // "Daraja o'tildi!" oynasi bir zum ko'rinsin, keyin keyingi daraja
        if ((document.querySelector('[data-act=next]') && t - this.wonAt > 1.9) || t - this.wonAt > 4) {
          this.k++;
          this.play();
        }
        return false;
      }
      const inp = this.rec[this.i] ?? {};
      // telefon tugmalari ham bosilgandek ko'rinsin
      document.querySelectorAll('.qt-key').forEach((k) => {
        const n = k.querySelector('b').textContent;
        k.classList.toggle('down', (n === '4' && inp.left) || (n === '6' && inp.right) || (n === '2' && inp.jump));
      });
      return false;
    },
    tail: 1.6, max: 90,
  };

  G.davlat = {
    start: async (n) => window.__app.start(1 + (n % 4)),
    ready: () => !!window.__davlat,
    seen: -1, at: 0,
    tick(t) {
      const { app, quiz } = window.__davlat;
      if (quiz.idx !== this.seen) {
        this.seen = quiz.idx;
        this.at = t + 2.9;
      }
      // chaqiriq turganda javob berilmaydi: tomoshabin savolni o'tkazib yubormasin
      if (t > cta().boshlanish - 0.6 && t < ctaEnd() + 1) return false;
      if (!app.answered && t >= this.at) {
        const right = quiz.q.options.indexOf(quiz.q.target);
        const wrong = quiz.idx === 4 ? (right + 1) % 4 : right;
        document.querySelectorAll('.dv-opt')[wrong]?.click();
      }
      return t > 37 && app.answered;
    },
    tail: 1.4, max: 45,
  };

  G.xazina = {
    async start(n) {
      const LEVELS = (await import('/src/games/xazina/levels.ts')).makeLevels();
      const L = LEVELS[(2 + n * 3) % LEVELS.length];
      window.__app.start(L);
      const g = window.__xazina.game;
      g.moves = 40; // video uchun: yurish tugab, yutqazib qo'ymasin
      g.goals.forEach((q) => q.kind === 'gem' && (q.need = Math.round(q.need * 2)));
      window.__app.setText('x-moves', '40');
      document.querySelectorAll('.xz-goal b').forEach((b, i) => (b.textContent = g.goals[i].need));
    },
    ready: () => !!window.__xazina,
    next: 1,
    tick(t) {
      const { app, game } = window.__xazina;
      if (game.won || game.lost) return !app.busy && !app.phase;
      if (t < this.next || app.busy || app.phase) return t > 40;
      const m = game.findMove();
      if (m) app.trySwap(m[0], m[1]);
      this.next = t + 0.9;
      return t > 40;
    },
    tail: 1.6, max: 45,
  };

  // ------------------------------------------------ grafika
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const out = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const back = (x) => ((x = clamp(x)), 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2));
  const F = {
    G: '01110100001001110001 01110', A: '0111010001111111000110001', M: '1000111011101011000110001', E: '1111110000111101000011111',
    B: '1111010001111101000111110', O: '0111010001100011000101110', Z: '1111100010001000100011111', R: '1111010001111101001010001',
  };
  F.G = '0111110000100111000101110';

  const CSS = `
  .vz{position:fixed;inset:0;z-index:9999;pointer-events:none;overflow:hidden;font-family:'Manrope Variable',sans-serif;color:#fff}
  .vz *{box-sizing:border-box}
  .vz-d{font-family:'Unbounded Variable',sans-serif}
  .vz-hook{position:absolute;left:24px;right:24px;top:92px;text-align:center}
  .vz-hook span{display:inline;background:#fff;color:#0c0f1d;font:800 21px/1.62 'Unbounded Variable',sans-serif;letter-spacing:-.4px;padding:5px 10px;border-radius:9px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
  .vz-dim{position:absolute;inset:0}
  .vz-box{position:absolute;left:0;right:0;top:84px;height:320px}
  .vz-q{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font:800 32px/1.2 'Unbounded Variable',sans-serif;letter-spacing:-1.1px}
  .vz-q div{white-space:nowrap}
  .vz-a{position:absolute;left:22px;right:22px;top:0;bottom:0;text-align:center;display:flex;flex-direction:column;justify-content:center}
  .vz-l{font-weight:700;font-size:18px;line-height:1.3}
  .vz-bot{font:800 23px/1.2 'Unbounded Variable',sans-serif;letter-spacing:-.6px;margin-top:6px}
  .vz-v{font-weight:800;font-size:20px;line-height:1.3}
  `;

  let root, hook, box, dim, parts;
  function build(uslub, ilgak) {
    const st = document.createElement('style');
    st.textContent = window.__FONT + CSS + `#app,#app *{font-family:'Manrope Variable','Noto Color Emoji',sans-serif!important}`;
    document.head.append(st);
    root = document.createElement('div');
    root.className = 'vz';
    root.innerHTML = `<div class="vz-dim"></div><div class="vz-hook"><span>${ilgak}</span></div><div class="vz-box"></div>`;
    document.body.append(root);
    [dim, hook, box] = root.children;
    parts = U[uslub](box, cta());
    box.style.display = 'none';
  }
  const el = (p, cls, html = '', css = '') => {
    const e = document.createElement('div');
    e.className = cls;
    e.innerHTML = html;
    e.style.cssText = css;
    p.append(e);
    return e;
  };
  const show = (e, k, dy = 18) => ((e.style.opacity = clamp(k * 1.6)), (e.style.transform = `translateY(${(1 - k) * dy}px)`));
  const question = (p, C, css) => {
    const q = el(p, 'vz-q', C.savol.map((x) => `<div>${x}</div>`).join(''), css);
    let fit = false;
    return (t, T) => {
      if (!fit) {
        fit = true; // eng uzun qator kartaga sig'sin
        const w = Math.max(...[...q.children].map((d) => d.offsetWidth));
        q.style.fontSize = Math.min(34, (32 * 268) / w) + 'px';
      }
      [...q.children].forEach((d, i) => show(d, back((t - 0.1 - i * 0.13) / 0.4), 26));
      q.style.opacity = 1 - clamp((t - T + 0.25) / 0.25);
    };
  };

  const U = {
    /* 1. GAMEBOZOR so'zi o'yin g'ishtlaridan yig'iladi */
    gisht(p, C) {
      const q = question(p, C, 'color:#fff');
      const a = el(p, 'vz-a');
      const l1 = el(a, 'vz-l', C.yol1, 'color:#c9d2ff');
      const b = el(a, 'vz-bot', window.__SOZ.BOT, 'color:#ffd23f');
      const l2 = el(a, 'vz-l', C.yol2, 'margin-top:40px;color:#c9d2ff');
      const cv = document.createElement('canvas');
      cv.width = 316 * 3;
      cv.height = 96 * 3;
      cv.style.cssText = 'width:316px;height:96px;display:block;margin:6px 0 0';
      a.append(cv);
      const v = el(a, 'vz-v', C.vada, 'margin-top:14px;color:#fff');
      const g = cv.getContext('2d');
      const cols = ['#22d3ee', '#38b6ff', '#5b8cff', '#8f6bff', '#c65bff', '#ff4f8b', '#ff6a4d', '#ff9a2f', '#ffd23f'];
      const cells = [];
      [...C.kalit].forEach((ch, k) => [...F[ch]].forEach((x, i) => x === '1' && cells.push([k * 6 + (i % 5), (i / 5) | 0, k])));
      return {
        dim: 0.8,
        draw(t, T) {
          q(t, T);
          const u = t - T;
          show(l1, out(u / 0.3));
          show(b, back((u - 0.12) / 0.4));
          show(l2, out((u - 0.55) / 0.3));
          show(v, back((u - 1.75) / 0.4));
          g.setTransform(3, 0, 0, 3, 0, 0);
          g.clearRect(0, 0, 316, 96);
          const c = 316 / 53;
          for (const [x, y, k] of cells) {
            const m = (u - 0.65 - k * 0.075 - (4 - y) * 0.05) / 0.3;
            if (m <= 0) continue;
            const yy = 34 + y * (c + 3) * 1.02 - (1 - out(m)) * 60;
            const pulse = 1 + 0.35 * Math.max(0, 1 - Math.abs(u - 2.3 - k * 0.06) / 0.12);
            g.globalAlpha = clamp(m * 2);
            g.fillStyle = cols[k];
            g.fillRect(x * c, yy, c - 0.7, c + 2.2);
            g.fillStyle = `rgba(255,255,255,${0.28 * pulse})`;
            g.fillRect(x * c, yy, c - 0.7, 1.6 * pulse);
          }
          g.globalAlpha = 1;
        },
      };
    },
    /* 2. Izoh yozilyapti: nima qilish kerakligi ko'rinib turadi */
    izoh(p, C) {
      const q = question(p, C, 'color:#0c0f1d');
      const a = el(p, 'vz-a');
      const l1 = el(a, 'vz-l', C.yol1, 'color:#3c4260');
      const b = el(a, 'vz-bot', window.__SOZ.BOT, 'color:#1b6bff');
      const l2 = el(a, 'vz-l', C.yol2, 'margin-top:36px;color:#3c4260');
      const inp = el(a, 'vz-d', '<span></span><i></i>', 'margin-top:10px;height:62px;border-radius:31px;background:#0c0f1d;color:#fff;font-weight:800;font-size:24px;letter-spacing:-.3px;display:flex;align-items:center;padding:0 24px;position:relative');
      const caret = inp.children[1];
      caret.style.cssText = 'width:3px;height:28px;background:#ff3d6e;margin-left:3px;border-radius:2px';
      const send = el(inp, '', '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M10 16V4M4.5 9.5 10 4l5.5 5.5" stroke="#fff" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>', 'position:absolute;right:9px;top:9px;width:44px;height:44px;border-radius:22px;background:#ff3d6e;display:grid;place-items:center');
      const v = el(a, 'vz-v', C.vada, 'margin-top:20px;color:#0c0f1d');
      return {
        dim: 0.45,
        card: 'background:#fff;border-radius:34px;left:14px;right:14px',
        draw(t, T) {
          q(t, T);
          const u = t - T;
          show(l1, out(u / 0.3));
          show(b, back((u - 0.12) / 0.4));
          show(l2, out((u - 0.5) / 0.3));
          show(inp, back((u - 0.62) / 0.4));
          inp.children[0].textContent = C.kalit.slice(0, Math.max(0, Math.floor((u - 0.95) / 0.1)));
          caret.style.opacity = u < 2 || Math.floor(u * 2.5) % 2 ? 1 : 0;
          const pr = clamp(1 - Math.abs(u - 2.15) / 0.14);
          send.style.transform = `scale(${1 - 0.22 * pr})`;
          show(v, back((u - 2.3) / 0.4));
        },
      };
    },
    /* 3. Registon koshinlari: sakkiz qirrali yulduzlar ochiladi */
    naqsh(p, C) {
      const cv = document.createElement('canvas');
      cv.width = 332 * 3;
      cv.height = 320 * 3;
      cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
      p.append(cv);
      const q = question(p, C, 'color:#fff6df');
      const a = el(p, 'vz-a');
      const l1 = el(a, 'vz-l', C.yol1, 'color:#bfeef0');
      const b = el(a, 'vz-bot', window.__SOZ.BOT, 'color:#fff6df;font-size:21px');
      const l2 = el(a, 'vz-l', C.yol2, 'margin-top:30px;color:#bfeef0');
      const k = el(a, 'vz-d', C.kalit, 'margin:8px auto 0;width:max-content;background:#f3b53a;color:#0a2a4d;font-weight:900;font-size:27px;letter-spacing:-.6px;padding:9px 18px;border-radius:10px');
      const v = el(a, 'vz-v', C.vada, 'margin-top:18px;color:#fff6df;font-size:18px');
      const g = cv.getContext('2d');
      const star = (x, y, r, rot) => {
        g.beginPath();
        for (let i = 0; i < 16; i++) {
          const rr = i % 2 ? r * 0.765 : r;
          const an = rot + (i * Math.PI) / 8;
          g[i ? 'lineTo' : 'moveTo'](x + rr * Math.cos(an), y + rr * Math.sin(an));
        }
        g.closePath();
      };
      return {
        dim: 0.45,
        card: 'left:14px;right:14px;border-radius:22px;overflow:hidden;background:#0b3d66',
        draw(t, T) {
          q(t, T);
          const u = t - T;
          g.setTransform(3, 0, 0, 3, 0, 0);
          g.fillStyle = '#0b3d66';
          g.fillRect(0, 0, 332, 320);
          const st = 33.2;
          for (let j = 0; j <= 10; j++)
            for (let i = 0; i <= 10; i++) {
              const x = i * st;
              const y = j * 32;
              const edge = Math.min(i, 10 - i, j, 10 - j);
              if (edge > 0) continue; // naqsh faqat hoshiyada, matn toza fonda
              const m = out((t - 0.05 - (i + j) * 0.03) / 0.45);
              g.fillStyle = (i + j) % 2 ? '#13a5ad' : '#f3b53a';
              star(x, y, 21 * m, (1 - m) * 1.6 + t * 0.12);
              g.fill();
              g.fillStyle = '#0b3d66';
              star(x, y, 11.5 * m, -t * 0.12);
              g.fill();
              g.fillStyle = '#fff6df';
              star(x, y, 5 * m, 0);
              g.fill();
            }
          show(l1, out(u / 0.3));
          show(b, back((u - 0.12) / 0.4));
          show(l2, out((u - 0.5) / 0.3));
          const m = back((u - 0.7) / 0.4);
          const beat = 1 + 0.06 * Math.max(0, Math.sin((u - 1.4) * 5)) * (u > 1.4 ? 1 : 0);
          k.style.opacity = clamp((u - 0.7) * 5);
          k.style.transform = `scale(${(0.6 + 0.4 * m) * beat})`;
          show(v, back((u - 1.5) / 0.4));
        },
      };
    },
  };

  let sounded = 0;
  function overlay(t) {
    // ilgak
    const ho = t < 2.6 ? 1 : 1 - clamp((t - 2.6) / 0.25);
    hook.style.opacity = ho;
    hook.style.transform = `scale(${0.9 + 0.1 * back(t / 0.3 + 0.35)})`;
    // chaqiriq
    const C = cta();
    const u = t - C.boshlanish;
    const total = C.savol_davomi + C.javob_davomi;
    const on = u >= 0 && u < total;
    box.style.display = on ? '' : 'none';
    dim.style.background = '#070a18';
    dim.style.opacity = on ? parts.dim * Math.min(clamp(u / 0.25), clamp((total - u) / 0.25)) : 0;
    if (!on) return;
    if (parts.card) box.style.cssText += ';' + parts.card;
    const k = Math.min(out(u / 0.3), clamp((total - u) / 0.22));
    box.style.opacity = clamp(k * 1.5);
    box.style.transform = `scale(${0.93 + 0.07 * k})`;
    parts.draw(u, C.savol_davomi);
    const at = ac.currentTime;
    if (sounded === 0) {
      sounded = 1;
      [523, 784].forEach((f, i) => note(f, at + i * 0.1, 0.35, 'triangle', 0.16));
    }
    if (sounded === 1 && u > C.savol_davomi + 0.65) {
      sounded = 2;
      for (let i = 0; i < 9; i++) note(523 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16, 19][i] / 12), at + i * 0.09, 0.14, 'triangle', 0.09);
    }
  }

  // ------------------------------------------------ yasash.mjs shu yerdan boshqaradi
  let game;
  let rec0 = 0;
  let endAt = 0;
  function step(ms) {
    now += ms;
    for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (t.at > now || !timers.has(id)) continue;
      if (t.every) t.at += t.every;
      else timers.delete(id);
      t.f(...t.a);
    }
    const r = [...rafs.values()];
    rafs.clear();
    for (const f of r) f(now);
    for (const a of document.getAnimations()) {
      if (!anims.has(a)) {
        a.pause();
        anims.set(a, now - ms);
      }
      const ct = now - anims.get(a);
      const end = a.effect?.getComputedTiming().endTime ?? Infinity;
      if (ct >= end) a.finish();
      else a.currentTime = ct;
    }
  }
  window.__vz = {
    seed: (n) => (s = n * 2654435761),
    pump: step,
    loaded: () => !!window.__app && (!location.search.includes('ball') || !!window.__app.puTex),
    async start(id, n, uslub, ilgak) {
      game = G[id];
      await game.start(n);
      build(uslub, ilgak);
    },
    ready: () => game.ready(),
    begin(n) {
      rec0 = audio0 = now;
      music(n);
    },
    /** Bitta kadr. true — video tugadi. */
    frame(ms) {
      const t = (now - rec0) / 1000;
      if (!endAt && (game.tick(t) || t > game.max)) endAt = Math.max(t + game.tail, ctaEnd() + 1, window.__SOZ.MIN || 0);
      step(ms);
      overlay(t);
      return endAt > 0 && t >= endAt;
    },
    time: () => (now - rec0) / 1000,
    async wav(sec) {
      const buf = await ac.startRendering();
      const n = Math.floor(sec * 44100);
      const L = buf.getChannelData(0);
      const R = buf.getChannelData(1);
      const pcm = new Int16Array(n * 2);
      for (let i = 0; i < n; i++) {
        const f = Math.min(1, (n - i) / 26000);
        pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * f * 32767;
        pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * f * 32767;
      }
      const u8 = new Uint8Array(pcm.buffer);
      let o = '';
      for (let i = 0; i < u8.length; i += 32768) o += String.fromCharCode(...u8.subarray(i, i + 32768));
      return btoa(o);
    },
  };
})();
