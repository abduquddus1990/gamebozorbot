"""Online xonalar: ikki kishilik navbatma-navbat o'yinlar (Bilyard, Nard, Kamonchi duel, Shaxmat).

Server o'yin qoidalarini bilmaydi: holat (state) — klient yuboradigan JSON. Server faqat kuzatadi:
  * navbat kimda (turn = 0/1) — faqat o'sha o'yinchi yurish yuborishi mumkin;
  * versiya (ver) — ikki yurish ustma-ust tushmasin (optimistik qulf);
  * kutish (long-poll): raqib yurishi bilan javob darhol qaytadi.
Raqib ilovada bo'lmasa — bot unga "Sening navbating!" deb Telegram xabar yuboradi.

Server boshqaradigan maydonlar (klient ularni o'zgartira olmaydi, SERVER_KEYS):
  * clock — shaxmat soati: {"base": ms, "left": [ms, ms], "at": ms|None}. Vaqtni faqat server hisoblaydi;
    navbatdagi o'yinchining vaqti tugasa, o'yin "done" bo'ladi va holatga `timeout: <o'rindiq>` yoziladi;
  * drawOffer / drawAt / draw — durang taklifi (bir o'yinchi bir yurishda bir marta taklif qila oladi);
  * resign — taslim; mv — server sanagan yurishlar soni.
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
SERVER_KEYS = ("clock", "drawOffer", "drawAt", "draw", "resign", "timeout", "mv")
CLOCK_MIN = (1, 60)  # ruxsat etilgan nazorat vaqti, daqiqa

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


def _now_ms() -> int:
    return int(time.time() * 1000)


def _load(r: dict) -> dict:
    try:
        st = json.loads(r["state"]) if r["state"] else {}
    except ValueError:
        st = {}
    return st if isinstance(st, dict) else {"value": st}


def _dump(st: dict) -> str:
    return json.dumps(st, separators=(",", ":"), ensure_ascii=False)


def _left_ms(r: dict, st: dict, now: int) -> int | None:
    """Navbatdagi o'yinchining qolgan vaqti (soat bo'lmasa yoki yurmayotgan bo'lsa — None)."""
    c = st.get("clock")
    if r["status"] != "play" or not isinstance(c, dict) or not c.get("at"):
        return None
    return int(c["left"][r["turn"]]) - (now - int(c["at"]))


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
        "now": _now_ms(),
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


async def _expire(request: web.Request, r: dict) -> dict:
    """Navbatdagi o'yinchining vaqti tugagan bo'lsa — o'yinni yakunlash (timeout = o'sha o'rindiq)."""
    st = _load(r)
    left = _left_ms(r, st, _now_ms())
    if left is None or left > 0:
        return r
    seat = r["turn"]
    st["clock"]["left"][seat] = 0
    st["clock"]["at"] = None
    st["timeout"] = seat
    st.pop("drawOffer", None)
    db: DB = request.app[DB_KEY]
    await db.room_update(r["id"], _dump(st), seat, "done")
    r = await db.room_get(r["id"])
    request.app[HUB_KEY].wake(r["id"])
    await _maybe_notify(request, r, seat, "⏰ Vaqtingiz tugadi — o'yin yakunlandi.")
    await _maybe_notify(request, r, 1 - seat, "⏰ Raqibning vaqti tugadi — natijani ko'ring!")
    return r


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
    state = _state(b)
    clock = b.get("clock")
    if clock is not None:
        try:
            mins = int(clock)
        except (TypeError, ValueError):
            raise web.HTTPBadRequest(text="clock — daqiqa (son)")
        if not CLOCK_MIN[0] <= mins <= CLOCK_MIN[1]:
            raise web.HTTPBadRequest(text="clock 1..60 daqiqa")
        st = json.loads(state)
        if not isinstance(st, dict):
            raise web.HTTPBadRequest(text="soatli o'yinda state obyekt bo'lishi kerak")
        for k in SERVER_KEYS:
            st.pop(k, None)
        ms = mins * 60_000
        st["clock"] = {"base": ms, "left": [ms, ms], "at": None}
        state = _dump(st)
    await db.room_create(rid, game, uid, _name(user), state)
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
        st = _load(r)
        if isinstance(st.get("clock"), dict) and r["status"] == "play":
            st["clock"]["at"] = _now_ms()  # do'st qo'shildi — oqning soati yura boshlaydi
            await db.room_update(r["id"], _dump(st), r["turn"], r["status"])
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
    r = await _expire(request, r)
    if r["ver"] <= since and r["status"] != "done":
        wait = POLL_S
        left = _left_ms(r, _load(r), _now_ms())
        if left is not None:
            wait = max(0.05, min(POLL_S, left / 1000 + 0.05))  # vaqt tugashi bilan javob qaytadi
        try:
            await asyncio.wait_for(hub.event(rid).wait(), wait)
        except asyncio.TimeoutError:
            pass
        hub.seen[(rid, uid)] = time.time()
        r = await db.room_get(rid)
        if r:
            r = await _expire(request, r)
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
    r = await _expire(request, r)
    if r["status"] == "done":
        raise web.HTTPConflict(text="o'yin tugagan")
    if r["turn"] != seat:
        raise web.HTTPConflict(text="navbat sizda emas")
    if int(b.get("ver", -1)) != r["ver"]:
        raise web.HTTPConflict(text="eski versiya")
    turn = 1 if b.get("turn") == 1 else 0
    status = "done" if b.get("status") == "done" else "play" if r["p1"] else "wait"
    state = _state(b)
    old = _load(r)
    if any(k in old for k in SERVER_KEYS):
        new = json.loads(state)
        if isinstance(new, dict):
            for k in SERVER_KEYS:  # klient bu maydonlarni o'zgartira olmaydi
                new.pop(k, None)
                if k in old:
                    new[k] = old[k]
            now = _now_ms()
            c = new.get("clock")
            if isinstance(c, dict):
                if c.get("at"):
                    c["left"][seat] = max(0, int(c["left"][seat]) - (now - int(c["at"])))
                c["at"] = now if status == "play" and turn != seat else None
            new["mv"] = int(new.get("mv", 0)) + 1
            if new.get("drawOffer") == 1 - seat:
                new.pop("drawOffer")  # raqib taklif qilgandi, javob o'rniga yurdi — rad etildi
            state = _dump(new)
    await db.room_update(r["id"], state, turn, status)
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
    r = await _expire(request, r)
    if r["status"] != "play":
        raise web.HTTPConflict(text="o'yin davom etmayapti")
    state = _load(r)
    state["resign"] = seat
    state.pop("drawOffer", None)
    _stop_clock(r, state)
    await db.room_update(r["id"], _dump(state), r["turn"], "done")
    r = await db.room_get(r["id"])
    request.app[HUB_KEY].wake(r["id"])
    await _maybe_notify(request, r, 1 - seat, "🏳 Raqib taslim bo'ldi — siz yutdingiz!")
    return web.json_response(_public(r, uid))


def _stop_clock(r: dict, st: dict) -> None:
    c = st.get("clock")
    if isinstance(c, dict) and c.get("at"):
        c["left"][r["turn"]] = max(0, int(c["left"][r["turn"]]) - (_now_ms() - int(c["at"])))
        c["at"] = None


async def draw_room(request: web.Request) -> web.Response:
    """Durang: act = offer (taklif) | accept (qabul) | decline (rad). Navbatdan qat'i nazar."""
    uid = int(request["user"]["id"])
    b = await _body(request)
    act = b.get("act")
    if act not in ("offer", "accept", "decline"):
        raise web.HTTPBadRequest(text="act: offer | accept | decline")
    db: DB = request.app[DB_KEY]
    r = await db.room_get(str(b.get("id", "")))
    if not r:
        raise web.HTTPNotFound(text="xona topilmadi")
    seat = 0 if r["p0"] == uid else 1 if r["p1"] == uid else -1
    if seat < 0:
        raise web.HTTPForbidden(text="bu xonada emassiz")
    r = await _expire(request, r)
    if r["status"] != "play":
        raise web.HTTPConflict(text="o'yin davom etmayapti")
    st = _load(r)
    offer = st.get("drawOffer")
    status = r["status"]
    if act == "offer":
        if offer is not None:
            raise web.HTTPConflict(text="taklif allaqachon bor")
        at = st.get("drawAt") or [-1, -1]
        mv = int(st.get("mv", 0))
        if at[seat] == mv:
            raise web.HTTPConflict(text="bir yurishda bir marta taklif qilish mumkin")
        at[seat] = mv
        st["drawAt"] = at
        st["drawOffer"] = seat
        text = "🤝 Raqib durang taklif qildi — javob bering!"
    elif act == "accept":
        if offer != 1 - seat:
            raise web.HTTPConflict(text="taklif yo'q")
        st.pop("drawOffer")
        st["draw"] = "agreed"
        _stop_clock(r, st)
        status = "done"
        text = "🤝 Durang qabul qilindi."
    else:
        if offer != 1 - seat:
            raise web.HTTPConflict(text="taklif yo'q")
        st.pop("drawOffer")
        text = "❌ Durang taklifi rad etildi."
    await db.room_update(r["id"], _dump(st), r["turn"], status)
    r = await db.room_get(r["id"])
    request.app[HUB_KEY].wake(r["id"])
    await _maybe_notify(request, r, 1 - seat, text)
    return web.json_response(_public(r, uid))


def setup_rooms(app: web.Application) -> None:
    app[HUB_KEY] = RoomHub()
    app.router.add_post("/api/room", create_room)
    app.router.add_post("/api/room/join", join_room)
    app.router.add_get("/api/room", get_room)
    app.router.add_post("/api/room/move", move_room)
    app.router.add_post("/api/room/resign", resign_room)
    app.router.add_post("/api/room/draw", draw_room)


# DB_KEY api.py da e'lon qilingan — aylanma importsiz olish uchun shu yerda takrorlanmaydi
from .api import DB_KEY  # noqa: E402
