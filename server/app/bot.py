"""Telegram bot: o'yinlar markazini ochish, har bir o'yinga tugma, kunlik top."""

import asyncio
import html
from datetime import datetime

from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import (
    BotCommand,
    CallbackQuery,
    ChatMemberUpdated,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    PreCheckoutQuery,
    WebAppInfo,
)

from .api import TASHKENT, tashkent_day
from .config import Config
from .db import DB
from .games import GAMES
from .i18n import t
from .legal import doc
from .report import backup_loop, format_report, report_loop, send_alert, set_alert_chat


def hub_kb(url: str, lang: str = "uz") -> InlineKeyboardMarkup:
    """/start: faqat Mini App tugmasi + til."""
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=t("open", lang), web_app=WebAppInfo(url=url))],
        [InlineKeyboardButton(text=t("lang_btn", lang), callback_data="lang:" + ("uz" if lang == "ru" else "ru"))],
    ])


def _md_to_html(text: str) -> str:
    """Qoidalar matni (oddiy markdown) -> Telegram HTML."""
    out = []
    for line in text.splitlines():
        e = html.escape(line, quote=False)
        if line.startswith("# "):
            e = f"<b>{html.escape(line[2:], quote=False)}</b>"
        elif line.startswith("## "):
            e = f"\n<b>{html.escape(line[3:], quote=False)}</b>"
        out.append(e)
    return "\n".join(out)


def room_notifier(bot: Bot, cfg: Config):
    """Online o'yinda raqibga: "Sening navbating!" + o'sha xonani ochadigan tugma."""

    async def notify(uid: int, text: str, game: str, rid: str) -> None:
        rules = GAMES.get(game)
        title = f"{rules.icon} {rules.title}" if rules else game
        kb = InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text="▶ O'yinni ochish", web_app=WebAppInfo(url=f"{cfg.webapp_url}/?game={game}_r{rid}"))]]
        )
        await bot.send_message(uid, f"{title}\n{html.escape(text)}", reply_markup=kb)

    return notify


def build(cfg: Config, db: DB, svc) -> tuple[Bot, Dispatcher]:
    bot = Bot(cfg.bot_token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = Dispatcher()
    r = Router()
    admins = F.from_user.id.in_(cfg.admin_ids)

    async def lang_of(uid: int) -> str:
        return await svc.lang(uid)

    @r.message(CommandStart())
    async def start(m: Message, command: CommandObject) -> None:
        u = m.from_user
        is_new = await db.upsert_user({"id": u.id, "first_name": u.first_name, "username": u.username,
                                        "language_code": u.language_code, "is_premium": u.is_premium})
        if is_new:
            await svc.rewards.on_new_user(u.id)
        arg = (command.args or "").strip()
        if arg.startswith("r_") and arg[2:].isdigit():
            await svc.rewards.on_referral(u.id, int(arg[2:]))
        lang = await lang_of(u.id)
        url = cfg.webapp_url + (f"/?game={html.escape(arg)}" if arg and not arg.startswith("r_") else "")
        await m.answer(
            t("start", lang, name=html.escape(u.first_name or "do'st"), support=cfg.support_username),
            reply_markup=hub_kb(url, lang),
        )

    @r.callback_query(F.data.startswith("lang:"))
    async def set_lang(c: CallbackQuery) -> None:
        lang = "ru" if c.data == "lang:ru" else "uz"
        await svc.store.set_lang(c.from_user.id, lang)
        await c.answer(t("lang_set", lang))
        try:
            await c.message.edit_text(
                t("start", lang, name=html.escape(c.from_user.first_name or "do'st"), support=cfg.support_username),
                reply_markup=hub_kb(cfg.webapp_url, lang))
        except Exception:
            pass

    @r.message(Command("lang"))
    async def lang_cmd(m: Message) -> None:
        lang = "uz" if await lang_of(m.from_user.id) == "ru" else "ru"
        await svc.store.set_lang(m.from_user.id, lang)
        await m.answer(t("lang_set", lang), reply_markup=hub_kb(cfg.webapp_url, lang))

    @r.message(Command("terms", "qoidalar"))
    async def terms(m: Message) -> None:
        txt = _md_to_html(doc("terms", await lang_of(m.from_user.id), cfg.support_username))
        for i in range(0, len(txt), 3900):
            await m.answer(txt[i:i + 3900])

    @r.message(Command("privacy"))
    async def privacy(m: Message) -> None:
        await m.answer(_md_to_html(doc("privacy", await lang_of(m.from_user.id), cfg.support_username))[:4000])

    @r.message(Command("paysupport"))
    async def paysupport(m: Message) -> None:
        await m.answer(t("paysupport", await lang_of(m.from_user.id), support=cfg.support_username))

    # ------------------------------------------------------------------ Stars to'lov

    @r.pre_checkout_query()
    async def pre_checkout(q: PreCheckoutQuery) -> None:
        err = await svc.pre_checkout(q.invoice_payload, q.from_user.id, q.total_amount, q.currency)
        await q.answer(ok=err is None, error_message=err)

    @r.message(F.successful_payment)
    async def paid(m: Message) -> None:
        p = m.successful_payment
        await svc.paid(p.invoice_payload, m.from_user.id, p.total_amount, p.telegram_payment_charge_id)

    # ------------------------------------------------------------------ admin: katalog, refund, kredit, taqiq, flag

    @r.callback_query(F.data.startswith("cat:"), admins)
    async def catalog_cb(c: CallbackQuery) -> None:
        _, action, gid = c.data.split(":", 2)
        res = await svc.review(c.from_user.id, gid, action)
        await c.answer(res)
        try:
            mark = {"ok": "✅ Katalogga qo'shildi", "no": "❌ Rad etildi", "del": "🗑 O'chirildi"}.get(action, res)
            await c.message.edit_text((c.message.html_text or "") + f"\n\n<b>{mark}</b> · {html.escape(c.from_user.first_name or '')}")
        except Exception:
            pass

    @r.message(Command("refund"), admins)
    async def refund(m: Message, command: CommandObject) -> None:
        arg = (command.args or "").strip()
        if not arg.isdigit():
            await m.answer("Foydalanish: /refund <buyurtma_raqami>")
            return
        o = await svc.store.order(int(arg))
        if not o or o["status"] in ("refunded", "pending", "cancelled") or not o["charge_id"]:
            await m.answer("Bu buyurtmani qaytarib bo'lmaydi (to'lanmagan yoki allaqachon qaytarilgan).")
            return
        try:
            await svc.refund(o, "why_error", by_admin=m.from_user.id)
            await svc.store.audit(m.from_user.id, "refund", arg)
            await m.answer(f"↩️ #{arg}: {o['stars']}⭐ qaytarildi.")
        except Exception as e:
            await m.answer(f"Xato: {html.escape(str(e))}")

    @r.message(Command("kredit"), admins)
    async def credit(m: Message, command: CommandObject) -> None:
        parts = (command.args or "").split()
        kinds = ("edit", "medium", "pro", "addon", "discount30")
        if len(parts) < 2 or not parts[0].isdigit() or parts[1] not in kinds:
            await m.answer("Foydalanish: /kredit <user_id> <" + "|".join(kinds) + "> [soni]")
            return
        n = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 1
        for i in range(min(n, 10)):
            await svc.rewards.grant(int(parts[0]), parts[1], f"admin:{m.from_user.id}:{m.message_id}:{i}", force=True, notify=(i == 0))
        await svc.store.audit(m.from_user.id, "credit", " ".join(parts))
        await m.answer("✅ Berildi.")

    @r.message(Command("golib"), admins)
    async def winner(m: Message, command: CommandObject) -> None:
        gid = (command.args or "").strip()
        g = await svc.store.game(gid)
        if not g:
            await m.answer("Foydalanish: /golib <o'yin_id> — «Hafta o'yini» g'olibi (Pro kredit + gift).")
            return
        await svc.rewards.grant(g["owner"], "pro", f"admin_winner:{gid}", force=True, notify=False)
        gift = ""
        if await svc.flag("gifts"):
            try:
                gifts = await m.bot.get_available_gifts()
                cheap = sorted(gifts.gifts, key=lambda x: x.star_count)
                if cheap:
                    await m.bot.send_gift(gift_id=cheap[0].id, user_id=g["owner"], text="Gamebozor: Hafta o'yini 🏆")
                    gift = f" + gift ({cheap[0].star_count}⭐)"
            except Exception as e:
                gift = f" (gift yuborilmadi: {html.escape(str(e)[:80])})"
        lang = await lang_of(g["owner"])
        await svc.send(g["owner"], t("winner", lang, title=html.escape(g["title"])), gid)
        await svc.store.audit(m.from_user.id, "winner", gid)
        await m.answer(f"🏆 G'olib: {html.escape(g['title'])} — Pro kredit{gift}.")

    @r.message(Command("yashir"), admins)
    async def hide(m: Message, command: CommandObject) -> None:
        gid = (command.args or "").strip()
        if not await svc.store.game(gid):
            await m.answer("Foydalanish: /yashir <o'yin_id> — o'yinni butunlay yopish")
            return
        await svc.review(m.from_user.id, gid, "del")
        await m.answer("🗑 Yopildi.")

    @r.message(Command("taqiq"), admins)
    async def blocklist(m: Message, command: CommandObject) -> None:
        from .moderation import BLOCKLIST, LANGS

        parts = (command.args or "").split()
        if parts[:1] == ["qosh"] and len(parts) >= 2:
            lang = parts[2] if len(parts) > 2 else ("ru" if any("а" <= ch <= "я" for ch in parts[1].lower()) else "uz_lat")
            if lang == "uz":
                lang = "uz_lat"
            try:
                BLOCKLIST.add(parts[1], lang)
            except ValueError as e:
                await m.answer(str(e))
                return
            await svc.save_blocklist()
            await svc.store.audit(m.from_user.id, "taqiq_qosh", f"{parts[1]} {lang}")
            await m.answer(f"✅ Qo'shildi: <code>{html.escape(parts[1])}</code> ({lang})")
        elif parts[:1] == ["ochir"] and len(parts) >= 2:
            BLOCKLIST.remove(parts[1])
            await svc.save_blocklist()
            await svc.store.audit(m.from_user.id, "taqiq_ochir", parts[1])
            await m.answer(f"✅ O'chirildi: <code>{html.escape(parts[1])}</code>")
        elif parts[:1] == ["royxat"]:
            lst = BLOCKLIST.listing()
            txt = "\n\n".join(f"<b>{k}</b> ({len(v)}):\n" + html.escape(", ".join(v)) for k, v in lst.items())
            await m.answer(txt[:4000])
        else:
            await m.answer(
                "Taqiqlangan so'zlar:\n/taqiq qosh <so'z> [uz_lat|uz_kir|ru]\n/taqiq ochir <so'z>\n/taqiq royxat\n\n"
                "'*' bilan tugasa — o'zak: masalan <code>yomon*</code> = yomon, yomonlik, ...\nTillar: " + ", ".join(LANGS))

    @r.message(Command("flag"), admins)
    async def flag(m: Message, command: CommandObject) -> None:
        from .ugc import FLAG_DEFAULTS

        parts = (command.args or "").split()
        if len(parts) == 2 and parts[0] in FLAG_DEFAULTS and parts[1] in ("on", "off"):
            await db.set_setting(f"flag:{parts[0]}", "1" if parts[1] == "on" else "0")
            await svc.store.audit(m.from_user.id, "flag", " ".join(parts))
        flags = await svc.flags()
        names = {"generation": "AI generatsiya", "preview": "Preview", "pro": "Pro tarif", "rewards": "Bonuslar",
                 "catalog": "Katalogga so'rov", "gifts": "G'olibga Telegram gift", "ads": "Reklama (Adsgram)"}
        lines = [f"{'🟢' if v else '⚪'} <code>{k}</code> — {names.get(k, k)}" for k, v in flags.items()]
        await m.answer("<b>Funksiyalar</b>\n" + "\n".join(lines) + "\n\nO'zgartirish: /flag preview off")

    @r.message(Command("ai"), admins)
    async def ai_usage(m: Message) -> None:
        from .rewards import month_start
        from .ugc import day_start

        day = await svc.store.ai_spent(day_start())
        month = await svc.store.ai_spent(month_start())
        reward = await svc.rewards.month_spent()
        await m.answer(
            f"🤖 <b>AI xarajati</b>\nBugun: ${day:.3f} / ${cfg.ai_daily_limit:.2f}\nShu oy: ${month:.3f} / ${cfg.ai_monthly_limit:.2f}\n\n"
            f"🎁 Bonuslar (shu oy, taxminiy): ${reward:.2f} / ${cfg.reward_monthly_usd:.2f}\n\n"
            "Limitlar server/.env da: AI_DAILY_LIMIT, AI_MONTHLY_LIMIT, REWARD_MONTHLY_USD")

    @r.message(Command("buyurtma"), admins)
    async def order_info(m: Message, command: CommandObject) -> None:
        arg = (command.args or "").strip()
        rows = await svc.store.rows(
            "SELECT * FROM orders WHERE id = ? OR uid = ? ORDER BY id DESC LIMIT 10", int(arg) if arg.isdigit() else -1,
            int(arg) if arg.isdigit() else -1) if arg else await svc.store.rows("SELECT * FROM orders ORDER BY id DESC LIMIT 10")
        if not rows:
            await m.answer("Topilmadi. Foydalanish: /buyurtma [raqam yoki user_id]")
            return
        lines = [f"#{o['id']} · {o['uid']} · {o['kind']} {o['tier']} {o['engine']} · {o['stars']}⭐ · <b>{o['status']}</b>"
                 f"{' · ' + o['game_id'] if o['game_id'] else ''} · ${o['ai_cost']:.3f} {html.escape(o['error'])}" for o in rows]
        await m.answer("\n".join(lines))

    @r.message(Command("top"))
    async def top(m: Message, command: CommandObject) -> None:
        game_id = (command.args or "").strip().lower() or next(iter(GAMES))
        rules = GAMES.get(game_id)
        if not rules:
            await m.answer("O'yinlar: " + ", ".join(GAMES) + "\nMasalan: /top ball")
            return
        day = tashkent_day()
        data = await db.board(rules.id, uid=m.from_user.id, day=day, limit=10)
        if not data["top"]:
            await m.answer(f"📅 {rules.title}: bugun hali hech kim o'ynamagan. Birinchi bo'l!", reply_markup=hub_kb(cfg.webapp_url, await lang_of(m.from_user.id)))
            return
        medals = {1: "🥇", 2: "🥈", 3: "🥉"}
        lines = [f"🏆 <b>{html.escape(rules.title)} · kunlik reyting · {day}</b>\n"]
        for row in data["top"]:
            score = f"{row['score']:,}".replace(",", " ")
            lines.append(f"{medals.get(row['rank'], str(row['rank']) + '.')} {html.escape(row['name'])} — <b>{score}</b>")
        if data["me"] and not any(x["me"] for x in data["top"]):
            lines.append(f"\n… sen: {data['me']['rank']}-o'rin")
        await m.answer("\n".join(lines), reply_markup=hub_kb(cfg.webapp_url, await lang_of(m.from_user.id)))

    @r.message(Command("stats"), admins)
    async def stats(m: Message) -> None:
        s = await db.stats()
        plays = "\n".join(f"   {k}: {v}" for k, v in s["plays"].items()) or "   —"
        await m.answer(
            f"👥 Foydalanuvchilar: {s['users']}\n🟢 24 soatda faol: {s['active_24h']}\n🎮 O'yinlar:\n{plays}\n"
            f"⚠️ Mini App xatolari (24 soat): {s['errors_24h']} — batafsil: /errors"
        )

    @r.message(Command("errors"), admins)
    async def errors(m: Message) -> None:
        rows = await db.recent_client_errors(10)
        if not rows:
            await m.answer("✅ Mini App'dan xato kelmagan.")
            return
        lines = ["⚠️ <b>Oxirgi Mini App xatolari</b>"]
        for e in rows:
            when = datetime.fromtimestamp(e["ts"], TASHKENT).strftime("%d.%m %H:%M")
            who = html.escape(e["name"] or (str(e["user_id"]) if e["user_id"] else "noma'lum"))
            lines.append(
                f"<b>{when}</b> · {who} · {html.escape(e['platform'] or '?')} tg{html.escape(e['tg_version'] or '?')}\n"
                f"<code>{html.escape(e['kind'])}</code>: {html.escape(e['message'][:300])}"
            )
        await m.answer("\n\n".join(lines)[:4000])

    @r.message(Command("hisobot"), admins)
    async def report(m: Message) -> None:
        y = tashkent_day(-1)
        await m.answer(format_report(await db.day_report(y)))
        await m.answer(format_report(await db.day_report(tashkent_day()), "Bugun (hozirgacha)"))

    @r.message(Command("kanal"), admins)
    async def channel(m: Message) -> None:
        chat = await db.get_setting("alert_chat")
        if chat:
            await m.answer(f"✅ Kuzatuv kanali ulangan (ID {chat}). Xatolar va har kuni 09:00 dagi hisobot o'sha yerga boradi.")
        else:
            await m.answer(
                "Kuzatuv kanali ulanmagan — xabarlar shu chatga keladi.\n\n"
                "Ulash: Telegram'da yopiq kanal oching → Administratorlar → @"
                + html.escape((await m.bot.me()).username or "bot")
                + " ni qo'shing (xabar yozish huquqi bilan)."
            )

    # Admin botni kanal/guruhga admin qilsa — kuzatuv kanali sifatida ulanadi
    @r.my_chat_member()
    async def member(u: ChatMemberUpdated) -> None:
        if u.chat.type not in ("channel", "group", "supergroup") or not u.from_user or u.from_user.id not in cfg.admin_ids:
            return
        # Ochiq kanal/guruh (masalan @gameyasa) kuzatuv kanali emas: xatolar, hisobot va baza zaxirasi u yerga tushmasin
        if u.chat.username:
            return
        status = u.new_chat_member.status
        current = await db.get_setting("alert_chat")
        if status in ("administrator", "member") and (u.chat.type != "channel" or status == "administrator"):
            await set_alert_chat(cfg, db, u.chat.id)
            await u.bot.send_message(
                u.chat.id,
                "✅ <b>Kuzatuv kanali ulandi.</b>\n\nBu yerga keladi:\n• server va Mini App xatolari (har 5 daqiqada tekshiriladi)\n"
                "• har kuni 09:00 da kechagi kun hisoboti: nechta odam ochdi, o'ynadi, qaysi o'yinlar\n\n"
                "Istalgan payt hisobot: botga /hisobot",
            )
        elif status in ("left", "kicked") and current == str(u.chat.id):
            await set_alert_chat(cfg, db, None)
            await send_alert(u.bot, cfg, db, "ℹ️ Bot kuzatuv kanalidan chiqarildi — xabarlar endi shu chatga keladi.")

    dp.include_router(r)

    async def on_startup() -> None:
        # Avval ochiq kanal yoki guruh ulanib qolgan bo'lsa — uzamiz
        old = await db.get_setting("alert_chat")
        if old:
            try:
                ch = await bot.get_chat(int(old))
                if ch.username:
                    await set_alert_chat(cfg, db, None)
            except Exception:  # Telegram javob bermasa ham bot ishga tushsin
                pass
        await bot.set_my_commands(
            [
                BotCommand(command="start", description="O'yinlar markazi"),
                BotCommand(command="lang", description="Til / Язык"),
                BotCommand(command="terms", description="Qoidalar"),
                BotCommand(command="paysupport", description="To'lov bo'yicha yordam"),
            ]
        )
        await bot.set_my_commands(
            [
                BotCommand(command="start", description="Центр игр"),
                BotCommand(command="lang", description="Язык / Til"),
                BotCommand(command="terms", description="Правила"),
                BotCommand(command="paysupport", description="Помощь по оплате"),
            ],
            language_code="ru",
        )
        await bot.set_chat_menu_button(menu_button=MenuButtonWebApp(text="🎮 O'yinlar", web_app=WebAppInfo(url=cfg.webapp_url)))
        # fon vazifalari bot obyekti bilan birga yashaydi
        dp["report_task"] = asyncio.create_task(report_loop(bot, cfg, db))
        dp["backup_task"] = asyncio.create_task(backup_loop(bot, cfg, db))

    dp.startup.register(on_startup)
    return bot, dp
