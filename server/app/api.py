"""HTTP API: hamma o'yinlar uchun umumiy natijalar va reyting. nginx /api/* ni shu yerga yo'naltiradi."""

import logging
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from aiohttp import web

from .auth import AuthError, verify_init_data
from .config import Config
from .db import DB
from .games import GAMES, get_rules, validate_score

log = logging.getLogger("api")

TASHKENT = timezone(timedelta(hours=5))

DB_KEY = web.AppKey("db", DB)
CFG_KEY = web.AppKey("cfg", Config)
RATE_KEY = web.AppKey("rate", dict)


def tashkent_day(offset_days: int = 0) -> str:
    return (datetime.now(TASHKENT) + timedelta(days=offset_days)).strftime("%Y-%m-%d")


# ---------------------------------------------------------------------- middleware


@web.middleware
async def cors_mw(request: web.Request, handler):
    cfg = request.app[CFG_KEY]
    origin = request.headers.get("Origin", "")
    allowed = bool(origin) and origin.rstrip("/") in cfg.allowed_origins
    if request.method == "OPTIONS" and allowed:
        resp = web.Response()
    else:
        resp = await handler(request)
    if allowed:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Telegram-Init-Data"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        resp.headers["Vary"] = "Origin"
    return resp


@web.middleware
async def auth_mw(request: web.Request, handler):
    # /api/log — imzosiz ham qabul qilinadi: xato aynan Telegram ma'lumotlari yuklanmay qolganda ham bo'lishi mumkin
    if not request.path.startswith("/api/") or request.path in ("/api/health", "/api/log", "/api/ugc/legal") or request.path.startswith("/api/vz/"):
        return await handler(request)
    cfg = request.app[CFG_KEY]
    init_data = request.headers.get("X-Telegram-Init-Data", "")
    if not init_data and cfg.dev_allow_no_auth:
        user = {"id": 1, "first_name": "Dev"}
    else:
        try:
            user = verify_init_data(init_data, cfg.bot_token, cfg.init_data_ttl)
        except AuthError as e:
            return web.json_response({"error": "unauthorized", "detail": str(e)}, status=401)
    request["user"] = user
    if await request.app[DB_KEY].upsert_user(user):
        from .ugc_api import SVC_KEY

        svc = request.app.get(SVC_KEY)
        if svc:
            await svc.rewards.on_new_user(int(user["id"]))
    return await handler(request)


# ---------------------------------------------------------------------- handlerlar


async def health(_: web.Request) -> web.Response:
    return web.json_response({"ok": True, "games": list(GAMES)})


async def post_score(request: web.Request) -> web.Response:
    uid = int(request["user"]["id"])

    # Rate-limit: bitta foydalanuvchi 2 soniyada 1 ta natija
    rate: dict = request.app[RATE_KEY]
    now = time.monotonic()
    if now - rate.get(uid, 0) < 2:
        return web.json_response({"error": "too_fast"}, status=429)
    rate[uid] = now
    if len(rate) > 10_000:
        rate.clear()

    try:
        body = await request.json()
        assert isinstance(body, dict)
    except Exception:
        raise web.HTTPBadRequest(text="JSON kerak")

    rules = get_rules(body.get("game"))
    s = validate_score(rules, body)
    db = request.app[DB_KEY]
    await db.record_play(rules.id, uid)

    if s["daily"]:
        if s["daily"] not in (tashkent_day(0), tashkent_day(-1)):
            raise web.HTTPBadRequest(text="kunlik sana noto'g'ri")
        await db.save_daily(rules.id, uid, s["daily"], s["score"], s["time_ms"])
        board = await db.board(rules.id, uid=uid, day=s["daily"], limit=1)
    else:
        await db.save_level(rules.id, uid, s["level"], s["score"], s["time_ms"], s["stars"])
        board = await db.board(rules.id, uid=uid, level=s["level"], limit=1)

    return web.json_response({"ok": True, "rank": board["me"]["rank"] if board["me"] else None})


async def get_board(request: web.Request) -> web.Response:
    uid = int(request["user"]["id"])
    rules = get_rules(request.query.get("game"))
    db = request.app[DB_KEY]
    daily = request.query.get("daily")
    if daily:
        if len(daily) != 10:
            raise web.HTTPBadRequest(text="sana noto'g'ri")
        data = await db.board(rules.id, uid=uid, day=daily)
    else:
        try:
            level = int(request.query.get("level", "1"))
        except ValueError:
            raise web.HTTPBadRequest(text="level noto'g'ri")
        if not 1 <= level <= rules.max_level:
            raise web.HTTPBadRequest(text="level noto'g'ri")
        data = await db.board(rules.id, uid=uid, level=level)
    return web.json_response(data)


def _clip(v, n: int) -> str:
    return str(v or "")[:n]


async def post_log(request: web.Request) -> web.Response:
    """Mini App xatosi. Imzo bo'lsa — foydalanuvchi aniqlanadi, bo'lmasa ham yoziladi (IP bo'yicha cheklov)."""
    ip = request.headers.get("X-Real-IP") or request.remote or "?"
    rate: dict = request.app[RATE_KEY]
    now = time.monotonic()
    k = "log:" + ip
    hits = [t for t in rate.get(k, []) if now - t < 60]
    if len(hits) >= 10:  # bitta IP dan daqiqasiga 10 tadan ko'p emas
        return web.json_response({"ok": False}, status=429)
    rate[k] = hits + [now]

    try:
        body = await request.json()
        assert isinstance(body, dict)
    except Exception:
        raise web.HTTPBadRequest(text="JSON kerak")

    cfg = request.app[CFG_KEY]
    uid = None
    try:
        uid = int(verify_init_data(str(body.get("initData") or ""), cfg.bot_token, cfg.init_data_ttl)["id"])
    except Exception:
        pass
    e = {
        "user_id": uid,
        "kind": _clip(body.get("kind"), 40) or "error",
        "message": _clip(body.get("message"), 500),
        "detail": _clip(body.get("detail"), 2000),
        "platform": _clip(body.get("platform"), 30),
        "tg_version": _clip(body.get("tgVersion"), 20),
        "ua": _clip(body.get("ua") or request.headers.get("User-Agent"), 300),
        "url": _clip(body.get("url"), 300),
    }
    # journalctl'da ham ko'rinsin; monitoring skripti shu so'zni sanaydi
    log.warning("CLIENT_ERROR uid=%s kind=%s platform=%s tg=%s msg=%s", uid, e["kind"], e["platform"], e["tg_version"], e["message"][:200])
    await request.app[DB_KEY].add_client_error(e)
    return web.json_response({"ok": True})


async def get_me(request: web.Request) -> web.Response:
    user = request["user"]
    uid = int(user["id"])
    games = await request.app[DB_KEY].profile(uid)
    # admin: ADMIN_IDS dagilar — Mini App'da barcha darajalar ochiq (o'yinni to'liq ko'rib chiqish uchun)
    admin = uid in request.app[CFG_KEY].admin_ids
    return web.json_response({"name": user.get("first_name") or user.get("username") or "", "games": games, "admin": admin})


# ---------------------------------------------------------------------- ilova


def create_app(cfg: Config, db: DB, svc=None) -> web.Application:
    app = web.Application(middlewares=[cors_mw, auth_mw], client_max_size=96 * 1024)
    app[CFG_KEY] = cfg
    app[DB_KEY] = db
    app[RATE_KEY] = {}
    app.router.add_get("/api/health", health)
    app.router.add_post("/api/score", post_score)
    app.router.add_get("/api/leaderboard", get_board)
    app.router.add_get("/api/me", get_me)
    app.router.add_post("/api/log", post_log)
    from .rooms import setup_rooms

    setup_rooms(app)

    # Video zavod: GitHub'dan video qabul qiladi (o'z kaliti bilan, initData'siz)
    from .videozavod import setup_videozavod

    setup_videozavod(app, cfg, db)

    from .ugc import Services
    from .ugc_api import setup_ugc

    setup_ugc(app, svc or Services(cfg, db))

    # Lokal sinov: statik fayllarni ham shu server beradi (serverda buni nginx qiladi)
    if cfg.static_dir:
        static = Path(cfg.static_dir).resolve()

        async def index(_: web.Request) -> web.FileResponse:
            return web.FileResponse(static / "index.html")

        app.router.add_get("/", index)
        app.router.add_static("/", static)
    return app
