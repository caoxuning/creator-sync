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
    security_log_retention_days: int = Field(default=90, ge=1, le=3650)
    # Local Q3 embedding service. Empty means explicit lexical degradation;
    # non-empty values are restricted to loopback by validator below.
    evidence_embedding_url: str = ""
    evidence_embedding_fingerprint: str = "368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5"
    evidence_hybrid_lexical_weight: float = Field(default=0.5, ge=0, le=1)
    evidence_hybrid_vector_weight: float = Field(default=0.5, ge=0, le=1)
    evidence_vector_min_similarity: float = Field(default=0.25, ge=-1, le=1)
    evidence_near_duplicate_similarity: float = Field(default=0.97, ge=-1, le=1)
    evidence_query_timeout_seconds: float = Field(default=5, gt=0, le=600)
    evidence_index_timeout_seconds: float = Field(default=120, gt=0, le=3600)
    # Local Q5 generation service. Empty means generation is explicitly disabled;
    # non-empty values are restricted to loopback by validator below.
    page_generation_url: str = ""
    page_generation_fingerprint: str = "dd924a11b4c220f385b51ffa522daea7c9f3d850e31b162bb5661df483c6d3ee"
    page_generation_timeout_seconds: float = Field(default=45, gt=0, le=180)
    page_generation_task_limit: int = Field(default=20, ge=1, le=200)
    page_generation_max_new_tokens: int = Field(default=512, ge=1, le=1024)
    page_generation_evidence_mode: Literal["hybrid", "lexical_baseline"] = "hybrid"
    page_generation_evidence_limit: int = Field(default=8, ge=1, le=30)
    page_generation_evidence_token_budget: int = Field(default=8000, ge=500, le=100000)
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

    @field_validator("evidence_embedding_url")
    @classmethod
    def loopback_embedding_service(cls, value: str) -> str:
        from urllib.parse import urlsplit
        value = value.strip()
        if not value:
            return ""
        try:
            parts = urlsplit(value)
            if (parts.scheme not in {"http", "https"} or parts.hostname not in {"127.0.0.1", "localhost", "::1"}
                    or parts.port is None or parts.port == 0 or parts.username or parts.password
                    or parts.path not in {"", "/"} or parts.query or parts.fragment
                    or any(c.isspace() for c in value)):
                raise ValueError
        except ValueError:
            raise ValueError("EVIDENCE_EMBEDDING_URL must be an exact loopback service URL") from None
        return parts.geturl().rstrip("/")

    @field_validator("evidence_embedding_fingerprint")
    @classmethod
    def embedding_fingerprint(cls, value: str) -> str:
        import re
        if not re.fullmatch(r"[0-9a-f]{64}", value):
            raise ValueError("EVIDENCE_EMBEDDING_FINGERPRINT must be a 64-character lowercase sha256")
        return value

    @field_validator("page_generation_url")
    @classmethod
    def loopback_generation_service(cls, value: str) -> str:
        from urllib.parse import urlsplit
        value = value.strip()
        if not value:
            return ""
        try:
            parts = urlsplit(value)
            if (parts.scheme not in {"http", "https"} or parts.hostname not in {"127.0.0.1", "localhost", "::1"}
                    or parts.port is None or parts.port == 0 or parts.username or parts.password
                    or parts.path not in {"", "/"} or parts.query or parts.fragment
                    or any(c.isspace() for c in value)):
                raise ValueError
        except ValueError:
            raise ValueError("PAGE_GENERATION_URL must be an exact loopback service URL") from None
        return parts.geturl().rstrip("/")

    @field_validator("page_generation_fingerprint")
    @classmethod
    def generation_fingerprint(cls, value: str) -> str:
        import re
        if not re.fullmatch(r"[0-9a-f]{64}", value):
            raise ValueError("PAGE_GENERATION_FINGERPRINT must be a 64-character lowercase sha256")
        return value

    @model_validator(mode="after")
    def evidence_weights_and_thresholds(self):
        if self.evidence_hybrid_lexical_weight + self.evidence_hybrid_vector_weight <= 0:
            raise ValueError("At least one hybrid retrieval weight must be positive")
        if self.evidence_near_duplicate_similarity < self.evidence_vector_min_similarity:
            raise ValueError("Near-duplicate threshold must not be below the vector minimum similarity")
        return self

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
        if self.environment == "production" and not self.evidence_embedding_url:
            raise ValueError("Production requires a configured loopback evidence embedding service")
        if self.environment == "production" and self.worker_enabled and not urlsplit(self.redis_url).password:
            raise ValueError("Production worker requires a configured Redis password")
        return self
