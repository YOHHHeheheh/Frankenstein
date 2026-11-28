"""FastAPI server for The Frankenstein Ledger (Person 2: Backend & Caching)."""

from __future__ import annotations

import sys
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from cache import MediaCache
from config import Settings, get_settings
from hashing import (
    compute_sha256,
    find_closest_phash,
    fingerprint_bytes,
    phash_similarity_percent,
)
from integrations import IntegrationGateway
from schemas import HealthResponse, RegisterResponse, VerifyResponse

# ── Demo seed: pre-register example certificates so verify works out of the box ──
_EXAMPLES_DIR = BACKEND_DIR.parent / "public" / "examples"


def _seed_example_certificates(
    cache: MediaCache, gateway: IntegrationGateway, settings: Settings
) -> None:
    """Pre-register the authentic certificate so the demo showcase works immediately."""
    seed_file = _EXAMPLES_DIR / "certificate_authentic.png"
    if not seed_file.is_file():
        return

    file_bytes = seed_file.read_bytes()
    sha256 = compute_sha256(file_bytes)

    # Skip if already cached
    if cache.get_by_sha256(sha256) is not None:
        return

    fp = fingerprint_bytes(
        file_bytes, "certificate_authentic.png", "image/png", settings.phash_hash_size
    )
    ai_result = gateway.run_ai_check(
        file_bytes, "certificate_authentic.png", "image/png", fp.sha256, fp.phash
    )
    chain_result = gateway.register_on_chain(
        fp.sha256, fp.phash, "Stanford Registrar (Demo Seed)"
    )

    record = {
        "sha256": fp.sha256,
        "phash": fp.phash,
        "issuer_name": "Stanford Registrar (Demo Seed)",
        "media_kind": fp.media_kind,
        "filename": "certificate_authentic.png",
        "content_type": "image/png",
        "size_bytes": fp.size_bytes,
        "width": fp.width,
        "height": fp.height,
        "ai_check": ai_result,
        "blockchain": chain_result,
        "registered_at": datetime.now(timezone.utc).isoformat(),
    }
    cache.upsert_record(record)


def _build_cache_skip_ai(cached_ai: dict[str, Any] | None) -> dict[str, Any]:
    """Return AI summary for cache hits while recording that AI execution was skipped."""
    result = dict(cached_ai) if isinstance(cached_ai, dict) else {}
    result["skipped_via_cache"] = True
    result["cache_reason"] = "sha256_hit"
    return result


async def _read_upload_in_ram(file: UploadFile, settings: Settings) -> bytes:
    """Read multipart/form-data upload strictly into RAM and enforce size bounds."""
    data = await file.read()
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds MAX_UPLOAD_MB limit ({settings.max_upload_mb} MB).",
        )
    return data


def _merge_phash_candidates(
    mongo_candidates: list[dict[str, Any]],
    chain_records: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Combine MongoDB and on-chain pHash records, deduplicated by sha256."""
    by_sha: dict[str, dict[str, Any]] = {}
    for rec in mongo_candidates:
        sha = rec.get("sha256")
        ph = rec.get("phash")
        if sha and ph:
            by_sha[sha] = rec

    for rec in chain_records:
        if not rec.get("exists"):
            continue
        sha = rec.get("sha256Hash")
        ph = rec.get("phash")
        if not sha or not ph or sha in by_sha:
            continue
        by_sha[sha] = {
            "sha256": sha,
            "phash": ph,
            "issuer_name": rec.get("issuerName"),
            "blockchain": {
                "exists": True,
                "issuerName": rec.get("issuerName"),
                "registeredBy": rec.get("registeredBy"),
                "timestamp": rec.get("timestamp"),
                "mode": "live",
            },
        }
    return list(by_sha.values())


def create_app(
    settings: Settings | None = None,
    cache: MediaCache | None = None,
    gateway: IntegrationGateway | None = None,
) -> FastAPI:
    """Application factory supporting live dependencies and clean test injection."""
    cfg = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        active_cache = cache or MediaCache(
            mongo_uri=cfg.mongo_uri,
            db_name=cfg.mongo_db_name,
            collection_name=cfg.mongo_collection_name,
        )
        active_gateway = gateway or IntegrationGateway(
            enable_fallback=cfg.enable_integration_fallback
        )

        try:
            await run_in_threadpool(active_cache.ensure_indexes)
        except Exception:
            # Allow app boot and let /health report degraded MongoDB status.
            pass

        app.state.settings = cfg
        app.state.cache = active_cache
        app.state.gateway = active_gateway

        # Seed example certificates for demo (skip when test dependencies are injected)
        if cache is None and gateway is None:
            try:
                await run_in_threadpool(
                    _seed_example_certificates, active_cache, active_gateway, cfg
                )
            except Exception:
                pass  # Non-critical; demo seeding failure should not block startup

        yield

        if cache is None:
            active_cache.close()

    app = FastAPI(
        title="The Frankenstein Ledger API",
        description=(
            "Provenance & Deepfake Registry backend: in-RAM SHA-256 & pHash "
            "fingerprinting, MongoDB sha256 cache, Polygon Amoy blockchain bridge, "
            "and local AI verification."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.cors_origins) or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_no_cache_for_html(request: Request, call_next):
        response = await call_next(request)
        if request.url.path in ("/", "/index.html"):
            response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
        return response

    @app.get("/health", response_model=HealthResponse, tags=["System"])
    async def health(request: Request) -> HealthResponse:
        active_cache: MediaCache = request.app.state.cache
        active_gateway: IntegrationGateway = request.app.state.gateway

        mongo_ok = await run_in_threadpool(active_cache.ping)
        index_ok = (
            await run_in_threadpool(active_cache.has_sha256_index)
            if mongo_ok
            else False
        )
        cached_count = (
            await run_in_threadpool(active_cache.count) if mongo_ok else None
        )
        integration_info = await run_in_threadpool(active_gateway.status)

        return HealthResponse(
            status="ok" if (mongo_ok and index_ok) else "degraded",
            mongodb_connected=mongo_ok,
            sha256_index_ready=index_ok,
            cached_records=cached_count,
            integrations=integration_info,
        )

    @app.post("/register", response_model=RegisterResponse, tags=["Registry"])
    async def register_media(
        request: Request,
        file: UploadFile = File(...),
        issuer_name: str = Form(default=cfg.default_issuer_name),
    ) -> RegisterResponse:
        started = time.perf_counter()
        active_settings: Settings = request.app.state.settings
        active_cache: MediaCache = request.app.state.cache
        active_gateway: IntegrationGateway = request.app.state.gateway

        file_bytes = await _read_upload_in_ram(file, active_settings)
        sha256 = compute_sha256(file_bytes)

        # ── 1. Fast MongoDB sha256 cache hit (<100ms, skips AI & chain tx) ──
        cached = await run_in_threadpool(active_cache.get_by_sha256, sha256)
        if cached is not None:
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return RegisterResponse(
                status="ALREADY_REGISTERED",
                cache_hit=True,
                sha256=cached["sha256"],
                phash=cached.get("phash"),
                issuer_name=cached.get("issuer_name") or issuer_name,
                media_kind=cached.get("media_kind", "binary"),
                filename=file.filename or cached.get("filename"),
                content_type=file.content_type or cached.get("content_type"),
                size_bytes=len(file_bytes),
                width=cached.get("width"),
                height=cached.get("height"),
                processing_time_ms=elapsed_ms,
                ai_check=_build_cache_skip_ai(cached.get("ai_check")),
                blockchain=cached.get("blockchain", {}),
                message="Exact SHA-256 found in MongoDB cache; skipped AI & on-chain tx.",
            )
        # ── 2. Compute full in-RAM fingerprint (SHA-256 + pHash) ───────────
        fp = await run_in_threadpool(
            fingerprint_bytes,
            file_bytes,
            file.filename,
            file.content_type,
            active_settings.phash_hash_size,
        )

        # ── 3. Run Person 3 local AI check in RAM ──────────────────────────
        ai_result = await run_in_threadpool(
            active_gateway.run_ai_check,
            file_bytes,
            file.filename,
            file.content_type,
            fp.sha256,
            fp.phash,
        )

        # ── 4. Register on Polygon Amoy via Person 1 blockchain.py ─────────
        chain_result = await run_in_threadpool(
            active_gateway.register_on_chain,
            fp.sha256,
            fp.phash,
            issuer_name,
        )

        chain_status = chain_result.get("status")
        if chain_status in {"ERROR", "REVERTED"}:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail={
                    "error": "Blockchain registration failed.",
                    "sha256": fp.sha256,
                    "blockchain": chain_result,
                },
            )

        if chain_status == "ALREADY_REGISTERED":
            existing = chain_result.get("existing_record") or {}
            resolved_issuer = existing.get("issuerName") or issuer_name
            resolved_phash = fp.phash or (existing.get("phash") or None)
            record = {
                "sha256": fp.sha256,
                "phash": resolved_phash,
                "issuer_name": resolved_issuer,
                "media_kind": fp.media_kind,
                "filename": file.filename,
                "content_type": file.content_type,
                "size_bytes": fp.size_bytes,
                "width": fp.width,
                "height": fp.height,
                "ai_check": ai_result,
                "blockchain": chain_result,
                "registered_at": datetime.now(timezone.utc).isoformat(),
            }
            await run_in_threadpool(active_cache.upsert_record, record)
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return RegisterResponse(
                status="ALREADY_REGISTERED",
                cache_hit=False,
                sha256=fp.sha256,
                phash=resolved_phash,
                issuer_name=resolved_issuer,
                media_kind=fp.media_kind,
                filename=file.filename,
                content_type=file.content_type,
                size_bytes=fp.size_bytes,
                width=fp.width,
                height=fp.height,
                processing_time_ms=elapsed_ms,
                ai_check=ai_result,
                blockchain=chain_result,
                message="Hash already exists on-chain; synced to MongoDB cache.",
            )

        # ── 5. Persist new registration in MongoDB cache ───────────────────
        record = {
            "sha256": fp.sha256,
            "phash": fp.phash,
            "issuer_name": issuer_name,
            "media_kind": fp.media_kind,
            "filename": file.filename,
            "content_type": file.content_type,
            "size_bytes": fp.size_bytes,
            "width": fp.width,
            "height": fp.height,
            "ai_check": ai_result,
            "blockchain": chain_result,
            "registered_at": datetime.now(timezone.utc).isoformat(),
        }
        await run_in_threadpool(active_cache.upsert_record, record)

        elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
        return RegisterResponse(
            status="REGISTERED",
            cache_hit=False,
            sha256=fp.sha256,
            phash=fp.phash,
            issuer_name=issuer_name,
            media_kind=fp.media_kind,
            filename=file.filename,
            content_type=file.content_type,
            size_bytes=fp.size_bytes,
            width=fp.width,
            height=fp.height,
            processing_time_ms=elapsed_ms,
            ai_check=ai_result,
            blockchain=chain_result,
            message="Media fingerprinted, checked, registered on-chain, and cached.",
        )

    @app.post("/verify", response_model=VerifyResponse, tags=["Registry"])
    async def verify_media(
        request: Request,
        file: UploadFile = File(...),
    ) -> VerifyResponse:
        started = time.perf_counter()
        active_settings: Settings = request.app.state.settings
        active_cache: MediaCache = request.app.state.cache
        active_gateway: IntegrationGateway = request.app.state.gateway

        file_bytes = await _read_upload_in_ram(file, active_settings)
        sha256 = compute_sha256(file_bytes)

        # ── 1. Fast MongoDB sha256 cache lookup (<100ms, skips AI) ─────────
        cached = await run_in_threadpool(active_cache.get_by_sha256, sha256)
        if cached is not None:
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return VerifyResponse(
                status="EXACT_MATCH",
                cache_hit=True,
                sha256=sha256,
                phash=cached.get("phash"),
                media_kind=cached.get("media_kind", "binary"),
                filename=file.filename,
                content_type=file.content_type,
                size_bytes=len(file_bytes),
                matched_sha256=cached["sha256"],
                matched_phash=cached.get("phash"),
                matched_issuer=cached.get("issuer_name"),
                hamming_distance=0,
                similarity_percent=100.0,
                processing_time_ms=elapsed_ms,
                ai_check=_build_cache_skip_ai(cached.get("ai_check")),
                blockchain=cached.get("blockchain", {}),
                message="Exact SHA-256 match served from MongoDB cache (AI skipped).",
            )
        async def save_verdict(response: VerifyResponse) -> VerifyResponse:
            """Save a verification verdict with TTL expiration."""
            await run_in_threadpool(
                active_cache.set_verification_result,
                sha256,
                response.model_dump(),
                active_settings.cache_ttl_seconds,
            )
            return response

        # ── 2.A Temporary verification cache lookup ─────────────────────────

        cached_verdict = await run_in_threadpool(
            active_cache.get_verification_result,
            sha256,
        )

        if cached_verdict is not None:
            elapsed_ms = round(
                (time.perf_counter() - started) * 1000.0,
                2,
            )

            verdict = dict(cached_verdict["verdict"])

            # Update fields that belong to the current upload.
            verdict.update(
                {
                    "filename": file.filename,
                    "content_type": file.content_type,
                    "size_bytes": len(file_bytes),
                    "processing_time_ms": elapsed_ms,
                    "cache_hit": True,
                }
            )

            return VerifyResponse(**verdict)

        # ── 2.B Compute full in-RAM fingerprint (SHA-256 + pHash) ───────────
        fp = await run_in_threadpool(
            fingerprint_bytes,
            file_bytes,
            file.filename,
            file.content_type,
            active_settings.phash_hash_size,
        )

        # ── 3. Check on-chain exact SHA-256 via Person 1 blockchain.py ─────
        chain_verify = await run_in_threadpool(active_gateway.verify_on_chain, sha256)
        if chain_verify.get("exists"):
            resolved_phash = fp.phash or (chain_verify.get("phash") or None)
            issuer = chain_verify.get("issuerName") or None
            backfill_record = {
                "sha256": sha256,
                "phash": resolved_phash,
                "issuer_name": issuer,
                "media_kind": fp.media_kind,
                "filename": file.filename,
                "content_type": file.content_type,
                "size_bytes": fp.size_bytes,
                "width": fp.width,
                "height": fp.height,
                "ai_check": {"skipped_via_cache": False, "note": "backfilled_from_chain"},
                "blockchain": chain_verify,
                "registered_at": datetime.now(timezone.utc).isoformat(),
            }
            await run_in_threadpool(active_cache.upsert_record, backfill_record)
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return VerifyResponse(
                status="EXACT_MATCH",
                cache_hit=False,
                sha256=sha256,
                phash=resolved_phash,
                media_kind=fp.media_kind,
                filename=file.filename,
                content_type=file.content_type,
                size_bytes=fp.size_bytes,
                matched_sha256=sha256,
                matched_phash=resolved_phash,
                matched_issuer=issuer,
                hamming_distance=0,
                similarity_percent=100.0,
                processing_time_ms=elapsed_ms,
                ai_check={"skipped_via_cache": False, "note": "verified_on_chain_exact_match"},
                blockchain=chain_verify,
                message="Exact SHA-256 verified on Polygon Amoy ledger and cached.",
            )

        # ── 4. pHash Hamming distance check for possible visual matches ───
        if fp.phash is not None:
            mongo_candidates = await run_in_threadpool(active_cache.get_phash_candidates)
            matched, distance = find_closest_phash(
                fp.phash,
                mongo_candidates,
                active_settings.phash_hamming_threshold,
            )

            if matched is None:
                chain_records = await run_in_threadpool(
                    active_gateway.get_all_chain_records
                )
                merged_candidates = _merge_phash_candidates(
                    mongo_candidates, chain_records
                )
                matched, distance = find_closest_phash(
                    fp.phash,
                    merged_candidates,
                    active_settings.phash_hamming_threshold,
                )

            if matched is not None and distance is not None:
                ai_result = await run_in_threadpool(
                    active_gateway.run_ai_check,
                    file_bytes,
                    file.filename,
                    file.content_type,
                    fp.sha256,
                    fp.phash,
                )
                sim_pct = phash_similarity_percent(
                    distance, active_settings.phash_hash_size
                )
                elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                # AI observations are supplementary; provenance status is
                # determined by SHA-256 identity or the pHash candidate only.
                response = VerifyResponse(
                    status="POSSIBLE_VISUAL_MATCH",
                    cache_hit=False,
                    sha256=fp.sha256,
                    phash=fp.phash,
                    media_kind=fp.media_kind,
                    filename=file.filename,
                    content_type=file.content_type,
                    size_bytes=fp.size_bytes,
                    matched_sha256=matched["sha256"],
                    matched_phash=matched.get("phash"),
                    matched_issuer=matched.get("issuer_name"),
                    hamming_distance=distance,
                    similarity_percent=sim_pct,
                    processing_time_ms=elapsed_ms,
                    ai_check=ai_result,
                    blockchain=matched.get("blockchain", {}),
                    message=(
                        f"A visually similar registered image was found at pHash Hamming "
                        f"distance {distance}. This indicates visual similarity only; "
                        "derivation or manipulation has not been established."
                    ),
                )

                return await save_verdict(response)

            
        # ── 5. Unregistered asset: run local AI inspection for cues ────────
        ai_result = await run_in_threadpool(
            active_gateway.run_ai_check,
            file_bytes,
            file.filename,
            file.content_type,
            fp.sha256,
            fp.phash,
        )
        elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
        response = VerifyResponse(
            status="UNREGISTERED",
            cache_hit=False,
            sha256=fp.sha256,
            phash=fp.phash,
            media_kind=fp.media_kind,
            filename=file.filename,
            content_type=file.content_type,
            size_bytes=fp.size_bytes,
            matched_sha256=None,
            matched_phash=None,
            matched_issuer=None,
            hamming_distance=None,
            similarity_percent=None,
            processing_time_ms=elapsed_ms,
            ai_check=ai_result,
            blockchain=chain_verify,
            message="No matching SHA-256 or pHash found in cache or on-chain ledger.",
        )
        return await save_verdict(response)

    dist_dir = BACKEND_DIR.parent / "dist"
    if dist_dir.is_dir():
        app.mount("/", StaticFiles(directory=str(dist_dir), html=True), name="frontend")

    return app


app = create_app()
