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

    # ---- O'yin yaratish (UGC) va AI
    anthropic_key: str = os.getenv("ANTHROPIC_API_KEY", "").strip()
    model_sonnet: str = os.getenv("AI_MODEL_SONNET", "claude-sonnet-5-5")
    model_haiku: str = os.getenv("AI_MODEL_HAIKU", "claude-haiku-5-5")
    # Narxlar, $ / 1 million token (Anthropic narxi o'zgarsa — .env da yangila). Ehtiyot uchun yuqoriroq olingan.
    price_sonnet_in: float = float(os.getenv("AI_PRICE_SONNET_IN", "3"))
    price_sonnet_out: float = float(os.getenv("AI_PRICE_SONNET_OUT", "15"))
    price_haiku_in: float = float(os.getenv("AI_PRICE_HAIKU_IN", "1"))
    price_haiku_out: float = float(os.getenv("AI_PRICE_HAIKU_OUT", "5"))
    # Umumiy AI limiti, $: kunlik (kill-switch) va oylik
    ai_daily_limit: float = float(os.getenv("AI_DAILY_LIMIT", "1"))
    ai_monthly_limit: float = float(os.getenv("AI_MONTHLY_LIMIT", "5"))
    # Bir vaqtda nechta generatsiya (1 GB serverda 1)
    gen_workers: int = int(os.getenv("GEN_WORKERS", "1"))
    # Mukofotlar uchun oylik byudjet, $ (kreditlarning taxminiy AI tannarxi bo'yicha)
    reward_monthly_usd: float = float(os.getenv("REWARD_MONTHLY_USD", "30"))
    # Savol-takliflar uchun Telegram foydalanuvchi (bosh ekranda ko'rinadi)
    support_username: str = os.getenv("SUPPORT_USERNAME", "ai_loyihachi").lstrip("@")
    # Kunlik zaxira nusxa (DB) yuboriladigan yopiq kanal ID'si (-100...). Bo'sh — kuzatuv kanaliga yoki adminlarga
    backup_chat_id: str = os.getenv("BACKUP_CHAT_ID", "").strip()


config = Config()
