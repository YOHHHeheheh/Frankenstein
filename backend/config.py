"""Configuration settings for The Frankenstein Ledger backend."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

# Ensure backend/.env is loaded before importing blockchain.py,
# whose module-level initializer reads RPC_URL, CONTRACT_ADDRESS, PRIVATE_KEY.
BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(Path(__file__).resolve().parent/".env")


def _parse_bool(value: str | None, default: bool) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    """Runtime configuration loaded from environment variables."""

    mongo_uri: str = os.getenv("MONGO_URI", "mongodb://localhost:27017")
    mongo_db_name: str = os.getenv("MONGO_DB_NAME", "frankenstein_ledger")
    mongo_collection_name: str = os.getenv("MONGO_COLLECTION_NAME", "media_cache")

    phash_hash_size: int = int(os.getenv("PHASH_HASH_SIZE", "8"))
    phash_hamming_threshold: int = int(os.getenv("PHASH_HAMMING_THRESHOLD", "10"))

    default_issuer_name: str = os.getenv("DEFAULT_ISSUER_NAME", "FrankensteinUser")
    max_upload_mb: int = int(os.getenv("MAX_UPLOAD_MB", "50"))
    cache_ttl_seconds: int = int(os.getenv("CACHE_TTL_SECONDS", "3600"))
    cors_origins: tuple[str, ...] = tuple(
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "*").split(",")
        if origin.strip()
    )

    enable_integration_fallback: bool = _parse_bool(
        os.getenv("ENABLE_INTEGRATION_FALLBACK"), default=True
    )

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
