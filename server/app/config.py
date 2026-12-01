import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _ids(raw: str) -> set[int]:
    return {int(x) for x in raw.replace(" ", "").split(",") if x.strip().lstrip("-").isdigit()}


@dataclass(frozen=True)
class Config:
    bot_token: str = os.getenv("BOT_TOKEN", "").strip()
    webapp_url: str = os.getenv("WEBAPP_URL", "").strip().rstrip("/")
    api_host: str = os.getenv("API_HOST", "127.0.0.1")
    api_port: int = int(os.getenv("API_PORT", "8090"))
    db_path: Path = BASE_DIR / os.getenv("DB_PATH", "data/gamehub.db")
    admin_ids: set[int] = field(default_factory=lambda: _ids(os.getenv("ADMIN_IDS", "")))
    allowed_origins: tuple[str, ...] = tuple(
        o.strip().rstrip("/") for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()
    )
    static_dir: str = os.getenv("STATIC_DIR", "").strip()
    dev_allow_no_auth: bool = os.getenv("DEV_ALLOW_NO_AUTH", "0") == "1"
    # initData qancha vaqt amal qiladi (soniya)
    init_data_ttl: int = 24 * 3600


config = Config()
