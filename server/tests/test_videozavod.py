"""Ishga tushirish: cd server && python -m tests.test_videozavod"""

import asyncio
import base64
import json
import tempfile
from dataclasses import replace
from datetime import timedelta
from pathlib import Path
from unittest import mock

from aiohttp.test_utils import TestClient, TestServer

from app import videozavod as vz
from app.api import create_app
from app.config import Config
from app.db import DB

TOKEN = "123456:TEST-token"


class FakeBot:
    def __init__(self) -> None:
        self.sent: list[tuple] = []

    async def send_video(self, chat, video, **kw):
        self.sent.append(("video", chat, kw.get("caption")))

    async def send_message(self, chat, text, **kw):
        self.sent.append(("text", chat, text))


async def test_videozavod() -> None:
    tmp = Path(tempfile.mkdtemp())
    cfg = replace(Config(), bot_token=TOKEN, db_path=tmp / "t.db", admin_ids={1}, allowed_origins=())
    db = DB(cfg.db_path)
    await db.open()
    app = create_app(cfg, db)
    client = TestClient(TestServer(app))
    await client.start_server()
    key = {"X-VZ-Key": vz.vz_key(TOKEN)}
    meta = base64.b64encode(json.dumps({"caption": "🎬 RU", "tavsif": "Тест «GAMEBOZOR» <b>", "fname": "a.mp4"}).encode()).decode()
    body = b"\0" * 200_000
    try:
        q = "til=ru&sana=2030-01-02"
        r = await client.get(f"/api/vz/holat?{q}")
        assert r.status == 401
        r = await client.get(f"/api/vz/holat?{q}", headers={"X-VZ-Key": "x"})
        assert r.status == 401
        r = await client.get("/api/vz/holat?til=xx&sana=2030-01-02", headers=key)
        assert r.status == 400
        r = await client.get(f"/api/vz/holat?{q}", headers=key)
        assert (await r.json())["bor"] is False

        # 96 KB dan katta tana ham qabul qilinadi (oqim)
        r = await client.put(f"/api/vz/upload?{q}&sec=61", data=body, headers={**key, "X-VZ-Meta": meta})
        assert r.status == 200, await r.text()
        assert (await r.json())["vaqt"].startswith("2030-01-02T06:00")
        r = await client.get(f"/api/vz/holat?{q}", headers=key)
        assert (await r.json())["bor"] is True
        r = await client.put(f"/api/vz/upload?{q}&sec=61", data=body, headers={**key, "X-VZ-Meta": meta})
        assert r.status == 409
        r = await client.put("/api/vz/upload?til=uz&sana=2030-01-02&sec=5", data=b"x", headers={**key, "X-VZ-Meta": meta})
        assert r.status == 400  # bo'sh video

        # joylash: vaqti kelmaguncha — yo'q, kelganda — kanalga video + tavsif, keyin fayl o'chadi
        bot = FakeBot()
        at = vz.slot_at("2030-01-02", "ru")
        clock = {"now": at - timedelta(minutes=5)}
        with mock.patch.object(vz, "_tashkent_now", lambda: clock["now"]):
            task = asyncio.create_task(vz.videozavod_loop(app, bot))
            await asyncio.sleep(0.3)
            assert bot.sent == [], bot.sent
            clock["now"] = at + timedelta(seconds=5)
            app[vz.STATE_KEY]["wake"].set()
            await asyncio.sleep(0.3)
            task.cancel()
        assert [x[0] for x in bot.sent] == ["video", "text"], bot.sent
        assert bot.sent[0][1] == vz.CHANNEL and "GAMEBOZOR" in bot.sent[1][2]
        assert not list(vz.vz_dir(cfg).glob("2030-01-02-ru.*"))
        assert await db.get_setting("vz_posted:2030-01-02:ru")
        r = await client.get(f"/api/vz/holat?{q}", headers=key)
        assert (await r.json())["bor"] is True  # joylangani ham "bor"

        # GitHub xatosi -> adminga
        app[vz.STATE_KEY]["bot"] = bot
        r = await client.post("/api/vz/xato", data="Error: <boom>".encode(), headers=key)
        assert r.status == 200
        assert bot.sent[-1][0] == "text" and "&lt;boom&gt;" in bot.sent[-1][2], bot.sent[-1]
        print("✓ videozavod")
    finally:
        await client.close()
        await db.close()


if __name__ == "__main__":
    asyncio.run(test_videozavod())
