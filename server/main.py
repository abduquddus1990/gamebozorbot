"""O'yinlar markazi: bitta jarayon — Telegram bot (long polling) + HTTP API. RAM ~50 MB."""

import asyncio
import logging
import sys

from aiohttp import web

from app.api import create_app
from app.config import config
from app.db import DB

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("main")


async def main() -> None:
    db = DB(config.db_path)
    await db.open()

    from app.ugc import Services

    svc = Services(config, db)
    await svc.load_blocklist()
    await svc.recover()
    app = create_app(config, db, svc)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    await web.TCPSite(runner, config.api_host, config.api_port).start()
    log.info("API: http://%s:%s", config.api_host, config.api_port)
    svc.start_workers()  # AI navbati (bot bo'lmasa ham — lokal sinov)

    try:
        if config.bot_token and config.webapp_url:
            from app.bot import build

            bot, dp = build(config, db, svc)
            from app.rooms import HUB_KEY
            from app.bot import room_notifier

            app[HUB_KEY].notify = room_notifier(bot, config)
            svc.bot = bot
            from app.videozavod import videozavod_loop

            vz_task = asyncio.create_task(videozavod_loop(app, bot))  # noqa: F841 — havola saqlanadi
            log.info("Bot ishga tushdi")
            await dp.start_polling(bot, handle_signals=False, allowed_updates=dp.resolve_used_update_types())
        else:
            log.warning("BOT_TOKEN yoki WEBAPP_URL yo'q — faqat API ishlayapti (lokal sinov rejimi)")
            await asyncio.Event().wait()
    finally:
        await svc.stop_workers()
        await runner.cleanup()
        await db.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(0)
