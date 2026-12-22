from functools import cached_property
from pathlib import Path
from typing import Literal

from pydantic import Field, PrivateAttr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore", hide_input_in_errors=True)
    database_url: str = Field(default="postgresql+psycopg://postgres@127.0.0.1:5432/brand_content", repr=False)
    app_origins: str = "http://127.0.0.1:3000"
    cookie_secure: bool = False
    environment: Literal["development", "test", "production"] = "development"
    worker_enabled: bool = False
    redis_url: str = Field(default="redis://127.0.0.1:6379/0", repr=False)
    cleanup_interval: int = Field(default=60, ge=1, le=3600)
    # Credential-endpoint throttling (per client IP, fixed window). Single-process
    # limiter; see app/services/rate_limit.py. Raise limits only for controlled
    # load tests, never to silence a real brute-force signal.
    auth_login_limit: int = Field(default=20, ge=1, le=1000)
    auth_register_limit: int = Field(default=30, ge=1, le=1000)
    auth_throttle_window: int = Field(default=60, ge=1, le=3600)
    catalog_storage_dir: Path = Field(default=Path(__file__).resolve().parents[1] / ".private" / "catalog-media", repr=False)
    _finance_storage_dir: Path = PrivateAttr()

    @model_validator(mode="wrap")
    @classmethod
    def preserve_finance_storage(cls, values, handler):
        if isinstance(values, cls):
            return handler(values)
        raw = values.get("catalog_storage_dir", cls.model_fields["catalog_storage_dir"].default)
        settings = handler(values)
        # Finance must inspect configured link nodes that catalog's resolve removes.
        settings._finance_storage_dir = Path(raw).expanduser().absolute()
        return settings

    @property
    def finance_storage_dir(self) -> Path:
        return self._finance_storage_dir

    @field_validator("redis_url")
    @classmethod
    def redis_broker(cls, value: str) -> str:
        from urllib.parse import urlsplit
        try:
            parts = urlsplit(value)
            if (parts.scheme not in {"redis", "rediss"} or not parts.hostname
                    or parts.path != "/0" or parts.query or parts.fragment
                    or "?" in value or "#" in value or any(c.isspace() for c in value)
                    or parts.port == 0):
                raise ValueError
        except ValueError:
            raise ValueError("REDIS_URL must be an exact redis/rediss broker URL on DB 0") from None
        return parts.geturl()

    @property
    def redis_result_url(self) -> str:
        from urllib.parse import urlsplit, urlunsplit
        parts = urlsplit(self.redis_url)
        # Broker is validated to exactly DB 0; results live on DB 1.
        return urlunsplit(parts._replace(path="/1"))

    @field_validator("catalog_storage_dir")
    @classmethod
    def private_storage(cls, value: Path) -> Path:
        path = value.expanduser().resolve()
        web = Path(__file__).resolve().parents[3] / "apps" / "web"
        if web == path or web in path.parents or "public" in {part.casefold() for part in path.parts}:
            raise ValueError("Catalog storage must be outside web and public directories")
        return path

    @field_validator("database_url")
    @classmethod
    def postgres_only(cls, value: str) -> str:
        try:
            url = make_url(value)
            if url.get_backend_name() != "postgresql":
                raise ValueError
            return url.set(drivername="postgresql+psycopg").render_as_string(hide_password=False)
        except Exception:
            raise ValueError("DATABASE_URL must be a PostgreSQL URL") from None

    @cached_property
    def origins(self) -> frozenset[str]:
        return frozenset(s.strip() for s in self.app_origins.split(",") if s.strip())

    @model_validator(mode="after")
    def safe_production(self):
        from urllib.parse import urlsplit
        if not self.origins:
            raise ValueError("APP_ORIGINS must not be empty")
        for origin in self.origins:
            parts = urlsplit(origin)
            if parts.scheme not in {"http", "https"} or not parts.netloc or parts.path or parts.query or parts.fragment or parts.username:
                raise ValueError("APP_ORIGINS must contain exact origins without paths")
        if self.environment == "production" and (not self.cookie_secure or any(not o.startswith("https://") for o in self.origins)):
            raise ValueError("Production requires secure cookies and HTTPS origins")
        if self.environment == "production" and self.worker_enabled and not urlsplit(self.redis_url).password:
            raise ValueError("Production worker requires a configured Redis password")
        return self
