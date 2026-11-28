"""Integration bridge merging Person 1's blockchain.py and Person 3's ai_check.py."""

from __future__ import annotations

import importlib
import inspect
import sys
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Load backend/.env before importing Person 1's blockchain.py,
# which reads RPC_URL, CONTRACT_ADDRESS, and PRIVATE_KEY at import time.
load_dotenv(dotenv_path=BACKEND_DIR / ".env")


class IntegrationGateway:
    """Adapter over Person 1 (blockchain.py) and Person 3 (ai_check.py)."""

    def __init__(
        self,
        enable_fallback: bool = True,
        blockchain_module: Any | None = None,
        ai_module: Any | None = None,
    ) -> None:
        self.enable_fallback = enable_fallback
        self._blockchain_error: str | None = None
        self._ai_error: str | None = None

        self._blockchain = (
            blockchain_module
            if blockchain_module is not None
            else self._load_module("blockchain")
        )
        self._ai = (
            ai_module if ai_module is not None else self._load_module("ai_check")
        )

    def _load_module(self, module_name: str) -> Any | None:
        try:
            return importlib.import_module(module_name)
        except Exception as exc:
            if module_name == "blockchain":
                self._blockchain_error = str(exc)
            else:
                self._ai_error = str(exc)
            return None

    @property
    def blockchain_loaded(self) -> bool:
        return self._blockchain is not None

    @property
    def ai_loaded(self) -> bool:
        return self._ai is not None

    def status(self) -> dict[str, Any]:
        """Return integration status for /health diagnostics."""
        chain_health: dict[str, Any]
        if self._blockchain is not None and hasattr(self._blockchain, "health_check"):
            try:
                chain_health = dict(self._blockchain.health_check())
                chain_health["mode"] = "live"
            except Exception as exc:
                chain_health = {
                    "mode": "live",
                    "connected": False,
                    "error": str(exc),
                }
        else:
            chain_health = {
                "mode": "fallback_stub" if self.enable_fallback else "unavailable",
                "connected": False,
                "error": self._blockchain_error or "blockchain.py not loaded",
            }

        return {
            "blockchain": chain_health,
            "ai_check": {
                "loaded": self.ai_loaded,
                "mode": "live"
                if self.ai_loaded
                else ("fallback_stub" if self.enable_fallback else "unavailable"),
                "error": self._ai_error,
            },
        }

    @staticmethod
    def _ai_unavailable_result(
        reason: str,
        flag: str = "ai_analysis_unavailable",
    ) -> dict[str, Any]:
        """Return a UI-safe result without exposing an internal exception."""
        message = "Local AI analysis is unavailable; rely on cryptographic ledger verification."
        return {
            "mode": "fallback_stub",
            "skipped_via_cache": False,
            "status": "unavailable",
            "verdict": "UNAVAILABLE",
            "tamper_detected": False,
            "tamper_score": None,
            "risk_score": None,
            "assessment": "inconclusive",
            "findings": [{
                "type": "unavailable_analysis",
                "source": "IntegrationGateway",
                "message": message,
            }],
            "analysis": {"status": "unavailable", "reason": reason},
            "ocr_text": "",
            "metadata": {},
            "flags": [flag],
            "message": message,
        }

    # ── Person 1: blockchain.py ──────────────────────────────────────
    def register_on_chain(
        self,
        sha256_hash: str,
        phash: str | None,
        issuer_name: str,
    ) -> dict[str, Any]:
        """Call Person 1's blockchain.register_hash(sha256_hash, phash, issuer_name)."""
        if self._blockchain is None:
            if not self.enable_fallback:
                raise RuntimeError(
                    f"blockchain.py unavailable: {self._blockchain_error}"
                )
            return {
                "mode": "fallback_stub",
                "status": "SUCCESS",
                "tx_hash": f"0xstub_{sha256_hash[:58]}",
                "block": 0,
                "gas_used": 0,
                "polygonscan": None,
                "message": "blockchain.py unavailable; returned fallback stub receipt.",
            }

        result = dict(
            self._blockchain.register_hash(
                sha256_hash,
                phash or "",
                issuer_name,
            )
        )
        result.setdefault("mode", "live")
        return result

    def verify_on_chain(self, sha256_hash: str) -> dict[str, Any]:
        """Call Person 1's blockchain.verify_hash(sha256_hash)."""
        if self._blockchain is None:
            if not self.enable_fallback:
                raise RuntimeError(
                    f"blockchain.py unavailable: {self._blockchain_error}"
                )
            return {
                "mode": "fallback_stub",
                "exists": False,
                "phash": "",
                "issuerName": "",
                "registeredBy": "",
                "timestamp": 0,
            }

        result = dict(self._blockchain.verify_hash(sha256_hash))
        result.setdefault("mode", "live")
        return result

    def get_all_chain_records(self) -> list[dict[str, Any]]:
        """Call Person 1's blockchain.get_all_registered_records() for pHash fallback."""
        if self._blockchain is None or not hasattr(
            self._blockchain, "get_all_registered_records"
        ):
            return []
        try:
            records = self._blockchain.get_all_registered_records()
            return list(records) if isinstance(records, list) else []
        except Exception:
            return []

    # ── Person 3: ai_check.py ────────────────────────────────────────
    def run_ai_check(
        self,
        file_bytes: bytes,
        filename: str | None = None,
        content_type: str | None = None,
        sha256_hash: str | None = None,
        phash: str | None = None,
    ) -> dict[str, Any]:
        """Call Person 3's ai_check.py in RAM using flexible entrypoint discovery."""
        if self._ai is None:
            if not self.enable_fallback:
                raise RuntimeError(f"ai_check.py unavailable: {self._ai_error}")
            return self._ai_unavailable_result(
                "Person 3's AI module could not be loaded.",
                "ai_check_module_not_installed",
            )

        fn = None
        for candidate_name in (
            "analyze_file",
            "analyze_media",
            "check_media",
            "run_ai_check",
            "verify_media",
            "inspect_media",
            "analyze",
        ):
            candidate = getattr(self._ai, candidate_name, None)
            if callable(candidate):
                fn = candidate
                break

        if fn is None:
            raise RuntimeError(
                "ai_check.py does not expose a supported entrypoint "
                "(expected analyze_file, analyze_media, check_media, run_ai_check, "
                "verify_media, inspect_media, or analyze)."
            )

        available_kwargs = {
            "file_bytes": file_bytes,
            "data": file_bytes,
            "raw_bytes": file_bytes,
            "image_bytes": file_bytes,
            "filename": filename,
            "content_type": content_type,
            "sha256": sha256_hash,
            "sha256_hash": sha256_hash,
            "phash": phash,
        }

        try:
            sig = inspect.signature(fn)
            params = sig.parameters
            if any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values()):
                raw_output = fn(
                    file_bytes=file_bytes,
                    filename=filename,
                    content_type=content_type,
                    sha256=sha256_hash,
                    phash=phash,
                )
            else:
                kwargs = {
                    name: available_kwargs[name]
                    for name in params
                    if name in available_kwargs
                }
                if kwargs:
                    raw_output = fn(**kwargs)
                else:
                    raw_output = fn(file_bytes)

            if isinstance(raw_output, dict):
                normalized = dict(raw_output)
            else:
                normalized = {"result": raw_output}

            normalized.setdefault("mode", "live")
            normalized.setdefault("skipped_via_cache", False)
            return normalized
        except Exception:
            return self._ai_unavailable_result(
                "The local AI analysis failed unexpectedly."
            )
