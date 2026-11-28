"""Pydantic response schemas for The Frankenstein Ledger API."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class RegisterResponse(BaseModel):
    status: Literal["REGISTERED", "ALREADY_REGISTERED"]
    cache_hit: bool
    sha256: str
    phash: str | None = None
    issuer_name: str
    media_kind: str
    filename: str | None = None
    content_type: str | None = None
    size_bytes: int
    width: int | None = None
    height: int | None = None
    processing_time_ms: float
    ai_check: dict[str, Any] = Field(default_factory=dict)
    blockchain: dict[str, Any] = Field(default_factory=dict)
    message: str


class VerifyResponse(BaseModel):
    status: Literal["EXACT_MATCH", "POSSIBLE_VISUAL_MATCH", "UNREGISTERED"]
    cache_hit: bool
    sha256: str
    phash: str | None = None
    media_kind: str
    filename: str | None = None
    content_type: str | None = None
    size_bytes: int
    matched_sha256: str | None = None
    matched_phash: str | None = None
    matched_issuer: str | None = None
    hamming_distance: int | None = None
    similarity_percent: float | None = None
    processing_time_ms: float
    ai_check: dict[str, Any] | None = None
    blockchain: dict[str, Any] = Field(default_factory=dict)
    message: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    mongodb_connected: bool
    sha256_index_ready: bool
    cached_records: int | None = None
    integrations: dict[str, Any] = Field(default_factory=dict)
