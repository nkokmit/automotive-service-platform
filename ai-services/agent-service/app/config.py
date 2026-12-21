"""Application configuration using pydantic-settings with SecretStr and fail-fast validation."""
from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic import Field, HttpUrl, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_agent_dir = Path(__file__).resolve().parent.parent
_root_dir = _agent_dir.parent.parent
_env_files = [
    str(_agent_dir / ".env"),
    str(_root_dir / ".env"),
    ".env",
]


class Settings(BaseSettings):
    """Strongly typed application settings loaded from .env with fail-fast validation."""

    model_config = SettingsConfigDict(
        env_file=_env_files,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # ── LLM Configuration (SecretStr hides keys from logs & repr) ──────────────
    gemini_api_key: Optional[SecretStr] = Field(
        default=None,
        description="Google Gemini API key for the ReAct Agent",
    )
    gemini_model: str = Field(
        default="gemini-3.1-flash-lite-preview",
        description="Default Gemini model name (Flash Lite pool: 500 RPD / 15 RPM)",
    )
    openai_api_key: Optional[SecretStr] = Field(
        default=None,
        description="OpenAI API key (optional fallback)",
    )
    openai_model: str = Field(
        default="gpt-4o-mini",
        description="OpenAI model name",
    )

    # ── Qdrant Vector Database ────────────────────────────────────────────────
    qdrant_url: str = Field(
        default="http://localhost:6333",
        description="Qdrant service URL",
    )
    qdrant_api_key: Optional[SecretStr] = Field(
        default=None,
        description="Qdrant API key if authentication is enabled",
    )
    qdrant_news_collection: str = Field(
        default="car_news",
        description="Qdrant collection name for automotive news & tips",
    )
    qdrant_dense_model: str = Field(
        default="sentence-transformers/all-MiniLM-L6-v2",
        description="Dense embedding model name",
    )
    auto_seed_on_startup: bool = Field(
        default=True,
        description="Automatically seed Qdrant (car_news) and MySQL (used_cars) on service startup if empty",
    )

    # ── Relational Database (MySQL Primary) ───────────────────────────────────
    mysql_dsn: str = Field(
        default="mysql+aiomysql://app:apppassword123@localhost:3306/customer_vehicle_service?charset=utf8mb4",
        description="Async MySQL connection DSN (primary database)",
    )
    database_url: Optional[str] = Field(
        default=None,
        description="Optional unified database connection DSN override",
    )
    postgres_dsn: Optional[str] = Field(
        default=None,
        description="Legacy database DSN (automatically migrated to MySQL if still set to default Postgres)",
    )

    # ── Microservice Endpoints (Validated URLs) ───────────────────────────────
    api_gateway_url: str = Field(
        default="http://localhost:8000",
        description="Spring Cloud API Gateway base URL",
    )
    garage_service_url: str = Field(
        default="http://localhost:8000",
        description="Legacy alias for API Gateway / booking service URL",
    )
    damage_service_url: str = Field(
        default="http://localhost:8001",
        description="YOLOv8 damage detection service URL",
    )
    schedule_zone_id: str = Field(
        default="Asia/Ho_Chi_Minh",
        description="IANA timezone used to format and parse booking time slots",
    )

    @property
    def effective_gateway_url(self) -> str:
        """Return the active API Gateway base URL."""
        for candidate in (self.api_gateway_url, self.garage_service_url):
            if candidate and candidate.strip():
                return candidate.strip().rstrip("/")
        return "http://localhost:8000"

    # ── Security / JWT Verification (Shared with API Gateway & user-service) ──
    jwt_secret: Optional[SecretStr] = Field(
        default=None,
        description="Base64-encoded HS256 JWT secret (>= 32 decoded bytes) for verifying Admin tokens",
    )

    # ── Server Runtime ────────────────────────────────────────────────────────
    host: str = Field(default="0.0.0.0", description="Server host bind IP")
    port: int = Field(default=8002, ge=1, le=65535, description="Server port")
    debug: bool = Field(default=False, description="Debug mode flag")

    @property
    def effective_database_url(self) -> str:
        """Return the active async SQLAlchemy URL (preferring MySQL over legacy Postgres placeholders)."""
        for candidate in (self.database_url, self.mysql_dsn, self.postgres_dsn):
            if candidate and candidate.strip():
                val = candidate.strip()
                # If a legacy default postgres URL was left over in an old .env, use mysql_dsn instead
                if val.startswith("postgresql") and "postgres:postgres@" in val:
                    continue
                if val.startswith("mysql://"):
                    val = "mysql+aiomysql://" + val[len("mysql://"):]
                return val
        return "mysql+aiomysql://app:apppassword123@localhost:3306/customer_vehicle_service?charset=utf8mb4"

    # ── Fail-Fast Validators ──────────────────────────────────────────────────
    @field_validator("qdrant_url", "api_gateway_url", "garage_service_url", "damage_service_url")
    @classmethod
    def validate_service_urls(cls, v: str) -> str:
        """Fail-fast: Kiểm tra định dạng HTTP/HTTPS URL ngay khi ứng dụng khởi động."""
        if not v or not v.strip():
            raise ValueError("URL endpoint không được để trống.")
        HttpUrl(v.strip())
        return v.strip().rstrip("/")

    @model_validator(mode="after")
    def validate_llm_api_keys(self) -> "Settings":
        """Fail-fast: Đảm bảo ít nhất một API Key của LLM đã được cung cấp trong file .env."""
        gemini_val = (
            self.gemini_api_key.get_secret_value().strip()
            if self.gemini_api_key
            else ""
        )
        openai_val = (
            self.openai_api_key.get_secret_value().strip()
            if self.openai_api_key
            else ""
        )
        if not gemini_val and not openai_val:
            raise ValueError(
                "Yêu cầu cấu hình API Key: Bạn cần cung cấp ít nhất GEMINI_API_KEY hoặc "
                "OPENAI_API_KEY trong file .env để ReAct Agent có thể hoạt động!"
            )
        return self


@lru_cache
def get_settings() -> Settings:
    """Singleton getter for application settings."""
    return Settings()
