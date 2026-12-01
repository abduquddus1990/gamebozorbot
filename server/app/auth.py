"""Telegram Mini App initData tekshiruvi (HMAC-SHA256).

Hujjat: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
Mijoz yuborgan ism/ID ga emas, faqat Telegram imzolagan ma'lumotga ishonamiz.
"""

import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl


class AuthError(Exception):
    pass


def verify_init_data(init_data: str, bot_token: str, ttl: int = 86400, now: float | None = None) -> dict:
    if not init_data:
        raise AuthError("initData yo'q")
    pairs = dict(parse_qsl(init_data, keep_blank_values=True, strict_parsing=False))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise AuthError("hash yo'q")

    data_check_string = "\n".join(f"{k}={pairs[k]}" for k in sorted(pairs))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received_hash):
        raise AuthError("imzo noto'g'ri")

    auth_date = int(pairs.get("auth_date", "0") or 0)
    if (now or time.time()) - auth_date > ttl:
        raise AuthError("initData eskirgan")

    try:
        user = json.loads(pairs.get("user", "{}"))
    except json.JSONDecodeError as e:
        raise AuthError("user buzilgan") from e
    if not isinstance(user, dict) or "id" not in user:
        raise AuthError("user yo'q")
    return user


def sign_init_data(fields: dict, bot_token: str) -> str:
    """Testlar uchun: Telegram kabi imzolangan initData yasaydi."""
    from urllib.parse import urlencode

    dcs = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    h = hmac.new(secret, dcs.encode(), hashlib.sha256).hexdigest()
    return urlencode({**fields, "hash": h})
