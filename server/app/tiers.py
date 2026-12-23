"""Tariflar, dvigatellar, qo'shimchalar va grafik to'plamlar — YAGONA manba.

Narx yoki limitni o'zgartirmoqchi bo'lsang — faqat shu faylni tahrirla.
Klient (Mini App) bu ma'lumotni /api/ugc/tiers orqali oladi, shuning uchun ikki joyda yozish shart emas.

Asosiy qoida: AI hech qachon kod yozmaydi. U faqat tanlangan dvigatelning sozlamalarini (JSON) to'ldiradi,
o'yinni esa doim bizning dvigatel kodi ishga tushiradi. Shu sabab promptga qanday "kuchli kod" yozilmasin,
dvigatelda yo'q imkoniyat paydo bo'lmaydi va xarajat chek (ai_cap) dan oshmaydi.
"""

from dataclasses import asdict, dataclass, field

# ------------------------------------------------------------------ grafik to'plamlar (emoji — mualliflik muammosi yo'q)

HEROES_BASIC = ["🔴", "🐱", "🐶", "🦊", "🐸", "🐼", "🐰", "🚀", "⚽", "🧒", "👧", "🤖"]
HEROES_EXTRA = ["🦁", "🐯", "🐲", "🦄", "🐧", "🐵", "🦖", "🧙", "🥷", "👑", "🛸", "🏎️"]
ENEMIES = ["👾", "🐺", "🐍", "🦂", "🕷️", "👻", "🧟", "🦇", "🌵", "🪨", "🔥", "💣"]
ITEMS = ["⭐", "🪙", "💎", "🍎", "🍒", "🔑", "🎁", "🏆", "❤️", "🍀", "🧩", "📦"]
GOALS = ["🚩", "🏁", "🏠", "🚪", "🏆", "🌟"]
BALLS = ["⚪", "⚽", "🏀", "🔴", "🟡", "💎"]
THEMES = ["kun", "tun", "qish", "chol", "orman", "dengiz", "koinot", "shahar", "vulqon", "konfet"]

# ------------------------------------------------------------------ dvigatellar

ENGINES: dict[str, dict] = {
    "quiz": {"min_tier": "free", "icon": "❓"},
    "runner": {"min_tier": "free", "icon": "🏃"},
    "breakout": {"min_tier": "free", "icon": "🧱"},
    "tower": {"min_tier": "free", "icon": "🏗"},
    "platformer": {"min_tier": "medium", "icon": "🔴"},
    "maze": {"min_tier": "medium", "icon": "💎"},
    "adventure": {"min_tier": "pro", "icon": "🗺"},
}

TIER_ORDER = ["free", "medium", "pro"]


def tier_rank(t: str) -> int:
    return TIER_ORDER.index(t)


def engine_allowed(engine: str, tier: str) -> bool:
    e = ENGINES.get(engine)
    return bool(e) and tier in TIER_ORDER and tier_rank(tier) >= tier_rank(e["min_tier"])


# ------------------------------------------------------------------ tariflar


@dataclass(frozen=True)
class Tier:
    id: str
    price: int  # Telegram Stars (XTR)
    ai_cap: float  # bitta generatsiyaga AI xarajatining QATTIQ cheki, USD
    edit_cap: float  # bitta kichik tahrirning cheki, USD
    model: str  # "sonnet" | "haiku" | "" (AI yo'q)
    max_out_tokens: int  # AI javobining yuqori chegarasi (chek bundan ham kichik qilishi mumkin)
    prompt_max: int  # foydalanuvchi tavsifining uzunligi, belgi
    max_levels: int
    max_questions: int
    text_budget: int  # o'yindagi barcha matnlar yig'indisi, belgi
    max_endings: int
    watermark: str  # "big" | "small" | "none"
    leaderboard: bool
    edits: int  # bepul tahrirlar soni (free: forma orqali cheksiz)
    edit_days: int
    extra_heroes: bool
    priority: int  # navbat ustuvorligi (katta — oldin)
    active_limit: int  # bir vaqtda faol o'yinlar (0 — cheksiz)


TIERS: dict[str, Tier] = {
    "free": Tier("free", 0, 0.0, 0.0, "", 0, 300, 5, 10, 1200, 0, "big", False, 0, 0, False, 0, 3),
    "medium": Tier("medium", 129, 0.15, 0.05, "sonnet", 8000, 1500, 15, 30, 6000, 0, "small", True, 2, 7, False, 1, 0),
    "pro": Tier("pro", 599, 1.50, 0.30, "sonnet", 32000, 6000, 40, 100, 40000, 3, "none", True, 5, 30, True, 2, 0),
}

# Preview: to'lovdan oldin 1-level, Haiku bilan, juda kichik chek
PREVIEW = {"model": "haiku", "ai_cap": 0.01, "max_out_tokens": 1500, "max_levels": 1, "max_questions": 3, "max_scenes": 5}


# ------------------------------------------------------------------ qo'shimchalar


@dataclass(frozen=True)
class Addon:
    id: str
    price: int
    ai_cap: float  # 0 — AI ishlatilmaydi
    tiers: tuple[str, ...]  # qaysi tarif o'yinlariga sotiladi


ADDONS: dict[str, Addon] = {
    "edit": Addon("edit", 25, 0.0, ("medium", "pro")),  # cheki o'yin tarifining edit_cap'i
    "big_edit": Addon("big_edit", 79, 0.0, ("medium", "pro")),  # cheki edit_cap × 3
    "levels": Addon("levels", 49, 0.05, ("medium", "pro")),  # +10 level
    "watermark": Addon("watermark", 49, 0.0, ("free", "medium")),
    "sprites": Addon("sprites", 49, 0.0, ("free", "medium")),
    "leaderboard": Addon("leaderboard", 79, 0.0, ("free",)),
    "top": Addon("top", 50, 0.0, ("free", "medium", "pro")),  # katalogda 7 kun yuqorida ("Reklama" yorlig'i)
}

DISCOUNT_PCT = 30  # "ikkinchi o'yinga −30%" krediti
LEVEL_PACK = 10
TOP_DAYS = 7

# Mukofot kreditlarining taxminiy tannarxi (oylik mukofot byudjetini hisoblash uchun), USD
CREDIT_COST = {"edit": 0.03, "medium": 0.12, "pro": 1.2, "addon": 0.0, "discount30": 0.5}
CREDIT_DAYS = 60

# Pro tarifga xos so'zlar — O'rta tarifda shular so'ralsa, generatsiyadan OLDIN ogohlantiramiz (xarajat 0)
PRO_HINTS = (
    "dialog", "suhbat", "gaplash", "inventar", "boss", "hikoya", "ssenariy", "sarguzasht", "rpg", "kvest", "quest",
    "диалог", "разговор", "инвентар", "босс", "сюжет", "история", "приключен", "квест", "рпг",
    "диалог", "суҳбат", "ҳикоя", "саргузашт",
)


def needs_pro(prompt: str) -> bool:
    low = prompt.lower()
    return any(h in low for h in PRO_HINTS)


def public_catalog() -> dict:
    """Mini App uchun: tariflar, dvigatellar, qo'shimchalar, grafik to'plamlar."""
    return {
        "tiers": {k: asdict(v) for k, v in TIERS.items()},
        "engines": ENGINES,
        "addons": {k: asdict(v) for k, v in ADDONS.items()},
        "assets": {
            "heroes": HEROES_BASIC,
            "heroes_extra": HEROES_EXTRA,
            "enemies": ENEMIES,
            "items": ITEMS,
            "goals": GOALS,
            "balls": BALLS,
            "themes": THEMES,
        },
        "preview": PREVIEW,
        "discount_pct": DISCOUNT_PCT,
        "level_pack": LEVEL_PACK,
    }


@dataclass
class Limits:
    """Validator uchun aniq chegaralar (tarif + qo'shimchalar yoki preview)."""

    tier: str
    max_levels: int
    max_questions: int
    text_budget: int
    max_endings: int
    extra_heroes: bool
    max_scenes: int = 0
    extra: dict = field(default_factory=dict)


def limits_for(tier: str, *, preview: bool = False, level_bonus: int = 0, sprites: bool = False) -> Limits:
    t = TIERS[tier]
    if preview:
        return Limits(tier, PREVIEW["max_levels"], PREVIEW["max_questions"], min(t.text_budget, 2500), t.max_endings,
                      t.extra_heroes or sprites, PREVIEW["max_scenes"])
    levels = t.max_levels + level_bonus
    return Limits(tier, levels, t.max_questions + level_bonus * 2, t.text_budget, t.max_endings, t.extra_heroes or sprites, levels)
