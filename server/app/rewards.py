"""Mukofotlar: kreditlar (o'z mahsulotimiz) — referal, streak, birinchi xarid, bosqichlar, hafta o'yini.

Qoidalar (Qoidalar sahifasida ham yozilgan): kredit o'tkazilmaydi, pulga aylanmaydi, 60 kunda tugaydi,
1 Telegram ID = 1 mukofot. Oylik byudjet (REWARD_MONTHLY_USD) tugasa — yangi mukofot berilmaydi.
"""

import logging
import time

from .i18n import t
from .tiers import CREDIT_COST, CREDIT_DAYS

log = logging.getLogger("rewards")

REWARD_SOURCES_EXCLUDED = ("admin",)


def month_start(ts: float | None = None) -> int:
    tm = time.gmtime((ts or time.time()) + 5 * 3600)
    import calendar

    return calendar.timegm((tm.tm_year, tm.tm_mon, 1, 0, 0, 0)) - 5 * 3600


class Rewards:
    def __init__(self, svc):
        self.svc = svc

    @property
    def st(self):
        return self.svc.store

    async def month_spent(self) -> float:
        rows = await self.st.rows(
            "SELECT kind, COUNT(*) AS n FROM credits WHERE created_at >= ? AND source NOT LIKE 'admin%' GROUP BY kind",
            month_start())
        return sum(CREDIT_COST.get(r["kind"], 0) * r["n"] for r in rows)

    async def grant(self, uid: int, kind: str, source: str, *, notify: bool = True, force: bool = False) -> bool:
        """Bir manbadan bir marta. force — admin (byudjetga kirmaydi)."""
        if not force:
            if not await self.svc.flag("rewards"):
                return False
            if await self.st.has_credit_source(uid, source):
                return False
            if await self.month_spent() + CREDIT_COST.get(kind, 0) > self.svc.cfg.reward_monthly_usd:
                log.warning("Mukofot byudjeti tugadi: %s %s %s", uid, kind, source)
                return False
        await self.st.grant_credit(uid, kind, source, CREDIT_DAYS)
        if notify:
            lang = await self.svc.lang(uid)
            await self.svc.send(uid, t("credit_got", lang, what=t(f"credit_{kind}", lang)))
        return True

    # ------------------------------------------------------------------ hodisalar

    async def on_new_user(self, uid: int) -> None:
        await self.grant(uid, "edit", "welcome", notify=False)

    async def on_referral(self, invitee: int, inviter: int) -> None:
        if invitee == inviter or inviter <= 0:
            return
        u = await self.st.user(invitee)
        inv = await self.st.user(inviter)
        if not u or not inv or time.time() - u["created_at"] > 86400:
            return  # faqat yangi foydalanuvchi
        await self.st.exec("INSERT OR IGNORE INTO referrals(invitee, inviter, created_at) VALUES(?,?,?)", invitee, inviter, int(time.time()))

    async def on_first_game(self, uid: int) -> None:
        """1-bosqich: taklif qilingan do'st birinchi o'yinini yasadi — ikkalasiga 1 tahrir."""
        r = await self.st.row("SELECT * FROM referrals WHERE invitee = ? AND stage1 = 0", uid)
        if not r:
            return
        await self.st.exec("UPDATE referrals SET stage1 = 1 WHERE invitee = ?", uid)
        await self.grant(uid, "edit", f"ref1_invitee:{uid}")
        await self.grant(r["inviter"], "edit", f"ref1_inviter:{uid}")

    async def on_paid(self, uid: int) -> None:
        """Birinchi to'lov: +1 tahrir va keyingi o'yinga −30%; 2-bosqich: taklif qilganga 1 O'rta kredit."""
        if await self.st.first_paid(uid):
            await self.grant(uid, "edit", "first_purchase")
            await self.grant(uid, "discount30", "first_purchase_disc", notify=False)
            r = await self.st.row("SELECT * FROM referrals WHERE invitee = ? AND stage2 = 0", uid)
            if r:
                await self.st.exec("UPDATE referrals SET stage2 = 1 WHERE invitee = ?", uid)
                await self.grant(r["inviter"], "medium", f"ref2:{uid}")

    async def on_visit(self, uid: int, day: str) -> dict:
        """Streak: 3 kun — 1 tahrir, 7 kun — 1 qo'shimcha (belgini olish va h.k.), keyin qaytadan."""
        from datetime import date, timedelta

        s = await self.st.row("SELECT * FROM streaks WHERE uid = ?", uid)
        if s and s["last_day"] == day:
            return {"streak": s["count"]}
        yesterday = (date.fromisoformat(day) - timedelta(days=1)).isoformat()
        count = (s["count"] + 1) if s and s["last_day"] == yesterday else 1
        if count == 3:
            await self.grant(uid, "edit", f"streak3:{day}")
        if count >= 7:
            await self.grant(uid, "addon", f"streak7:{day}")
            count = 0
        await self.st.exec(
            "INSERT INTO streaks(uid, last_day, count) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET last_day = excluded.last_day, count = excluded.count",
            uid, day, count)
        return {"streak": count}

    async def on_player(self, gid: str) -> None:
        """Muallif bosqichlari: 100 o'yinchi — 1 qo'shimcha, 1000 — bepul Pro."""
        g = await self.st.row("SELECT owner, players, milestones FROM ugc_games WHERE id = ?", gid)
        if not g:
            return
        m = g["milestones"]
        if g["players"] >= 100 and not m & 1:
            m |= 1
            await self.grant(g["owner"], "addon", f"m100:{gid}")
        if g["players"] >= 1000 and not m & 2:
            m |= 2
            await self.grant(g["owner"], "pro", f"m1000:{gid}")
        if m != g["milestones"]:
            await self.st.exec("UPDATE ugc_games SET milestones = ? WHERE id = ?", m, gid)
