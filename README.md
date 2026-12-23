# O'yin Markaz — Telegram ichidagi o'yinlar

**O'ynash: [@GamebozorBot](https://t.me/GamebozorBot)** — botni oching va "🎮 O'yinlar" tugmasini bosing. Hech narsa yuklab olinmaydi.

| Ball ×3 Breakout | Samarqand Xazinasi | Shaxmat |
|:---:|:---:|:---:|
| <img src="docs/screens/02-ball.png" width="230" alt="Ball ×3 Breakout"> | <img src="docs/screens/04-xazina-registon.png" width="230" alt="Samarqand Xazinasi"> | ♞ |
| Bonuslarni ushlab, to'plarni yuzlabga ko'paytiring va g'ishtlarni buzing. 30 daraja. | Registon va Buxoro fonida match-3: toshlar, sandiqlar, zanjirlar. 30 daraja. | Botga qarshi (5 daraja) yoki do'st bilan online. |

Ko'p o'yinlarda kunlik challenge va reyting bor. Natijalar Telegram akkauntingizga bog'lanadi.


---

## 🛠 O'yin yaratish (v3): Bepul / O'rta / Pro — faqat Telegram Stars

Foydalanuvchi Mini App'da **Yaratish** bo'limiga kiradi va o'z o'yinini yasaydi. Daromad — faqat Stars.
Reklama ulushini foydalanuvchilarga to'lash va akkaunt bozori **yo'q**.

| Tarif | Narx | Qanday | Dvigatellar | Chegara |
|---|---|---|---|---|
| Bepul | 0⭐ | forma + 20 shablon, **AI yo'q** | Viktorina, Yuguruvchi, To'p-g'isht, Minora | 5 level / 10 savol, 3 faol o'yin, katta belgi |
| O'rta | 129⭐ | tavsif → AI JSON (chek $0.15) | + Platformer, Xazina labirinti | 15 level / 30 savol, reyting, 2 tahrir / 7 kun |
| Pro | 599⭐ | tavsif → AI JSON (chek $1.50) | + Sarguzasht (dialog, buyum, boss, 3 final) | 40 level, belgisiz, navbatsiz, 5 tahrir / 30 kun |

Qo'shimchalar: tahrir 25⭐, katta tahrir 79⭐, +10 level 49⭐, belgini olish 49⭐, qahramonlar 49⭐, reyting 79⭐, TOP 50⭐/7 kun.
Narx yoki limitni o'zgartirish — **faqat `server/app/tiers.py`** (Mini App o'zi serverdan oladi).

**Nega "vibe-coder" limitni oshirib yubora olmaydi:** AI kod yozmaydi — faqat tayyor dvigatelning JSON sozlamasini
to'ldiradi (`server/app/ugc_schema.py`); har bir javob validator va moderatsiyadan o'tadi; `max_tokens` chekdan
hisoblanadi; kunlik/oylik AI limiti (`AI_DAILY_LIMIT`, `AI_MONTHLY_LIMIT`) tugasa generatsiya to'xtaydi va Stars qaytadi.

### Yangilash (serverda bir marta)

```bash
cd ~/games-hub
# 1) server/.env ga yangi qatorlar (namuna: server/.env.example): ANTHROPIC_API_KEY, ADMIN_IDS, AI_DAILY_LIMIT, ...
nano server/.env
# 2) kod, testlar, build, qayta ishga tushirish
bash deploy/update.sh
# 3) nginx: /api/ugc/ uchun kattaroq so'rov (bir marta)
bash deploy/nginx-ugc.sh
```

Qo'lda qilinadiganlar:
- **console.anthropic.com → Limits**: oylik limit $5 (keyin $30). Bu — kodga qo'shimcha ikkinchi himoya.
- **Telegram Affiliate (15%)**: Telegram ilovasida botning profili → Edit (Tahrirlash) → Affiliate Program →
  komissiya 15%, muddat — cheksiz. Hisob-kitobni Telegram o'zi qiladi.
- **Zaxira kanali** (ixtiyoriy): yopiq kanal → botni admin qil → ID'sini `BACKUP_CHAT_ID` ga yoz.
  Bo'sh qolsa, har kuni 03:00 dagi zaxira nusxa kuzatuv kanaliga (yoki adminlarga) boradi.

### Admin buyruqlari (botda)

| Buyruq | Nima qiladi |
|---|---|
| `/hisobot` | kunlik hisobot (+ o'yin yaratish: tushum, AI xarajati, marja, refund) — har kuni 09:00 da o'zi keladi |
| `/ai` | bugungi/oylik AI xarajati va bonus byudjeti |
| `/flag` · `/flag preview off` | funksiyalarni yoqish/o'chirish: generation, preview, pro, rewards, catalog, gifts, ads |
| `/taqiq qosh <so'z> [uz_lat\|uz_kir\|ru]` · `/taqiq ochir <so'z>` · `/taqiq royxat` | taqiqlangan so'zlar (`*` — o'zak) |
| `/buyurtma [raqam\|user_id]` | oxirgi buyurtmalar |
| `/refund <raqam>` | Stars'ni qaytarish (o'yin yopiladi) |
| `/kredit <user_id> <edit\|medium\|pro\|addon\|discount30> [soni]` | kredit berish |
| `/golib <o'yin_id>` | "Hafta o'yini": Pro kredit (+ `gifts` yoqilgan bo'lsa — Telegram gift) |
| `/yashir <o'yin_id>` | o'yinni butunlay yopish |
| Katalog so'rovi | adminlarga ✅ / ❌ / 🗑 tugmalari bilan keladi |

Foydalanuvchi buyruqlari: `/start`, `/lang`, `/terms`, `/privacy`, `/paysupport`.

Testlar: `cd server && python -m tests.test_ugc` (haqiqiy AI va Telegram'siz).

---

## Dasturchilar uchun

### O'yin Markaz — bitta bot, bitta Mini App, ichida bir nechta o'yin

Foydalanuvchi botda **🎮 O'yinlar** tugmasini bosadi → katalog ochiladi → o'yinni tanlaydi.
Har bir o'yin alohida JS fayl bo'lib, **faqat tanlanganda** yuklanadi (katalog ~5 KB, darhol ochiladi).
O'yinlar:
- **Ball ×3 Breakout** — to'plarni ko'paytirib g'isht buzish (PixiJS/WebGL, ~105 KB).
- **Shaxmat** — to'liq qoidalar, 5 darajali bot (Web Worker'da), bitta telefonda ikki kishi, do'st bilan online (DOM + SVG).
- **Qizil To'p** — retro platformer: 24 daraja, 6 olam (shahar, g'or, suv osti, batut bog'i, muz, vulqon) (Canvas 2D).
- **Minora** — siljuvchi bloklar: shahar → bulutlar → koinot (Canvas 2D).
- **Penalti** — zarba (surish) + darvozabon (bosish), 4 liga × 3 o'yin (Canvas 2D).
- **Bu qaysi davlat?** — bayroq, xarita silueti, poytaxt; 102 davlat, 4 hudud (DOM + SVG).
- **Samarqand Xazinasi** — match-3: 30 daraja (Registon, Buxoro), sandiq/zanjir, maxsus toshlar, 4 ta bepul yordamchi (Canvas 2D).

```
games-hub/
├─ client/                     Mini App (TypeScript + Vite)
│  ├─ .env.example             ✏️ ochiq sozlamalar (bot havolasi)
│  └─ src/
│     ├─ main.ts               KATALOG: o'yinlar ro'yxati, ochish/yopish, deep-link
│     ├─ shared/               hamma o'yinga umumiy: telegram, api, ovoz, saqlash, UI, stil
│     └─ games/
│        ├─ types.ts           o'yin "shartnomasi": mount() / destroy() / onHide()
│        ├─ registry.ts        ← YANGI O'YIN SHU YERGA QO'SHILADI
│        ├─ ball/              Ball ×3 Breakout (PixiJS/WebGL)
│        ├─ shaxmat/           Shaxmat: logic.ts — qoidalar, ai.ts — bot, ai.worker.ts, index.ts — ekran
│        └─ logos.ts           katalog uchun SVG logolar (Ball, Qizil To'p, Shaxmat)
├─ server/                     bitta bot + bitta API (Python: aiogram 3, aiohttp, SQLite)
│  ├─ .env.example             ✏️ MAXFIY sozlamalar (token)
│  ├─ app/games.py             ← har o'yinning natija tekshiruv qoidalari
│  └─ tests/test_api.py
└─ deploy/                     nginx, systemd (gamehub.service), setup.sh, update.sh
```

---

## 🔐 O'zing to'ldiradigan maxfiy va shaxsiy ma'lumotlar

Kodda **hech qanday token yo'q**. Faqat shu 2 ta faylni o'zing yaratib, to'ldirasan:

### 1) `server/.env` — MAXFIY (GitHub'ga yuklanmaydi)

```bash
cd server
copy .env.example .env        # Linux: cp .env.example .env
```

| Qator | Nima yoziladi | Qayerdan olinadi |
|---|---|---|
| `BOT_TOKEN=` | Yangi botning tokeni | @BotFather → `/newbot` (yoki `/mybots` → API Token) |
| `WEBAPP_URL=` | `https://sening-subdomen.duckdns.org` (oxirida `/` yo'q) | DuckDNS'da yangi subdomen |
| `ADMIN_IDS=` | O'z Telegram ID'ing (vergul bilan bir nechta) | @userinfobot |

### 2) `client/.env` — ochiq (brauzerga boradi, token YOZILMAYDI)

```bash
cd client
copy .env.example .env        # Linux: cp .env.example .env
```

| Qator | Nima yoziladi |
|---|---|
| `VITE_BOT_APP_URL=` | `https://t.me/<bot_username>/app` (pastdagi BotFather 3-qadamdan keyin) |
| `VITE_CHOYXONA_URL=` | `https://t.me/BuraKartaBot` — katalogdagi Choyxona kartochkasi (bo'sh = ko'rinmaydi) |
| `VITE_APP_NAME=` | Katalog nomi (ixtiyoriy) |

> ⚠️ `.env` fayllar `.gitignore` da — `git add .` qilsang ham GitHub'ga ketmaydi. Tokenni chatga, skrinshotga, kodga yozma.
> Token tasodifan oshkor bo'lsa: @BotFather → `/revoke` → yangisini `server/.env` ga yoz.

---

## 1. Kompyuterda ishga tushirish (VS Code)

Kerak: Node.js 20+, Python 3.11+.

```bash
# 1-terminal — server (token bo'lmasa ham ishlaydi: faqat API, bot o'chiq)
cd server
python -m venv .venv
.venv\Scripts\activate                  # Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
#   server/.env da lokal sinov uchun: DEV_ALLOW_NO_AUTH=1
python -m tests.test_api
python main.py

# 2-terminal — Mini App
cd client
npm install
npm run dev
```

`http://localhost:5173` — katalog. `http://localhost:5173/?game=ball` — to'g'ridan-to'g'ri Ball.
Telefonda: bitta Wi-Fi'da `npm run dev` ko'rsatgan `Network: http://192.168.x.x:5173` manzilni och.

Dev rejimida brauzer konsolida (Ball ochiq paytda):
```js
__game.autopilot = true   // o'zi o'ynaydi — reklama videosi yozish uchun
__game.apply(1)           // ×3 bonus (0 = +3, 2 = kengaytirish, 3 = olov, 4 = jon)
```

## 2. BotFather sozlamalari (yangi bot)

1. `/newbot` → nom va username → **token** → `server/.env`.
2. `/mybots` → bot → **Bot Settings → Configure Mini App → Enable Mini App** → URL: `WEBAPP_URL` dagi manzil.
   Bu "Main Mini App" — bot profilida katta **Launch** tugmasi chiqadi.
3. `/newapp` → shu bot → sarlavha, tavsif, rasm (640×360) → URL: o'sha manzil → qisqa nom: **`app`**.
   Havola: `https://t.me/<bot>/app` → `client/.env` dagi `VITE_BOT_APP_URL`.
4. To'g'ridan-to'g'ri o'yin havolalari (reklama uchun):
   - `https://t.me/<bot>/app?startapp=ball` — darhol Ball
   - `https://t.me/<bot>/app?startapp=ball_daily` — Ball kunlik challenge

Menyu tugmasi (🎮 O'yinlar) va buyruqlar (`/start`, `/top ball`, admin uchun `/stats`) bot ishga tushganda avtomatik o'rnatiladi.

## 3. Serverga joylash (bot-server)

Band portlar: 8080 Gamebozor, 8088 Uzumbot, 3001 Choyxona → bu loyiha **8090**.

```bash
cd ~ && git clone <repo> games-hub && cd games-hub
cp client/.env.example client/.env && nano client/.env            # VITE_BOT_APP_URL
DOMAIN=sening-subdomen.duckdns.org bash deploy/setup.sh            # 1-marta server/.env yaratadi va to'xtaydi
nano server/.env                                                   # BOT_TOKEN, ADMIN_IDS
DOMAIN=sening-subdomen.duckdns.org bash deploy/setup.sh            # to'liq o'rnatish
```

Yangilash: `bash deploy/update.sh` (test yoki build o'tmasa — eski versiya ishlashda qoladi).
Loglar: `journalctl -u gamehub -f`. RAM: ~160 MB (`MemoryMax=250M`).

> Agar shu bot avval `ball-breakout` sifatida o'rnatilgan bo'lsa: `sudo systemctl disable --now breakout`
> va `sudo rm /etc/nginx/sites-enabled/breakout` — aks holda bitta token ikki joyda ishlab, "Conflict" xatosi chiqadi.

## 4. Yangi o'yin qo'shish (4 qadam)

1. `client/src/games/<nom>/index.ts` — `mount(ctx)` funksiyasini eksport qil, u `{ destroy(), onHide() }` qaytarsin
   (namuna: `games/ball/index.ts`). Canvas'ni `ctx.stage` ga, ekranlarni `ctx.ui` ga chiz, chiqishda `ctx.exit()`.
2. `client/src/games/registry.ts` — yozuv qo'sh: `load: () => import('./<nom>')`.
3. `server/app/games.py` — `GAMES` ga shu `id` bilan qoidalar (max level, max ball...).
4. Natija yuborish: `api.submitScore({ game: '<nom>', ... })`, reyting: `api.leaderboard('<nom>', ...)`.

Bot tugmalari, `/top <nom>`, reyting va profil yangi o'yinni avtomatik taniydi.

### Ball: daraja davomiyligi (2026-12-01 dagi o'zgarish)

- To'r 87×90 → **61×64** (g'ishtlar ~2 barobar kam, maydon o'lchami o'zgarmagan) — `config.ts` → `CELL`, `GRID_*`.
- Ko'p zarbali g'ishtlar sekinroq oshadi (30-darajada ~35%, avval ~70%) — `levels.ts` → `hp2`, `hp3`.
- Qolgan g'ishtlar 96% da "eriydi" (avval 98,5%) — `WIN_THRESHOLD`. Server 95% dan kamini qabul qilmaydi.
- **Avtomatik yordam**: 8 soniya davomida 3 tadan ko'p to'p bo'lmasa — platformadan o'zi +3 uchadi
  (`HELP_AFTER`, `HELP_MAX_BALLS`). Kafolatlangan +3 bonus har 14 g'ishtda (`POWERUP_PITY`, avval 22).
- Avtopilot bilan o'lchov (30 daraja + kunlik): jami 94 → 46 daqiqa, eng uzun daraja 19,6 → 5,7 daqiqa.

### Ball: 2026-12-01 dagi ikkinchi o'zgarish

- To'r 61×64 → **43×45** (1935 katak; boshlang'ich 87×90 dan 4 barobar kam).
- Bonus **har 10-g'ishtda** tushadi (`DROP_EVERY`) — jami g'ishtlarning o'ndan biri.
- Yangi bonuslar: **→←** taxta kichrayadi (salbiy), **÷2** to'plar yarmi yo'qoladi (salbiy),
  **U (magnit)** — to'plar taxtaga yopishadi, barmoqni qo'yib yuborsang (yoki 8 s dan keyin) hammasi birga uchadi.
  Qaysi bonus tushishi to'plar soniga bog'liq: kam bo'lsa — ko'proq +3/×3, minglab bo'lsa — ko'proq salbiy va magnit.
- Tuzatildi: ×3 dan keyin to'p deyarli gorizontal uchib, devordan-devorga abadiy qolib ketardi; metall to'siq ustidagi
  "tuzoq". Endi yo'nalish chegaralanadi va 4 s hech bir g'ishtga tegilmasa to'plar biroz buriladi.
- Avtopilot bilan: 30 daraja + kunlik jami 46 → 17 daqiqa, eng uzun daraja 5,7 → 1,1 daqiqa.

### Ball: 3-o'zgarish (yirik g'isht, devorlar)

- To'r 43×45 → **25×26** (650 katak; g'isht maydoni ~3 barobar katta, soni ~3 barobar kam).
- **Devor to'siqlar** (`client/src/games/ball/walls.ts`): sinmaydi, g'ishtlarning oldida (taxta tomonda) turadi,
  undan pastdagi g'ishtlar olib tashlanadi — to'p avval devorga uriladi va teshikdan/chetdan o'tishi kerak.
  1-3 darajada yo'q; 13 xil shakl × 5 material (po'lat, bronza, tosh, firuza koshin, qora temir), har darajada boshqacha;
  14-darajadan qalin, 22-dan ikkita shakl. Daraja nomida ko'rinadi (masalan "To'lqin 2 · Devor").
- Avtopilot: 31 daraja jami 27 daqiqa, eng uzuni 2,3 daqiqa, tiqilib qolish yo'q.

### Tik holat

Telegram Mini App telefonni o'zi bura olmaydi. Shuning uchun: tik holatda ochilsa — tik holat qulflanadi
(`lockOrientation`); yotiq ochilsa — o'yin pauza va "📱 Telefonni tik holatga buring", burilgach qulflanadi.

## 5. Redmi / Samsung'da sinash

- Telegram Android → Sozlamalar → pastdagi versiya raqamini uzoq bos (2 marta) → **Enable WebView Debug**.
- Kompyuter Chrome → `chrome://inspect` → Mini App → konsol, FPS.
- Ball FPS past bo'lsa to'plar chegarasini o'zi kamaytiradi (3000 → 1600 → 800 → 400) va eslab qoladi.

## 6. Xavfsizlik

- Har bir API so'rovi Telegram `initData` HMAC imzosi bilan tekshiriladi.
- Natijalar o'yin qoidalari bo'yicha tekshiriladi (`games.py`) + rate-limit. O'yinlar telefonda ishlagani uchun 100% himoya yo'q —
  pulli mukofot bo'lsa, server tomonda qayta o'ynatib tekshirish kerak bo'ladi.
- Serverda `DEV_ALLOW_NO_AUTH=1` bo'lsa, `setup.sh` o'rnatishni to'xtatadi.

## 7. Kuzatuv: muammoni foydalanuvchidan oldin bilish

**Mini App xatolari.** `client/index.html` boshidagi kichik skript telefonda yuz bergan har qanday xatoni serverga yuboradi
(`POST /api/log`): JS xatosi, fayl yuklanmasligi, Telegram skripti kelmasligi, ilova 12 soniyada ochilmasligi
(bunda foydalanuvchiga "Qayta yuklash" tugmasi chiqadi), API 5xx/tarmoq uzilishi. Ko'rish:
- botda (faqat admin): `/errors` — oxirgi 10 ta xato (kim, telefon turi, Telegram versiyasi, matn); `/stats` — 24 soatdagi soni;
- serverda: `journalctl -u gamehub | grep CLIENT_ERROR`.

**Server kuzatuvi** (`deploy/monitor/`) — har 5 daqiqada (`server-monitor.timer`) tekshiradi va muammo bo'lsa
`ADMIN_IDS` ga shu bot orqali Telegram xabar yuboradi:
xizmatlar to'xtashi/qayta ishga tushishi, loglardagi xatolar, Mini App xatolari, saytlar tashqaridan ochilmasligi,
SSL muddati, xotira va disk. Tuzalganda "✅ Tiklandi" keladi; hal bo'lmagan muammo soatiga ko'pi bilan 1 marta eslatiladi.

```bash
bash deploy/monitor/install.sh          # o'rnatish (bir marta) + sinov xabari
bash deploy/monitor/monitor.sh --test   # hozirgi holatni yuborish
journalctl -u server-monitor -n 20      # kuzatuvning o'z logi
```
Qaysi xizmat/sayt tekshirilishi: `deploy/monitor/monitor.conf`.

## 8. Samarqand Xazinasi (match-3)

- Fayllar: `client/src/games/xazina/` — `logic.ts` (sof mantiq: moslik, maxsus toshlar, tushish, maqsadlar),
  `levels.ts` (30 daraja + kunlik), `art.ts` (toshlar, sandiq, zanjir, Registon/Buxoro fonlari — hammasi kod bilan chiziladi),
  `index.ts` (ekran, animatsiya, boshqaruv).
- Maxsus toshlar: 4 ta qatorda — chiziq (butun qator/ustun), L/T shakl — bomba, 5 ta — "Samarqand yulduzi" (bir rangdagi hammasi).
- Yordamchilar bepul: boshlanishda 🔨3 🔀3 💣3 🪄2; har kuni 🎁 +1 har biridan; darajani birinchi marta 3 yulduz bilan o'tsa — tasodifiy +1.
- Yulduzlar: g'alaba = 1; yurishlarning 20%+ qolsa = 2; 35%+ = 3.
- Qiyinlik botlar bilan o'lchangan (har darajada 60 o'yin): 1-10 — oddiy o'yinchi ~83% yutadi, 11-30 — ~40%.
  Sozlash: `levels.ts` → `build()` (maqsad soni, yurishlar), sandiqlar qatori, zanjirlar soni.
- Dev rejimida konsolda: `__xazina.game` (maydon), `__xazina.app.start(__xazina.levels[17])` — istalgan darajani ochish.

## 9. Minora

- Fayllar: `client/src/games/minora/` — `logic.ts` (siljish, kesish, "Mukammal", kengayish), `art.ts` (koshin bloklar, Samarqand silueti, bulut, oy, sayyora), `index.ts`.
- Sozlash: `logic.ts` → `PERFECT_TOL` (mukammal chegarasi), `WIDEN`, `speedFor()` (tezlik o'sishi).
- Botlarda: oddiy o'yinchi 20-33 qavat, o'rtacha ~50 (bulutlar, samolyot), yaxshi o'yinchi 100+ (koinot).

## 10. Penalti

- Fayllar: `client/src/games/penalty/` — `logic.ts` (ligalar, zarba/sakrash fizikasi, seriya qoidalari), `art.ts` (stadion, to'r, o'yinchilar), `index.ts`.
- Zarba: barmoq to'xtagan joy — nishon; tez surish — kuchli, lekin tarqoq; yoy chizish — qayrilma (+50). Yuqori burchak — "Devyatka" (+100).
- Qiyinlik: `LEAGUES[].keeper` (raqib darvozabon) va `.shooter` (raqib zarbasi). Botlarda g'alaba: Mahalla ~93%, Jahon ~50-60%.
- Haqiqiy klub logotiplari yo'q — faqat shahar/davlat nomi va ranglar.

## 11. Bu qaysi davlat?

- Fayllar: `client/src/games/davlat/` — `data.ts` (102 davlat: o'zbekcha nom, poytaxt, hudud), `logic.ts` (savollar, ochko), `geo.ts` (globus, dunyo xaritasi), `geo.json` (siluetlar + xarita).
- Bayroqlar: `client/public/flags/*.svg` — [flag-icons](https://github.com/lipis/flag-icons) (MIT, litsenziya o'sha papkada).
  Xarita: Natural Earth ([world-atlas](https://github.com/topojson/world-atlas), ochiq ma'lumot).
- Davlat qo'shish: `data.ts` ga qator → `node client/tools/geo-build.mjs …` bilan `geo.json` va bayroqlarni qayta yasash.

## 12. Kuzatuv kanali va kunlik hisobot

- Telegram'da **yopiq kanal** oching → *Administratorlar* → botni qo'shing (xabar yozish huquqi bilan).
  Bot o'zi ulanadi va kanalga "✅ Kuzatuv kanali ulandi" deb yozadi. Ulashni faqat `ADMIN_IDS` dagi odam qila oladi.
- Kanalga keladi: server-monitor ogohlantirishlari (xizmatlar, sayt, SSL, xotira, xatolar) va har kuni **09:00** (Toshkent) da kechagi kun hisoboti.
  Kanal ulanmagan yoki o'chirilgan bo'lsa — xabarlar avvalgidek adminning bot chatiga boradi.
- Hisobot: ilovani ochganlar, o'ynaganlar, yangi va jami foydalanuvchilar, har bir o'yin (kishi · marta), 7 kunlik grafik, Mini App xatolari.
- Bot buyruqlari (faqat admin): `/hisobot` — kecha va bugun hozirgacha, `/kanal` — kanal holati, `/stats`, `/errors`.
- Ma'lumot: `activity` (kim qaysi kuni ilovani ochdi) va `game_plays` (kim qaysi o'yinni necha marta) jadvallari; kanal ID — `server/data/alert_chat`.

## 13. Online xonalar (do'st bilan)

- Server: `server/app/rooms.py` — `POST /api/room` (yaratish), `/api/room/join`, `GET /api/room?id&since` (25 s kutish, long-poll), `POST /api/room/move`.
  Server o'yin qoidalarini bilmaydi: holat — klient JSON'i (≤64 KB); faqat navbat (`turn`) va versiya (`ver`) tekshiriladi.
  Raqib ilovada bo'lmasa — bot unga "⏳ Sening navbating!" + o'yinni ochish tugmasini yuboradi (bir xonadan 2 daqiqada ko'pi bilan 1 marta).
- Klient: `client/src/shared/room.ts` (`Room.create/join`, `listen`, `send`). Havola: `t.me/<bot>/app?startapp=<o'yin>_r<XONA>`.
- Xonalar 14 kundan keyin o'chadi.

## 14. Bilyard 3D

- Fayllar: `client/src/games/bilyard/` — `logic.ts` (fizika, qoidalar, bot), `render.ts` (Three.js sahna), `index.ts`.
- Fizika deterministik: qadamda faqat + − × ÷ √. Online'da zarba yo'nalish vektori bilan yuboriladi va raqib telefonida aynan qayta hisoblanadi.
- Qoidalar (erkin piramida): istalgan shar istalgan luzaga = 1 ochko, 8 ochko — g'alaba. Jarima (biton tushdi / hech narsaga tegmadi): tushgan sharlar va o'yinchining bitta shari stolga qaytadi, raqib bitonni "uy"ga qo'yadi.
- Bot: `BOTS` (Oson/O'rta/Usta) — xato burchagi va eng yaxshi zarbani tanlash ehtimoli.

## 15. Kamonchi 3D

- Fayllar: `client/src/games/kamonchi/` — `logic.ts` (ballistika: og'irlik 3,2 m/s², shamol, ochko; 15 daraja), `scene.ts` (Three.js: dala, Samarqand silueti, nishon, bayroq, kamon), `index.ts`.
- Boshqaruv: bosib turish — kamon tortiladi (0,65 s), barmoqni yurgizish — nishonga olish, qo'yib yuborish — o'q. Uzoq ushlab tursa — qo'l titraydi.
- Darajalar: 18 → 90 m, shamol kuchayadi, 4-darajadan harakatlanuvchi nishon, qovun/havo shari bonuslari (+15). 1–3-darajalarda o'q tushadigan nuqta ko'rsatiladi.
- Duel (online): har biri 5 tadan o'q, shamol ikkalasi uchun bir xil; teng bo'lsa — yana bittadan (ko'pi bilan 3 marta).

## 16. Nard 3D (uzun nard)

- Fayllar: `client/src/games/nard/` — `logic.ts` (qoidalar, yurishlar generatori, bot), `render.ts` (Three.js taxta, donalar, zarlar), `index.ts`.
- Qoidalar: ikkalasi bir yo'nalishda; raqib donasi bor nuqtaga tushib bo'lmaydi; boshdan bir yurishda 1 dona (birinchi yurishda 6-6, 4-4, 3-3 — 2 ta);
  raqibning oldida donasi bo'lmagan 6 talik to'siq taqiqlangan; ikkala zar ishlatilishi shart (bittasi bo'lsa — kattasi); uyga yig'ilgach chiqarish; mars.
- Interfeys yurishlarni bittadan qiladi (`nextMoves`) — har qadam to'liq yurish maksimal bo'lib qolishini tekshiradi; "↶" — yurishni qaytarish, "✓ Tayyor" — tasdiqlash.
- Bot: `BOTS` — pozitsiya bahosi (pip farqi, to'siqlar, boshda qolgan donalar) + tasodif. Online: zar va yurishlar raqib telefonida qayta ko'rsatiladi.

## 17. Qizil To'p — darajalar

- Boshqaruv: telefon klaviaturasi — **4** ◀, **6** ▶, **2/5** sakrash, **1/3** sakrab chapga/o'ngga. Kompyuterda: strelkalar + bo'shliq.
  Chetdan tushib ketayotganda ham 0,12 s ichida sakrash mumkin ("coyote time").
- **24 daraja, 6 olam** (har olamda 4 ta; har olamning o'z foni, plitkasi, effekti va yangi to'sig'i):
  Shahar (tikan, jarlik, ustunlar) → G'or (past tunnel, shiftda tikan, qorong'i) → Suv osti (hovuzlar, suvdagi dushmanlar) →
  Batut bog'i (batut, baland devor, keng jarlik) → Muz tog'lari (sirpanchiq muz) → Vulqon (lava, tez dushmanlar).
  Dushman tezligi va yo'li daraja raqami bilan oshadi (`foe()`), darajalar uzayib boradi (66 → 213 plitka).
- Darajalar **generator** bilan quriladi — har biri bo'laklardan (`spikes`, `pit`, `pool`, `tunnel`, `springWall`, `ice`, `lava`, `pillars`, `guard`…) retsept:
  ```bash
  cd client
  npm run gen:qizil      # levels.ts + count.ts yoziladi; avtomatik o'yinchi har darajani o'tib, par vaqtni o'lchaydi
  QL=14 npm run gen:qizil   # faqat 14-daraja: xaritasi va botning o'lim joylari
  npm run test:qizil     # hamma darajani bot o'ta oladimi va par vaqtga sig'adimi
  ```
  Retseptlar: `client/scripts/qizil-levels.ts` (`RECIPES`), dastlabki 3 qo'lda chizilgan daraja: `scripts/qizil-originals.ts` (1, 5, 9-o'rinlarda).
  Belgilar: `#` g'isht, `/` `\` qiyalik, `7` `F` shift-qiyalik, `~` suv, `^` `v` tikan, `I` muz, `J` batut, `=` lava, `S` start, `O` halqa,
  `C` bayroqcha (checkpoint), `L` jon, `E` darvoza, `H`/`V` dushman.
- To'g'ridan-to'g'ri havola: `https://t.me/<bot>/app?startapp=qizil` (yoki `qizil_7` — 7-daraja, agar ochilgan bo'lsa).

## 18. Shaxmat

- Fayllar: `client/src/games/shaxmat/` — `logic.ts` (to'liq qoidalar: rokirovka, en passant, aylanish, mat/pat, 50 yurish, 3 marta takrorlanish, kuch yetishmasligi; FEN, SAN),
  `ai.ts` (alfa-beta + TT + quiescence + null-move; 5 daraja: chuqurlik, vaqt, "shovqin"), `ai.worker.ts` (bot alohida oqimda — ekran qotmaydi; Worker bo'lmasa asosiy oqimda), `index.ts`, `pieces.ts` (o'zimiz chizgan SVG donalar).
- Rejimlar: 🤖 bot (rangni tanlash, ↶ qaytarish, 💡 maslahat, o'yin saqlanadi), 📱 bitta telefonda ikki kishi, 🌐 online (`shaxmat_r<XONA>` havola, xona yaratgan — oq).
- Online holat: `{ n, moves: ["e2e4", …] }` — har tomon yurishlarni qayta qo'llab tekshiradi. Taslim: `POST /api/room/resign` (navbatdan qat'i nazar; server holatga `resign: <o'rindiq>` yozadi).
- Soat (do'st bilan o'yinda): 5/10/15/20 daqiqa. Online'da `POST /api/room` ga `clock: <daqiqa>` beriladi, vaqtni faqat server hisoblaydi (`state.clock = {base, left, at}`), tugasa `timeout: <o'rindiq>` yoziladi. Raqibda mat qilishga kuch bo'lmasa — durang. Botga qarshi o'yinda soat yo'q.
- Durang: `POST /api/room/draw` `{id, act: offer|accept|decline}` — bir yurishda bir marta taklif; raqib javob o'rniga yursa, rad etilgan hisoblanadi.
- Tarix: ⏮ ◀ ▶ ⏭ yoki yurish ustiga bosish — o'sha holat ko'rinadi; taxtani bossa, joriy holatga qaytadi.
- Reyting: faqat botni yutganda, `level` = bot darajasi (1..5). Ochko = 200 + 150·(daraja−1) + tezlik bonusi − qaytarish/maslahat jarimasi.
- Testlar: `cd client && npm run test:shaxmat` — perft (5 ta mashhur pozitsiya), mat/pat/durang, SAN, bot 1 yurishda matni topadi, Usta Yangi boshlovchini yutadi.
