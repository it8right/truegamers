from __future__ import annotations

from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    bot_token: str = ""
    bot_username: str = "TrueGamersBot"
    channel_id: str = ""
    admin_ids: str = ""
    webapp_url: str = "http://localhost:5173/"
    miniapp_short_name: str = "app"

    database_url: str = "postgresql+asyncpg://truegamers:truegamers@localhost:5432/truegamers"
    redis_url: str = "redis://localhost:6379/0"

    device_ip_window_hours: int = 24
    club_wifi_ip_whitelist: str = ""
    min_tg_id: int | None = None
    strict_account_checks: bool = False

    api_host: str = "0.0.0.0"
    api_port: int = 8080
    cors_origins: str = "*"

    promo_description: str = (
        "Бонусные баллы на игровой сеанс — начислит администратор в LANGAME на стойке"
    )
    default_promo_limit: int = 50
    default_reward_points: int = 300

    @field_validator("min_tg_id", mode="before")
    @classmethod
    def _empty_min_tg_id(cls, value):
        if value is None or value == "":
            return None
        return value

    @property
    def admin_id_set(self) -> set[int]:
        return {
            int(x.strip())
            for x in self.admin_ids.split(",")
            if x.strip().isdigit()
        }

    @property
    def wifi_whitelist(self) -> set[str]:
        return {x.strip() for x in self.club_wifi_ip_whitelist.split(",") if x.strip()}

    @property
    def cors_origin_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [x.strip() for x in self.cors_origins.split(",") if x.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
