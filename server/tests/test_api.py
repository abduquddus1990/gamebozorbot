"""Ishga tushirish: cd server && python -m tests.test_api"""

import asyncio
import json
import tempfile
import time
from dataclasses import replace
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from app.api import create_app, tashkent_day
from app.auth import AuthError, sign_init_data, verify_init_data
from app.config import Config
from app.db import DB

TOKEN = "123456:TEST-token"


def init_data(uid: int, name: str, age: int = 0) -> str:
    return sign_init_data(
        {"auth_date": str(int(time.time()) - age), "user": json.dumps({"id": uid, "first_name": name}), "query_id": "x"},
        TOKEN,
    )


def hdr(uid: int, name: str) -> dict:
    return {"X-Telegram-Init-Data": init_data(uid, name)}


def test_auth() -> None:
    assert verify_init_data(init_data(7, "Ali"), TOKEN)["id"] == 7
    for bad in (init_data(7, "Ali").replace("Ali", "Vali"), init_data(7, "Ali", age=200_000), ""):
        try:
            verify_init_data(bad, TOKEN)
            raise AssertionError("xato qabul qilindi")
        except AuthError:
            pass
    print("✓ auth")


async def test_api() -> None:
    tmp = Path(tempfile.mkdtemp())
    cfg = replace(Config(), bot_token=TOKEN, db_path=tmp / "t.db", dev_allow_no_auth=False, allowed_origins=())
    db = DB(cfg.db_path)
    await db.open()
    client = TestClient(TestServer(create_app(cfg, db)))
    await client.start_server()
    try:
        r = await client.get("/api/leaderboard?game=ball&level=1")
        assert r.status == 401

        ok = {"game": "ball", "level": 1, "score": 5000, "timeMs": 60000, "stars": 3, "cleared": 1}
        r = await client.post("/api/score", json=ok, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        assert (await r.json())["rank"] == 1

        r = await client.post("/api/score", json=ok, headers=hdr(1, "Ali"))
        assert r.status == 429  # juda tez

        r = await client.post("/api/score", json={**ok, "score": 9000}, headers=hdr(2, "Vali"))
        assert (await r.json())["rank"] == 1

        bads = (
            {**ok, "stars": 3, "cleared": 0.3},
            {**ok, "score": 299_000, "timeMs": 4000},
            {**ok, "level": 99},
            {**ok, "game": "yoq"},
            {**ok, "game": None},
        )
        for k, bad in enumerate(bads):
            r = await client.post("/api/score", json=bad, headers=hdr(100 + k, "Cheat"))
            assert r.status == 400, (bad, r.status)

        r = await client.get("/api/leaderboard?game=ball&level=1", headers=hdr(1, "Ali"))
        data = await r.json()
        assert [x["name"] for x in data["top"]] == ["Vali", "Ali"], data
        assert data["me"]["rank"] == 2

        r = await client.get("/api/leaderboard?game=boshqa&level=1", headers=hdr(1, "Ali"))
        assert r.status == 400

        day = tashkent_day()
        await asyncio.sleep(2.05)
        r = await client.post("/api/score", json={**ok, "level": 0, "daily": day, "score": 700}, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        r = await client.post("/api/score", json={**ok, "level": 0, "daily": "2020-01-01"}, headers=hdr(2, "Vali"))
        assert r.status == 400
        r = await client.get(f"/api/leaderboard?game=ball&daily={day}", headers=hdr(2, "Vali"))
        data = await r.json()
        assert data["top"][0]["name"] == "Ali" and data["me"] is None

        # Qizil To'p: oddiy natija o'tadi, kunlik yo'q, juda katta ball rad etiladi
        await asyncio.sleep(2.05)
        q = {"game": "qizil", "level": 1, "score": 4800, "timeMs": 25000, "stars": 3, "cleared": 1}
        r = await client.post("/api/score", json=q, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        r = await client.post("/api/score", json={**q, "level": 0, "daily": day}, headers=hdr(5, "X"))
        assert r.status == 400
        r = await client.post("/api/score", json={**q, "score": 59_000, "timeMs": 5000}, headers=hdr(6, "Y"))
        assert r.status == 400
        r = await client.get("/api/leaderboard?game=qizil&level=1", headers=hdr(1, "Ali"))
        assert (await r.json())["top"][0]["score"] == 4800

        # Shaxmat: faqat botni yutganda, 5 daraja, kunlik yo'q
        await asyncio.sleep(2.05)
        sx = {"game": "shaxmat", "level": 5, "score": 1000, "timeMs": 600_000, "stars": 0, "cleared": 0}
        r = await client.post("/api/score", json=sx, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        for k, bad in enumerate((
            {**sx, "level": 6},  # bunday bot yo'q
            {**sx, "score": 5_000},  # juda katta
            {**sx, "timeMs": 5_000},  # juda tez
            {**sx, "level": 0, "daily": day},  # kunlik yo'q
        )):
            r = await client.post("/api/score", json=bad, headers=hdr(200 + k, "Cheat"))
            assert r.status == 400, (bad, r.status)
        r = await client.get("/api/leaderboard?game=shaxmat&level=5", headers=hdr(1, "Ali"))
        assert (await r.json())["top"][0]["score"] == 1000
        r = await client.get("/api/leaderboard?game=blocks&level=1", headers=hdr(1, "Ali"))
        assert r.status == 400  # Blok Puzzle olib tashlangan

        # Minora
        await asyncio.sleep(2.05)
        mn = {"game": "minora", "level": 1, "score": 990, "timeMs": 49_000, "stars": 0, "cleared": 0}
        r = await client.post("/api/score", json=mn, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        r = await client.post("/api/score", json={**mn, "score": 50_000, "timeMs": 60_000}, headers=hdr(401, "Cheat"))
        assert r.status == 400

        # Penalti
        await asyncio.sleep(2.05)
        pn = {"game": "penalty", "level": 3, "score": 1700, "timeMs": 45_000, "stars": 2, "cleared": 0}
        r = await client.post("/api/score", json=pn, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        for k, bad in enumerate(({**pn, "level": 13}, {**pn, "score": 20_000, "timeMs": 20_000})):
            r = await client.post("/api/score", json=bad, headers=hdr(500 + k, "Cheat"))
            assert r.status == 400, (bad, r.status)

        # Bu qaysi davlat?
        await asyncio.sleep(2.05)
        dv = {"game": "davlat", "level": 2, "score": 3200, "timeMs": 70_000, "stars": 2, "cleared": 0}
        r = await client.post("/api/score", json=dv, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        for k, bad in enumerate(({**dv, "level": 5}, {**dv, "score": 9000, "timeMs": 10_000})):
            r = await client.post("/api/score", json=bad, headers=hdr(600 + k, "Cheat"))
            assert r.status == 400, (bad, r.status)

        # Samarqand Xazinasi
        await asyncio.sleep(2.05)
        xz = {"game": "xazina", "level": 5, "score": 8000, "timeMs": 90_000, "stars": 3, "cleared": 0}
        r = await client.post("/api/score", json=xz, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        for k, bad in enumerate(({**xz, "level": 31}, {**xz, "score": 500_000}, {**xz, "score": 90_000, "timeMs": 5_000})):
            r = await client.post("/api/score", json=bad, headers=hdr(300 + k, "Cheat"))
            assert r.status == 400, (bad, r.status)

        # Mini App xatolari: imzosiz ham qabul qilinadi, imzo bo'lsa foydalanuvchi aniqlanadi
        r = await client.post("/api/log", json={"kind": "boot", "message": "yuklanmadi", "platform": "android", "tgVersion": "8.0"})
        assert r.status == 200, await r.text()
        r = await client.post("/api/log", json={"kind": "error", "message": "x" * 5000, "initData": init_data(1, "Ali")})
        assert r.status == 200
        errs = await db.recent_client_errors()
        assert errs[0]["user_id"] == 1 and len(errs[0]["message"]) == 500 and errs[1]["user_id"] is None, errs
        for _ in range(10):
            r = await client.post("/api/log", json={"message": "spam"})
        assert r.status == 429  # bitta IP dan daqiqasiga 10 tadan ko'p emas
        r = await client.post("/api/log", data="emas json")
        assert r.status in (400, 429)

        # Online xona: yaratish → do'st qo'shiladi → navbat bilan yurish → long-poll
        r = await client.post("/api/room", json={"game": "bilyard", "state": {"balls": [1, 2]}}, headers=hdr(1, "Ali"))
        room = await r.json()
        assert r.status == 200 and room["seat"] == 0 and room["status"] == "wait" and len(room["id"]) == 8, room
        rid = room["id"]
        assert (await client.post("/api/room", json={"game": "blocks"}, headers=hdr(1, "Ali"))).status == 400
        r = await client.post("/api/room/join", json={"id": rid}, headers=hdr(2, "Vali"))
        j = await r.json()
        assert j["seat"] == 1 and j["status"] == "play" and j["names"] == ["Ali", "Vali"], j
        r = await client.post("/api/room/join", json={"id": rid}, headers=hdr(3, "Uchinchi"))
        assert (await r.json())["seat"] == -1  # uchinchi kishi — faqat tomoshabin
        ver = j["ver"]
        r = await client.post("/api/room/move", json={"id": rid, "ver": ver, "state": {"x": 1}, "turn": 0}, headers=hdr(2, "Vali"))
        assert r.status == 409  # navbat Ali'da
        poll = asyncio.ensure_future(client.get(f"/api/room?id={rid}&since={ver}", headers=hdr(2, "Vali")))
        await asyncio.sleep(0.2)
        assert not poll.done()  # yangilik yo'q — kutyapti
        r = await client.post("/api/room/move", json={"id": rid, "ver": ver, "state": {"x": 1}, "turn": 1}, headers=hdr(1, "Ali"))
        assert r.status == 200, await r.text()
        got = await (await asyncio.wait_for(poll, 3)).json()
        assert got["ver"] == ver + 1 and got["turn"] == 1 and got["state"] == {"x": 1}, got
        r = await client.post("/api/room/move", json={"id": rid, "ver": ver, "state": {}, "turn": 0}, headers=hdr(2, "Vali"))
        assert r.status == 409  # eski versiya
        r = await client.post("/api/room/move", json={"id": rid, "ver": ver + 1, "state": {"w": 1}, "turn": 0, "status": "done"}, headers=hdr(2, "Vali"))
        assert (await r.json())["status"] == "done"
        r = await client.post("/api/room/move", json={"id": rid, "ver": ver + 2, "state": {}, "turn": 1}, headers=hdr(1, "Ali"))
        assert r.status == 409  # tugagan
        r = await client.post("/api/room", json={"game": "nard", "state": "x" * 70_000}, headers=hdr(1, "Ali"))
        assert r.status == 413

        # Shaxmat: taslim bo'lish navbatdan qat'i nazar; holat saqlanadi, resign = o'rindiq
        r = await client.post("/api/room", json={"game": "shaxmat", "state": {"n": 0, "moves": []}}, headers=hdr(1, "Ali"))
        sid = (await r.json())["id"]
        r = await client.post("/api/room/resign", json={"id": sid}, headers=hdr(1, "Ali"))
        assert r.status == 409  # hali raqib yo'q
        await client.post("/api/room/join", json={"id": sid}, headers=hdr(2, "Vali"))
        r = await client.post("/api/room/resign", json={"id": sid}, headers=hdr(3, "Begona"))
        assert r.status == 403
        r = await client.post("/api/room/resign", json={"id": sid}, headers=hdr(2, "Vali"))  # navbat Alida, Vali taslim
        got = await r.json()
        assert got["status"] == "done" and got["state"] == {"n": 0, "moves": [], "resign": 1}, got
        r = await client.post("/api/room/resign", json={"id": sid}, headers=hdr(1, "Ali"))
        assert r.status == 409  # tugagan

        # Kunlik hisobot: ilovani ochganlar va o'yinlar bo'yicha
        rep = await db.day_report(day)
        games = {g["game"]: g for g in rep["games"]}
        assert rep["active"] >= 2 and rep["new"] >= 2 and games["minora"]["plays"] == 1, rep
        assert len(rep["week"]) == 7 and rep["week"][-1] == (day, rep["active"]), rep["week"]

        r = await client.get("/api/me", headers=hdr(1, "Ali"))
        me = await r.json()
        assert me["games"]["ball"]["stars"] == 3 and me["games"]["ball"]["plays"] == 1, me
        assert me["admin"] is False  # ADMIN_IDS bo'sh

        # ADMIN_IDS da bo'lsa — admin: true (Mini App'da barcha darajalar ochiladi)
        admin_client = TestClient(TestServer(create_app(replace(cfg, admin_ids={1}), db)))
        await admin_client.start_server()
        try:
            assert (await (await admin_client.get("/api/me", headers=hdr(1, "Ali"))).json())["admin"] is True
            assert (await (await admin_client.get("/api/me", headers=hdr(2, "Vali"))).json())["admin"] is False
        finally:
            await admin_client.close()
        print("✓ api")
    finally:
        await client.close()
        await db.close()


async def test_chess_clock_draw() -> None:
    """Shaxmat soati (server hisoblaydi) va durang taklifi."""
    from app import rooms

    tmp = Path(tempfile.mkdtemp())
    cfg = replace(Config(), bot_token=TOKEN, db_path=tmp / "c.db", dev_allow_no_auth=False, allowed_origins=())
    db = DB(cfg.db_path)
    await db.open()
    client = TestClient(TestServer(create_app(cfg, db)))
    await client.start_server()
    A, V = hdr(1, "Ali"), hdr(2, "Vali")
    try:
        r = await client.post("/api/room", json={"game": "shaxmat", "state": {"n": 0, "moves": []}, "clock": 99}, headers=A)
        assert r.status == 400  # 1..60 daqiqa
        # klient soatni o'zi yozolmaydi
        r = await client.post("/api/room", json={"game": "shaxmat", "state": {"n": 0, "moves": [], "clock": {"left": [1, 1]}}, "clock": 5}, headers=A)
        j = await r.json()
        rid = j["id"]
        assert j["state"]["clock"] == {"base": 300_000, "left": [300_000, 300_000], "at": None}, j
        assert isinstance(j["now"], int)
        j = await (await client.post("/api/room/join", json={"id": rid}, headers=V)).json()
        assert j["state"]["clock"]["at"], j  # oqning soati yura boshladi
        await asyncio.sleep(0.15)
        j = await (await client.post("/api/room/move", json={"id": rid, "ver": j["ver"], "state": {"n": 1, "moves": ["e2e4"], "clock": None, "mv": 99}, "turn": 1}, headers=A)).json()
        c = j["state"]["clock"]
        assert 299_000 < c["left"][0] <= 300_000 - 150 and c["left"][1] == 300_000 and c["at"], c
        assert j["state"]["mv"] == 1

        # Durang: Vali taklif qiladi, ikkinchi marta shu yurishda — yo'q; Ali rad etadi
        r = await client.post("/api/room/draw", json={"id": rid, "act": "accept"}, headers=A)
        assert r.status == 409  # taklif yo'q
        j = await (await client.post("/api/room/draw", json={"id": rid, "act": "offer"}, headers=V)).json()
        assert j["state"]["drawOffer"] == 1
        r = await client.post("/api/room/draw", json={"id": rid, "act": "accept"}, headers=V)
        assert r.status == 409  # o'z taklifini qabul qilolmaydi
        j = await (await client.post("/api/room/draw", json={"id": rid, "act": "decline"}, headers=A)).json()
        assert "drawOffer" not in j["state"]
        r = await client.post("/api/room/draw", json={"id": rid, "act": "offer"}, headers=V)
        assert r.status == 409  # bir yurishda bir marta
        # Vali yuradi -> endi yana taklif mumkin; Ali taklif qiladi, Vali yursa — rad etilgan hisoblanadi
        j = await (await client.post("/api/room/move", json={"id": rid, "ver": j["ver"], "state": {"n": 2, "moves": ["e2e4", "e7e5"]}, "turn": 0}, headers=V)).json()
        j = await (await client.post("/api/room/draw", json={"id": rid, "act": "offer"}, headers=A)).json()
        assert j["state"]["drawOffer"] == 0
        j = await (await client.post("/api/room/move", json={"id": rid, "ver": j["ver"], "state": {"n": 3, "moves": ["e2e4", "e7e5", "g1f3"]}, "turn": 1}, headers=A)).json()
        assert j["state"]["drawOffer"] == 0  # o'z taklifi yurishdan keyin ham turadi
        j = await (await client.post("/api/room/draw", json={"id": rid, "act": "accept"}, headers=V)).json()
        assert j["status"] == "done" and j["state"]["draw"] == "agreed" and j["state"]["clock"]["at"] is None, j

        # Vaqt tugashi: 1 daqiqalik o'yin, soatni sun'iy ravishda tugatamiz
        r = await client.post("/api/room", json={"game": "shaxmat", "state": {"n": 0, "moves": []}, "clock": 1}, headers=A)
        rid = (await r.json())["id"]
        j = await (await client.post("/api/room/join", json={"id": rid}, headers=V)).json()
        row = await db.room_get(rid)
        st = json.loads(row["state"])
        st["clock"]["left"] = [400, 60_000]
        await db.room_update(rid, json.dumps(st), 0, "play")
        ver = (await db.room_get(rid))["ver"]
        t0 = time.time()
        j = await (await client.get(f"/api/room?id={rid}&since={ver}", headers=V)).json()
        assert time.time() - t0 < 2, "long-poll vaqt tugashi bilan qaytishi kerak"
        assert j["status"] == "done" and j["state"]["timeout"] == 0 and j["state"]["clock"]["left"][0] == 0, j
        r = await client.post("/api/room/move", json={"id": rid, "ver": j["ver"], "state": {"n": 1, "moves": ["e2e4"]}, "turn": 1}, headers=A)
        assert r.status == 409  # vaqt tugagan — yurish qabul qilinmaydi
        assert rooms.SERVER_KEYS
        print("✓ shaxmat soati va durang")
    finally:
        await client.close()
        await db.close()


if __name__ == "__main__":
    test_auth()
    asyncio.run(test_api())
    asyncio.run(test_chess_clock_draw())
    print("Hammasi o'tdi ✅")
