"""Kuzatuv kanali va kunlik hisobot.

Kanal: admin yopiq kanal ochib, botni admin qiladi -> bot kanal ID'sini eslab qoladi
(bazada `alert_chat` + `data/alert_chat` fayli — server-monitor ham shu faylni o'qiydi).
Kanal ulanmagan bo'lsa, xabarlar avvalgidek adminlarning bot chatiga boradi.
"""

import asyncio
import html
import logging
from datetime import datetime, timedelta
from pathlib import Path

from aiogram import Bot

from .config import Config
from .db import DB
from .games import GAMES

log = logging.getLogger("report")

REPORT_HOUR = 9  # Toshkent vaqti bilan har kuni shu soatda — kechagi kun hisoboti
SPARK = "▁▂▃▄▅▆▇█"
WEEKDAYS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"]


def alert_file(cfg: Config) -> Path:
    return cfg.db_path.parent / "alert_chat"


async def set_alert_chat(cfg: Config, db: DB, chat_id: int | None) -> None:
    await db.set_setting("alert_chat", None if chat_id is None else str(chat_id))
    f = alert_file(cfg)
    if chat_id is None:
        f.unlink(missing_ok=True)
    else:
        f.write_text(str(chat_id))


async def send_alert(bot: Bot, cfg: Config, db: DB, text: str) -> None:
    """Kanalga; kanal yo'q yoki yuborib bo'lmasa — adminlarga shaxsan."""
    chat = await db.get_setting("alert_chat")
    if chat:
        try:
            await bot.send_message(int(chat), text, disable_web_page_preview=True)
            return
        except Exception as e:  # kanal o'chirilgan, bot chiqarilgan va h.k.
            log.warning("Kanalga yuborilmadi (%s): %s", chat, e)
    for uid in cfg.admin_ids:
        try:
            await bot.send_message(uid, text, disable_web_page_preview=True)
        except Exception as e:
            log.warning("Adminga yuborilmadi (%s): %s", uid, e)


def _n(x: int) -> str:
    return f"{x:,}".replace(",", " ")


def format_report(r: dict, title: str = "Kunlik hisobot") -> str:
    d = datetime.strptime(r["day"], "%Y-%m-%d")
    prev = r["week"][-2][1] if len(r["week"]) > 1 else 0
    diff = r["active"] - prev
    trend = f" ({'+' if diff >= 0 else ''}{diff} kechagiga nisbatan)" if prev or diff else ""
    lines = [
        f"📊 <b>{title} · {d.strftime('%d.%m.%Y')}</b> ({WEEKDAYS[d.weekday()]})",
        "",
        f"👥 Ilovani ochganlar: <b>{_n(r['active'])}</b>{trend}",
        f"🎮 O'ynaganlar: <b>{_n(r['players'])}</b>",
        f"🆕 Yangi foydalanuvchilar: <b>{_n(r['new'])}</b>",
        f"👤 Jami foydalanuvchilar: <b>{_n(r['total'])}</b>",
    ]
    if r["games"]:
        lines += ["", "<b>O'yinlar</b> (kishi · marta):"]
        for g in r["games"]:
            rules = GAMES.get(g["game"])
            name = f"{rules.icon} {rules.title}" if rules else g["game"]
            lines.append(f"{html.escape(name)} — {g['players']} · {g['plays']}")
    else:
        lines += ["", "🎮 Natija yuborilgan o'yin yo'q."]
    vals = [v for _, v in r["week"]]
    top = max(vals) or 1
    spark = "".join(SPARK[min(7, round(v / top * 7))] for v in vals)
    lines += ["", f"📈 7 kun: <code>{spark}</code>  {' · '.join(str(v) for v in vals)}"]
    lines.append(f"⚠️ Mini App xatolari: <b>{r['errors']}</b>" + (" — /errors" if r["errors"] else " ✅"))
    return "\n".join(lines)


async def report_loop(bot: Bot, cfg: Config, db: DB) -> None:
    """Har kuni REPORT_HOUR da kechagi kun hisobotini yuboradi (qayta ishga tushsa ham bir marta)."""
    from .api import TASHKENT

    while True:
        try:
            now = datetime.now(TASHKENT)
            yesterday = (now - timedelta(days=1)).strftime("%Y-%m-%d")
            if await db.get_setting("last_report") is None:
                # birinchi ishga tushish: statistika hali yig'ilmagan kunlar uchun bo'sh hisobot yubormaymiz
                await db.set_setting("last_report", yesterday)
            if now.hour >= REPORT_HOUR and await db.get_setting("last_report") != yesterday:
                await send_alert(bot, cfg, db, format_report(await db.day_report(yesterday)))
                await db.set_setting("last_report", yesterday)
            nxt = now.replace(hour=REPORT_HOUR, minute=0, second=5, microsecond=0)
            if nxt <= now:
                nxt += timedelta(days=1)
            await asyncio.sleep(min(3600, (nxt - now).total_seconds()))
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Kunlik hisobot xatosi")
            await asyncio.sleep(600)
