# Frankenstein Ledger: Provenance & Deepfake Registry

A FastAPI backend for **The Frankenstein Ledger, a Provenance & Deepfake Registry**. It registers media files on a blockchain for provenance, detects exact and modified copies, and caches results in MongoDB so repeat uploads are fast.

Built in 36 hours at **Dev Nexus 2.0** by team **Codding Graveyard** (4 members).

## Features

- **Exact-match detection** using SHA-256 hashing
- **Modified-copy detection** using perceptual hashing (pHash) and Hamming distance
- **Blockchain provenance** through a Polygon Amoy smart contract bridge
- **AI inspection** through a pluggable local AI checker
- **Fast cache hits** in MongoDB (under 100 ms for repeat uploads)
- **In-memory processing**: uploaded files are never written to disk

## Team

Built by Codding Graveyard during Dev Nexus 2.0. The work was split across four members:

- **Argha Das:** Frontend
- **Trishit Roy:** Blockchain bridge, Polygon Amoy smart contract integration
- **Sushant Kumar Kushwaha:** Backend, caching and CI tests
- **Tanusk Sarkar:** Local AI checker

## Architecture

| File | Purpose |
| --- | --- |
| `main.py` | FastAPI server exposing `/health`, `/register`, and `/verify` |
| `hashing.py` | SHA-256 (`hashlib`), perceptual hashing (`ImageHash` with Pillow/OpenCV), and Hamming distance |
| `cache.py` | MongoDB cache (`pymongo`) with a unique index on `sha256` and an index on `phash` |
| `integrations.py` | Binds the blockchain bridge (`blockchain.py`) and AI checker (`ai_check.py`) on startup |
| `schemas.py` | Pydantic response models |
| `config.py` | Environment loader that reads `backend/.env` before `blockchain.py` initializes |
| `docker-compose.yml` | Local MongoDB 7 service |
| `tests/test_api.py` | API, pHash distance, and cache-latency tests |

## Prerequisites

- Python 3.10+
- Docker (for local MongoDB), or access to an existing MongoDB instance

## Getting Started

1. **Start MongoDB** (or set `MONGO_URI` in `backend/.env` to an existing instance):

   ```bash
   docker compose up -d
   ```

2. **Install dependencies:**

   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment variables** in `backend/.env`. [List the required variables here, such as `MONGO_URI`, the RPC URL, and `PHASH_HAMMING_THRESHOLD`.]

4. **Run the server** from `backend/`:

   ```bash
   uvicorn main:app --reload --port 8000
   ```

5. **Run the tests:**

   ```bash
   pytest -v
   ```

## API Endpoints

### `GET /health`

Checks the MongoDB connection, the `sha256` unique index, the Polygon Amoy RPC status, and whether the AI checker loaded.

### `POST /register`

Registers a file. Send `multipart/form-data` with:

- `file` (required): the media file
- `issuer_name` (optional): the name of the issuing party

Flow:

1. Reads the upload into memory.
2. Checks the MongoDB `sha256` cache. On a hit, returns immediately without running the AI check or sending a transaction.
3. On a miss, computes the SHA-256 and pHash, runs the AI check, registers the hash on-chain, and caches the result.

### `POST /verify`

Verifies a file. Send `multipart/form-data` with:

- `file` (required)

Flow:

1. Reads the upload into memory.
2. Checks the cache for an exact match (`EXACT_MATCH`, AI check skipped).
3. Falls back to an on-chain exact match via `blockchain.verify_hash(sha256)`.
4. Computes the pHash and compares it by Hamming distance against stored records (within `PHASH_HAMMING_THRESHOLD`) to flag `MUTATED` copies.
5. Returns `UNREGISTERED`, with local AI inspection cues, if no match is found.

## Plugging in the AI Checker

Place `ai_check.py` in `backend/`. It should expose any one of these functions: `analyze_media`, `check_media`, `run_ai_check`, `verify_media`, `inspect_media`, or `analyze`. Each should accept `(file_bytes, filename=..., content_type=...)` and return a `dict`. `integrations.py` binds it automatically on startup.

## Development Tools

The team used AI assistants during the hackathon, including Claude, ChatGPT, and Antigravity, to speed up brainstorming, drafting, and debugging under the 36-hour time limit. [Edit to describe what each tool was mainly used for.]

## Contributing

This project started as a hackathon build. Contributions are welcome. Please open an issue to discuss significant changes before submitting a pull request.