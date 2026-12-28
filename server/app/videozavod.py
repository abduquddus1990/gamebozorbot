"""Video zavod (server tomoni).

GitHub Actions videoni yasaydi (videozavod/yasash.mjs --server=...) va shu yerga yuklaydi;
bot uni aniq vaqtda kanalga joylaydi. GitHub jadvali soatlab kechikadi va GitHub'dan
Telegram'ga ulanish ishonchsiz — shuning uchun vaqtni va Telegram'ni server boshqaradi.

  PUT  /api/vz/upload?til=ru&sana=2026-12-29&sec=61[&darhol=1]   — tana: mp4, X-VZ-Meta: base64(JSON)
  GET  /api/vz/holat?til=ru&sana=2026-12-29                       — bu video allaqachon bormi
  POST /api/vz/xato                                               — GitHub'dagi xato logi -> adminga

Kalit: X-VZ-Key = HMAC-SHA256(BOT_TOKEN, "videozavod") — GitHub'da BOT_TOKEN secret bor, yangi secret kerak emas.

.env (ixtiyoriy):
  VIDEO_SLOTS=ru=06:00,uz=19:00   — Toshkent vaqti (videozavod/sozlama.mjs dagi TILLAR.*.vaqt bilan bir xil bo'lsin)
  VIDEO_CHANNEL=@gameyasa
  GITHUB_TOKEN=github_pat_...     — bo'lsa, server GitHub'ni o'zi ishga tushiradi (VIDEO_TRIGGER_BEFORE daqiqa oldin)
  GITHUB_REPO=abduquddus1990/gamebozorbot
  VIDEO_TRIGGER_BEFORE=120
"""

import asyncio
import base64
import hashlib
import hmac
import html
import json
import logging
import os
import re
from datetime import datetime, timedelta
from pathlib import Path

import aiohttp
from aiogram import Bot
from aiogram.types import FSInputFile, LinkPreviewOptions
from aiohttp import web

from .config import Config
from .db import DB

log = logging.getLogger("videozavod")

MAX_BYTES = 60 * 1024 * 1024
LATE_LIMIT = timedelta(hours=6)  # bundan ham kech kelgan video joylanmaydi (navbatdagisi kelib qoladi)


def _slots() -> dict[str, tuple[int, int]]:
    out = {}
    for part in os.getenv("VIDEO_SLOTS", "ru=06:00,uz=19:00").split(","):
        m = re.fullmatch(r"\s*(\w+)\s*=\s*(\d{1,2}):(\d{2})\s*", part)
        if m:
            out[m[1]] = (int(m[2]), int(m[3]))
    return out


SLOTS = _slots()
CHANNEL = os.getenv("VIDEO_CHANNEL", "@gameyasa").strip()
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "").strip()
GITHUB_REPO = os.getenv("GITHUB_REPO", "abduquddus1990/gamebozorbot").strip()
TRIGGER_BEFORE = timedelta(minutes=int(os.getenv("VIDEO_TRIGGER_BEFORE", "120")))

CFG_KEY = web.AppKey("vz_cfg", Config)
DB_KEY = web.AppKey("vz_db", DB)
STATE_KEY = web.AppKey("vz_state", dict)


def vz_key(bot_token: str) -> str:
    return hmac.new(bot_token.encode(), b"videozavod", hashlib.sha256).hexdigest()


def vz_dir(cfg: Config) -> Path:
    d = cfg.db_path.parent / "vz"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _tashkent_now() -> datetime:
    from .api import TASHKENT

    return datetime.now(TASHKENT)


def slot_at(sana: str, til: str) -> datetime:
    from .api import TASHKENT

    h, m = SLOTS[til]
    return datetime.strptime(sana, "%Y-%m-%d").replace(hour=h, minute=m, tzinfo=TASHKENT)


def _posted_key(sana: str, til: str) -> str:
    return f"vz_posted:{sana}:{til}"


# ---------------------------------------------------------------------- HTTP


def _check(request: web.Request) -> None:
    cfg = request.app[CFG_KEY]
    got = request.headers.get("X-VZ-Key", "")
    if not cfg.bot_token or not hmac.compare_digest(got, vz_key(cfg.bot_token)):
        raise web.HTTPUnauthorized(text="kalit noto'g'ri")


def _params(request: web.Request) -> tuple[str, str]:
    til = request.query.get("til", "")
    sana = request.query.get("sana", "")
    if til not in SLOTS:
        raise web.HTTPBadRequest(text=f"til: {', '.join(SLOTS)}")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", sana):
        raise web.HTTPBadRequest(text="sana: YYYY-MM-DD")
    return til, sana


async def _exists(request: web.Request, til: str, sana: str) -> bool:
    cfg, db = request.app[CFG_KEY], request.app[DB_KEY]
    return (vz_dir(cfg) / f"{sana}-{til}.json").exists() or bool(await db.get_setting(_posted_key(sana, til)))


async def holat(request: web.Request) -> web.Response:
    _check(request)
    til, sana = _params(request)
    return web.json_response({"bor": await _exists(request, til, sana), "vaqt": slot_at(sana, til).isoformat()})


async def upload(request: web.Request) -> web.Response:
    _check(request)
    til, sana = _params(request)
    darhol = request.query.get("darhol") == "1"
    cfg, st = request.app[CFG_KEY], request.app[STATE_KEY]
    try:
        meta = json.loads(base64.b64decode(request.headers.get("X-VZ-Meta", "")))
        assert isinstance(meta, dict) and meta.get("tavsif")
        sec = int(request.query.get("sec", "0"))
    except Exception:
        raise web.HTTPBadRequest(text="X-VZ-Meta yoki sec noto'g'ri")
    if not darhol and await _exists(request, til, sana):
        return web.json_response({"ok": True, "bor": True}, status=409)

    d = vz_dir(cfg)
    stem = f"now-{til}-{int(datetime.now().timestamp())}" if darhol else f"{sana}-{til}"
    tmp = d / f"{stem}.part"
    size = 0
    with tmp.open("wb") as f:
        async for chunk in request.content.iter_chunked(256 * 1024):
            size += len(chunk)
            if size > MAX_BYTES:
                f.close()
                tmp.unlink(missing_ok=True)
                raise web.HTTPRequestEntityTooLarge(max_size=MAX_BYTES, actual_size=size)
            f.write(chunk)
    if size < 10_000:
        tmp.unlink(missing_ok=True)
        raise web.HTTPBadRequest(text="video bo'sh")
    tmp.rename(d / f"{stem}.mp4")
    info = {"til": til, "sana": sana, "sec": sec, "darhol": darhol, **{k: str(meta.get(k, "")) for k in ("caption", "tavsif", "fname")}}
    (d / f"{stem}.json").write_text(json.dumps(info, ensure_ascii=False), encoding="utf-8")
    log.info("Video keldi: %s (%.1f MB)", stem, size / 1e6)
    if ev := st.get("wake"):
        ev.set()
    return web.json_response({"ok": True, "vaqt": None if darhol else slot_at(sana, til).isoformat()})


async def xato(request: web.Request) -> web.Response:
    _check(request)
    text = (await request.text())[-3000:]
    if bot := request.app[STATE_KEY].get("bot"):
        from .report import send_alert

        await send_alert(bot, request.app[CFG_KEY], request.app[DB_KEY], "🎬❌ <b>Video zavod xatosi (GitHub)</b>\n<pre>" + html.escape(text) + "</pre>")
    log.warning("GitHub video xatosi: %s", text[-500:])
    return web.json_response({"ok": True})


def setup_videozavod(app: web.Application, cfg: Config, db: DB) -> None:
    """Katta fayl: client_max_size'ga tushmaydi — tana oqim bo'lib o'qiladi."""
    app[CFG_KEY] = cfg
    app[DB_KEY] = db
    app[STATE_KEY] = {}
    app.router.add_put("/api/vz/upload", upload)
    app.router.add_get("/api/vz/holat", holat)
    app.router.add_post("/api/vz/xato", xato)


# ---------------------------------------------------------------------- joylash va ishga tushirish


async def _post(bot: Bot, info: dict, mp4: Path) -> None:
    await bot.send_video(
        CHANNEL,
        FSInputFile(mp4, filename=info.get("fname") or mp4.name),
        width=1080,
        height=1920,
        duration=info.get("sec") or None,
        supports_streaming=True,
        caption=info.get("caption") or None,
        parse_mode=None,
        request_timeout=300,
    )
    # tavsif alohida xabar: Instagram'ga nusxalash oson
    await bot.send_message(CHANNEL, info["tavsif"], link_preview_options=LinkPreviewOptions(is_disabled=True), parse_mode=None)


async def _dispatch(til: str) -> str:
    url = f"https://api.github.com/repos/{GITHUB_REPO}/actions/workflows/video.yml/dispatches"
    headers = {"Authorization": f"Bearer {GITHUB_TOKEN}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as s:
        async with s.post(url, json={"ref": "main", "inputs": {"til": til}}, headers=headers) as r:
            return "" if r.status == 204 else f"HTTP {r.status}: {(await r.text())[:300]}"


async def videozavod_loop(app: web.Application, bot: Bot) -> None:
    from .report import send_alert

    cfg, db, st = app[CFG_KEY], app[DB_KEY], app[STATE_KEY]
    st["bot"] = bot
    st["wake"] = wake = asyncio.Event()
    d = vz_dir(cfg)
    fails: dict[str, int] = {}
    while True:
        try:
            now = _tashkent_now()
            # 1) tayyor videolar: vaqti kelganini joylaymiz
            for js in sorted(d.glob("*.json")):
                info = json.loads(js.read_text(encoding="utf-8"))
                mp4 = js.with_suffix(".mp4")
                til, sana = info["til"], info["sana"]
                at = None if info.get("darhol") else slot_at(sana, til)
                if at and now < at:
                    continue
                if at and now - at > LATE_LIMIT:
                    await send_alert(bot, cfg, db, f"🎬⚠️ {sana} {til} videosi juda kech keldi — joylanmadi.")
                    js.unlink(missing_ok=True)
                    mp4.unlink(missing_ok=True)
                    continue
                if fails.get(js.name, 0) and now.timestamp() < fails.get(js.name + ":next", 0):
                    continue
                try:
                    await _post(bot, info, mp4)
                except Exception as e:
                    n = fails[js.name] = fails.get(js.name, 0) + 1
                    fails[js.name + ":next"] = now.timestamp() + 300
                    log.warning("Kanalga joylanmadi (%s): %s", js.name, e)
                    if n in (1, 4):
                        await send_alert(bot, cfg, db, f"🎬❌ {CHANNEL} ga video joylanmadi ({sana} {til}): {html.escape(str(e))[:300]}\nHar 5 daqiqada qayta urinaman.")
                    continue
                if not info.get("darhol"):
                    await db.set_setting(_posted_key(sana, til), now.isoformat(timespec="minutes"))
                js.unlink(missing_ok=True)
                mp4.unlink(missing_ok=True)
                log.info("Joylandi: %s", js.stem)

            # 2) har slot uchun: GitHub'ni ishga tushirish va "video yo'q" ogohlantirishi
            for til in SLOTS:
                for day in (now.date(), now.date() + timedelta(days=1)):
                    sana = day.isoformat()
                    at = slot_at(sana, til)
                    ready = (d / f"{sana}-{til}.json").exists() or await db.get_setting(_posted_key(sana, til))
                    if ready:
                        continue
                    if GITHUB_TOKEN and at - TRIGGER_BEFORE <= now < at and not await db.get_setting(f"vz_trig:{sana}:{til}"):
                        await db.set_setting(f"vz_trig:{sana}:{til}", now.isoformat(timespec="minutes"))
                        err = await _dispatch(til)
                        log.info("GitHub ishga tushirildi: %s %s %s", sana, til, err or "ok")
                        if err:
                            await send_alert(bot, cfg, db, f"🎬❌ GitHub'ni ishga tushirib bo'lmadi ({til}): {html.escape(err)}")
                    if at + timedelta(minutes=10) <= now < at + timedelta(hours=1) and not await db.get_setting(f"vz_miss:{sana}:{til}"):
                        await db.set_setting(f"vz_miss:{sana}:{til}", "1")
                        await send_alert(bot, cfg, db, f"🎬⚠️ {sana} {SLOTS[til][0]:02d}:{SLOTS[til][1]:02d} ({til}) videosi hali tayyor emas — GitHub Actions'ni tekshiring.")
            try:
                await asyncio.wait_for(wake.wait(), 30)
            except asyncio.TimeoutError:
                pass
            wake.clear()
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Video zavod xatosi")
            await asyncio.sleep(60)
