"""O'yinlar reyestri: har bir o'yinning natija tekshiruv qoidalari.

Yangi o'yin qo'shilganda shu yerga bitta yozuv qo'shiladi.
`id` klientdagi `client/src/games/registry.ts` bilan bir xil bo'lishi SHART.
"""

from dataclasses import dataclass

from aiohttp import web


@dataclass(frozen=True)
class GameRules:
    id: str
    title: str
    icon: str
    max_level: int  # 1..max_level; kunlik challenge = 0
    max_score: int
    # Anti-cheat: score <= score_per_sec * soniya + score_base
    score_per_sec: int
    score_base: int
    min_time_ms: int = 3_000
    max_time_ms: int = 3_600_000
    has_daily: bool = True
    # Yulduz (g'alaba) uchun minimal tozalangan ulush; None — tekshirilmaydi
    win_min_cleared: float | None = None


GAMES: dict[str, GameRules] = {
    # Bu qaysi davlat?: 4 hudud + kunlik 0. 15 savol, bir savol <=400 ochko (>=~1 s + ko'rsatish 1,7 s).
    "davlat": GameRules(
        id="davlat",
        title="Bu qaysi davlat?",
        icon="🌍",
        max_level=4,
        max_score=10_000,
        score_per_sec=250,
        score_base=1_000,
    ),
    # Bilyard: faqat botni yutganda natija (level 1..3 = bot darajasi). Ochko <= 100*8 + 300.
    "bilyard": GameRules(
        id="bilyard",
        title="Bilyard 3D",
        icon="🎱",
        max_level=3,
        max_score=1_100,
        score_per_sec=100,
        score_base=1_100,
        min_time_ms=10_000,
        has_daily=False,
    ),
    # Nard: faqat botni yutganda (level 1..3 = bot darajasi). Ochko <= 500 + 200.
    "nard": GameRules(
        id="nard",
        title="Nard 3D",
        icon="🎲",
        max_level=3,
        max_score=700,
        score_per_sec=50,
        score_base=700,
        min_time_ms=20_000,
        has_daily=False,
    ),
    # Kamonchi: 15 daraja (5 o'q) + kunlik (10 o'q). Bir o'q <= 15 ochko (bonus), har o'qqa >= ~2 s.
    "kamonchi": GameRules(
        id="kamonchi",
        title="Kamonchi 3D",
        icon="🏹",
        max_level=15,
        max_score=160,
        score_per_sec=10,
        score_base=40,
        min_time_ms=5_000,
    ),
    "ball": GameRules(
        id="ball",
        title="Ball ×3 Breakout",
        icon="⚪️",
        max_level=30,
        max_score=300_000,
        score_per_sec=4000,
        score_base=20_000,
        win_min_cleared=0.95,
    ),
    # Qizil To'p: ball ~ halqalar + bonuslar, bitta daraja odatda < 10 000.
    # max_level oldindan 50 — yangi darajalar qo'shilganda serverni o'zgartirish shart emas.
    "qizil": GameRules(
        id="qizil",
        title="Qizil To'p",
        icon="🔴",
        max_level=50,
        max_score=60_000,
        score_per_sec=1500,
        score_base=8_000,
        has_daily=False,
    ),
    # Samarqand Xazinasi (match-3): 30 daraja + kunlik. Botda o'lchangan: bir yurishda <=~6000,
    # bir darajada <=~14000 ochko (kaskadlar bilan). Chegaralar shundan bemalol yuqori.
    "xazina": GameRules(
        id="xazina",
        title="Samarqand Xazinasi",
        icon="💎",
        max_level=30,
        max_score=150_000,
        score_per_sec=2_000,
        score_base=20_000,
    ),
    # Minora (siljuvchi blok): cheksiz level=1, kunlik 0. Botlarda: ~25-200 qavat, <=~45 ochko/s.
    "minora": GameRules(
        id="minora",
        title="Minora",
        icon="🏗",
        max_level=1,
        max_score=200_000,
        score_per_sec=150,
        score_base=1_000,
        max_time_ms=2 * 3_600_000,
    ),
    # Penalti: 12 o'yin (4 liga × 3) + kunlik 0. Bir zarba <=250 ochko (~3,5 s), g'alaba bonusi <=800.
    "penalty": GameRules(
        id="penalty",
        title="Penalti",
        icon="⚽️",
        max_level=12,
        max_score=50_000,
        score_per_sec=150,
        score_base=2_000,
    ),
    # Blok Puzzle: darajalar yo'q — cheksiz rejim level=1 (umumiy rekordlar), kunlik = 0.
    # Sinovda bir yurishda ~300 gacha, o'rtacha ~10-20 ochko/yurish; 100/soniya bilan katta zaxira bor.
    "blocks": GameRules(
        id="blocks",
        title="Blok Puzzle",
        icon="🧩",
        max_level=1,
        max_score=2_000_000,
        score_per_sec=100,
        score_base=3_000,
        max_time_ms=6 * 3_600_000,
    ),
}


def _int(v, lo: int, hi: int, name: str) -> int:
    try:
        x = int(v)
    except (TypeError, ValueError):
        raise web.HTTPBadRequest(text=f"{name} noto'g'ri")
    if not lo <= x <= hi:
        raise web.HTTPBadRequest(text=f"{name} chegaradan tashqarida")
    return x


def get_rules(game: str | None) -> GameRules:
    rules = GAMES.get(game or "")
    if not rules:
        raise web.HTTPBadRequest(text="noma'lum o'yin")
    return rules


def validate_score(rules: GameRules, body: dict) -> dict:
    """Natijani tekshiradi va tozalangan ko'rinishda qaytaradi. Xato bo'lsa — HTTP 400."""
    level = _int(body.get("level"), 0, rules.max_level, "level")
    score = _int(body.get("score"), 0, rules.max_score, "score")
    time_ms = _int(body.get("timeMs"), rules.min_time_ms, rules.max_time_ms, "timeMs")
    stars = _int(body.get("stars", 0), 0, 3, "stars")
    try:
        cleared = float(body.get("cleared", 0))
    except (TypeError, ValueError):
        cleared = 0.0

    if rules.win_min_cleared is not None and stars > 0 and cleared < rules.win_min_cleared:
        raise web.HTTPBadRequest(text="natija mos emas")
    if score > rules.score_per_sec * (time_ms / 1000) + rules.score_base:
        raise web.HTTPBadRequest(text="natija mos emas")

    daily = body.get("daily") or None
    if daily is not None:
        if not rules.has_daily or level != 0 or not isinstance(daily, str):
            raise web.HTTPBadRequest(text="kunlik noto'g'ri")
    elif level == 0:
        raise web.HTTPBadRequest(text="level kerak")
    return {"level": level, "score": score, "time_ms": time_ms, "stars": stars, "daily": daily}
