"""UGC (foydalanuvchi o'yinlari) jadvallari va SQL. Asosiy DB ulanishidan foydalanadi."""

import json
import secrets
import time

SCHEMA_UGC = """
CREATE TABLE IF NOT EXISTS ugc_games (
    id TEXT PRIMARY KEY,
    owner INTEGER NOT NULL,
    tier TEXT NOT NULL,
    engine TEXT NOT NULL,
    title TEXT NOT NULL,
    cfg TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'live',        -- live | removed
    catalog TEXT NOT NULL DEFAULT 'none',       -- none | pending | approved | rejected | review
    watermark TEXT NOT NULL DEFAULT 'big',
    leaderboard INTEGER NOT NULL DEFAULT 0,
    sprites INTEGER NOT NULL DEFAULT 0,
    level_bonus INTEGER NOT NULL DEFAULT 0,
    edits_left INTEGER NOT NULL DEFAULT 0,
    edits_until INTEGER NOT NULL DEFAULT 0,
    top_until INTEGER NOT NULL DEFAULT 0,
    players INTEGER NOT NULL DEFAULT 0,
    plays INTEGER NOT NULL DEFAULT 0,
    milestones INTEGER NOT NULL DEFAULT 0,      -- bit: 1 = 100 o'yinchi, 2 = 1000 o'yinchi
    complaint_score REAL NOT NULL DEFAULT 0,
    remix_of TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ugc_owner ON ugc_games(owner, status);
CREATE INDEX IF NOT EXISTS ix_ugc_catalog ON ugc_games(catalog, status, players DESC);

-- Har bir pullik/kreditli harakat: generatsiya, tahrir, qo'shimcha
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid INTEGER NOT NULL,
    kind TEXT NOT NULL,                 -- gen | edit | big_edit | levels | watermark | sprites | leaderboard | top
    tier TEXT NOT NULL DEFAULT '',
    engine TEXT NOT NULL DEFAULT '',
    game_id TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL DEFAULT '',
    preview_id INTEGER NOT NULL DEFAULT 0,
    stars INTEGER NOT NULL DEFAULT 0,
    credit_id INTEGER NOT NULL DEFAULT 0,  -- >0 kredit bilan to'langan, -1 tarif ichidagi bepul tahrir
    discount_id INTEGER NOT NULL DEFAULT 0, -- −30% krediti
    status TEXT NOT NULL DEFAULT 'pending', -- pending | queued | running | done | failed | refunded | cancelled
    charge_id TEXT NOT NULL DEFAULT '',
    ai_cost REAL NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT '',
    priority INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_orders_status ON orders(status, priority DESC, id);
CREATE INDEX IF NOT EXISTS ix_orders_uid ON orders(uid, created_at);

CREATE TABLE IF NOT EXISTS previews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid INTEGER NOT NULL,
    tier TEXT NOT NULL,
    engine TEXT NOT NULL,
    prompt TEXT NOT NULL,
    cfg TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'queued',  -- queued | running | done | failed
    error TEXT NOT NULL DEFAULT '',
    cost REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_previews_uid ON previews(uid, created_at);

CREATE TABLE IF NOT EXISTS ai_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    uid INTEGER NOT NULL,
    ref TEXT NOT NULL,
    model TEXT NOT NULL,
    in_tok INTEGER NOT NULL,
    out_tok INTEGER NOT NULL,
    cost REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ai_usage_ts ON ai_usage(ts);

-- Kreditlar: o'tkazilmaydi, pulga aylanmaydi, muddati bor
CREATE TABLE IF NOT EXISTS credits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid INTEGER NOT NULL,
    kind TEXT NOT NULL,                 -- edit | medium | pro | addon | discount30
    source TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER NOT NULL DEFAULT 0,
    used_for TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS ix_credits_uid ON credits(uid, kind, used_at);

CREATE TABLE IF NOT EXISTS referrals (
    invitee INTEGER PRIMARY KEY,
    inviter INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    stage1 INTEGER NOT NULL DEFAULT 0,
    stage2 INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_ref_inviter ON referrals(inviter);

CREATE TABLE IF NOT EXISTS streaks (
    uid INTEGER PRIMARY KEY,
    last_day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS complaints (
    game_id TEXT NOT NULL,
    uid INTEGER NOT NULL,
    weight REAL NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    ts INTEGER NOT NULL,
    PRIMARY KEY (game_id, uid)
);

CREATE TABLE IF NOT EXISTS ugc_players (
    game_id TEXT NOT NULL,
    uid INTEGER NOT NULL,
    first_ts INTEGER NOT NULL,
    counted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (game_id, uid)
);

CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    admin INTEGER NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT ''
);
"""

ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"


def new_game_id() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(8))


def now() -> int:
    return int(time.time())


class UgcStore:
    def __init__(self, db):
        self.db = db

    @property
    def c(self):
        return self.db.c

    async def migrate(self) -> None:
        await self.c.executescript(SCHEMA_UGC)
        cols = {r[1] for r in await self.c.execute_fetchall("PRAGMA table_info(users)")}
        if "lang" not in cols:
            await self.c.execute("ALTER TABLE users ADD COLUMN lang TEXT NOT NULL DEFAULT ''")
        if "is_premium" not in cols:
            await self.c.execute("ALTER TABLE users ADD COLUMN is_premium INTEGER NOT NULL DEFAULT 0")
        if "parent_ok" not in cols:
            await self.c.execute("ALTER TABLE users ADD COLUMN parent_ok INTEGER NOT NULL DEFAULT 0")
        await self.c.commit()

    async def one(self, sql: str, *a):
        r = await (await self.c.execute(sql, a)).fetchone()
        return r[0] if r else None

    async def row(self, sql: str, *a) -> dict | None:
        r = await (await self.c.execute(sql, a)).fetchone()
        return dict(r) if r else None

    async def rows(self, sql: str, *a) -> list[dict]:
        return [dict(r) for r in await self.c.execute_fetchall(sql, a)]

    async def exec(self, sql: str, *a) -> int:
        cur = await self.c.execute(sql, a)
        await self.c.commit()
        return cur.lastrowid

    # ------------------------------------------------------------------ foydalanuvchi

    async def user(self, uid: int) -> dict | None:
        return await self.row("SELECT * FROM users WHERE id = ?", uid)

    async def set_lang(self, uid: int, lang: str) -> None:
        await self.exec("UPDATE users SET lang = ? WHERE id = ?", lang, uid)

    # ------------------------------------------------------------------ o'yinlar

    async def game(self, gid: str) -> dict | None:
        g = await self.row("SELECT * FROM ugc_games WHERE id = ?", gid)
        if g:
            g["cfg"] = json.loads(g["cfg"])
        return g

    async def create_game(self, owner: int, tier: str, cfg: dict, *, watermark: str, leaderboard: bool,
                          edits: int, edit_days: int, remix_of: str = "") -> str:
        gid = new_game_id()
        t = now()
        await self.exec(
            """INSERT INTO ugc_games(id, owner, tier, engine, title, cfg, watermark, leaderboard, edits_left, edits_until,
               remix_of, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            gid, owner, tier, cfg["engine"], cfg.get("title", ""), json.dumps(cfg, ensure_ascii=False), watermark,
            int(leaderboard), edits, t + edit_days * 86400 if edits else 0, remix_of, t, t,
        )
        return gid

    async def update_cfg(self, gid: str, cfg: dict) -> None:
        await self.exec("UPDATE ugc_games SET cfg = ?, title = ?, updated_at = ? WHERE id = ?",
                        json.dumps(cfg, ensure_ascii=False), cfg.get("title", ""), now(), gid)

    async def set_game(self, gid: str, **kw) -> None:
        keys = ", ".join(f"{k} = ?" for k in kw)
        await self.exec(f"UPDATE ugc_games SET {keys}, updated_at = ? WHERE id = ?", *kw.values(), now(), gid)

    async def my_games(self, uid: int) -> list[dict]:
        return await self.rows(
            """SELECT id, tier, engine, title, catalog, watermark, leaderboard, sprites, edits_left, edits_until,
               top_until, players, plays, created_at FROM ugc_games WHERE owner = ? AND status = 'live' ORDER BY created_at DESC""",
            uid,
        )

    async def active_free(self, uid: int) -> int:
        return int(await self.one("SELECT COUNT(*) FROM ugc_games WHERE owner = ? AND tier = 'free' AND status = 'live'", uid) or 0)

    async def catalog(self, sort: str, limit: int = 50) -> list[dict]:
        order = "g.created_at DESC" if sort == "new" else "(g.top_until > strftime('%s','now')) DESC, g.players DESC, g.created_at DESC"
        rows = await self.rows(
            f"""SELECT g.id, g.engine, g.title, g.tier, g.players, g.top_until, g.created_at,
                COALESCE(NULLIF(u.first_name,''), u.username, '') AS author
                FROM ugc_games g LEFT JOIN users u ON u.id = g.owner
                WHERE g.status = 'live' AND g.catalog = 'approved' ORDER BY {order} LIMIT ?""",
            limit,
        )
        t = now()
        for r in rows:
            r["ad"] = r.pop("top_until") > t
        return rows

    # ------------------------------------------------------------------ buyurtmalar

    async def create_order(self, **kw) -> int:
        kw.setdefault("created_at", now())
        kw["updated_at"] = kw["created_at"]
        cols = ", ".join(kw)
        q = ", ".join("?" for _ in kw)
        return await self.exec(f"INSERT INTO orders({cols}) VALUES({q})", *kw.values())

    async def order(self, oid: int) -> dict | None:
        return await self.row("SELECT * FROM orders WHERE id = ?", oid)

    async def set_order(self, oid: int, **kw) -> None:
        keys = ", ".join(f"{k} = ?" for k in kw)
        await self.exec(f"UPDATE orders SET {keys}, updated_at = ? WHERE id = ?", *kw.values(), now(), oid)

    async def next_job(self) -> dict | None:
        return await self.row("SELECT * FROM orders WHERE status = 'queued' ORDER BY priority DESC, id LIMIT 1")

    async def queue_position(self, oid: int) -> int:
        o = await self.order(oid)
        if not o or o["status"] != "queued":
            return 0
        n = await self.one(
            "SELECT COUNT(*) FROM orders WHERE status IN ('queued','running') AND (priority > ? OR (priority = ? AND id < ?))",
            o["priority"], o["priority"], oid,
        )
        return int(n or 0) + 1

    async def paid_gens_last_hour(self, uid: int) -> int:
        return int(await self.one(
            "SELECT COUNT(*) FROM orders WHERE uid = ? AND kind = 'gen' AND status NOT IN ('pending','cancelled') AND created_at > ?",
            uid, now() - 3600) or 0)

    async def first_paid(self, uid: int) -> bool:
        n = await self.one("SELECT COUNT(*) FROM orders WHERE uid = ? AND stars > 0 AND charge_id != '' AND status != 'refunded'", uid)
        return int(n or 0) == 1

    async def refunds_count(self, uid: int) -> int:
        return int(await self.one("SELECT COUNT(*) FROM orders WHERE uid = ? AND status = 'refunded'", uid) or 0)

    # ------------------------------------------------------------------ preview

    async def previews_today(self, uid: int, since: int) -> int:
        return int(await self.one("SELECT COUNT(*) FROM previews WHERE uid = ? AND created_at >= ?", uid, since) or 0)

    async def create_preview(self, uid: int, tier: str, engine: str, prompt: str) -> int:
        return await self.exec("INSERT INTO previews(uid, tier, engine, prompt, created_at) VALUES(?,?,?,?,?)",
                               uid, tier, engine, prompt, now())

    async def preview(self, pid: int) -> dict | None:
        p = await self.row("SELECT * FROM previews WHERE id = ?", pid)
        if p and p["cfg"]:
            p["cfg"] = json.loads(p["cfg"])
        return p

    async def set_preview(self, pid: int, **kw) -> None:
        if "cfg" in kw and isinstance(kw["cfg"], dict):
            kw["cfg"] = json.dumps(kw["cfg"], ensure_ascii=False)
        keys = ", ".join(f"{k} = ?" for k in kw)
        await self.exec(f"UPDATE previews SET {keys} WHERE id = ?", *kw.values(), pid)

    async def next_preview(self) -> dict | None:
        return await self.row("SELECT * FROM previews WHERE status = 'queued' ORDER BY id LIMIT 1")

    # ------------------------------------------------------------------ AI xarajati

    async def add_usage(self, uid: int, ref: str, model: str, in_tok: int, out_tok: int, cost: float) -> None:
        await self.exec("INSERT INTO ai_usage(ts, uid, ref, model, in_tok, out_tok, cost) VALUES(?,?,?,?,?,?,?)",
                        now(), uid, ref, model, in_tok, out_tok, cost)

    async def ai_spent(self, since: int) -> float:
        return float(await self.one("SELECT COALESCE(SUM(cost),0) FROM ai_usage WHERE ts >= ?", since) or 0)

    # ------------------------------------------------------------------ kreditlar

    async def grant_credit(self, uid: int, kind: str, source: str, days: int) -> int:
        t = now()
        return await self.exec("INSERT INTO credits(uid, kind, source, created_at, expires_at) VALUES(?,?,?,?,?)",
                               uid, kind, source, t, t + days * 86400)

    async def credit_balance(self, uid: int) -> dict[str, int]:
        rows = await self.rows(
            "SELECT kind, COUNT(*) AS n, MIN(expires_at) AS soonest FROM credits WHERE uid = ? AND used_at = 0 AND expires_at > ? GROUP BY kind",
            uid, now())
        return {r["kind"]: {"n": r["n"], "soonest": r["soonest"]} for r in rows}

    async def take_credit(self, uid: int, kind: str, used_for: str) -> int:
        """Eng tez tugaydigan kreditni ishlatadi. Topilmasa 0."""
        r = await self.row("SELECT id FROM credits WHERE uid = ? AND kind = ? AND used_at = 0 AND expires_at > ? ORDER BY expires_at LIMIT 1",
                           uid, kind, now())
        if not r:
            return 0
        await self.exec("UPDATE credits SET used_at = ?, used_for = ? WHERE id = ? AND used_at = 0", now(), used_for, r["id"])
        return r["id"]

    async def return_credit(self, cid: int) -> None:
        if cid:
            await self.exec("UPDATE credits SET used_at = 0, used_for = '' WHERE id = ?", cid)

    async def has_credit_source(self, uid: int, source: str) -> bool:
        return bool(await self.one("SELECT 1 FROM credits WHERE uid = ? AND source = ?", uid, source))

    # ------------------------------------------------------------------ audit

    async def audit(self, admin: int, action: str, detail: str = "") -> None:
        await self.exec("INSERT INTO audit(ts, admin, action, detail) VALUES(?,?,?,?)", now(), admin, action, detail[:500])
