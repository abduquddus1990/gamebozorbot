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
    ChatMemberUpdated,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)

from .api import TASHKENT, tashkent_day
from .config import Config
from .db import DB
from .games import GAMES
from .report import format_report, report_loop, send_alert, set_alert_chat


def hub_kb(url: str) -> InlineKeyboardMarkup:
    rows = [[InlineKeyboardButton(text="🎮 O'yinlar markazi", web_app=WebAppInfo(url=url))]]
    for g in GAMES.values():
        row = [InlineKeyboardButton(text=f"{g.icon} {g.title}", web_app=WebAppInfo(url=f"{url}/?game={g.id}"))]
        if g.has_daily:
            row.append(InlineKeyboardButton(text="📅 Kunlik", web_app=WebAppInfo(url=f"{url}/?game={g.id}_daily")))
        rows.append(row)
    return InlineKeyboardMarkup(inline_keyboard=rows)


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


def build(cfg: Config, db: DB) -> tuple[Bot, Dispatcher]:
    bot = Bot(cfg.bot_token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = Dispatcher()
    r = Router()

    @r.message(CommandStart())
    async def start(m: Message) -> None:
        u = m.from_user
        await db.upsert_user({"id": u.id, "first_name": u.first_name, "username": u.username})
        names = "\n".join(f"{g.icon} <b>{html.escape(g.title)}</b>" for g in GAMES.values())
        await m.answer(
            f"👋 Salom, {html.escape(u.first_name or 'do‘st')}!\n\n"
            f"Bu yerda bir nechta o'yin bor — reyting, kunlik challenge va do'stlar bilan musobaqa.\n\n"
            f"{names}\n\n👇 Tanla va o'yna:",
            reply_markup=hub_kb(cfg.webapp_url),
        )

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
            await m.answer(f"📅 {rules.title}: bugun hali hech kim o'ynamagan. Birinchi bo'l!", reply_markup=hub_kb(cfg.webapp_url))
            return
        medals = {1: "🥇", 2: "🥈", 3: "🥉"}
        lines = [f"🏆 <b>{html.escape(rules.title)} · kunlik reyting · {day}</b>\n"]
        for row in data["top"]:
            score = f"{row['score']:,}".replace(",", " ")
            lines.append(f"{medals.get(row['rank'], str(row['rank']) + '.')} {html.escape(row['name'])} — <b>{score}</b>")
        if data["me"] and not any(x["me"] for x in data["top"]):
            lines.append(f"\n… sen: {data['me']['rank']}-o'rin")
        await m.answer("\n".join(lines), reply_markup=hub_kb(cfg.webapp_url))

    @r.message(Command("stats"), F.from_user.id.in_(cfg.admin_ids))
    async def stats(m: Message) -> None:
        s = await db.stats()
        plays = "\n".join(f"   {k}: {v}" for k, v in s["plays"].items()) or "   —"
        await m.answer(
            f"👥 Foydalanuvchilar: {s['users']}\n🟢 24 soatda faol: {s['active_24h']}\n🎮 O'yinlar:\n{plays}\n"
            f"⚠️ Mini App xatolari (24 soat): {s['errors_24h']} — batafsil: /errors"
        )

    @r.message(Command("errors"), F.from_user.id.in_(cfg.admin_ids))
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

    @r.message(Command("hisobot"), F.from_user.id.in_(cfg.admin_ids))
    async def report(m: Message) -> None:
        y = tashkent_day(-1)
        await m.answer(format_report(await db.day_report(y)))
        await m.answer(format_report(await db.day_report(tashkent_day()), "Bugun (hozirgacha)"))

    @r.message(Command("kanal"), F.from_user.id.in_(cfg.admin_ids))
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
        await bot.set_my_commands(
            [
                BotCommand(command="start", description="O'yinlar markazi"),
                BotCommand(command="top", description="Kunlik reyting (masalan: /top ball)"),
            ]
        )
        await bot.set_chat_menu_button(menu_button=MenuButtonWebApp(text="🎮 O'yinlar", web_app=WebAppInfo(url=cfg.webapp_url)))
        # fon vazifasi bot obyekti bilan birga yashaydi
        dp["report_task"] = asyncio.create_task(report_loop(bot, cfg, db))

    dp.startup.register(on_startup)
    return bot, dp
