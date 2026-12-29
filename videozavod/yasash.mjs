/* Video yasash va kanalga yuborish.
   node yasash.mjs                      — navbatdagi video, videozavod/chiqish/ ga saqlanadi
   node yasash.mjs --til=ru             — shu tildagi video (bo'lmasa: Toshkentda 12:00 gacha ru, keyin uz)
   node yasash.mjs --yubor --til=uz     — shu tilning vaqtini (sozlama.mjs) kutib, kanalga yuboradi (GitHub Actions)
   node yasash.mjs --server=https://oyinmarkaz.duckdns.org --til=ru
                                        — serverga yuklaydi, kanalga server o'zi aniq vaqtda joylaydi (GitHub Actions)
                                          --darhol bilan: server vaqtni kutmay darhol joylaydi
   --oyin=ball --raqam=3 --uslub=izoh   — qo'lda tanlash;  --kadr=1,16,19 — faqat rasmlar */
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import * as SOZ from './sozlama.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT = join(HERE, '../client');
const OUT = join(HERE, 'chiqish');
mkdirSync(OUT, { recursive: true });
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const FPS = 30;

// ---------------------------------------------------------------- qaysi video
const tosh = new Date(Date.now() + 5 * 3600e3);
const til = arg.til || (tosh.getUTCHours() < 12 ? 'ru' : 'uz');
const T = SOZ.TILLAR[til];
if (!T) throw new Error(`Bunday til yo'q: ${til}. Bor: ${Object.keys(SOZ.TILLAR).join(', ')}`);
const SERVER = arg.server ? String(arg.server).replace(/\/+$/, '') : '';
// --vaqt yoki --vaqt=HH:MM; server rejimida navbat kuni har doim shu tilning vaqti bo'yicha
const VAQT = arg.vaqt === true || (SERVER && !arg.vaqt) ? T.vaqt : arg.vaqt;
const sekund = (d) => d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
const vaqtSek = VAQT ? VAQT.split(':').reduce((a, x, i) => a + Number(x) * (i ? 60 : 3600), 0) : 0;
// 23:30 da boshlangan ertalabki video ertangi kunga tegishli (navbat kun bo'yicha)
const ertaga = VAQT && vaqtSek - sekund(tosh) < -12 * 3600 ? 1 : 0;
const SANA = new Date(tosh.getTime() + ertaga * 864e5).toISOString().slice(0, 10); // video chiqadigan kun
const kun = Math.floor(tosh.getTime() / 864e5) + ertaga - 20810; // 2026-12-23 dan beri; har tilda kuniga 1 video
const NAV = T.navbat;
const oyin = arg.oyin || NAV[kun % NAV.length];
if (!T.oyinlar[oyin]) throw new Error(`Bunday o'yin yo'q: ${oyin}. Bor: ${Object.keys(T.oyinlar).join(', ')}`);
// shu o'yinning nechanchi videosi: daraja shundan olinadi, takrorlanmaydi
const per = NAV.filter((x) => x === oyin).length || 1;
let nth = Math.floor(kun / NAV.length) * per + NAV.slice(0, kun % NAV.length).filter((x) => x === oyin).length;
if (arg.raqam !== undefined) nth = Number(arg.raqam);
const tilNo = Object.keys(SOZ.TILLAR).indexOf(til);
const uslub = arg.uslub || SOZ.USLUBLAR[(kun + tilNo + Math.floor(kun / SOZ.USLUBLAR.length)) % SOZ.USLUBLAR.length];
const O = T.oyinlar[oyin];
const ilgak = O.ilgak[nth % O.ilgak.length];
const CHAQIRIQ = { boshlanish: SOZ.CHAQIRIQ_BOSHLANISHI, ...T.chaqiriq };
const OVOZ = join(HERE, T.ovoz);
console.log(`🎬 [${til} · ${SANA}] ${O.nom} · ${nth}-video · uslub: ${uslub}`);

// ---------------------------------------------------------------- o'yin kodiga faqat video uchun tuzatishlar (fayllar o'zgarmaydi)
const PATCH = [
  [/games\/(ball|minora|qizil-top|davlat|xazina)\/index\.ts$/, /(const (\w+) = new \w+\(ctx\);)/, '$1 (window as any).__app = $2;'],
  [/ball\/index\.ts$/, 'Math.min(window.devicePixelRatio || 1, 2)', '3'],
  [/ball\/config\.ts$/, /BALL_R = [\d.]+/, 'BALL_R = 4.4'],
  [/ball\/config\.ts$/, /QUALITY_CAPS = \[[^\]]+\]/, 'QUALITY_CAPS = [260, 260, 260, 260]'],
  [/ball\/config\.ts$/, /DROP_EVERY = \d+/, 'DROP_EVERY = 7'],
  [/ball\/config\.ts$/, /POWERUP_FALL_SPEED = \d+/, 'POWERUP_FALL_SPEED = 170'],
  [/ball\/game\/PowerUps\.ts$/, /weight: \d+, few: \d+, many: \d+/g, (m, off, src) => {
    const lab = /label: '([^']+)'[^{]*$/.exec(src.slice(0, off))?.[1];
    const w = { '+3': 50, '×3': 50 }[lab] ?? 0;
    return `weight: ${w}, few: ${w}, many: ${w}`;
  }],
  [/ball\/game\/Balls\.ts$/, 'scaleY: scale }', 'scaleY: scale, tint: [0xffffff, 0xffe27a, 0x9be8ff, 0xffb3d1][i % 4] }'],
  [/shared\/audio\.ts$/, /tone\(700 \+ Math\.random\(\) \* 900, 0\.05, 'square', 0\.08\);/,
    `const w = window as any; w.__k = (w.__k ?? 0) + 1; const P = [0, 2, 4, 7, 9]; const k = w.__k % 20;
     tone(392 * Math.pow(2, (P[k % 5] + 12 * Math.floor(k / 5)) / 12), 0.16, 'triangle', 0.17);`],
];
const plugin = {
  name: 'videozavod',
  enforce: 'pre',
  transform(code, id) {
    const f = id.split('?')[0].replaceAll('\\', '/');
    for (const [file, from, to] of PATCH) {
      if (!file.test(f)) continue;
      const next = code.replace(from, to);
      if (next === code) throw new Error(`videozavod: ${f} o'zgargan, tuzatish topilmadi: ${from}`);
      code = next;
    }
    return code;
  },
};

// ---------------------------------------------------------------- yozish
async function yasa() {
  const req = createRequire(join(CLIENT, 'package.json'));
  const vitePkg = req.resolve('vite/package.json');
  const { createServer } = await import(pathToFileURL(join(dirname(vitePkg), 'dist/node/index.js')).href);
  const vite = await createServer({
    root: CLIENT, configFile: false, logLevel: 'warn', plugins: [plugin],
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
    optimizeDeps: { include: ['pixi.js'] },
    cacheDir: join(OUT, '.vite'),
  });
  await vite.listen();
  const url = `http://127.0.0.1:${vite.httpServer.address().port}`;

  const font = (pkg, name, sub) =>
    `@font-face{font-family:'${name}';font-weight:200 900;src:url(data:font/woff2;base64,${readFileSync(join(HERE, `node_modules/@fontsource-variable/${pkg}/files/${pkg}-${sub}-wght-normal.woff2`)).toString('base64')}) format('woff2');unicode-range:${sub === 'latin' ? 'U+0000-02FF,U+2000-22FF' : 'U+0400-04FF'}}`;
  const FONT = ['latin', 'cyrillic'].map((x) => font('manrope', 'Manrope Variable', x) + font('unbounded', 'Unbounded Variable', x)).join('');

  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, hasTouch: true, locale: 'uz' });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.route((u) => u.hostname !== '127.0.0.1' || u.pathname.startsWith('/api'), (r) => r.abort());
    await page.addInitScript(`window.__SOZ=${JSON.stringify({ CHAQIRIQ, BOT: SOZ.BOT, MIN: SOZ.ENG_KAMI[oyin] ?? 0 })};window.__FONT=${JSON.stringify(FONT)};`);
    await page.addInitScript({ path: join(HERE, 'sahifa.js') });
    const id = oyin;
    await page.goto(`${url}/?game=${id}`, { waitUntil: 'load' });
    const pump = async (cond, what) => {
      for (let i = 0; i < 600; i++) {
        if (await page.evaluate(cond)) return;
        await page.evaluate(() => window.__vz.pump(16));
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`${what} ochilmadi. ${errs.join(' | ')}`);
    };
    await pump(() => window.__vz.loaded(), 'O‘yin');
    await page.evaluate(([n]) => window.__vz.seed(n + 11), [nth]);
    await page.evaluate(([a, b, c, d]) => window.__vz.start(a, b, c, d), [id, nth, uslub, ilgak]);
    await pump(() => window.__vz.ready(), 'Daraja');
    await page.evaluate(() => document.fonts.ready.then(() => Promise.all(['800 20px "Unbounded Variable"', '700 20px "Manrope Variable"'].map((f) => document.fonts.load(f, 'Aa')))));
    await page.evaluate((n) => window.__vz.begin(n), nth);

    const cdp = await page.context().newCDPSession(page);
    const shot = async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: 360, height: 640, scale: 3 } })).data, 'base64');
    const name = `${til}-${oyin}-${nth}-${uslub}`;

    if (arg.kadr) {
      const at = String(arg.kadr).split(',').map(Number);
      let done = false;
      while (at.length && !done) {
        done = await page.evaluate((ms) => window.__vz.frame(ms), 1000 / FPS);
        if ((await page.evaluate(() => window.__vz.time())) >= at[0]) writeFileSync(join(OUT, `${name}-${at.shift()}s.jpg`), await shot());
      }
      console.log('tugadi', await page.evaluate(() => window.__vz.time()), errs);
      return null;
    }

    const tmp = join(OUT, name + '.tmp.mp4');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = once(ff, 'close');
    let n = 0;
    for (let done = false; !done; n++) {
      done = await page.evaluate((ms) => window.__vz.frame(ms), 1000 / FPS);
      if (!ff.stdin.write(await shot())) await once(ff.stdin, 'drain');
      if (n % 300 === 0) console.log(`  ${Math.round(n / FPS)} s`);
    }
    ff.stdin.end();
    if ((await closed)[0] !== 0) throw new Error('ffmpeg xatosi');
    const pcm = join(OUT, name + '.pcm');
    writeFileSync(pcm, Buffer.from(await page.evaluate((s) => window.__vz.wav(s), n / FPS), 'base64'));
    const file = join(OUT, name + '.mp4');
    // ovoz CHAQIRIQ_BOSHLANISHI soniyasidan; u gapirganda o'yin tovushlari pasayadi
    const ms = Math.round(CHAQIRIQ.boshlanish * 1000);
    const fx = `[2:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}:all=1,apad,asplit[v1][v2];` +
      '[1:a][v1]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[o];' +
      '[o][v2]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-15:TP=-1.5,aresample=44100[a]';
    const mux = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', pcm, '-i', OVOZ,
      '-filter_complex', fx, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', file], { stdio: 'inherit' });
    if ((await once(mux, 'close'))[0] !== 0) throw new Error('ffmpeg ovoz xatosi');
    if (errs.length) console.log('Sahifa ogohlantirishlari:', errs.join(' | '));
    console.log(`✅ ${file} · ${(n / FPS).toFixed(1)} s`);
    return { file, sec: Math.round(n / FPS) };
  } finally {
    await browser.close();
    await vite.close();
  }
}

// ---------------------------------------------------------------- yuborish
const TG = process.env.TG_API || 'https://api.telegram.org';
async function tg(method, form) {
  for (let i = 0; ; i++) {
    let r;
    try {
      r = await (await fetch(`${TG}/bot${process.env.BOT_TOKEN}/${method}`, { method: 'POST', body: form() })).json();
    } catch (e) {
      // e.message ichida URL (token) bo'lishi mumkin — faqat sabab kodi chiqariladi
      r = { ok: false, description: `tarmoq xatosi (${e.cause?.code || e.cause?.name || e.name})` };
      console.log(`  ${method}: ${r.description}, qayta urinaman…`);
      if (method === 'sendVideo') throw new Error('sendVideo: tarmoq uzildi. Takror yuborilmadi (ikki marta tushmasin), kanalni tekshir.');
    }
    if (r.ok) return r.result;
    if (i >= 3 || (r.error_code && r.error_code !== 429 && r.error_code < 500)) throw new Error(`Telegram ${method}: ${r.description}`);
    await new Promise((x) => setTimeout(x, (r.parameters?.retry_after ?? 5) * 1000));
  }
}
const fd = (o) => () => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) Array.isArray(v) ? f.append(k, ...v) : f.append(k, String(v));
  return f;
};

if (arg.yubor && !process.env.BOT_TOKEN) throw new Error('BOT_TOKEN yo‘q: GitHub → Settings → Secrets and variables → Actions → New repository secret');
if (arg.yubor) {
  // 10 daqiqa render qilishdan oldin bot kanalga yoza olishini bilib olamiz
  const me = await tg('getMe', fd({}));
  const m = await tg('getChatMember', fd({ chat_id: SOZ.KANAL, user_id: me.id }));
  if (m.status !== 'administrator' || m.can_post_messages === false) throw new Error(`@${me.username} ${SOZ.KANAL} kanalida admin emas yoki xabar yozish huquqi yo‘q`);
}
// ---------------------------------------------------------------- server rejimi
// secret'ga tasodifan bo'sh joy, yangi qator yoki qo'shtirnoq tushib qolsa ham ishlasin
const TOKEN = (process.env.BOT_TOKEN || '').trim().replace(/^["']|["']$/g, '').trim();
process.env.BOT_TOKEN = TOKEN;
const KEY = TOKEN ? createHmac('sha256', TOKEN).update('videozavod').digest('hex') : '';
// tokenning o'zi emas — faqat solishtirish uchun qisqa iz (bot ID + sha256 boshi)
const izi = () => `bot ${TOKEN.split(':')[0]}, uzunligi ${TOKEN.length}, sha256 ${createHash('sha256').update(TOKEN).digest('hex').slice(0, 8)}`;
const q = `til=${til}&sana=${SANA}`;
if (SERVER) {
  if (!KEY) throw new Error('BOT_TOKEN yo‘q (server kaliti shundan olinadi)');
  if (!arg.darhol) {
    const r = await fetch(`${SERVER}/api/vz/holat?${q}`, { headers: { 'X-VZ-Key': KEY } });
    if (!r.ok) throw new Error(`Server: holat ${r.status} ${(await r.text()).slice(0, 200)}${r.status === 401 ? ` — GitHub'dagi BOT_TOKEN: ${izi()}` : ''}`);
    if ((await r.json()).bor) {
      console.log(`ℹ️ ${SANA} ${til} videosi serverda allaqachon bor — yasalmadi.`);
      process.exit(0);
    }
  }
}
const v = await yasa();
if (v && SERVER) {
  const meta = { caption: `🎬 ${til.toUpperCase()} · ${O.nom} · ${v.sec} s · uslub: ${uslub}`, tavsif: T.matn(O), fname: `gamebozor-${til}-${oyin}-${nth}.mp4` };
  const r = await fetch(`${SERVER}/api/vz/upload?${q}&sec=${v.sec}${arg.darhol ? '&darhol=1' : ''}`, {
    method: 'PUT',
    headers: { 'X-VZ-Key': KEY, 'X-VZ-Meta': Buffer.from(JSON.stringify(meta)).toString('base64'), 'Content-Type': 'video/mp4' },
    body: readFileSync(v.file),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 409) console.log(`ℹ️ ${SANA} ${til} videosi serverda allaqachon bor.`);
  else if (!r.ok) throw new Error(`Server: yuklash ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  else console.log(`📤 Serverga yuklandi. Kanalga joylanadi: ${j.vaqt ?? 'darhol'}`);
}
if (v && arg.yubor) {
  if (VAQT) {
    let wait = vaqtSek - sekund(new Date(Date.now() + 5 * 3600e3));
    if (wait < -12 * 3600) wait += 24 * 3600; // 23:30 da boshlandi, 06:00 ertaga
    if (wait > 0 && wait < 7 * 3600) {
      console.log(`⏳ ${VAQT} gacha ${Math.round(wait / 60)} daqiqa kutyapman`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    } else if (wait < -15 * 60) console.log(`⚠️ ${VAQT} dan ${Math.round(-wait / 60)} daqiqa kechikdi (GitHub kech boshladi)`);
  }
  const tavsif = T.matn(O);
  const blob = new Blob([readFileSync(v.file)], { type: 'video/mp4' });
  await tg('sendVideo', fd({ chat_id: SOZ.KANAL, video: [blob, `gamebozor-${til}-${oyin}-${nth}.mp4`], width: 1080, height: 1920, duration: v.sec, supports_streaming: true, caption: `🎬 ${til.toUpperCase()} · ${O.nom} · ${v.sec} s · uslub: ${uslub}` }));
  await tg('sendMessage', fd({ chat_id: SOZ.KANAL, text: tavsif, link_preview_options: '{"is_disabled":true}' })); // alohida: nusxalash oson
  console.log(`📤 ${SOZ.KANAL} ga yuborildi`);
}
