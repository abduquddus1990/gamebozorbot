"""Online xonalar: ikki kishilik navbatma-navbat o'yinlar (Bilyard, Nard, Kamonchi duel, Shaxmat).

Server o'yin qoidalarini bilmaydi: holat (state) — klient yuboradigan JSON. Server faqat kuzatadi:
  * navbat kimda (turn = 0/1) — faqat o'sha o'yinchi yurish yuborishi mumkin;
  * versiya (ver) — ikki yurish ustma-ust tushmasin (optimistik qulf);
  * kutish (long-poll): raqib yurishi bilan javob darhol qaytadi.
Raqib ilovada bo'lmasa — bot unga "Sening navbating!" deb Telegram xabar yuboradi.
"""

import asyncio
import json
import secrets
import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from aiohttp import web

from .db import DB

ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
ROOM_GAMES = {"bilyard", "nard", "kamonchi", "shaxmat"}
MAX_STATE = 64 * 1024
POLL_S = 25
NOTIFY_AFTER_S = 20  # raqib shuncha vaqt kutmayotgan bo'lsa — botdan xabar
NOTIFY_GAP_S = 120  # bitta xonadan bir odamga xabar oralig'i

Notifier = Callable[[int, str, str, str], Awaitable[None]]  # (user_id, text, game, room_id)


@dataclass
class RoomHub:
    events: dict[str, asyncio.Event] = field(default_factory=dict)
    seen: dict[tuple[str, int], float] = field(default_factory=dict)  # (xona, user) -> oxirgi so'rov
    notified: dict[tuple[str, int], float] = field(default_factory=dict)
    notify: Notifier | None = None

    def wake(self, rid: str) -> None:
        ev = self.events.pop(rid, None)
        if ev:
            ev.set()

    def event(self, rid: str) -> asyncio.Event:
        ev = self.events.get(rid)
        if not ev:
            ev = self.events[rid] = asyncio.Event()
        return ev


HUB_KEY = web.AppKey("rooms", RoomHub)


def _public(r: dict, uid: int) -> dict:
    seat = 0 if r["p0"] == uid else 1 if r["p1"] == uid else -1
    return {
        "id": r["id"],
        "game": r["game"],
        "seat": seat,
        "names": [r["n0"], r["n1"]],
        "turn": r["turn"],
        "status": r["status"],
        "ver": r["ver"],
        "state": json.loads(r["state"]) if r["state"] else None,
    }


async def _body(request: web.Request) -> dict:
    try:
        b = await request.json()
    except Exception:
        raise web.HTTPBadRequest(text="JSON kerak")
    if not isinstance(b, dict):
        raise web.HTTPBadRequest(text="JSON kerak")
    return b


def _state(b: dict) -> str:
    s = json.dumps(b.get("state"), separators=(",", ":"), ensure_ascii=False)
    if len(s) > MAX_STATE:
        raise web.HTTPRequestEntityTooLarge(max_size=MAX_STATE, actual_size=len(s))
    return s


def _name(user: dict) -> str:
    return (user.get("first_name") or user.get("username") or "O'yinchi")[:32]


async def _maybe_notify(request: web.Request, r: dict, seat: int, text: str) -> None:
    hub = request.app[HUB_KEY]
    uid = r["p0"] if seat == 0 else r["p1"]
    if not uid or not hub.notify:
        return
    now = time.time()
    key = (r["id"], uid)
    if now - hub.seen.get(key, 0) < NOTIFY_AFTER_S or now - hub.notified.get(key, 0) < NOTIFY_GAP_S:
        return
    hub.notified[key] = now
    try:
        await hub.notify(uid, text, r["game"], r["id"])
    except Exception:
        pass  # foydalanuvchi botni bloklagan bo'lishi mumkin


async def create_room(request: web.Request) -> web.Response:
    user = request["user"]
    uid = int(user["id"])
    b = await _body(request)
    game = b.get("game")
    if game not in ROOM_GAMES:
        raise web.HTTPBadRequest(text="noma'lum o'yin")
    db: DB = request.app[DB_KEY]
    if await db.rooms_created_recently(uid, 3600) >= 30:
        raise web.HTTPTooManyRequests(text="juda ko'p xona")
    rid = "".join(secrets.choice(ALPHABET) for _ in range(8))
    await db.room_create(rid, game, uid, _name(user), _state(b))
    r = await db.room_get(rid)
    return web.json_response(_public(r, uid))


async def join_room(request: web.Request) -> web.Response:
    user = request["user"]
    uid = int(user["id"])
    b = await _body(request)
    db: DB = request.app[DB_KEY]
    r = await db.room_get(str(b.get("id", "")))
    if not r:
        raise web.HTTPNotFound(text="xona topilmadi")
    if r["p0"] != uid and r["p1"] is None:
        await db.room_join(r["id"], uid, _name(user))
        r = await db.room_get(r["id"])
        request.app[HUB_KEY].wake(r["id"])
        await _maybe_notify(request, r, 0, f"🎮 {_name(user)} o'yiningizga qo'shildi!")
    return web.json_response(_public(r, uid))


async def get_room(request: web.Request) -> web.Response:
    uid = int(request["user"]["id"])
    rid = request.query.get("id", "")
    try:
        since = int(request.query.get("since", "-1"))
    except ValueError:
        since = -1
    db: DB = request.app[DB_KEY]
    hub = request.app[HUB_KEY]
    r = await db.room_get(rid)
    if not r:
        raise web.HTTPNotFound(text="xona topilmadi")
    hub.seen[(rid, uid)] = time.time()
    if r["ver"] <= since and r["status"] != "done":
        try:
            await asyncio.wait_for(hub.event(rid).wait(), POLL_S)
        except asyncio.TimeoutError:
            pass
        hub.seen[(rid, uid)] = time.time()
        r = await db.room_get(rid)
    return web.json_response(_public(r, uid))


async def move_room(request: web.Request) -> web.Response:
    uid = int(request["user"]["id"])
    b = await _body(request)
    db: DB = request.app[DB_KEY]
    r = await db.room_get(str(b.get("id", "")))
    if not r:
        raise web.HTTPNotFound(text="xona topilmadi")
    seat = 0 if r["p0"] == uid else 1 if r["p1"] == uid else -1
    if seat < 0:
        raise web.HTTPForbidden(text="bu xonada emassiz")
    if r["status"] == "done":
        raise web.HTTPConflict(text="o'yin tugagan")
    if r["turn"] != seat:
        raise web.HTTPConflict(text="navbat sizda emas")
    if int(b.get("ver", -1)) != r["ver"]:
        raise web.HTTPConflict(text="eski versiya")
    turn = 1 if b.get("turn") == 1 else 0
    status = "done" if b.get("status") == "done" else "play" if r["p1"] else "wait"
    await db.room_update(r["id"], _state(b), turn, status)
    r = await db.room_get(r["id"])
    request.app[HUB_KEY].wake(r["id"])
    other = 1 - seat
    if status == "done":
        await _maybe_notify(request, r, other, "🏁 O'yin tugadi — natijani ko'ring!")
    elif turn == other:
        await _maybe_notify(request, r, other, "⏳ Sening navbating!")
    return web.json_response(_public(r, uid))


async def resign_room(request: web.Request) -> web.Response:
    """Taslim bo'lish: navbatdan qat'i nazar. Holat o'zgarmaydi, faqat `resign: <o'rindiq>` qo'shiladi."""
    uid = int(request["user"]["id"])
    b = await _body(request)
    db: DB = request.app[DB_KEY]
    r = await db.room_get(str(b.get("id", "")))
    if not r:
        raise web.HTTPNotFound(text="xona topilmadi")
    seat = 0 if r["p0"] == uid else 1 if r["p1"] == uid else -1
    if seat < 0:
        raise web.HTTPForbidden(text="bu xonada emassiz")
    if r["status"] != "play":
        raise web.HTTPConflict(text="o'yin davom etmayapti")
    try:
        state = json.loads(r["state"]) if r["state"] else {}
    except ValueError:
        state = {}
    if not isinstance(state, dict):
        state = {"value": state}
    state["resign"] = seat
    await db.room_update(r["id"], json.dumps(state, separators=(",", ":"), ensure_ascii=False), r["turn"], "done")
    r = await db.room_get(r["id"])
    request.app[HUB_KEY].wake(r["id"])
    await _maybe_notify(request, r, 1 - seat, "🏳 Raqib taslim bo'ldi — siz yutdingiz!")
    return web.json_response(_public(r, uid))


def setup_rooms(app: web.Application) -> None:
    app[HUB_KEY] = RoomHub()
    app.router.add_post("/api/room", create_room)
    app.router.add_post("/api/room/join", join_room)
    app.router.add_get("/api/room", get_room)
    app.router.add_post("/api/room/move", move_room)
    app.router.add_post("/api/room/resign", resign_room)


# DB_KEY api.py da e'lon qilingan — aylanma importsiz olish uchun shu yerda takrorlanmaydi
from .api import DB_KEY  # noqa: E402
