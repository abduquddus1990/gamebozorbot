"""O'yin sozlamalari (JSON) sxemasi: AI uchun vosita sxemasi + qat'iy tekshiruvchi.

Bitta tavsifdan ikkita narsa chiqadi:
  1) json_schema(engine, limits) — Anthropic "tool input_schema" (AI faqat shu shaklda javob bera oladi);
  2) validate(engine, cfg, limits) — kelgan JSON'ni tekshiradi, matnlarni tozalaydi, sonlarni chegaraga keltiradi.
Mijozdan (bepul forma) kelgan sozlama ham, AI javobi ham FAQAT validate() dan o'tgandan keyin saqlanadi.
"""

import re
import unicodedata

from .tiers import BALLS, ENEMIES, GOALS, HEROES_BASIC, HEROES_EXTRA, ITEMS, THEMES, Limits


class SchemaError(ValueError):
    pass


# ------------------------------------------------------------------ mini-DSL


class S:  # matn
    def __init__(self, max_len: int, required: bool = True, slug: bool = False):
        self.max_len, self.required, self.slug = max_len, required, slug


class I:  # butun son
    def __init__(self, lo: int, hi: int, required: bool = True):
        self.lo, self.hi, self.required = lo, hi, required


class E:  # ro'yxatdan bittasi
    def __init__(self, values, required: bool = True):
        self.values, self.required = values, required


class L:  # ro'yxat; max_key — Limits dagi maydon nomi yoki son
    def __init__(self, item, lo: int, max_key, required: bool = True):
        self.item, self.lo, self.max_key, self.required = item, lo, max_key, required


class O:  # obyekt
    def __init__(self, fields: dict, required: bool = True):
        self.fields, self.required = fields, required


HERO = "__hero__"  # tarifga qarab HEROES_BASIC yoki + HEROES_EXTRA

SPECS: dict[str, O] = {
    "quiz": O({
        "title": S(40), "theme": E(THEMES), "intro": S(200, False), "time_per_q": I(5, 30),
        "questions": L(O({"q": S(140), "answers": L(S(60), 2, 4), "correct": I(0, 3), "explain": S(140, False)}), 1, "max_questions"),
    }),
    "runner": O({
        "title": S(40), "theme": E(THEMES), "hero": E(HERO), "obstacle": E(ENEMIES), "coin": E(ITEMS),
        "levels": L(O({"name": S(30, False), "length": I(20, 120), "speed": I(1, 5), "obstacles": I(1, 5), "coins": I(0, 5)}), 1, "max_levels"),
    }),
    "breakout": O({
        "title": S(40), "theme": E(THEMES), "ball": E(BALLS),
        "levels": L(O({"name": S(30, False), "pattern": E(["full", "pyramid", "checker", "heart", "wave", "random"]),
                       "rows": I(2, 8), "speed": I(1, 5), "bonus": I(0, 5)}), 1, "max_levels"),
    }),
    "tower": O({
        "title": S(40), "theme": E(THEMES),
        "levels": L(O({"name": S(30, False), "target": I(5, 60), "speed": I(1, 5), "width": I(40, 90)}), 1, "max_levels"),
    }),
    "platformer": O({
        "title": S(40), "theme": E(THEMES), "hero": E(HERO), "enemy": E(ENEMIES), "coin": E(ITEMS), "goal": E(GOALS),
        "levels": L(O({"name": S(30, False), "length": I(40, 200), "gaps": I(0, 5), "enemies": I(0, 5), "coins": I(0, 5),
                       "platforms": I(0, 5), "seed": I(1, 99999)}), 1, "max_levels"),
    }),
    "maze": O({
        "title": S(40), "theme": E(THEMES), "hero": E(HERO), "treasure": E(ITEMS), "enemy": E(ENEMIES),
        "levels": L(O({"name": S(30, False), "size": E([7, 9, 11, 13, 15, 17, 19, 21]), "treasures": I(1, 10),
                       "enemies": I(0, 6), "time": I(30, 300), "seed": I(1, 99999)}), 1, "max_levels"),
    }),
    "adventure": O({
        "title": S(40), "theme": E(THEMES), "hero": E(HERO), "intro": S(400), "start": S(20, slug=True),
        "items": L(O({"id": S(20, slug=True), "name": S(30), "emoji": E(ITEMS)}), 0, 12, False),
        "scenes": L(O({
            "id": S(20, slug=True), "title": S(40, False), "text": S(600), "theme": E(THEMES, False), "speaker": S(30, False),
            "enemy": O({"name": S(30), "emoji": E(ENEMIES), "hp": I(1, 10), "power": I(1, 5)}, False),
            "choices": L(O({"text": S(80), "to": S(20, slug=True), "need_item": S(20, False, slug=True),
                            "give_item": S(20, False, slug=True)}), 0, 4, False),
            "ending": E(["win", "lose", "neutral"], False),
        }), 2, "max_scenes"),
    }),
}

# ------------------------------------------------------------------ matnni tozalash

_URL = re.compile(r"(https?://\S+|www\.\S+|t\.me/\S+|\b[\w-]+\.(?:com|ru|uz|org|net|io|me|xyz)\b\S*|@[A-Za-z0-9_]{4,})", re.I)
_SLUG = re.compile(r"^[a-z0-9_-]{1,20}$")


def clean_text(s: str, max_len: int) -> str:
    s = unicodedata.normalize("NFC", str(s))
    s = "".join(ch for ch in s if ch == "\n" or unicodedata.category(ch)[0] != "C")
    s = _URL.sub("", s).replace("<", "").replace(">", "").replace("`", "")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    return s[:max_len]


# ------------------------------------------------------------------ tekshiruv


def _max(spec_max, lim: Limits) -> int:
    return spec_max if isinstance(spec_max, int) else int(getattr(lim, spec_max))


def _enum_values(spec: E, lim: Limits) -> list:
    if spec.values == HERO:
        return HEROES_BASIC + (HEROES_EXTRA if lim.extra_heroes else [])
    return list(spec.values)


class _Ctx:
    def __init__(self, lim: Limits):
        self.lim = lim
        self.chars = 0


def _val(spec, v, path: str, ctx: _Ctx):
    if isinstance(spec, S):
        if not isinstance(v, (str, int, float)):
            raise SchemaError(f"{path}: matn kerak")
        if spec.slug:
            v = str(v).strip().lower()
            if not _SLUG.match(v):
                raise SchemaError(f"{path}: id faqat lotin harf/raqam")
            return v
        v = clean_text(v, spec.max_len)
        if spec.required and not v:
            raise SchemaError(f"{path}: bo'sh")
        ctx.chars += len(v)
        return v
    if isinstance(spec, I):
        try:
            n = int(round(float(v)))
        except (TypeError, ValueError):
            raise SchemaError(f"{path}: son kerak")
        return max(spec.lo, min(spec.hi, n))  # chegaraga keltiramiz (rad etmaymiz)
    if isinstance(spec, E):
        values = _enum_values(spec, ctx.lim)
        if v not in values:
            if isinstance(v, str) and v.isdigit() and int(v) in values:
                return int(v)
            raise SchemaError(f"{path}: ruxsat etilmagan qiymat")
        return v
    if isinstance(spec, L):
        if not isinstance(v, list):
            raise SchemaError(f"{path}: ro'yxat kerak")
        hi = _max(spec.max_key, ctx.lim)
        v = v[:hi]  # ortiqchasi kesiladi
        if len(v) < spec.lo:
            raise SchemaError(f"{path}: kamida {spec.lo} ta")
        return [_val(spec.item, x, f"{path}[{i}]", ctx) for i, x in enumerate(v)]
    if isinstance(spec, O):
        if not isinstance(v, dict):
            raise SchemaError(f"{path}: obyekt kerak")
        out = {}
        for k, fs in spec.fields.items():
            if k not in v or v[k] in (None, ""):
                if fs.required:
                    raise SchemaError(f"{path}.{k}: majburiy")
                continue
            out[k] = _val(fs, v[k], f"{path}.{k}", ctx)
        return out  # sxemada yo'q maydonlar tashlab yuboriladi
    raise SchemaError("sxema xatosi")


def validate(engine: str, cfg, lim: Limits) -> dict:
    spec = SPECS.get(engine)
    if not spec:
        raise SchemaError("noma'lum o'yin turi")
    ctx = _Ctx(lim)
    out = _val(spec, cfg, engine, ctx)
    if ctx.chars > lim.text_budget:
        raise SchemaError(f"matn juda uzun ({ctx.chars} > {lim.text_budget} belgi)")
    _cross_check(engine, out, lim)
    out["engine"] = engine
    return out


def _cross_check(engine: str, c: dict, lim: Limits) -> None:
    if engine == "quiz":
        for i, q in enumerate(c["questions"]):
            if q["correct"] >= len(q["answers"]):
                q["correct"] = 0
            if len(set(a.lower() for a in q["answers"])) != len(q["answers"]):
                raise SchemaError(f"quiz.questions[{i}]: javoblar takrorlangan")
    if engine == "adventure":
        ids = [s["id"] for s in c["scenes"]]
        if len(set(ids)) != len(ids):
            raise SchemaError("sahna id'lari takrorlangan")
        items = {it["id"] for it in c.get("items", [])}
        if c["start"] not in ids:
            raise SchemaError("start sahnasi topilmadi")
        endings = 0
        for s in c["scenes"]:
            ch = s.get("choices", [])
            if s.get("ending"):
                endings += 1
                s["choices"] = []
                continue
            if not ch:
                raise SchemaError(f"{s['id']}: tanlov ham, final ham yo'q")
            for x in ch:
                if x["to"] not in ids:
                    raise SchemaError(f"{s['id']}: '{x['to']}' sahnasi yo'q")
                for k in ("need_item", "give_item"):
                    if k in x and x[k] not in items:
                        del x[k]
        if endings < 1:
            raise SchemaError("kamida 1 ta final kerak")
        if lim.max_endings and endings > lim.max_endings:
            raise SchemaError(f"finallar soni {lim.max_endings} tadan oshmasin")


def all_texts(cfg) -> list[str]:
    """Moderatsiya uchun: sozlamadagi barcha matnlar."""
    out: list[str] = []

    def walk(x):
        if isinstance(x, str):
            out.append(x)
        elif isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    walk(cfg)
    return out


def level_count(cfg: dict) -> int:
    for k in ("levels", "questions", "scenes"):
        if k in cfg:
            return len(cfg[k])
    return 0


# ------------------------------------------------------------------ AI uchun JSON Schema


def _js(spec, lim: Limits) -> dict:
    if isinstance(spec, S):
        d = {"type": "string", "maxLength": spec.max_len}
        if spec.slug:
            d["pattern"] = "^[a-z0-9_-]{1,20}$"
        return d
    if isinstance(spec, I):
        return {"type": "integer", "minimum": spec.lo, "maximum": spec.hi}
    if isinstance(spec, E):
        vals = _enum_values(spec, lim)
        return {"enum": vals}
    if isinstance(spec, L):
        return {"type": "array", "minItems": spec.lo, "maxItems": _max(spec.max_key, lim), "items": _js(spec.item, lim)}
    if isinstance(spec, O):
        return {
            "type": "object",
            "properties": {k: _js(f, lim) for k, f in spec.fields.items()},
            "required": [k for k, f in spec.fields.items() if f.required],
            "additionalProperties": False,
        }
    raise SchemaError("sxema xatosi")


def json_schema(engine: str, lim: Limits) -> dict:
    return _js(SPECS[engine], lim)
