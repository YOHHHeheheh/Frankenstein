"""In-RAM cryptographic (SHA-256) and perceptual (pHash) media hashing."""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass
from typing import Iterable

import cv2
import imagehash
import numpy as np
from PIL import Image, UnidentifiedImageError


@dataclass(frozen=True)
class MediaFingerprint:
    """Cryptographic and perceptual fingerprint computed strictly in RAM."""

    sha256: str
    phash: str | None
    media_kind: str
    width: int | None = None
    height: int | None = None
    size_bytes: int = 0


def compute_sha256(data: bytes) -> str:
    """Compute lowercase hexadecimal SHA-256 digest from raw bytes in RAM."""
    return hashlib.sha256(data).hexdigest()


def _load_pil_image_from_ram(data: bytes) -> Image.Image | None:
    """Decode image bytes in RAM via Pillow, falling back to OpenCV imdecode."""
    try:
        with Image.open(io.BytesIO(data)) as img:
            return img.convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError):
        pass

    np_buffer = np.frombuffer(data, dtype=np.uint8)
    if np_buffer.size == 0:
        return None

    bgr = cv2.imdecode(np_buffer, cv2.IMREAD_COLOR)
    if bgr is None:
        return None

    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    return Image.fromarray(rgb)


def _infer_media_kind(content_type: str | None, filename: str | None) -> str:
    ctype = (content_type or "").lower()
    fname = (filename or "").lower()

    if ctype.startswith("video/") or fname.endswith((".mp4", ".mov", ".avi", ".mkv", ".webm")):
        return "video"
    if ctype.startswith("audio/") or fname.endswith((".mp3", ".wav", ".ogg", ".flac", ".m4a")):
        return "audio"
    if ctype == "application/pdf" or fname.endswith(".pdf"):
        return "credential"
    return "binary"


def compute_phash(
    data: bytes,
    filename: str | None = None,
    content_type: str | None = None,
    hash_size: int = 8,
) -> tuple[str | None, str, int | None, int | None]:
    """Compute perceptual hash (pHash) in RAM for visual media.

    Returns:
        (phash_hex, media_kind, width, height)
    """
    img = _load_pil_image_from_ram(data)
    if img is None:
        return None, _infer_media_kind(content_type, filename), None, None

    width, height = img.size
    phash_value = str(imagehash.phash(img, hash_size=hash_size))
    return phash_value, "image", width, height


def fingerprint_bytes(
    data: bytes,
    filename: str | None = None,
    content_type: str | None = None,
    hash_size: int = 8,
) -> MediaFingerprint:
    """Compute SHA-256 and pHash fingerprints for uploaded bytes in RAM."""
    sha256 = compute_sha256(data)
    phash, media_kind, width, height = compute_phash(
        data=data,
        filename=filename,
        content_type=content_type,
        hash_size=hash_size,
    )
    return MediaFingerprint(
        sha256=sha256,
        phash=phash,
        media_kind=media_kind,
        width=width,
        height=height,
        size_bytes=len(data),
    )


def hamming_distance(phash_a: str, phash_b: str) -> int:
    """Compute bitwise Hamming distance between two hex pHash strings."""
    if not phash_a or not phash_b:
        raise ValueError("Both pHash values must be non-empty.")
    if len(phash_a) != len(phash_b):
        raise ValueError(f"pHash length mismatch: {len(phash_a)} != {len(phash_b)}")
    return (int(phash_a, 16) ^ int(phash_b, 16)).bit_count()


def phash_similarity_percent(distance: int, hash_size: int = 8) -> float:
    """Convert Hamming distance to similarity percentage (0.0 - 100.0)."""
    total_bits = hash_size * hash_size
    if total_bits <= 0:
        return 0.0
    score = max(0.0, 1.0 - (distance / total_bits)) * 100.0
    return round(score, 2)


def find_closest_phash(
    target_phash: str,
    records: Iterable[dict],
    max_distance: int,
) -> tuple[dict | None, int | None]:
    """Find the closest cached/on-chain record within max_distance Hamming bits."""
    best_record: dict | None = None
    best_distance: int | None = None

    for record in records:
        candidate_phash = record.get("phash")
        if not candidate_phash or len(candidate_phash) != len(target_phash):
            continue
        try:
            dist = hamming_distance(target_phash, candidate_phash)
        except ValueError:
            continue
        if dist <= max_distance and (best_distance is None or dist < best_distance):
            best_distance = dist
            best_record = record
            if dist == 0:
                break

    return best_record, best_distance
