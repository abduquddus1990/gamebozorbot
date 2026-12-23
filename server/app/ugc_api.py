"""/api/ugc/* — O'yin yaratish, buyurtma, profil, katalog, reyting, qoidalar."""

import logging
import time

from aiohttp import web

from .legal import doc
from .tiers import public_catalog
from .ugc import Services, UgcError

log = logging.getLogger("ugc_api")

SVC_KEY = web.AppKey("svc", Services)


def _uid(request: web.Request) -> int:
    return int(request["user"]["id"])


async def _body(request: web.Request) -> dict:
    try:
        b = await request.json()
        assert isinstance(b, dict)
        return b
    except Exception:
        raise web.HTTPBadRequest(text="JSON kerak")


def _err(e: UgcError) -> web.Response:
    return web.json_response({"error": e.code, **{k: v for k, v in e.extra.items() if k != "spent"}}, status=e.status)


def handler(fn):
    async def wrap(request: web.Request) -> web.Response:
        try:
            return await fn(request, request.app[SVC_KEY])
        except UgcError as e:
            return _err(e)

    return wrap


def _rate(request: web.Request, key: str, per_sec: float) -> None:
    from .api import RATE_KEY

    rate: dict = request.app[RATE_KEY]
    k = f"{key}:{_uid(request)}"
    t = time.monotonic()
    if t - rate.get(k, 0) < per_sec:
        raise UgcError("too_fast", 429)
    rate[k] = t


@handler
async def tiers(request, svc: Services):
    return web.json_response({**public_catalog(), "flags": await svc.flags(), "support": svc.cfg.support_username})


@handler
async def me(request, svc: Services):
    from .api import tashkent_day

    return web.json_response(await svc.me(_uid(request), tashkent_day()))


@handler
async def set_lang(request, svc: Services):
    b = await _body(request)
    lang = "ru" if b.get("lang") == "ru" else "uz"
    await svc.store.set_lang(_uid(request), lang)
    return web.json_response({"ok": True, "lang": lang})


@handler
async def referral(request, svc: Services):
    b = await _body(request)
    try:
        inviter = int(str(b.get("inviter") or "0"))
    except ValueError:
        inviter = 0
    await svc.rewards.on_referral(_uid(request), inviter)
    return web.json_response({"ok": True})


@handler
async def free_create(request, svc: Services):
    _rate(request, "free", 3)
    b = await _body(request)
    gid = await svc.create_free(_uid(request), str(b.get("engine") or ""), b.get("cfg") or {})
    return web.json_response({"ok": True, "game_id": gid})


@handler
async def free_edit(request, svc: Services):
    _rate(request, "free", 2)
    b = await _body(request)
    await svc.edit_free(_uid(request), str(b.get("game_id") or ""), b.get("cfg") or {})
    return web.json_response({"ok": True})


@handler
async def remix(request, svc: Services):
    _rate(request, "free", 3)
    b = await _body(request)
    gid = await svc.remix(_uid(request), str(b.get("game_id") or ""))
    return web.json_response({"ok": True, "game_id": gid})


@handler
async def preview(request, svc: Services):
    _rate(request, "ai", 3)
    b = await _body(request)
    pid = await svc.request_preview(_uid(request), str(b.get("tier") or ""), str(b.get("engine") or ""), str(b.get("prompt") or ""),
                                    bool(b.get("force")))
    return web.json_response({"ok": True, "preview_id": pid})


@handler
async def preview_get(request, svc: Services):
    p = await svc.store.preview(int(request.match_info["pid"]))
    if not p or p["uid"] != _uid(request):
        raise UgcError("not_found", 404)
    return web.json_response({"status": p["status"], "error": p["error"], "engine": p["engine"], "tier": p["tier"],
                              "cfg": p["cfg"] if p["status"] == "done" else None})


@handler
async def order(request, svc: Services):
    _rate(request, "order", 1.5)
    b = await _body(request)
    return web.json_response(await svc.create_order(_uid(request), b))


@handler
async def order_get(request, svc: Services):
    o = await svc.store.order(int(request.match_info["oid"]))
    if not o or o["uid"] != _uid(request):
        raise UgcError("not_found", 404)
    return web.json_response({
        "id": o["id"], "kind": o["kind"], "status": o["status"], "game_id": o["game_id"], "error": o["error"],
        "position": await svc.store.queue_position(o["id"]),
    })


@handler
async def game(request, svc: Services):
    return web.json_response(await svc.game_for_player(request.match_info["gid"], _uid(request)))


@handler
async def played(request, svc: Services):
    b = await _body(request)
    _rate(request, f"play:{b.get('game_id')}", 5)
    await svc.played(str(b.get("game_id") or ""), _uid(request))
    return web.json_response({"ok": True})


@handler
async def score(request, svc: Services):
    _rate(request, "uscore", 2)
    b = await _body(request)
    gid = str(b.get("game_id") or "")
    g = await svc.store.row("SELECT leaderboard FROM ugc_games WHERE id = ? AND status = 'live'", gid)
    if not g or not g["leaderboard"]:
        raise UgcError("no_leaderboard")
    try:
        s, tm = int(b.get("score")), int(b.get("timeMs"))
    except (TypeError, ValueError):
        raise UgcError("bad_score")
    if not (0 <= s <= 1_000_000 and 1_000 <= tm <= 3_600_000) or s > tm * 2:  # soniyasiga 2000 dan ko'p ball — shubhali
        raise UgcError("bad_score")
    uid = _uid(request)
    await svc.db.save_level(f"u_{gid}", uid, 1, s, tm, 0)
    board = await svc.db.board(f"u_{gid}", uid=uid, level=1, limit=1)
    return web.json_response({"ok": True, "rank": board["me"]["rank"] if board["me"] else None})


@handler
async def board(request, svc: Services):
    gid = request.query.get("game_id", "")
    return web.json_response(await svc.db.board(f"u_{gid}", uid=_uid(request), level=1, limit=20))


@handler
async def report(request, svc: Services):
    _rate(request, "report", 5)
    b = await _body(request)
    await svc.report(str(b.get("game_id") or ""), _uid(request), str(b.get("reason") or ""))
    return web.json_response({"ok": True})


@handler
async def submit(request, svc: Services):
    b = await _body(request)
    await svc.submit_catalog(_uid(request), str(b.get("game_id") or ""))
    return web.json_response({"ok": True})


@handler
async def catalog(request, svc: Services):
    return web.json_response({"games": await svc.store.catalog(request.query.get("sort", "top"))})


@handler
async def legal(request, svc: Services):
    kind = "privacy" if request.query.get("doc") == "privacy" else "terms"
    lang = "ru" if request.query.get("lang") == "ru" else "uz"
    return web.json_response({"text": doc(kind, lang, svc.cfg.support_username)})


def setup_ugc(app: web.Application, svc: Services) -> None:
    app[SVC_KEY] = svc
    r = app.router
    r.add_get("/api/ugc/tiers", tiers)
    r.add_get("/api/ugc/me", me)
    r.add_post("/api/ugc/lang", set_lang)
    r.add_post("/api/ugc/ref", referral)
    r.add_post("/api/ugc/free", free_create)
    r.add_post("/api/ugc/free/edit", free_edit)
    r.add_post("/api/ugc/remix", remix)
    r.add_post("/api/ugc/preview", preview)
    r.add_get("/api/ugc/preview/{pid:\\d+}", preview_get)
    r.add_post("/api/ugc/order", order)
    r.add_get("/api/ugc/order/{oid:\\d+}", order_get)
    r.add_get("/api/ugc/game/{gid:[a-z0-9]{8}}", game)
    r.add_post("/api/ugc/played", played)
    r.add_post("/api/ugc/score", score)
    r.add_get("/api/ugc/board", board)
    r.add_post("/api/ugc/report", report)
    r.add_post("/api/ugc/submit", submit)
    r.add_get("/api/ugc/catalog", catalog)
    r.add_get("/api/ugc/legal", legal)
