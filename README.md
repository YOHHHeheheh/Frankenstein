# Frankenstein Ledger — Provenance and Deepfake registry 
Backend & Caching (Person 2)

FastAPI backend for **The Frankenstein Ledger – Provenance & Deepfake Registry**, integrated with Person 1's Polygon Amoy smart contract bridge (`blockchain.py`) and ready for Person 3's local AI checker (`ai_check.py`).

## Architecture & Files

| File | Purpose |
| --- | --- |
| `main.py` | FastAPI server exposing `/health`, `/register`, `/verify` with in-RAM `multipart/form-data` ingestion |
| `hashing.py` | In-RAM SHA-256 (`hashlib`) + perceptual hash (`ImageHash` + Pillow/OpenCV) + bitwise Hamming distance |
| `cache.py` | MongoDB cache (`pymongo`) with unique index on `sha256` (`idx_sha256_unique`) and `phash` index |
| `integrations.py` | Merge bridge for Person 1 (`blockchain.py`) and Person 3 (`ai_check.py`) |
| `schemas.py` | Pydantic response models |
| `config.py` | Environment config loader (preloads `backend/.env` before `blockchain.py` initializes) |
| `docker-compose.yml` | Local MongoDB 7 service |
| `tests/test_api.py` | End-to-end API, pHash Hamming distance, and cache-hit latency tests |

## Quick Start

1. Start MongoDB (or point `MONGO_URI` in `backend/.env` to an existing MongoDB instance):
   ```bash
   docker compose up -d
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Run the FastAPI server from `backend/`:
   ```bash
   uvicorn main:app --reload --port 8000
   ```
4. Run tests:
   ```bash
   pytest -v
   ```

## Endpoints

- `GET /health` — Checks MongoDB connection, `sha256` unique index, Polygon Amoy RPC status (`blockchain.health_check()`), and `ai_check.py` load status.
- `POST /register` (`multipart/form-data`: `file`, optional `issuer_name`)
  - Reads uploaded bytes strictly in RAM.
  - Checks MongoDB `sha256` cache first; repeat uploads skip AI and on-chain transactions and return in `<100ms`.
  - On cache miss: computes SHA-256 + pHash, calls `ai_check`, calls `blockchain.register_hash(sha256, phash or "", issuer_name)`, and caches the result.
- `POST /verify` (`multipart/form-data`: `file`)
  - Reads uploaded bytes strictly in RAM.
  - Checks MongoDB `sha256` cache first (`EXACT_MATCH` in `<100ms`, AI skipped).
  - Falls back to `blockchain.verify_hash(sha256)` for uncached on-chain exact matches.
  - Computes pHash and runs bitwise Hamming distance checks (`<= PHASH_HAMMING_THRESHOLD`, default 10) against MongoDB and `blockchain.get_all_registered_records()`; a candidate is reported as `POSSIBLE_VISUAL_MATCH`, not as proof of manipulation or derivation.
  - Returns `UNREGISTERED` if no exact or visually similar registry candidate exists. `UNREGISTERED` does not imply authenticity or fakery.

Verification statuses are `EXACT_MATCH` (SHA-256 identity), `POSSIBLE_VISUAL_MATCH` (pHash similarity candidate only), and `UNREGISTERED` (no registry match). AI observations are supplementary and never override the provenance status.

## Person 3 (`ai_check.py`) Contract

Place `ai_check.py` in `backend/` and expose `analyze_file(file_bytes)` as the preferred analysis entry point. `IntegrationGateway` passes the uploaded bytes and preserves `filename` and `content_type` when a function signature accepts them. Legacy modules exposing `analyze_media`, `check_media`, `run_ai_check`, `verify_media`, `inspect_media`, or `analyze` remain supported. Dictionary results are passed through with gateway mode/cache metadata added; if the module cannot be loaded, the configured fallback stub is used.
