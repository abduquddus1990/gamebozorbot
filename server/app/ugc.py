"""O'yin yaratish xizmati: bepul forma, preview, buyurtma, Stars to'lov, AI navbati, refund, katalog.

Oqim (pullik):
  Mini App -> POST /api/ugc/order -> buyurtma 'pending' + Stars invoice havolasi
  -> foydalanuvchi to'laydi -> pre_checkout (tekshiruv) -> successful_payment -> 'queued'
  -> worker: AI (chek bilan) -> validate -> moderatsiya -> o'yin saqlanadi -> 'done' -> botdan xabar
  -> xato bo'lsa: Stars AVTOMATIK qaytariladi (yoki kredit qaytadi) -> 'refunded'
"""

import asyncio
import html
import json
import logging
import math
import time
from dataclasses import dataclass, field

from .ai import AIClient, AIError, BudgetError, build_user_message
from .i18n import ADDON_NAMES, ENGINE_NAMES, TIER_NAMES, name, t
from .moderation import BLOCKLIST
from .rewards import Rewards, month_start
from .tiers import ADDONS, DISCOUNT_PCT, LEVEL_PACK, TIERS, TOP_DAYS, engine_allowed, limits_for, needs_pro
from .ugc_schema import SchemaError, all_texts, json_schema, validate
from .ugc_store import UgcStore, now

log = logging.getLogger("ugc")

FLAG_DEFAULTS = {"generation": 1, "preview": 1, "pro": 1, "rewards": 1, "catalog": 1, "gifts": 0, "ads": 0}
AI_KINDS = ("gen", "edit", "big_edit", "levels")
INSTANT_ADDONS = ("watermark", "sprites", "leaderboard", "top")
PENDING_TTL = 3600
TZ = 5 * 3600


class UgcError(Exception):
    def __init__(self, code: str, status: int = 400, **extra):
        super().__init__(code)
        self.code, self.status, self.extra = code, status, extra


def day_start(ts: float | None = None) -> int:
    ts = ts or time.time()
    return int((ts + TZ) // 86400 * 86400 - TZ)


@dataclass
class Services:
    cfg: object
    db: object
    ai: object = None
    bot: object = None
    store: UgcStore = field(init=False)
    rewards: Rewards = field(init=False)

    def __post_init__(self):
        self.store = UgcStore(self.db)
        self.rewards = Rewards(self)
        if self.ai is None:
            self.ai = AIClient(self.cfg)
        self._wake = asyncio.Event()
        self._tasks: list[asyncio.Task] = []

    # ------------------------------------------------------------------ yordamchilar

    async def flag(self, key: str) -> bool:
        v = await self.db.get_setting(f"flag:{key}")
        return bool(FLAG_DEFAULTS.get(key, 0)) if v is None else v == "1"

    async def flags(self) -> dict:
        return {k: await self.flag(k) for k in FLAG_DEFAULTS}

    async def lang(self, uid: int) -> str:
        u = await self.store.user(uid)
        return (u or {}).get("lang") or "uz"

    async def send(self, uid: int, text: str, gid: str | None = None) -> None:
        if not self.bot:
            log.info("[xabar %s] %s", uid, text)
            return
        from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo

        kb = None
        if gid:
            lang = await self.lang(uid)
            kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(
                text=t("play_btn", lang), web_app=WebAppInfo(url=f"{self.cfg.webapp_url}/?game=u_{gid}"))]])
        try:
            await self.bot.send_message(uid, text, reply_markup=kb)
        except Exception as e:
            log.warning("Xabar yuborilmadi %s: %s", uid, e)

    async def notify_admins(self, text: str, kb=None) -> None:
        if not self.bot:
            log.info("[admin] %s", text)
            return
        for a in self.cfg.admin_ids:
            try:
                await self.bot.send_message(a, text, reply_markup=kb)
            except Exception as e:
                log.warning("Adminga yuborilmadi %s: %s", a, e)

    async def load_blocklist(self) -> None:
        BLOCKLIST.load_extra(await self.db.get_setting("blocklist_extra"))

    async def save_blocklist(self) -> None:
        await self.db.set_setting("blocklist_extra", BLOCKLIST.dump_extra())

    # ------------------------------------------------------------------ profil

    async def me(self, uid: int, day: str) -> dict:
        streak = await self.rewards.on_visit(uid, day)
        u = await self.store.user(uid) or {}
        return {
            "lang": u.get("lang") or "uz",
            "parent_ok": bool(u.get("parent_ok")),
            "credits": await self.store.credit_balance(uid),
            "games": await self.store.my_games(uid),
            "streak": streak["streak"],
            "flags": await self.flags(),
            "support": self.cfg.support_username,
            "free_active": await self.store.active_free(uid),
            "orders": await self.store.rows(
                "SELECT id, kind, tier, engine, game_id, status, stars FROM orders WHERE uid = ? AND status IN ('queued','running') ORDER BY id DESC LIMIT 5",
                uid),
        }

    # ------------------------------------------------------------------ bepul (AI yo'q)

    async def create_free(self, uid: int, engine: str, form: dict, remix_of: str = "") -> str:
        if not engine_allowed(engine, "free"):
            raise UgcError("engine_not_free")
        tier = TIERS["free"]
        if await self.store.active_free(uid) >= tier.active_limit:
            raise UgcError("free_limit", limit=tier.active_limit)
        cfg = self._check(engine, form, limits_for("free"))
        gid = await self.store.create_game(uid, "free", cfg, watermark="big", leaderboard=False, edits=0, edit_days=0, remix_of=remix_of)
        await self.rewards.on_first_game(uid)
        return gid

    async def edit_free(self, uid: int, gid: str, form: dict) -> None:
        g = await self._own_game(uid, gid)
        if g["tier"] != "free":
            raise UgcError("not_free")
        cfg = self._check(g["engine"], form, limits_for("free", sprites=bool(g["sprites"])))
        await self.store.update_cfg(gid, cfg)

    async def remix(self, uid: int, gid: str) -> str:
        g = await self.store.game(gid)
        if not g or g["status"] != "live":
            raise UgcError("not_found", 404)
        if not engine_allowed(g["engine"], "free"):
            raise UgcError("remix_free_only")
        cfg = dict(g["cfg"])
        cfg.pop("engine", None)
        lim = limits_for("free")
        # Pullik o'yin remiksi bepul chegaraga qisqartiriladi
        for k in ("levels", "questions"):
            if k in cfg:
                cfg[k] = cfg[k][: lim.max_levels if k == "levels" else lim.max_questions]
        return await self.create_free(uid, g["engine"], cfg, remix_of=gid)

    def _check(self, engine: str, cfg, lim) -> dict:
        try:
            out = validate(engine, cfg, lim)
        except SchemaError as e:
            raise UgcError("invalid", detail=str(e))
        hit = BLOCKLIST.check_all(all_texts(out))
        if hit:
            raise UgcError("banned_word", word=hit)
        return out

    async def _own_game(self, uid: int, gid: str) -> dict:
        g = await self.store.game(gid)
        if not g or g["status"] != "live":
            raise UgcError("not_found", 404)
        if g["owner"] != uid:
            raise UgcError("not_owner", 403)
        return g

    # ------------------------------------------------------------------ prompt tekshiruvi (xarajat 0)

    def check_prompt(self, tier: str, prompt: str, *, force: bool) -> str:
        prompt = (prompt or "").strip()
        tr = TIERS[tier]
        if len(prompt) < 10:
            raise UgcError("prompt_short")
        if len(prompt) > tr.prompt_max:
            raise UgcError("prompt_long", max=tr.prompt_max)
        hit = BLOCKLIST.find(prompt)
        if hit:
            raise UgcError("banned_word", word=hit)
        if tier == "medium" and not force and needs_pro(prompt):
            raise UgcError("needs_pro", 409)
        return prompt

    # ------------------------------------------------------------------ preview

    async def request_preview(self, uid: int, tier: str, engine: str, prompt: str, force: bool = False) -> int:
        if not await self.flag("preview") or not await self.flag("generation"):
            raise UgcError("preview_off")
        if tier not in ("medium", "pro") or not engine_allowed(engine, tier):
            raise UgcError("engine_tier")
        prompt = self.check_prompt(tier, prompt, force=force)
        u = await self.store.user(uid)
        if not u or time.time() - u["created_at"] < 3 * 86400:
            raise UgcError("preview_new_account")  # akkaunt kamida 3 kunlik
        if await self.store.previews_today(uid, day_start()) >= 1:
            raise UgcError("preview_daily")
        pid = await self.store.create_preview(uid, tier, engine, prompt)
        self._wake.set()
        return pid

    # ------------------------------------------------------------------ buyurtma

    def addon_price(self, kind: str) -> int:
        return ADDONS[kind].price

    async def create_order(self, uid: int, body: dict) -> dict:
        kind = str(body.get("kind") or "gen")
        use_credit = bool(body.get("use_credit"))
        if not await self.flag("generation") and kind in AI_KINDS:
            raise UgcError("generation_off")
        if kind == "gen":
            return await self._order_gen(uid, body, use_credit)
        if kind in ADDONS:
            return await self._order_addon(uid, kind, body, use_credit)
        raise UgcError("bad_kind")

    async def _order_gen(self, uid: int, body: dict, use_credit: bool) -> dict:
        tier = str(body.get("tier") or "")
        engine = str(body.get("engine") or "")
        if tier not in ("medium", "pro") or not engine_allowed(engine, tier):
            raise UgcError("engine_tier")
        if tier == "pro" and not await self.flag("pro"):
            raise UgcError("pro_off")
        prompt = self.check_prompt(tier, body.get("prompt", ""), force=bool(body.get("force")))
        u = await self.store.user(uid) or {}
        if tier == "pro" and not u.get("parent_ok"):
            if body.get("parent_ok"):
                await self.store.exec("UPDATE users SET parent_ok = 1 WHERE id = ?", uid)
            else:
                raise UgcError("parent_ok_required")
        if await self.store.paid_gens_last_hour(uid) >= 3:
            raise UgcError("rate_limit", 429)
        preview_id = int(body.get("preview_id") or 0)
        if preview_id:
            p = await self.store.preview(preview_id)
            if not p or p["uid"] != uid or p["engine"] != engine or p["status"] != "done":
                preview_id = 0
        if await self.store.refunds_count(uid) >= 2 and not preview_id:
            raise UgcError("preview_required")  # ko'p refund olganlar avval preview ko'radi

        tr = TIERS[tier]
        common = dict(uid=uid, kind="gen", tier=tier, engine=engine, prompt=prompt, preview_id=preview_id, priority=tr.priority)
        if use_credit:
            cid = await self.store.take_credit(uid, tier, "gen")
            if not cid:
                raise UgcError("no_credit")
            oid = await self.store.create_order(**common, stars=0, credit_id=cid, status="queued")
            await self.store.exec("UPDATE credits SET used_for = ? WHERE id = ?", f"order:{oid}", cid)
            self._wake.set()
            return {"order_id": oid, "status": "queued"}

        stars = tr.price
        disc = await self.store.take_credit(uid, "discount30", "gen")
        if disc:
            stars = math.ceil(stars * (100 - DISCOUNT_PCT) / 100)
        oid = await self.store.create_order(**common, stars=stars, discount_id=disc, status="pending")
        lang = await self.lang(uid)
        title = t("inv_gen", lang, tier=name(TIER_NAMES, tier, lang), engine=name(ENGINE_NAMES, engine, lang))
        url = await self._invoice(oid, title, t("inv_gen_d", lang), stars)
        return {"order_id": oid, "status": "pending", "invoice_url": url, "stars": stars, "discount": bool(disc)}

    async def _order_addon(self, uid: int, kind: str, body: dict, use_credit: bool) -> dict:
        gid = str(body.get("game_id") or "")
        g = await self._own_game(uid, gid)
        ad = ADDONS[kind]
        if g["tier"] not in ad.tiers:
            raise UgcError("addon_tier")
        if kind == "leaderboard" and g["leaderboard"]:
            raise UgcError("already")
        if kind == "watermark" and g["watermark"] == "none":
            raise UgcError("already")
        if kind == "sprites" and g["sprites"]:
            raise UgcError("already")
        if kind == "top" and g["catalog"] != "approved":
            raise UgcError("top_needs_catalog")
        prompt = ""
        if kind in ("edit", "big_edit", "levels"):
            prompt = self.check_prompt(g["tier"], body.get("prompt", "") or ("+10 level" if kind == "levels" else ""), force=True)
        common = dict(uid=uid, kind=kind, tier=g["tier"], engine=g["engine"], game_id=gid, prompt=prompt, priority=TIERS[g["tier"]].priority)

        # Tarif ichidagi bepul tahrir
        if kind == "edit" and g["edits_left"] > 0 and g["edits_until"] > now():
            await self.store.set_game(gid, edits_left=g["edits_left"] - 1)
            oid = await self.store.create_order(**common, stars=0, credit_id=-1, status="queued")
            self._wake.set()
            return {"order_id": oid, "status": "queued", "allowance": True}

        if use_credit:
            ckind = "edit" if kind == "edit" else "addon"
            if kind == "big_edit":
                raise UgcError("no_credit")
            cid = await self.store.take_credit(uid, ckind, kind)
            if not cid:
                raise UgcError("no_credit")
            oid = await self.store.create_order(**common, stars=0, credit_id=cid, status="queued")
            if kind in INSTANT_ADDONS:
                await self._apply_instant(await self.store.order(oid))
            else:
                self._wake.set()
            return {"order_id": oid, "status": (await self.store.order(oid))["status"]}

        stars = ad.price
        oid = await self.store.create_order(**common, stars=stars, status="pending")
        lang = await self.lang(uid)
        url = await self._invoice(oid, t("inv_addon", lang, name=name(ADDON_NAMES, kind, lang)), t("inv_addon_d", lang, title=g["title"]), stars)
        return {"order_id": oid, "status": "pending", "invoice_url": url, "stars": stars}

    async def _invoice(self, oid: int, title: str, desc: str, stars: int) -> str:
        if not self.bot:
            return f"test://invoice/{oid}"
        from aiogram.types import LabeledPrice

        return await self.bot.create_invoice_link(
            title=title[:32], description=desc[:255], payload=f"o:{oid}", currency="XTR",
            prices=[LabeledPrice(label=title[:32], amount=stars)])

    # ------------------------------------------------------------------ to'lov hodisalari

    async def pre_checkout(self, payload: str, uid: int, amount: int, currency: str) -> str | None:
        """None — to'lovga ruxsat; matn — rad etish sababi."""
        try:
            oid = int(payload.split(":", 1)[1]) if payload.startswith("o:") else 0
        except ValueError:
            oid = 0
        o = await self.store.order(oid) if oid else None
        if not o or o["uid"] != uid:
            return "Buyurtma topilmadi / Заказ не найден"
        if o["status"] != "pending" or now() - o["created_at"] > PENDING_TTL:
            return "Buyurtma eskirgan, qaytadan oching / Заказ устарел, откройте заново"
        if currency != "XTR" or amount != o["stars"]:
            return "Narx mos emas / Цена не совпадает"
        return None

    async def paid(self, payload: str, uid: int, amount: int, charge_id: str) -> None:
        oid = int(payload.split(":", 1)[1])
        o = await self.store.order(oid)
        if not o or o["uid"] != uid:
            log.error("To'lov noma'lum buyurtmaga: %s %s %s", payload, uid, charge_id)
            await self.notify_admins(f"⚠️ Noma'lum to'lov: {html.escape(payload)} uid={uid} {amount}⭐ charge={html.escape(charge_id)}")
            return
        if o["charge_id"]:
            return  # takroriy xabar
        await self.store.set_order(oid, charge_id=charge_id, status="queued")
        await self.rewards.on_paid(uid)
        if o["kind"] in INSTANT_ADDONS:
            await self._apply_instant(await self.store.order(oid))
        else:
            self._wake.set()

    async def _apply_instant(self, o: dict) -> None:
        gid = o["game_id"]
        if o["kind"] == "watermark":
            await self.store.set_game(gid, watermark="none")
        elif o["kind"] == "sprites":
            await self.store.set_game(gid, sprites=1)
        elif o["kind"] == "leaderboard":
            await self.store.set_game(gid, leaderboard=1)
        elif o["kind"] == "top":
            g = await self.store.game(gid)
            await self.store.set_game(gid, top_until=max(now(), g["top_until"]) + TOP_DAYS * 86400)
        await self.store.set_order(o["id"], status="done")
        g = await self.store.game(gid)
        lang = await self.lang(o["uid"])
        await self.send(o["uid"], t("addon_ready", lang, title=html.escape(g["title"])), gid)

    async def refund(self, o: dict, why_key: str, *, by_admin: int = 0) -> None:
        """Stars'ni qaytarish yoki kreditni/bepul tahrirni qaytarish."""
        lang = await self.lang(o["uid"])
        why = t(why_key, lang)
        if o["stars"] > 0 and o["charge_id"]:
            if self.bot:
                await self.bot.refund_star_payment(user_id=o["uid"], telegram_payment_charge_id=o["charge_id"])
            await self.store.set_order(o["id"], status="refunded", error=why_key)
            await self.store.return_credit(o["discount_id"])
            if o["game_id"] and o["kind"] == "gen":
                await self.store.set_game(o["game_id"], status="removed")  # refund qilingan o'yin yopiladi
            msg = t("refund_admin", lang, stars=o["stars"], oid=o["id"]) if by_admin else t("failed_refund", lang, why=why, stars=o["stars"])
            await self.send(o["uid"], msg)
        else:
            if o["credit_id"] > 0:
                await self.store.return_credit(o["credit_id"])
            elif o["credit_id"] == -1 and o["game_id"]:
                await self.store.exec("UPDATE ugc_games SET edits_left = edits_left + 1 WHERE id = ?", o["game_id"])
            await self.store.set_order(o["id"], status="failed", error=why_key)
            await self.send(o["uid"], t("failed_credit", lang, why=why))

    # ------------------------------------------------------------------ AI navbati

    def start_workers(self) -> None:
        for i in range(max(1, int(self.cfg.gen_workers))):
            self._tasks.append(asyncio.create_task(self._worker(i)))
        self._tasks.append(asyncio.create_task(self._janitor()))

    async def stop_workers(self) -> None:
        for tk in self._tasks:
            tk.cancel()

    async def recover(self) -> None:
        """Server qayta ishga tushganda: yarim qolgan ishlar navbatga qaytadi."""
        await self.store.exec("UPDATE orders SET status = 'queued' WHERE status = 'running'")
        await self.store.exec("UPDATE previews SET status = 'queued' WHERE status = 'running'")

    async def _worker(self, n: int) -> None:
        while True:
            try:
                did = await self.run_once()
                if not did:
                    self._wake.clear()
                    try:
                        await asyncio.wait_for(self._wake.wait(), timeout=30)
                    except asyncio.TimeoutError:
                        pass
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("worker %s", n)
                await asyncio.sleep(5)

    async def _janitor(self) -> None:
        while True:
            try:
                # To'lanmagan eski buyurtmalar bekor; −30% krediti qaytadi
                old = await self.store.rows("SELECT * FROM orders WHERE status = 'pending' AND created_at < ?", now() - PENDING_TTL)
                for o in old:
                    await self.store.set_order(o["id"], status="cancelled")
                    await self.store.return_credit(o["discount_id"])
                await asyncio.sleep(600)
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("janitor")
                await asyncio.sleep(600)

    async def run_once(self) -> bool:
        p = await self.store.next_preview()
        if p:
            cur = await self.store.c.execute("UPDATE previews SET status = 'running' WHERE id = ? AND status = 'queued'", (p["id"],))
            await self.store.c.commit()
            if cur.rowcount:
                await self._do_preview(p)
            return True
        o = await self.store.next_job()
        if o:
            cur = await self.store.c.execute("UPDATE orders SET status = 'running' WHERE id = ? AND status = 'queued'", (o["id"],))
            await self.store.c.commit()
            if cur.rowcount:
                await self._do_order(o)
            return True
        return False

    async def _budget_ok(self, worst: float) -> bool:
        day = await self.store.ai_spent(day_start())
        month = await self.store.ai_spent(month_start())
        return day + worst <= self.cfg.ai_daily_limit and month + worst <= self.cfg.ai_monthly_limit

    async def _generate(self, uid: int, ref: str, model: str, engine: str, lim, user_msg: str, cap: float, max_out: int) -> tuple[dict, float]:
        """AI -> validate -> moderatsiya. Bir marta qayta urinish (agar chekda pul qolsa). (cfg, sarflangan $)."""
        spent = 0.0
        schema = json_schema(engine, lim)
        msg = user_msg
        last_err: Exception | None = None
        for attempt in range(2):
            try:
                max_tokens, worst = self.ai.plan(model, "", msg, schema, cap - spent, max_out)
            except BudgetError:
                break
            if not await self._budget_ok(worst):
                raise BudgetError("kunlik/oylik AI limiti")
            try:
                raw, usage = await self.ai.make_game(model, msg, schema, max_tokens)
            except BudgetError:
                raise
            except AIError:
                raise UgcError("ai_error", spent=spent)
            spent += usage.cost
            await self.store.add_usage(uid, ref, usage.model, usage.in_tok, usage.out_tok, usage.cost)
            try:
                cfg = validate(engine, raw, lim)
            except SchemaError as e:
                last_err = e
                msg = user_msg + f"\n\nOldingi javob xato edi: {e}. Sxemaga aniq amal qilib qayta yubor."
                continue
            hit = BLOCKLIST.check_all(all_texts(cfg))
            if hit:
                raise UgcError("banned_word", word=hit)
            return cfg, spent
        raise UgcError("invalid", detail=str(last_err or "chek tugadi"), spent=spent)

    async def _do_preview(self, p: dict) -> None:
        from .tiers import PREVIEW

        lim = limits_for(p["tier"], preview=True)
        try:
            cfg, cost = await self._generate(p["uid"], f"p{p['id']}", PREVIEW["model"], p["engine"], lim,
                                             build_user_message(p["engine"], p["prompt"], lim, mode="preview"),
                                             PREVIEW["ai_cap"], PREVIEW["max_out_tokens"])
            await self.store.set_preview(p["id"], status="done", cfg=cfg, cost=cost)
        except BudgetError:
            await self.store.set_preview(p["id"], status="failed", error="why_busy")
        except UgcError as e:
            await self.store.set_preview(p["id"], status="failed", error={"banned_word": "why_banned", "ai_error": "why_busy"}.get(e.code, "why_invalid"))
        except Exception:
            log.exception("preview %s", p["id"])
            await self.store.set_preview(p["id"], status="failed", error="why_error")

    async def _do_order(self, o: dict) -> None:
        try:
            if o["kind"] == "gen":
                await self._do_gen(o)
            elif o["kind"] in ("edit", "big_edit", "levels"):
                await self._do_edit(o)
            elif o["kind"] in INSTANT_ADDONS:
                await self._apply_instant(o)
        except BudgetError:
            await self.refund(await self.store.order(o["id"]), "why_busy")
        except UgcError as e:
            spent = e.extra.get("spent", 0.0)
            if spent:
                await self.store.set_order(o["id"], ai_cost=spent)
            why = {"banned_word": "why_banned", "ai_error": "why_busy"}.get(e.code, "why_invalid")
            await self.refund(await self.store.order(o["id"]), why)
        except Exception:
            log.exception("order %s", o["id"])
            await self.refund(await self.store.order(o["id"]), "why_error")

    async def _do_gen(self, o: dict) -> None:
        tr = TIERS[o["tier"]]
        lim = limits_for(o["tier"])
        user_msg = build_user_message(o["engine"], o["prompt"], lim)
        if o["preview_id"]:
            p = await self.store.preview(o["preview_id"])
            if p and p.get("cfg"):
                user_msg += "\n\nFoydalanuvchi shu preview'ni ko'rib to'ladi — uslubini va birinchi levelini saqlab, to'liq o'yinga kengaytir:\n" + json.dumps(p["cfg"], ensure_ascii=False)
        cfg, cost = await self._generate(o["uid"], f"o{o['id']}", tr.model, o["engine"], lim, user_msg, tr.ai_cap, tr.max_out_tokens)
        gid = await self.store.create_game(o["uid"], o["tier"], cfg, watermark=tr.watermark, leaderboard=tr.leaderboard,
                                           edits=tr.edits, edit_days=tr.edit_days)
        await self.store.set_order(o["id"], status="done", game_id=gid, ai_cost=cost)
        await self.rewards.on_first_game(o["uid"])
        lang = await self.lang(o["uid"])
        await self.send(o["uid"], t("game_ready", lang, title=html.escape(cfg["title"])), gid)

    async def _do_edit(self, o: dict) -> None:
        g = await self.store.game(o["game_id"])
        if not g or g["status"] != "live":
            raise UgcError("not_found")
        tr = TIERS[g["tier"]]
        bonus = g["level_bonus"] + (LEVEL_PACK if o["kind"] == "levels" else 0)
        lim = limits_for(g["tier"], level_bonus=bonus, sprites=bool(g["sprites"]))
        cap = {"edit": tr.edit_cap, "big_edit": tr.edit_cap * 3, "levels": ADDONS["levels"].ai_cap}[o["kind"]]
        mode = "levels" if o["kind"] == "levels" else "edit"
        user_msg = build_user_message(g["engine"], o["prompt"], lim, current=g["cfg"], mode=mode)
        cfg, cost = await self._generate(o["uid"], f"o{o['id']}", tr.model or "sonnet", g["engine"], lim, user_msg, cap, tr.max_out_tokens)
        await self.store.update_cfg(g["id"], cfg)
        if o["kind"] == "levels":
            await self.store.set_game(g["id"], level_bonus=bonus)
        await self.store.set_order(o["id"], status="done", ai_cost=cost)
        lang = await self.lang(o["uid"])
        await self.send(o["uid"], t("edit_ready", lang, title=html.escape(cfg["title"])), g["id"])

    # ------------------------------------------------------------------ o'ynash, reyting, shikoyat, katalog

    async def game_for_player(self, gid: str, uid: int) -> dict:
        g = await self.store.game(gid)
        if not g or g["status"] != "live":
            raise UgcError("not_found", 404)
        author = await self.store.user(g["owner"]) or {}
        return {
            "id": g["id"], "tier": g["tier"], "engine": g["engine"], "cfg": g["cfg"], "watermark": g["watermark"],
            "leaderboard": bool(g["leaderboard"]), "catalog": g["catalog"], "mine": g["owner"] == uid,
            "author": author.get("first_name") or author.get("username") or "",
            "remixable": engine_allowed(g["engine"], "free"),
        }

    async def played(self, gid: str, uid: int) -> None:
        g = await self.store.row("SELECT owner FROM ugc_games WHERE id = ? AND status = 'live'", gid)
        if not g:
            return
        await self.store.exec("UPDATE ugc_games SET plays = plays + 1 WHERE id = ?", gid)
        if g["owner"] == uid:
            return
        u = await self.store.user(uid) or {}
        counted = int(time.time() - u.get("created_at", time.time()) >= 3 * 86400)  # yangi akkauntlar sanalmaydi
        cur = await self.store.c.execute("INSERT OR IGNORE INTO ugc_players(game_id, uid, first_ts, counted) VALUES(?,?,?,?)", (gid, uid, now(), counted))
        await self.store.c.commit()
        if cur.rowcount and counted:
            await self.store.exec("UPDATE ugc_games SET players = players + 1 WHERE id = ?", gid)
            await self.rewards.on_player(gid)

    async def report(self, gid: str, uid: int, reason: str) -> None:
        g = await self.store.game(gid)
        if not g or g["owner"] == uid:
            return
        u = await self.store.user(uid) or {}
        age = time.time() - u.get("created_at", time.time())
        weight = (1.0 if age >= 7 * 86400 else 0.3) + (0.5 if u.get("is_premium") else 0)
        cur = await self.store.c.execute("INSERT OR IGNORE INTO complaints(game_id, uid, weight, reason, ts) VALUES(?,?,?,?,?)",
                                         (gid, uid, weight, reason[:200], now()))
        await self.store.c.commit()
        if not cur.rowcount:
            return
        score = float(await self.store.one("SELECT SUM(weight) FROM complaints WHERE game_id = ?", gid) or 0)
        await self.store.set_game(gid, complaint_score=score)
        if score >= 5 and g["catalog"] == "approved":
            await self.store.set_game(gid, catalog="review")  # havola orqali ochilaveradi, katalogdan olinadi
            await self._ask_review(gid, f"⚠️ Shikoyatlar ({score:.1f}): <b>{html.escape(g['title'])}</b>")

    async def submit_catalog(self, uid: int, gid: str) -> None:
        g = await self._own_game(uid, gid)
        if not await self.flag("catalog"):
            raise UgcError("catalog_off")
        if g["catalog"] in ("pending", "approved", "review"):
            raise UgcError("already")
        await self.store.set_game(gid, catalog="pending")
        await self._ask_review(gid, f"🆕 Katalogga so'rov: <b>{html.escape(g['title'])}</b> · {g['engine']} · {g['tier']}")

    async def _ask_review(self, gid: str, head: str) -> None:
        kb = None
        if self.bot:
            from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo

            kb = InlineKeyboardMarkup(inline_keyboard=[
                [InlineKeyboardButton(text="▶ Ko'rish", web_app=WebAppInfo(url=f"{self.cfg.webapp_url}/?game=u_{gid}"))],
                [InlineKeyboardButton(text="✅ Katalogga", callback_data=f"cat:ok:{gid}"),
                 InlineKeyboardButton(text="❌ Rad", callback_data=f"cat:no:{gid}"),
                 InlineKeyboardButton(text="🗑 O'chirish", callback_data=f"cat:del:{gid}")],
            ])
        await self.notify_admins(f"{head}\nID: <code>{gid}</code>", kb)

    async def review(self, admin: int, gid: str, action: str) -> str:
        g = await self.store.game(gid)
        if not g:
            return "topilmadi"
        lang = await self.lang(g["owner"])
        if action == "ok":
            await self.store.set_game(gid, catalog="approved", complaint_score=0)
            await self.store.exec("DELETE FROM complaints WHERE game_id = ?", gid)
            await self.send(g["owner"], t("catalog_ok", lang, title=html.escape(g["title"])), gid)
        elif action == "no":
            await self.store.set_game(gid, catalog="rejected")
            await self.send(g["owner"], t("catalog_no", lang, title=html.escape(g["title"])))
        elif action == "del":
            await self.store.set_game(gid, status="removed", catalog="rejected")
        await self.store.audit(admin, f"catalog_{action}", gid)
        return action
