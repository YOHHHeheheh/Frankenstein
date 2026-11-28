"""MongoDB cache layer indexed on sha256 for sub-100ms repeat-upload lookups."""

from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Any

from pymongo import ASCENDING, MongoClient
from pymongo.collection import Collection
from pymongo.errors import PyMongoError


class MediaCache:
    """Persistent MongoDB cache storing media fingerprints, AI results, and chain receipts."""

    def __init__(
        self,
        mongo_uri: str = "mongodb://localhost:27017",
        db_name: str = "frankenstein_ledger",
        collection_name: str = "media_cache",
        collection: Collection | None = None,
        server_selection_timeout_ms: int = 2000,
    ) -> None:
        self._owns_client = collection is None
        self._mongo_available = True
        self._mem_records: dict[str, dict[str, Any]] = {}
        self._mem_verdicts: dict[str, dict[str, Any]] = {}
        if collection is not None:
            self._client: MongoClient | None = None
            self._collection: Collection = collection
            self._verification_cache: Collection = collection.database[
                "verification_cache"
            ]
        else:
            self._client = MongoClient(
                mongo_uri,
                serverSelectionTimeoutMS=server_selection_timeout_ms,
            )
            self._db = self._client[db_name]
            self._collection = self._db[collection_name]
            self._verification_cache = self._db["verification_cache"]

    @property
    def collection(self) -> Collection:
        return self._collection

    def ensure_indexes(self) -> None:
        """Create unique index on sha256 and supporting indexes for pHash lookups."""
        try:
            self._collection.create_index(
                [("sha256", ASCENDING)],
                unique=True,
                name="idx_sha256_unique",
            )
            self._collection.create_index(
                [("phash", ASCENDING)],
                sparse=True,
                name="idx_phash",
            )
            self._collection.create_index(
                [("registered_at", ASCENDING)],
                name="idx_registered_at",
            )
            self._verification_cache.create_index(
                [("expires_at", ASCENDING)],
                expireAfterSeconds=0,
                name="idx_verification_cache_ttl",
            )
            self._mongo_available = True
        except PyMongoError:
            self._mongo_available = False
            raise

    def has_sha256_index(self) -> bool:
        """Verify that the sha256 index is present on the collection."""
        try:
            indexes = self._collection.index_information()
        except PyMongoError:
            return False
        for meta in indexes.values():
            keys = meta.get("key", [])
            if keys and keys[0][0] == "sha256":
                return True
        return False

    def ping(self) -> bool:
        """Return True if the MongoDB backend responds cleanly."""
        try:
            if self._client is not None:
                self._client.admin.command("ping")
            else:
                self._collection.find_one({}, {"_id": 1})
            self._mongo_available = True
            return True
        except PyMongoError:
            self._mongo_available = False
            return False

    def get_by_sha256(self, sha256: str) -> dict[str, Any] | None:
        """Look up a cached record by exact SHA-256 hash using the unique index."""
        if self._mongo_available:
            try:
                return self._collection.find_one({"sha256": sha256}, {"_id": 0})
            except PyMongoError:
                self._mongo_available = False
        return self._mem_records.get(sha256)

    def upsert_record(self, record: dict[str, Any]) -> dict[str, Any]:
        """Insert or update a media record keyed by sha256."""
        payload = dict(record)
        payload.setdefault(
            "registered_at", datetime.now(timezone.utc).isoformat()
        )
        if self._mongo_available:
            try:
                self._collection.update_one(
                    {"sha256": payload["sha256"]},
                    {"$set": payload},
                    upsert=True,
                )
                return payload
            except PyMongoError:
                self._mongo_available = False
        self._mem_records[payload["sha256"]] = payload
        return payload

    def get_verification_result(self, sha256: str) -> dict[str, Any] | None:
        """Return a valid, unexpired verification result."""
        now = datetime.now(timezone.utc)
        if self._mongo_available:
            try:
                return self._verification_cache.find_one(
                    {
                        "sha256": sha256,
                        "expires_at": {"$gt": now},
                    },
                    {"_id": 0},
                )
            except PyMongoError:
                self._mongo_available = False

        entry = self._mem_verdicts.get(sha256)
        if entry and entry["expires_at"] > now:
            return entry
        self._mem_verdicts.pop(sha256, None)
        return None

    def set_verification_result(self, sha256: str, verdict: dict[str, Any], ttl_seconds: int) -> None:
        """Store a temporary verification result."""
        now = datetime.now(timezone.utc)
        payload = {
            "sha256": sha256,
            "verdict": verdict,
            "created_at": now,
            "expires_at": now + timedelta(
                seconds=ttl_seconds
            ),
        }
        if self._mongo_available:
            try:
                self._verification_cache.update_one(
                    {"sha256": sha256},
                    {"$set": payload},
                    upsert=True,
                )
                return
            except PyMongoError:
                self._mongo_available = False
        self._mem_verdicts[sha256] = payload

    def get_phash_candidates(self, limit: int = 5000) -> list[dict[str, Any]]:
        """Return lightweight projections of cached records that carry a non-empty pHash."""
        if self._mongo_available:
            try:
                cursor = self._collection.find(
                    {"phash": {"$nin": [None, ""]}},
                    {
                        "_id": 0,
                        "sha256": 1,
                        "phash": 1,
                        "issuer_name": 1,
                        "filename": 1,
                        "content_type": 1,
                        "media_kind": 1,
                        "registered_at": 1,
                        "blockchain": 1,
                    },
                ).limit(limit)
                return list(cursor)
            except PyMongoError:
                self._mongo_available = False
        return [
            rec for rec in list(self._mem_records.values())[:limit]
            if rec.get("phash")
        ]

    def count(self) -> int:
        """Return total cached records."""
        if self._mongo_available:
            try:
                return self._collection.count_documents({})
            except PyMongoError:
                self._mongo_available = False
        return len(self._mem_records)

    def close(self) -> None:
        """Close owned MongoClient connection."""
        if self._owns_client and self._client is not None:
            self._client.close()
