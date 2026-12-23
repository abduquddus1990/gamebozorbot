"""O'yin yaratish (UGC) testlari. Ishga tushirish: cd server && python -m tests.test_ugc

Haqiqiy AI va Telegram chaqirilmaydi: FakeAI va FakeBot ishlatiladi.
"""

import asyncio
import json
import tempfile
import time
from dataclasses import replace
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from app.ai import AIClient, AIError, Usage
from app.api import create_app
from app.config import Config
from app.db import DB
from app.moderation import BLOCKLIST
from app.tiers import TIERS, limits_for
from app.ugc import Services, UgcError
from app.ugc_schema import SchemaError, json_schema, validate
from tests.test_api import hdr

TOKEN = "123456:TEST-token"

QUIZ = {"title": "Futbol savollari", "theme": "kun", "time_per_q": 15,
        "questions": [{"q": "Messi qaysi davlatdan?", "answers": ["Argentina", "Braziliya", "Ispaniya"], "correct": 0}]}
RUNNER = {"title": "Mushuk yuguradi", "theme": "orman", "hero": "🐱", "obstacle": "🌵", "coin": "🪙",
          "levels": [{"length": 30, "speed": 2, "obstacles": 2, "coins": 3}]}
PLATFORMER = {"title": "Tog' sarguzashti", "theme": "qish", "hero": "🐱", "enemy": "🐺", "coin": "🍎", "goal": "🚩",
              "levels": [{"name": f"L{i}", "length": 80, "gaps": 2, "enemies": 2, "coins": 3, "platforms": 2, "seed": i + 1} for i in range(12)]}
ADVENTURE = {
    "title": "Qal'a siri", "theme": "tun", "hero": "🧙", "intro": "Qadimiy qal'a...", "start": "a",
    "items": [{"id": "key", "name": "Kalit", "emoji": "🔑"}],
    "scenes": [
        {"id": "a", "text": "Darvoza yopiq.", "choices": [{"text": "Kalit qidir", "to": "b", "give_item": "key"}, {"text": "Ochish", "to": "c", "need_item": "key"}]},
        {"id": "b", "text": "Kalit topding!", "choices": [{"text": "Qaytish", "to": "a"}]},
        {"id": "c", "text": "Boss!", "enemy": {"name": "Ajdar", "emoji": "🔥", "hp": 5, "power": 2}, "choices": [{"text": "Jang", "to": "win"}]},
        {"id": "win", "text": "G'alaba!", "ending": "win"},
    ],
}


class FakeAI(AIClient):
    """Navbatdagi javoblarni qaytaradi; har chaqiruv narxi — $0.02."""

    def __init__(self, cfg, answers):
        super().__init__(cfg)
        self.answers = list(answers)
        self.calls = []

    async def make_game(self, key, user, schema, max_tokens):
        self.calls.append({"key": key, "max_tokens": max_tokens, "user": user, "schema": schema})
        a = self.answers.pop(0) if self.answers else AIError("bo'sh")
        if isinstance(a, Exception):
            raise a
        return json.loads(json.dumps(a)), Usage(key, 1000, 500, 0.02)


class FakeBot:
    def __init__(self):
        self.sent, self.refunds, self.invoices = [], [], []

    async def send_message(self, uid, text, reply_markup=None, **kw):
        self.sent.append((uid, text))

    async def create_invoice_link(self, **kw):
        self.invoices.append(kw)
        return f"https://t.me/$inv{len(self.invoices)}"

    async def refund_star_payment(self, user_id, telegram_payment_charge_id):
        self.refunds.append((user_id, telegram_payment_charge_id))


async def make_svc(answers=(), **cfg_kw):
    tmp = Path(tempfile.mkdtemp())
    kw = {"ai_daily_limit": 1.0, "ai_monthly_limit": 5.0, **cfg_kw}
    cfg = replace(Config(), bot_token=TOKEN, db_path=tmp / "t.db", anthropic_key="x", admin_ids={999}, **kw)
    db = DB(cfg.db_path)
    await db.open()
    svc = Services(cfg, db)
    svc.ai = FakeAI(cfg, answers)
    svc.bot = FakeBot()
    return svc


async def user(svc, uid, age_days=10, lang="uz"):
    await svc.db.upsert_user({"id": uid, "first_name": f"U{uid}"})
    await svc.store.exec("UPDATE users SET created_at = ?, lang = ? WHERE id = ?", int(time.time() - age_days * 86400), lang, uid)


async def expect(code, coro):
    try:
        await coro
    except UgcError as e:
        assert e.code == code, (e.code, code)
        return e
    raise AssertionError(f"{code} kutilgan edi")


# ---------------------------------------------------------------------- sxema


def test_schema() -> None:
    lim_f = limits_for("free")
    q = validate("quiz", QUIZ, lim_f)
    assert q["engine"] == "quiz" and q["questions"][0]["correct"] == 0
    # chegaraga keltirish va kesish
    r = validate("runner", {**RUNNER, "levels": [{"length": 9999, "speed": -3, "obstacles": 2, "coins": 1}] * 20}, lim_f)
    assert len(r["levels"]) == 5 and r["levels"][0]["length"] == 120 and r["levels"][0]["speed"] == 1
    # bepul tarifda pro qahramon yo'q
    try:
        validate("runner", {**RUNNER, "hero": "🦄"}, lim_f)
        raise AssertionError
    except SchemaError:
        pass
    assert validate("runner", {**RUNNER, "hero": "🦄"}, limits_for("pro"))["hero"] == "🦄"
    # havola va HTML tozalanadi, ortiqcha maydonlar tashlanadi
    x = validate("quiz", {**QUIZ, "title": "<b>Zo'r</b> https://evil.com @spam_bot", "script": "alert(1)"}, lim_f)
    assert "http" not in x["title"] and "<" not in x["title"] and "@spam" not in x["title"] and "script" not in x
    # O'rta: 15 level
    assert len(validate("platformer", PLATFORMER, limits_for("medium"))["levels"]) == 12
    assert len(validate("platformer", {**PLATFORMER, "levels": PLATFORMER["levels"] * 3}, limits_for("medium"))["levels"]) == 15
    # sarguzasht
    a = validate("adventure", ADVENTURE, limits_for("pro"))
    assert a["scenes"][3]["choices"] == []
    for bad in (
        {**ADVENTURE, "start": "zzz"},
        {**ADVENTURE, "scenes": [s for s in ADVENTURE["scenes"] if s["id"] != "win"]},
        {**ADVENTURE, "scenes": ADVENTURE["scenes"] + [{"id": "a", "text": "x", "ending": "lose"}]},
    ):
        try:
            validate("adventure", bad, limits_for("pro"))
            raise AssertionError(bad)
        except SchemaError:
            pass
    # matn byudjeti
    long_q = {**QUIZ, "questions": [{"q": "S" * 140, "answers": ["A" * 60, "B" * 60, "C" * 60, "D" * 60], "correct": 1}] * 10}
    try:
        validate("quiz", long_q, lim_f)
        raise AssertionError
    except SchemaError as e:
        assert "uzun" in str(e)
    # AI sxemasi tarif chegarasini o'z ichiga oladi
    js = json_schema("platformer", limits_for("medium"))
    assert js["properties"]["levels"]["maxItems"] == 15 and js["additionalProperties"] is False
    print("✓ sxema va validator")


def test_moderation() -> None:
    for bad in ("Sen jalab", "ЖАЛАБ сан", "бля буду", "kazino o'yini", "п1зд", "qo‘taq"):
        assert BLOCKLIST.find(bad), bad
    for ok in ("Nashriyot kitoblari", "Наша команда победила", "Messi va Ronaldu", "Skeyt parki", "Ставки на урок", "сукно"):
        assert not BLOCKLIST.find(ok), (ok, BLOCKLIST.find(ok))
    BLOCKLIST.add("yomonso'z*", "uz_lat")
    assert BLOCKLIST.find("yomonso'zlar")
    BLOCKLIST.remove("yomonso'z*")
    assert not BLOCKLIST.find("yomonso'zlar")
    print("✓ moderatsiya")


def test_cap() -> None:
    cfg = replace(Config(), anthropic_key="x")
    ai = AIClient(cfg)
    lim = limits_for("medium")
    schema = json_schema("platformer", lim)
    tr = TIERS["medium"]
    mt, worst = ai.plan("sonnet", "", "x" * 1500, schema, tr.ai_cap, tr.max_out_tokens)
    assert worst <= tr.ai_cap + 1e-9 and mt <= tr.max_out_tokens
    tr = TIERS["pro"]
    mt, worst = ai.plan("sonnet", "", "x" * 6000, json_schema("adventure", limits_for("pro")), tr.ai_cap, tr.max_out_tokens)
    assert worst <= tr.ai_cap + 1e-9
    print(f"✓ chek: O'rta/Pro eng yomon holat ≤ chek (pro max_tokens={mt})")


# ---------------------------------------------------------------------- xizmat


async def test_free_and_remix() -> None:
    svc = await make_svc()
    await user(svc, 1)
    await user(svc, 2)
    gids = [await svc.create_free(1, "quiz", QUIZ) for _ in range(3)]
    await expect("free_limit", svc.create_free(1, "quiz", QUIZ))
    await expect("engine_not_free", svc.create_free(2, "platformer", PLATFORMER))
    await expect("banned_word", svc.create_free(2, "quiz", {**QUIZ, "title": "jalab o'yin"}))
    g2 = await svc.remix(2, gids[0])
    g = await svc.store.game(g2)
    assert g["owner"] == 2 and g["remix_of"] == gids[0] and g["watermark"] == "big"
    await svc.edit_free(2, g2, {**QUIZ, "title": "Yangi nom"})
    assert (await svc.store.game(g2))["title"] == "Yangi nom"
    await expect("not_owner", svc.edit_free(1, g2, QUIZ))
    print("✓ bepul o'yin, limit 3, remiks")


async def test_paid_flow() -> None:
    svc = await make_svc([{"bad": 1}, PLATFORMER])  # 1-javob xato -> qayta urinish
    await user(svc, 10)
    await user(svc, 11, age_days=0)
    await svc.rewards.on_referral(11, 10)
    await expect("needs_pro", svc.create_order(11, {"tier": "medium", "engine": "platformer", "prompt": "Boss va dialoglar bilan o'yin"}))
    await expect("engine_tier", svc.create_order(11, {"tier": "medium", "engine": "adventure", "prompt": "Qal'a haqida o'yin"}))
    await expect("prompt_long", svc.create_order(11, {"tier": "medium", "engine": "platformer", "prompt": "a" * 1501}))
    r = await svc.create_order(11, {"tier": "medium", "engine": "platformer", "prompt": "Qishki tog'da mushuk baliq yig'adi, 12 level"})
    assert r["status"] == "pending" and r["stars"] == 129 and r["invoice_url"].startswith("https://t.me/")
    payload = f"o:{r['order_id']}"
    assert await svc.pre_checkout(payload, 11, 129, "XTR") is None
    assert await svc.pre_checkout(payload, 11, 100, "XTR")  # narx boshqa
    assert await svc.pre_checkout(payload, 12, 129, "XTR")  # boshqa odam
    await svc.paid(payload, 11, 129, "CH1")
    await svc.paid(payload, 11, 129, "CH1")  # takror — e'tiborsiz
    assert (await svc.store.order(r["order_id"]))["status"] == "queued"
    assert await svc.run_once()
    o = await svc.store.order(r["order_id"])
    assert o["status"] == "done" and o["game_id"], o
    g = await svc.store.game(o["game_id"])
    assert g["tier"] == "medium" and g["watermark"] == "small" and g["leaderboard"] == 1 and g["edits_left"] == 2
    assert len(g["cfg"]["levels"]) == 12 and len(svc.ai.calls) == 2
    assert svc.ai.calls[0]["max_tokens"] <= TIERS["medium"].max_out_tokens
    bal = await svc.store.credit_balance(11)
    assert bal["edit"]["n"] >= 2 and bal["discount30"]["n"] == 1, bal  # welcome yo'q (bevosita yozildi), ref1 + birinchi xarid
    assert (await svc.store.credit_balance(10))["medium"]["n"] == 1  # taklif qilgan: 2-bosqich
    # ikkinchi buyurtma −30%
    r2 = await svc.create_order(11, {"tier": "medium", "engine": "platformer", "prompt": "Ikkinchi o'yin: dengizda baliq"})
    assert r2["stars"] == 91 and r2["discount"]
    # bepul tahrir (tarif ichida)
    svc.ai.answers = [{**PLATFORMER, "title": "Yangi nom"}]
    e = await svc.create_order(11, {"kind": "edit", "game_id": g["id"], "prompt": "Nomini o'zgartir"})
    assert e["allowance"] and (await svc.store.game(g["id"]))["edits_left"] == 1
    await svc.run_once()
    assert (await svc.store.game(g["id"]))["title"] == "Yangi nom"
    # muvaffaqiyatsiz tahrir — bepul tahrir qaytadi
    svc.ai.answers = [{"x": 1}, {"y": 2}]
    await svc.create_order(11, {"kind": "edit", "game_id": g["id"], "prompt": "Yana o'zgartir"})
    await svc.run_once()
    assert (await svc.store.game(g["id"]))["edits_left"] == 1
    # bepul tahrirlar tugadi -> 25⭐ invoice
    await svc.store.set_game(g["id"], edits_left=0)
    e2 = await svc.create_order(11, {"kind": "edit", "game_id": g["id"], "prompt": "Yana bir tahrir"})
    assert e2["stars"] == 25 and e2["status"] == "pending"
    print("✓ pullik oqim: invoice → pre_checkout → to'lov → navbat → AI (qayta urinish) → o'yin; bonuslar, −30%, tahrirlar")


async def test_refunds_and_budget() -> None:
    svc = await make_svc([{"bad": 1}, {"bad": 2}])
    await user(svc, 20)
    r = await svc.create_order(20, {"tier": "medium", "engine": "platformer", "prompt": "Tog'da sakraydigan mushuk"})
    await svc.paid(f"o:{r['order_id']}", 20, 129, "CH20")
    await svc.run_once()
    o = await svc.store.order(r["order_id"])
    assert o["status"] == "refunded" and svc.bot.refunds == [(20, "CH20")], (o, svc.bot.refunds)
    assert any("qaytarildi" in m for _, m in svc.bot.sent)
    # kunlik limit tugagan
    svc2 = await make_svc([PLATFORMER], ai_daily_limit=0.01)
    await user(svc2, 21)
    r = await svc2.create_order(21, {"tier": "medium", "engine": "platformer", "prompt": "Tog'da sakraydigan mushuk"})
    await svc2.paid(f"o:{r['order_id']}", 21, 129, "CH21")
    await svc2.run_once()
    o = await svc2.store.order(r["order_id"])
    assert o["status"] == "refunded" and o["error"] == "why_busy" and not svc2.ai.calls
    # kredit bilan — xato bo'lsa kredit qaytadi
    svc3 = await make_svc([AIError("500")])
    await user(svc3, 22)
    await svc3.rewards.grant(22, "pro", "admin:test", force=True, notify=False)
    await expect("parent_ok_required", svc3.create_order(22, {"tier": "pro", "engine": "adventure", "prompt": "Qal'a siri haqida sarguzasht", "use_credit": True}))
    r = await svc3.create_order(22, {"tier": "pro", "engine": "adventure", "prompt": "Qal'a siri haqida sarguzasht", "use_credit": True, "parent_ok": True})
    assert r["status"] == "queued"
    await svc3.run_once()
    assert (await svc3.store.order(r["order_id"]))["status"] == "failed"
    assert (await svc3.store.credit_balance(22))["pro"]["n"] == 1
    # soatiga 3 tadan ko'p emas
    for i in range(3):
        await svc3.store.create_order(uid=22, kind="gen", tier="medium", engine="runner", status="done")
    await expect("rate_limit", svc3.create_order(22, {"tier": "medium", "engine": "runner", "prompt": "Yana bir o'yin kerak"}))
    print("✓ refund: AI xatosi → Stars qaytadi; limit tugasa AI chaqirilmaydi; kredit qaytadi; soatlik limit")


async def test_preview_addons_complaints() -> None:
    svc = await make_svc([{**PLATFORMER, "levels": PLATFORMER["levels"][:1]}])
    await user(svc, 30, age_days=1)
    await expect("preview_new_account", svc.request_preview(30, "medium", "platformer", "Qishki tog'da mushuk"))
    await user(svc, 31)
    pid = await svc.request_preview(31, "medium", "platformer", "Qishki tog'da mushuk")
    await expect("preview_daily", svc.request_preview(31, "medium", "platformer", "Yana bitta preview"))
    await svc.run_once()
    p = await svc.store.preview(pid)
    assert p["status"] == "done" and len(p["cfg"]["levels"]) == 1
    assert svc.ai.calls[0]["key"] == "haiku" and svc.ai.calls[0]["schema"]["properties"]["levels"]["maxItems"] == 1
    # qo'shimcha: belgini olish (bepul o'yin)
    gid = await svc.create_free(31, "runner", RUNNER)
    r = await svc.create_order(31, {"kind": "watermark", "game_id": gid})
    assert r["stars"] == 49
    await svc.paid(f"o:{r['order_id']}", 31, 49, "CHW")
    assert (await svc.store.game(gid))["watermark"] == "none"
    await expect("already", svc.create_order(31, {"kind": "watermark", "game_id": gid}))
    await expect("top_needs_catalog", svc.create_order(31, {"kind": "top", "game_id": gid}))
    # katalog + shikoyatlar: yangi akkauntlar (0.3) 5 ga yetkaza olmaydi
    await svc.submit_catalog(31, gid)
    await svc.review(999, gid, "ok")
    assert (await svc.store.catalog("top"))[0]["id"] == gid
    for i in range(10):
        await user(svc, 100 + i, age_days=0)
        await svc.report(gid, 100 + i, "spam")
    assert (await svc.store.game(gid))["catalog"] == "approved"
    for i in range(3):
        await user(svc, 200 + i, age_days=30)
        await svc.report(gid, 200 + i, "yomon")
    assert (await svc.store.game(gid))["catalog"] == "review"
    assert not await svc.store.catalog("top")
    # streak
    for d in ("2026-12-01", "2026-12-02", "2026-12-03"):
        await svc.rewards.on_visit(31, d)
    assert (await svc.store.credit_balance(31))["edit"]["n"] >= 1
    print("✓ preview (Haiku, 1 level, kuniga 1), qo'shimchalar, katalog, shikoyat og'irligi, streak")


async def test_http() -> None:
    svc = await make_svc()
    client = TestClient(TestServer(create_app(svc.cfg, svc.db, svc)))
    await client.start_server()
    try:
        r = await client.get("/api/ugc/legal?doc=terms&lang=ru")
        assert r.status == 200 and "Правила" in (await r.json())["text"]
        assert (await client.get("/api/ugc/me")).status == 401
        r = await client.get("/api/ugc/tiers", headers=hdr(5, "Ali"))
        d = await r.json()
        assert d["tiers"]["medium"]["price"] == 129 and d["tiers"]["pro"]["price"] == 599 and d["support"] == "ai_loyihachi"
        r = await client.get("/api/ugc/me", headers=hdr(5, "Ali"))
        me = await r.json()
        assert me["credits"]["edit"]["n"] == 1, me  # yangi foydalanuvchiga 1 bepul tahrir
        r = await client.post("/api/ugc/free", json={"engine": "quiz", "cfg": QUIZ}, headers=hdr(5, "Ali"))
        gid = (await r.json())["game_id"]
        r = await client.get(f"/api/ugc/game/{gid}", headers=hdr(6, "Vali"))
        g = await r.json()
        assert g["cfg"]["title"] == QUIZ["title"] and not g["mine"] and g["remixable"]
        r = await client.post("/api/ugc/free", json={"engine": "quiz", "cfg": {**QUIZ, "title": "сука"}}, headers=hdr(6, "Vali"))
        assert r.status == 400 and (await r.json())["error"] == "banned_word"
        r = await client.post("/api/ugc/order", json={"tier": "medium", "engine": "runner", "prompt": "Mushuk yuguradi va baliq yig'adi"}, headers=hdr(6, "Vali"))
        d = await r.json()
        assert d["status"] == "pending" and d["invoice_url"], d
        r = await client.get(f"/api/ugc/order/{d['order_id']}", headers=hdr(5, "Ali"))
        assert r.status == 404  # boshqa odamning buyurtmasi
    finally:
        await client.close()
    print("✓ HTTP: /api/ugc/*")


async def main() -> None:
    test_schema()
    test_moderation()
    test_cap()
    await test_free_and_remix()
    await test_paid_flow()
    await test_refunds_and_budget()
    await test_preview_addons_complaints()
    await test_http()
    print("UGC testlari o'tdi ✅")


if __name__ == "__main__":
    import os
    import traceback

    try:
        asyncio.run(main())
    except BaseException:
        traceback.print_exc()
        os._exit(1)  # aiosqlite oqimlari jarayonni ushlab qolmasin
    os._exit(0)
