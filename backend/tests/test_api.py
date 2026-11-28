"""Integration and unit tests for Person 2 backend (FastAPI + hashing + MongoDB + Person 1/3 bridge)."""

from __future__ import annotations

import io
import sys
from pathlib import Path
from types import SimpleNamespace

import mongomock
import numpy as np
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from cache import MediaCache
from config import Settings
import integrations
from integrations import IntegrationGateway
from main import create_app


def _make_png_bytes(seed_shift: int = 0, mutate_corner: bool = False) -> bytes:
    """Create a synthetic textured image in RAM so pHash has meaningful frequency structure."""
    arr = np.zeros((128, 128, 3), dtype=np.uint8)
    for y in range(128):
        for x in range(128):
            arr[y, x] = [
                (x * 2 + seed_shift) % 256,
                (y * 2 + seed_shift) % 256,
                ((x + y) + seed_shift) % 256,
            ]
    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, 90, 90], fill=(240, 200, 40))
    draw.ellipse([40, 40, 100, 100], fill=(30, 80, 200))
    if mutate_corner:
        # Subtle edit (e.g. small corner watermark / re-save) changes SHA-256 but keeps pHash close
        draw.rectangle([0, 0, 8, 8], fill=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_distinct_png_bytes() -> bytes:
    """Create a visually distinct checkerboard pattern with a far pHash."""
    arr = np.zeros((128, 128, 3), dtype=np.uint8)
    for y in range(128):
        for x in range(128):
            val = 255 if ((x // 8 + y // 8) % 2 == 0) else 0
            arr[y, x] = [val, 255 - val, val]
    img = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class FakeBlockchain:
    """Mock matching Person 1's blockchain.py signatures and return schemas."""

    def __init__(self) -> None:
        self.records: dict[str, dict] = {}
        self.register_calls = 0
        self.verify_calls = 0
        self.fail_next_register = False

    def health_check(self) -> dict:
        return {
            "connected": True,
            "chain_id": 80002,
            "latest_block": 123456,
            "contract_address": "0x000000000000000000000000000000000000dEaD",
        }

    def verify_hash(self, sha256_hash: str) -> dict:
        self.verify_calls += 1
        rec = self.records.get(sha256_hash)
        if not rec:
            return {
                "exists": False,
                "phash": "",
                "issuerName": "",
                "registeredBy": "",
                "timestamp": 0,
            }
        return {
            "exists": True,
            "phash": rec["phash"],
            "issuerName": rec["issuerName"],
            "registeredBy": rec["registeredBy"],
            "timestamp": rec["timestamp"],
        }

    def register_hash(self, sha256_hash: str, phash: str, issuer_name: str) -> dict:
        self.register_calls += 1
        if self.fail_next_register:
            self.fail_next_register = False
            return {"status": "ERROR", "message": "Simulated RPC failure"}

        if sha256_hash in self.records:
            return {
                "status": "ALREADY_REGISTERED",
                "existing_record": self.verify_hash(sha256_hash),
            }

        self.records[sha256_hash] = {
            "sha256Hash": sha256_hash,
            "phash": phash,
            "issuerName": issuer_name,
            "registeredBy": "0x1111111111111111111111111111111111111111",
            "timestamp": 1700000000,
            "exists": True,
        }
        return {
            "status": "SUCCESS",
            "tx_hash": f"0xabc{sha256_hash[:20]}",
            "block": 42,
            "gas_used": 95000,
            "polygonscan": f"https://amoy.polygonscan.com/tx/0xabc{sha256_hash[:20]}",
        }

    def get_all_registered_records(self) -> list:
        return list(self.records.values())


class FakeAICheck:
    """Mock matching Person 3's ai_check.py interface."""

    def __init__(self) -> None:
        self.calls = 0
        self.verdict = "CLEAN"

    def analyze_media(
        self,
        file_bytes: bytes,
        filename: str | None = None,
        content_type: str | None = None,
    ) -> dict:
        self.calls += 1
        return {
            "verdict": self.verdict,
            "tamper_detected": False,
            "tamper_score": 0.04,
            "ocr_text": "",
            "metadata": {"bytes": len(file_bytes), "filename": filename},
            "flags": [],
        }


def _build_test_client():
    mock_client = mongomock.MongoClient()
    collection = mock_client["frankenstein_test"]["media_cache"]
    cache = MediaCache(collection=collection)
    fake_chain = FakeBlockchain()
    fake_ai = FakeAICheck()
    gateway = IntegrationGateway(
        enable_fallback=False,
        blockchain_module=fake_chain,
        ai_module=fake_ai,
    )
    app = create_app(
        settings=Settings(enable_integration_fallback=False),
        cache=cache,
        gateway=gateway,
    )
    return TestClient(app), cache, fake_chain, fake_ai


def test_gateway_invokes_analyze_file_and_preserves_dictionary_result() -> None:
    uploaded = b"uploaded-image-bytes"
    expected = {"status": "complete", "risk_score": 15, "findings": ["metadata cue"]}

    class FakeAI:
        received_bytes = None

        def analyze_file(self, file_bytes: bytes) -> dict:
            self.received_bytes = file_bytes
            return dict(expected)

    fake_ai = FakeAI()
    gateway = IntegrationGateway(
        enable_fallback=False,
        blockchain_module=object(),
        ai_module=fake_ai,
    )

    result = gateway.run_ai_check(uploaded, "sample.png", "image/png")

    assert fake_ai.received_bytes is uploaded
    returned_report = {
        key: value
        for key, value in result.items()
        if key not in {"mode", "skipped_via_cache"}
    }
    assert returned_report == expected
    assert result["mode"] == "live"
    assert result["skipped_via_cache"] is False


def test_gateway_preserves_optional_filename_and_content_type() -> None:
    class FakeAI:
        received = None

        def analyze_file(
            self,
            file_bytes: bytes,
            filename: str | None = None,
            content_type: str | None = None,
        ) -> dict:
            self.received = (file_bytes, filename, content_type)
            return {"status": "complete"}

    fake_ai = FakeAI()
    gateway = IntegrationGateway(
        enable_fallback=False,
        blockchain_module=object(),
        ai_module=fake_ai,
    )
    uploaded = b"image-bytes"

    gateway.run_ai_check(uploaded, "portrait.jpeg", "image/jpeg")

    assert fake_ai.received == (uploaded, "portrait.jpeg", "image/jpeg")


def test_gateway_uses_unavailable_ai_fallback(monkeypatch) -> None:
    import_module = integrations.importlib.import_module

    def import_without_ai(module_name: str):
        if module_name == "ai_check":
            raise ModuleNotFoundError("mocked missing AI module")
        return import_module(module_name)

    monkeypatch.setattr(integrations.importlib, "import_module", import_without_ai)
    gateway = IntegrationGateway(enable_fallback=True, blockchain_module=object())

    result = gateway.run_ai_check(b"image-bytes")

    assert gateway.ai_loaded is False
    assert result["mode"] == "fallback_stub"
    assert result["verdict"] == "UNAVAILABLE"
    assert "ai_check_module_not_installed" in result["flags"]


def test_gateway_converts_unexpected_ai_exception_to_safe_report() -> None:
    class BrokenAI:
        def analyze_file(self, file_bytes: bytes) -> dict:
            raise RuntimeError("internal details must not escape")

    gateway = IntegrationGateway(
        enable_fallback=False,
        blockchain_module=object(),
        ai_module=BrokenAI(),
    )

    result = gateway.run_ai_check(b"image-bytes")

    assert result["status"] == "unavailable"
    assert result["risk_score"] is None
    assert result["analysis"]["status"] == "unavailable"
    assert result["findings"][0]["type"] == "unavailable_analysis"
    assert "rely on cryptographic ledger verification" in result["message"]
    assert "internal details" not in str(result)


def test_health_and_sha256_index() -> None:
    client, _, _, _ = _build_test_client()
    with client:
        resp = client.get("/health")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert body["mongodb_connected"] is True
        assert body["sha256_index_ready"] is True
        assert body["integrations"]["blockchain"]["connected"] is True
        assert body["integrations"]["ai_check"]["loaded"] is True


def test_register_and_sub_100ms_cache_hit_skips_ai_and_chain() -> None:
    client, _, fake_chain, fake_ai = _build_test_client()
    img_bytes = _make_png_bytes()

    with client:
        r1 = client.post(
            "/register",
            files={"file": ("photo.png", img_bytes, "image/png")},
            data={"issuer_name": "SoloSushant"},
        )
        assert r1.status_code == 200
        b1 = r1.json()
        assert b1["status"] == "REGISTERED"
        assert b1["cache_hit"] is False
        assert b1["issuer_name"] == "SoloSushant"
        assert b1["phash"] is not None
        assert b1["blockchain"]["status"] == "SUCCESS"
        assert fake_chain.register_calls == 1
        assert fake_ai.calls == 1

        # Repeat upload must hit MongoDB sha256 cache, skip AI & chain, and return <100ms
        r2 = client.post(
            "/register",
            files={"file": ("photo.png", img_bytes, "image/png")},
            data={"issuer_name": "SoloSushant"},
        )
        assert r2.status_code == 200
        b2 = r2.json()
        assert b2["status"] == "ALREADY_REGISTERED"
        assert b2["cache_hit"] is True
        assert b2["ai_check"]["skipped_via_cache"] is True
        assert b2["processing_time_ms"] < 100.0
        assert fake_chain.register_calls == 1
        assert fake_ai.calls == 1


def test_verify_exact_possible_visual_match_and_unregistered() -> None:
    client, _, _, fake_ai = _build_test_client()
    original = _make_png_bytes(mutate_corner=False)
    mutated = _make_png_bytes(mutate_corner=True)
    unrelated = _make_distinct_png_bytes()

    with client:
        reg = client.post(
            "/register",
            files={"file": ("orig.png", original, "image/png")},
            data={"issuer_name": "NewsroomA"},
        )
        assert reg.status_code == 200
        orig_sha = reg.json()["sha256"]
        assert fake_ai.calls == 1

        # 1. Exact upload -> EXACT_MATCH from MongoDB cache, AI skipped, <100ms
        v_exact = client.post(
            "/verify",
            files={"file": ("orig_copy.png", original, "image/png")},
        )
        assert v_exact.status_code == 200
        exact_body = v_exact.json()
        assert exact_body["status"] == "EXACT_MATCH"
        assert exact_body["cache_hit"] is True
        assert exact_body["hamming_distance"] == 0
        assert exact_body["similarity_percent"] == 100.0
        assert exact_body["ai_check"]["skipped_via_cache"] is True
        assert exact_body["processing_time_ms"] < 100.0
        assert fake_ai.calls == 1

        # A pHash candidate indicates visual similarity only. Even a suspicious
        # AI opinion must not change the cryptographic/provenance status.
        fake_ai.verdict = "LIKELY_MANIPULATED"
        v_mut = client.post(
            "/verify",
            files={"file": ("mutated.png", mutated, "image/png")},
        )
        assert v_mut.status_code == 200
        mut_body = v_mut.json()
        assert mut_body["status"] == "POSSIBLE_VISUAL_MATCH"
        assert mut_body["matched_sha256"] == orig_sha
        assert mut_body["matched_phash"] == reg.json()["phash"]
        assert mut_body["matched_issuer"] == "NewsroomA"
        assert mut_body["hamming_distance"] is not None
        assert mut_body["hamming_distance"] <= 10
        assert mut_body["similarity_percent"] is not None
        assert mut_body["ai_check"]["verdict"] == "LIKELY_MANIPULATED"
        assert mut_body["blockchain"]["status"] == "SUCCESS"
        assert "visual similarity only" in mut_body["message"].lower()
        assert "manipulation has not been established" in mut_body["message"].lower()
        assert fake_ai.calls == 2

        # 3. Unregistered file -> UNREGISTERED
        v_unreg = client.post(
            "/verify",
            files={"file": ("unrelated.png", unrelated, "image/png")},
        )
        assert v_unreg.status_code == 200
        unregistered_body = v_unreg.json()
        assert unregistered_body["status"] == "UNREGISTERED"
        assert unregistered_body["matched_sha256"] is None


def test_verify_backfills_from_chain_when_cache_is_empty() -> None:
    client, _, fake_chain, _ = _build_test_client()
    original = _make_png_bytes(mutate_corner=False)

    # Simulate an asset registered directly on-chain by Person 1 before cache existed
    from hashing import fingerprint_bytes

    fp = fingerprint_bytes(original, filename="direct.png", content_type="image/png")
    fake_chain.register_hash(fp.sha256, fp.phash or "", "DirectChainIssuer")

    with client:
        v1 = client.post(
            "/verify",
            files={"file": ("direct.png", original, "image/png")},
        )
        assert v1.status_code == 200
        assert v1.json()["status"] == "EXACT_MATCH"
        assert v1.json()["cache_hit"] is False
        assert v1.json()["matched_issuer"] == "DirectChainIssuer"

        # Second call now hits MongoDB cache
        v2 = client.post(
            "/verify",
            files={"file": ("direct.png", original, "image/png")},
        )
        assert v2.status_code == 200
        assert v2.json()["status"] == "EXACT_MATCH"
        assert v2.json()["cache_hit"] is True


def test_non_image_credential_and_chain_error_handling() -> None:
    client, cache, fake_chain, _ = _build_test_client()
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n"

    with client:
        fake_chain.fail_next_register = True
        failed = client.post(
            "/register",
            files={"file": ("cert.pdf", pdf_bytes, "application/pdf")},
        )
        assert failed.status_code == 502
        assert cache.count() == 0

        ok = client.post(
            "/register",
            files={"file": ("cert.pdf", pdf_bytes, "application/pdf")},
        )
        assert ok.status_code == 200
        assert ok.json()["phash"] is None
        assert ok.json()["media_kind"] == "credential"
