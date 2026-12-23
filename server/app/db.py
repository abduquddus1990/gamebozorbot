"""SQLite (aiosqlite). Barcha o'yinlar bitta bazada, `game` ustuni bilan ajratiladi."""

import time
from pathlib import Path

import aiosqlite

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    first_name TEXT NOT NULL DEFAULT '',
    username TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    seen_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS level_scores (
    game TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    level INTEGER NOT NULL,
    best_score INTEGER NOT NULL,
    best_time_ms INTEGER NOT NULL,
    stars INTEGER NOT NULL DEFAULT 0,
    plays INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (game, user_id, level)
);
CREATE INDEX IF NOT EXISTS ix_level_rank ON level_scores(game, level, best_score DESC, best_time_ms ASC);
CREATE TABLE IF NOT EXISTS daily_scores (
    game TEXT NOT NULL,
    day TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    best_score INTEGER NOT NULL,
    best_time_ms INTEGER NOT NULL,
    plays INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (game, day, user_id)
);
CREATE INDEX IF NOT EXISTS ix_daily_rank ON daily_scores(game, day, best_score DESC, best_time_ms ASC);
-- Telefonda (Mini App ichida) yuz bergan xatolar: foydalanuvchi ko'rgan muammoni serverdan turib ko'rish uchun
CREATE TABLE IF NOT EXISTS client_errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    user_id INTEGER,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    platform TEXT NOT NULL DEFAULT '',
    tg_version TEXT NOT NULL DEFAULT '',
    ua TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS ix_client_errors_ts ON client_errors(ts);
-- Kunlik statistika: kim qaysi kuni ilovani ochdi (Toshkent sanasi) va qaysi o'yinni necha marta o'ynadi
CREATE TABLE IF NOT EXISTS activity (
    day TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    hits INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (day, user_id)
);
CREATE TABLE IF NOT EXISTS game_plays (
    day TEXT NOT NULL,
    game TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    plays INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (day, game, user_id)
);
-- Online xonalar (do'st bilan navbatma-navbat): holat — klientning JSON'i
CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    game TEXT NOT NULL,
    p0 INTEGER NOT NULL,
    p1 INTEGER,
    n0 TEXT NOT NULL DEFAULT '',
    n1 TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    turn INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'wait',
    ver INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_rooms_p0 ON rooms(p0, created_at);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

TZ_SHIFT = 5 * 3600  # Toshkent = UTC+5


def day_of(ts: float) -> str:
    """Unix vaqtdan Toshkent sanasi (YYYY-MM-DD)."""
    return time.strftime("%Y-%m-%d", time.gmtime(ts + TZ_SHIFT))


def day_bounds(day: str) -> tuple[int, int]:
    """Toshkent kunining boshlanishi va tugashi (unix)."""
    import calendar

    start = calendar.timegm(time.strptime(day, "%Y-%m-%d")) - TZ_SHIFT
    return start, start + 86400

# "Yaxshiroq natija": ko'proq ball, teng bo'lsa — tezroq vaqt
_BEST_UPSERT = """
    plays = plays + 1,
    best_time_ms = CASE WHEN excluded.best_score > best_score
        OR (excluded.best_score = best_score AND excluded.best_time_ms < best_time_ms)
        THEN excluded.best_time_ms ELSE best_time_ms END,
    best_score = MAX(best_score, excluded.best_score),
    updated_at = excluded.updated_at
"""


class DB:
    def __init__(self, path: Path):
        self.path = path
        self.conn: aiosqlite.Connection | None = None

    async def open(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = await aiosqlite.connect(self.path)
        self.conn.row_factory = aiosqlite.Row
        await self.conn.executescript(SCHEMA)
        await self.conn.commit()
        from .ugc_store import UgcStore

        await UgcStore(self).migrate()

    async def close(self) -> None:
        if self.conn:
            await self.conn.close()

    @property
    def c(self) -> aiosqlite.Connection:
        assert self.conn is not None
        return self.conn

    async def upsert_user(self, user: dict) -> bool:
        """Foydalanuvchini yozadi. Yangi bo'lsa True qaytaradi."""
        now = int(time.time())
        code = str(user.get("language_code") or "").lower()[:2]
        lang = "ru" if code in ("ru", "uk", "be", "kk", "ky", "tg") else "uz"
        cur = await self.c.execute(
            """INSERT INTO users(id, first_name, username, created_at, seen_at, lang, is_premium) VALUES(?,?,?,?,?,?,?)
               ON CONFLICT(id) DO NOTHING""",
            (int(user["id"]), (user.get("first_name") or "")[:64], (user.get("username") or "")[:64], now, now, lang,
             int(bool(user.get("is_premium")))),
        )
        is_new = cur.rowcount == 1
        if not is_new:
            await self.c.execute(
                "UPDATE users SET first_name = ?, username = ?, seen_at = ?, is_premium = ? WHERE id = ?",
                ((user.get("first_name") or "")[:64], (user.get("username") or "")[:64], now, int(bool(user.get("is_premium"))), int(user["id"])),
            )
        await self.c.execute(
            "INSERT INTO activity(day, user_id) VALUES(?,?) ON CONFLICT(day, user_id) DO UPDATE SET hits = hits + 1",
            (day_of(now), int(user["id"])),
        )
        await self.c.commit()
        return is_new

    async def record_play(self, game: str, uid: int) -> None:
        await self.c.execute(
            "INSERT INTO game_plays(day, game, user_id) VALUES(?,?,?) ON CONFLICT(day, game, user_id) DO UPDATE SET plays = plays + 1",
            (day_of(time.time()), game, uid),
        )
        await self.c.commit()

    # ------------------------------------------------------------------ online xonalar

    async def room_create(self, rid: str, game: str, uid: int, name: str, state: str) -> None:
        now = int(time.time())
        await self.c.execute(
            "INSERT INTO rooms(id, game, p0, n0, state, created_at, updated_at) VALUES(?,?,?,?,?,?,?)",
            (rid, game, uid, name, state, now, now),
        )
        # 14 kundan eski xonalar o'chadi
        await self.c.execute("DELETE FROM rooms WHERE updated_at < ?", (now - 14 * 86400,))
        await self.c.commit()

    async def room_get(self, rid: str) -> dict | None:
        r = await (await self.c.execute("SELECT * FROM rooms WHERE id = ?", (rid,))).fetchone()
        return dict(r) if r else None

    async def room_join(self, rid: str, uid: int, name: str) -> None:
        await self.c.execute(
            "UPDATE rooms SET p1 = ?, n1 = ?, status = 'play', ver = ver + 1, updated_at = ? WHERE id = ? AND p1 IS NULL",
            (uid, name, int(time.time()), rid),
        )
        await self.c.commit()

    async def room_update(self, rid: str, state: str, turn: int, status: str) -> None:
        await self.c.execute(
            "UPDATE rooms SET state = ?, turn = ?, status = ?, ver = ver + 1, updated_at = ? WHERE id = ?",
            (state, turn, status, int(time.time()), rid),
        )
        await self.c.commit()

    async def rooms_created_recently(self, uid: int, seconds: int) -> int:
        r = await (await self.c.execute("SELECT COUNT(*) FROM rooms WHERE p0 = ? AND created_at > ?", (uid, int(time.time()) - seconds))).fetchone()
        return int(r[0])

    async def get_setting(self, key: str) -> str | None:
        r = await (await self.c.execute("SELECT value FROM settings WHERE key = ?", (key,))).fetchone()
        return r[0] if r else None

    async def set_setting(self, key: str, value: str | None) -> None:
        if value is None:
            await self.c.execute("DELETE FROM settings WHERE key = ?", (key,))
        else:
            await self.c.execute("INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, value))
        await self.c.commit()

    async def day_report(self, day: str) -> dict:
        """Bir kunlik hisobot: faol, yangi, jami, o'yinlar bo'yicha, xatolar, oxirgi 7 kun."""
        start, end = day_bounds(day)

        async def one(sql: str, *a) -> int:
            r = await (await self.c.execute(sql, a)).fetchone()
            return int(r[0] or 0)

        games = await self.c.execute_fetchall(
            "SELECT game, COUNT(*) AS players, SUM(plays) AS plays FROM game_plays WHERE day = ? GROUP BY game ORDER BY players DESC, plays DESC",
            (day,),
        )
        week = []
        for k in range(6, -1, -1):
            d = day_of(start - k * 86400 + 3600)
            week.append((d, await one("SELECT COUNT(*) FROM activity WHERE day = ?", d)))
        return {
            "day": day,
            "active": await one("SELECT COUNT(*) FROM activity WHERE day = ?", day),
            "new": await one("SELECT COUNT(*) FROM users WHERE created_at >= ? AND created_at < ?", start, end),
            "total": await one("SELECT COUNT(*) FROM users WHERE created_at < ?", end),
            "players": await one("SELECT COUNT(DISTINCT user_id) FROM game_plays WHERE day = ?", day),
            "games": [dict(r) for r in games],
            "errors": await one("SELECT COUNT(*) FROM client_errors WHERE ts >= ? AND ts < ?", start, end),
            "week": week,
            "ugc": {
                "games_free": await one("SELECT COUNT(*) FROM ugc_games WHERE tier = 'free' AND created_at >= ? AND created_at < ?", start, end),
                "games_paid": await one("SELECT COUNT(*) FROM ugc_games WHERE tier != 'free' AND created_at >= ? AND created_at < ?", start, end),
                "previews": await one("SELECT COUNT(*) FROM previews WHERE created_at >= ? AND created_at < ?", start, end),
                "paid_orders": await one("SELECT COUNT(*) FROM orders WHERE charge_id != '' AND created_at >= ? AND created_at < ?", start, end),
                "stars": await one("SELECT COALESCE(SUM(stars),0) FROM orders WHERE charge_id != '' AND status != 'refunded' AND created_at >= ? AND created_at < ?", start, end),
                "refunds": await one("SELECT COUNT(*) FROM orders WHERE status = 'refunded' AND updated_at >= ? AND updated_at < ?", start, end),
                "failed": await one("SELECT COUNT(*) FROM orders WHERE status = 'failed' AND updated_at >= ? AND updated_at < ?", start, end),
                "ai_cost": float((await (await self.c.execute("SELECT COALESCE(SUM(cost),0) FROM ai_usage WHERE ts >= ? AND ts < ?", (start, end))).fetchone())[0]),
                "pending_review": await one("SELECT COUNT(*) FROM ugc_games WHERE catalog IN ('pending','review') AND status = 'live'"),
                "credits_given": await one("SELECT COUNT(*) FROM credits WHERE created_at >= ? AND created_at < ?", start, end),
            },
        }

    # ------------------------------------------------------------------ natijalar

    async def save_level(self, game: str, uid: int, level: int, score: int, time_ms: int, stars: int) -> None:
        await self.c.execute(
            f"""INSERT INTO level_scores(game, user_id, level, best_score, best_time_ms, stars, plays, updated_at)
                VALUES(?,?,?,?,?,?,1,?)
                ON CONFLICT(game, user_id, level) DO UPDATE SET
                  stars = MAX(stars, excluded.stars), {_BEST_UPSERT}""",
            (game, uid, level, score, time_ms, stars, int(time.time())),
        )
        await self.c.commit()

    async def save_daily(self, game: str, uid: int, day: str, score: int, time_ms: int) -> None:
        await self.c.execute(
            f"""INSERT INTO daily_scores(game, day, user_id, best_score, best_time_ms, plays, updated_at)
                VALUES(?,?,?,?,?,1,?)
                ON CONFLICT(game, day, user_id) DO UPDATE SET {_BEST_UPSERT}""",
            (game, day, uid, score, time_ms, int(time.time())),
        )
        await self.c.commit()

    async def board(self, game: str, *, uid: int, level: int | None = None, day: str | None = None, limit: int = 50) -> dict:
        if day is not None:
            table, key, val = "daily_scores", "day", day
        else:
            table, key, val = "level_scores", "level", level
        rows = await self.c.execute_fetchall(
            f"""SELECT s.user_id, s.best_score, s.best_time_ms,
                       COALESCE(NULLIF(u.first_name,''), u.username, 'O''yinchi') AS name
                FROM {table} s LEFT JOIN users u ON u.id = s.user_id
                WHERE s.game = ? AND s.{key} = ?
                ORDER BY s.best_score DESC, s.best_time_ms ASC, s.updated_at ASC
                LIMIT ?""",
            (game, val, limit),
        )
        top = [
            {"rank": i + 1, "name": r["name"], "score": r["best_score"], "timeMs": r["best_time_ms"], "me": r["user_id"] == uid}
            for i, r in enumerate(rows)
        ]
        return {"top": top, "me": await self._my_rank(table, key, game, val, uid)}

    async def _my_rank(self, table: str, key: str, game: str, val, uid: int) -> dict | None:
        row = await (
            await self.c.execute(
                f"SELECT best_score, best_time_ms FROM {table} WHERE game=? AND {key}=? AND user_id=?", (game, val, uid)
            )
        ).fetchone()
        if not row:
            return None
        better = await (
            await self.c.execute(
                f"""SELECT COUNT(*) FROM {table} WHERE game=? AND {key}=? AND
                    (best_score > ? OR (best_score = ? AND best_time_ms < ?))""",
                (game, val, row["best_score"], row["best_score"], row["best_time_ms"]),
            )
        ).fetchone()
        u = await (await self.c.execute("SELECT first_name, username FROM users WHERE id=?", (uid,))).fetchone()
        name = (u["first_name"] or u["username"]) if u else "Sen"
        return {"rank": better[0] + 1, "name": name, "score": row["best_score"], "timeMs": row["best_time_ms"], "me": True}

    async def profile(self, uid: int) -> dict:
        """Katalog uchun: har bir o'yindagi umumiy ko'rsatkichlar."""
        rows = await self.c.execute_fetchall(
            """SELECT game, SUM(plays) AS plays, MAX(best_score) AS best, SUM(stars) AS stars
               FROM level_scores WHERE user_id=? GROUP BY game""",
            (uid,),
        )
        return {r["game"]: {"plays": r["plays"], "best": r["best"], "stars": r["stars"]} for r in rows}

    async def add_client_error(self, e: dict) -> None:
        await self.c.execute(
            """INSERT INTO client_errors(ts, user_id, kind, message, detail, platform, tg_version, ua, url)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (int(time.time()), e.get("user_id"), e["kind"], e["message"], e["detail"], e["platform"], e["tg_version"], e["ua"], e["url"]),
        )
        # Jadval cheksiz o'smasin: oxirgi 5000 ta qoladi
        await self.c.execute("DELETE FROM client_errors WHERE id <= (SELECT MAX(id) - 5000 FROM client_errors)")
        await self.c.commit()

    async def recent_client_errors(self, limit: int = 10) -> list[dict]:
        rows = await self.c.execute_fetchall(
            """SELECT e.*, COALESCE(NULLIF(u.first_name, ''), u.username, '') AS name
               FROM client_errors e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.id DESC LIMIT ?""",
            (limit,),
        )
        return [dict(r) for r in rows]

    async def stats(self) -> dict:
        async def one(sql: str, *a) -> int:
            r = await (await self.c.execute(sql, a)).fetchone()
            return int(r[0] or 0)

        day_ago = int(time.time()) - 86400
        per_game = await self.c.execute_fetchall(
            """SELECT game, SUM(plays) AS p FROM (
                 SELECT game, plays FROM level_scores UNION ALL SELECT game, plays FROM daily_scores
               ) GROUP BY game"""
        )
        return {
            "errors_24h": await one("SELECT COUNT(*) FROM client_errors WHERE ts > ?", day_ago),
            "users": await one("SELECT COUNT(*) FROM users"),
            "active_24h": await one("SELECT COUNT(*) FROM users WHERE seen_at > ?", day_ago),
            "plays": {r["game"]: r["p"] for r in per_game},
        }
