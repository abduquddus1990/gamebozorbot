"""Matn moderatsiyasi: taqiqlangan so'zlar (uz-lotin, uz-kirill, rus).

Manba: shu papkadagi blocklist.json (boshlang'ich ro'yxat) + bazadagi qo'shimchalar (/taqiq buyrug'i).
Tekshiruv arzon (AI ishlatilmaydi): prompt AI'ga ketishidan OLDIN va AI javobi saqlanishidan OLDIN.
"""

import json
import re
from pathlib import Path

LANGS = ("uz_lat", "uz_kir", "ru")
_FILE = Path(__file__).with_name("blocklist.json")
_APOS = str.maketrans({"ʻ": "'", "’": "'", "‘": "'", "ʼ": "'", "`": "'", "´": "'"})
_LEET = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "$": "s", "5": "s"})
# Kirill so'z ichiga aralashgan lotin harflar/raqamlar: "п1зд", "cyка" kabi aylanib o'tishlarga qarshi
_LEET_CYR = str.maketrans({"0": "о", "1": "и", "3": "з", "4": "ч", "6": "б", "@": "а", "a": "а", "e": "е", "o": "о",
                           "p": "р", "c": "с", "x": "х", "y": "у", "i": "и", "k": "к", "m": "м", "t": "т", "h": "н", "b": "в"})
_CYR = re.compile(r"[а-яёўқғҳ]")
_TOKEN = re.compile(r"[\w'+]+", re.U)


def _norm(s: str) -> str:
    return s.lower().translate(_APOS)


class Blocklist:
    def __init__(self) -> None:
        self.base: dict[str, list[str]] = {k: [] for k in LANGS}
        self.extra_add: dict[str, list[str]] = {k: [] for k in LANGS}
        self.extra_remove: set[str] = set()
        self._exact: set[str] = set()
        self._prefix: tuple[str, ...] = ()
        self.load_file()

    def load_file(self) -> None:
        try:
            data = json.loads(_FILE.read_text(encoding="utf-8"))
        except Exception:
            data = {}
        self.base = {k: [_norm(w) for w in data.get(k, []) if isinstance(w, str) and w.strip()] for k in LANGS}
        self._rebuild()

    def load_extra(self, raw: str | None) -> None:
        try:
            d = json.loads(raw or "{}")
        except Exception:
            d = {}
        self.extra_add = {k: [_norm(w) for w in d.get("add", {}).get(k, [])] for k in LANGS}
        self.extra_remove = {_norm(w) for w in d.get("remove", [])}
        self._rebuild()

    def dump_extra(self) -> str:
        return json.dumps({"add": self.extra_add, "remove": sorted(self.extra_remove)}, ensure_ascii=False)

    def _rebuild(self) -> None:
        words = {w for k in LANGS for w in self.base[k] + self.extra_add[k]} - self.extra_remove
        self._exact = {w for w in words if not w.endswith("*")}
        self._exact |= {w.replace("'", "") for w in self._exact}
        pref = {w[:-1] for w in words if w.endswith("*") and len(w) > 2}
        pref |= {p.replace("'", "") for p in pref}
        self._prefix = tuple(sorted(pref))

    def add(self, word: str, lang: str) -> None:
        w = _norm(word.strip())
        if lang not in LANGS or not w:
            raise ValueError("til: uz_lat | uz_kir | ru")
        self.extra_remove.discard(w)
        if w not in self.extra_add[lang]:
            self.extra_add[lang].append(w)
        self._rebuild()

    def remove(self, word: str) -> None:
        w = _norm(word.strip())
        for k in LANGS:
            if w in self.extra_add[k]:
                self.extra_add[k].remove(w)
        if any(w in self.base[k] for k in LANGS):
            self.extra_remove.add(w)
        self._rebuild()

    def listing(self) -> dict[str, list[str]]:
        return {k: sorted((set(self.base[k]) | set(self.extra_add[k])) - self.extra_remove) for k in LANGS}

    def find(self, text: str) -> str | None:
        """Birinchi topilgan taqiqlangan so'z (yoki None)."""
        t = _norm(text)
        for variant in (t, t.translate(_LEET)):
            for tok in _TOKEN.findall(variant):
                cands = [tok, tok.replace("'", "")]
                if _CYR.search(tok):
                    cands.append(tok.translate(_LEET_CYR))
                for cand in cands:
                    if cand in self._exact or (self._prefix and cand.startswith(self._prefix)):
                        return cand
        if "18+" in t and "18+" in self._exact:
            return "18+"
        return None

    def check_all(self, texts) -> str | None:
        for s in texts:
            hit = self.find(s)
            if hit:
                return hit
        return None


BLOCKLIST = Blocklist()
