"""Local image-forensics helpers for JPEG and PNG uploads.

This module is intentionally independent from ``blockchain.py``. It uses
Pillow to validate image bytes, ExifTool for metadata, Tesseract for OCR, and
the local Ollama HTTP API for visual observations. The risk score is based
only on a small, deterministic metadata heuristic; OCR and model output never
increase it.
"""

from __future__ import annotations

import base64
import io
import ipaddress
import json
import os
import re
import queue
import subprocess
import tempfile
import threading
import time
import warnings
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

try:
    from PIL import Image, UnidentifiedImageError
except ImportError:  # Keep the module importable and report the missing tool.
    Image = None  # type: ignore[assignment,misc]

    class UnidentifiedImageError(Exception):
        """Fallback used when Pillow is unavailable."""

try:
    import requests
except ImportError:  # Ollama becomes an unavailable component.
    requests = None  # type: ignore[assignment]


_MODEL = os.getenv("FRANKENSTEIN_OLLAMA_MODEL", "qwen3.5:2b")
_OLLAMA_URL = os.getenv("FRANKENSTEIN_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
_MAX_IMAGE_BYTES = 20 * 1024 * 1024
_MAX_OCR_CHARS = 4000
_MAX_VISUAL_NOTES = 3


def _timeout(name: str, default: float) -> float:
    """Read a positive timeout from the environment, falling back safely."""
    try:
        value = float(os.getenv(name, str(default)))
        return value if value > 0 else default
    except (TypeError, ValueError):
        return default


_EXIFTOOL_TIMEOUT = _timeout("FRANKENSTEIN_EXIFTOOL_TIMEOUT", 10.0)
_TESSERACT_TIMEOUT = _timeout("FRANKENSTEIN_TESSERACT_TIMEOUT", 20.0)
_OLLAMA_TIMEOUT = _timeout("FRANKENSTEIN_OLLAMA_TIMEOUT", 40.0)
_OLLAMA_CONNECT_TIMEOUT = _timeout("FRANKENSTEIN_OLLAMA_CONNECT_TIMEOUT", 3.0)
_OLLAMA_READ_TIMEOUT = _timeout("FRANKENSTEIN_OLLAMA_READ_TIMEOUT", 75.0)


def _positive_int_env(name: str, default: int) -> int:
    """Read a positive integer setting, falling back safely."""
    try:
        value = int(os.getenv(name, str(default)))
        return value if value > 0 else default
    except (TypeError, ValueError):
        return default


_MAX_IMAGE_PIXELS = _positive_int_env("FRANKENSTEIN_MAX_IMAGE_PIXELS", 40_000_000)
_MAX_OLLAMA_RESPONSE_BYTES = 256 * 1024
_BASE64_RUN = re.compile(r"(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{48,}={0,2}(?![A-Za-z0-9+/])")
_MISSING = object()

_SOFTWARE_METADATA_TAGS = {
    "software",
    "processingsoftware",
    "creatortool",
    "softwareagent",
    # Creator is an identity field in many metadata formats. It is considered
    # only when its complete value exactly identifies a known application.
    "creator",
}
_SOFTWARE_VALUE_KEYS = _SOFTWARE_METADATA_TAGS | {"application", "name", "value"}
_RELEASE_SUFFIX = r"(?:\s+(?:CC|CS\d+|Classic|Pro|Studio|Elements|20\d{2}|v?\d+(?:\.\d+)*))*"
_PLATFORM_SUFFIX = r"(?:\s*\((?:Windows(?:\s+\d+)?|Macintosh|macOS|Linux)\))?"
_EDITOR_PATTERNS = (
    ("Adobe Photoshop", re.compile(r"^\s*(?:Adobe\s+)?Photoshop" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Adobe Lightroom", re.compile(r"^\s*(?:Adobe\s+)?Lightroom(?:\s+Classic)?" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Adobe Illustrator", re.compile(r"^\s*(?:Adobe\s+)?Illustrator" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("GIMP", re.compile(r"^\s*GIMP" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Canva", re.compile(r"^\s*Canva" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Affinity Photo", re.compile(r"^\s*Affinity\s+Photo" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Capture One", re.compile(r"^\s*Capture\s+One" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Pixlr", re.compile(r"^\s*Pixlr(?:\s+[EX])?" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Snapseed", re.compile(r"^\s*Snapseed" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Picsart", re.compile(r"^\s*Picsart" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Krita", re.compile(r"^\s*Krita" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Inkscape", re.compile(r"^\s*Inkscape" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
    ("Paint.NET", re.compile(r"^\s*Paint\.NET" + _RELEASE_SUFFIX + _PLATFORM_SUFFIX + r"\s*$", re.IGNORECASE)),
)
_SAFE_METADATA_KEYS = {
    "filetype",
    "mimetype",
    "imagewidth",
    "imageheight",
    "orientation",
    "make",
    "model",
    "software",
    "datetimeoriginal",
    "createdate",
    "modifydate",
    "colorspace",
    "compression",
}


def _unavailable(name: str, reason: str) -> dict[str, Any]:
    return {"status": "unavailable", "reason": reason, "tool": name}


def _metadata_tag_name(key: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", str(key).rsplit(":", 1)[-1].lower())


def _metadata_string_values(value: Any):
    """Yield strings from safe scalar, list, or recognized structured values."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _metadata_string_values(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if _metadata_tag_name(key) in _SOFTWARE_VALUE_KEYS:
                yield from _metadata_string_values(item)


def _software_metadata_fields(record: dict[str, Any], parent: str = ""):
    """Find explicit software tags, including software agents nested in XMP."""
    for key, value in record.items():
        tag_path = f"{parent}.{key}" if parent else str(key)
        short_key = _metadata_tag_name(key)
        if short_key in _SOFTWARE_METADATA_TAGS:
            for text_value in _metadata_string_values(value):
                yield tag_path[:120], text_value
        if isinstance(value, dict):
            yield from _software_metadata_fields(value, tag_path)
        elif isinstance(value, list):
            for index, item in enumerate(value):
                if isinstance(item, dict):
                    yield from _software_metadata_fields(item, f"{tag_path}[{index}]")


def _recognized_editor(value: str) -> str | None:
    """Recognize a whole software-identification value, not an arbitrary mention."""
    for application, pattern in _EDITOR_PATTERNS:
        if pattern.fullmatch(value):
            return application
    return None


def _safe_response_excerpt(content: str, encoded_image: str, limit: int = 240) -> str:
    """Return a short, escaped response excerpt with image-like Base64 removed."""
    safe_content = content.replace(encoded_image, "[uploaded image data redacted]") if encoded_image else content
    safe_content = _BASE64_RUN.sub("[Base64-like data redacted]", safe_content)
    excerpt = repr(safe_content[:limit])
    return excerpt + ("…" if len(safe_content) > limit else "")


def _schema_unavailable(
    field: str,
    expected: str,
    value: Any,
    raw_content: str,
    encoded_image: str,
    detail: str | None = None,
) -> dict[str, Any]:
    received = "missing" if value is _MISSING else type(value).__name__
    reason = f"The model response schema is invalid: {field} expected {expected}; received {received}."
    if detail:
        reason += " " + detail
    result = _unavailable("Ollama", reason)
    result["diagnostics"] = {
        "field": field,
        "expected_type": expected,
        "received_type": received,
    }
    if isinstance(raw_content, str):
        result["diagnostics"]["response_excerpt"] = _safe_response_excerpt(
            raw_content, encoded_image
        )
    return result


def _validate_image(file_bytes: bytes) -> dict[str, Any]:
    if Image is None:
        return _unavailable("Pillow", "Pillow is not installed in this Python environment.")
    if not isinstance(file_bytes, (bytes, bytearray, memoryview)):
        return {"status": "invalid", "reason": "file_bytes must be bytes-like."}
    if not file_bytes:
        return {"status": "invalid", "reason": "The uploaded file is empty."}
    if len(file_bytes) > _MAX_IMAGE_BYTES:
        return {
            "status": "invalid",
            "reason": f"Image exceeds the {_MAX_IMAGE_BYTES}-byte size limit.",
        }

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(file_bytes)) as image:
                image_format = (image.format or "").upper()
                if image_format not in {"JPEG", "PNG"}:
                    return {
                        "status": "invalid",
                        "reason": "Only JPEG and PNG images are supported.",
                    }
                width, height = image.size
                if width * height > _MAX_IMAGE_PIXELS:
                    return {
                        "status": "invalid",
                        "reason": (
                            f"Image has {width * height:,} pixels, exceeding the configured "
                            f"maximum of {_MAX_IMAGE_PIXELS:,} pixels."
                        ),
                    }
                image.verify()

            # Reopen and fully decode after verify(); verify() invalidates the
            # original decoder and may not detect every truncated pixel stream.
            with Image.open(io.BytesIO(file_bytes)) as decoded:
                decoded.load()

        return {
            "status": "complete",
            "format": image_format,
            "width": width,
            "height": height,
            "size_bytes": len(file_bytes),
        }
    except (
        UnidentifiedImageError,
        OSError,
        SyntaxError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as exc:
        return {"status": "invalid", "reason": f"Image validation failed: {exc}"}


def _write_temp_image(file_bytes: bytes, image_format: str) -> Path:
    suffix = ".jpg" if image_format == "JPEG" else ".png"
    handle = tempfile.NamedTemporaryFile(
        mode="wb", prefix="frankenstein_forensics_", suffix=suffix, delete=False
    )
    try:
        with handle:
            handle.write(file_bytes)
        return Path(handle.name)
    except Exception:
        Path(handle.name).unlink(missing_ok=True)
        raise


def _extract_metadata(path: Path) -> dict[str, Any]:
    try:
        completed = subprocess.run(
            ["exiftool", "-json", "-n", "-a", "-G1", str(path)],
            check=False,
            capture_output=True,
            text=True,
            timeout=_EXIFTOOL_TIMEOUT,
        )
    except FileNotFoundError:
        return _unavailable("ExifTool", "The exiftool executable was not found on PATH.")
    except subprocess.TimeoutExpired:
        return _unavailable("ExifTool", "Metadata extraction timed out.")
    except OSError as exc:
        return _unavailable("ExifTool", f"Could not start ExifTool: {exc}")

    if completed.returncode != 0:
        detail = (completed.stderr or "ExifTool returned an error.").strip()[:500]
        return _unavailable("ExifTool", detail)
    try:
        records = json.loads(completed.stdout)
        if not isinstance(records, list) or (records and not isinstance(records[0], dict)):
            return _unavailable("ExifTool", "ExifTool returned an invalid metadata structure.")
        record = records[0] if records else {}
    except (json.JSONDecodeError, TypeError, IndexError):
        return _unavailable("ExifTool", "ExifTool returned malformed JSON.")

    selected: dict[str, Any] = {}
    for key, value in record.items():
        short_key = _metadata_tag_name(key)
        if short_key in _SAFE_METADATA_KEYS and isinstance(value, (str, int, float, bool)):
            selected[str(key)] = value

    evidence_by_application: dict[str, set[str]] = {}
    for tag, value in _software_metadata_fields(record):
        application = _recognized_editor(value.strip())
        if application:
            evidence_by_application.setdefault(application, set()).add(tag)
    editing_software = sorted(evidence_by_application)
    software_evidence = [
        {"application": application, "tags": sorted(tags)}
        for application, tags in sorted(evidence_by_application.items())
    ]
    return {
        "status": "complete",
        "metadata_present": bool(record),
        "field_count": len(record),
        "selected_fields": selected,
        "editing_software_indicators": editing_software,
        "editing_software_evidence": software_evidence,
    }


def _extract_ocr(path: Path) -> dict[str, Any]:
    try:
        completed = subprocess.run(
            ["tesseract", str(path), "stdout", "-l", "eng", "--psm", "6"],
            check=False,
            capture_output=True,
            text=True,
            timeout=_TESSERACT_TIMEOUT,
        )
    except FileNotFoundError:
        return _unavailable("Tesseract", "The tesseract executable was not found on PATH.")
    except subprocess.TimeoutExpired:
        return _unavailable("Tesseract", "OCR timed out.")
    except OSError as exc:
        return _unavailable("Tesseract", f"Could not start Tesseract: {exc}")

    if completed.returncode != 0:
        detail = (completed.stderr or "Tesseract returned an error.").strip()[:500]
        return _unavailable("Tesseract", detail)
    text = (completed.stdout or "").strip()
    return {
        "status": "complete",
        "text": text[:_MAX_OCR_CHARS],
        "truncated": len(text) > _MAX_OCR_CHARS,
        "characters_detected": len(text),
    }


def _ollama_is_local(url: str) -> bool:
    try:
        parsed = urlparse(url)
        if parsed.scheme != "http" or not parsed.hostname or parsed.username or parsed.password:
            return False
        host = parsed.hostname.lower()
        return host == "localhost" or ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _prepare_ollama_image(file_bytes: bytes) -> bytes:
    """Normalize a validated image to bounded RGB JPEG bytes entirely in RAM."""
    if Image is None:
        raise RuntimeError("Pillow is unavailable.")

    with Image.open(io.BytesIO(file_bytes)) as source:
        image = source.convert("RGB")
        image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        output = io.BytesIO()
        image.save(output, format="JPEG", quality=90, optimize=True)
        return output.getvalue()


def _visual_analysis(file_bytes: bytes) -> dict[str, Any]:
    if requests is None:
        return _unavailable("Ollama", "The requests package is not installed.")
    if not _ollama_is_local(_OLLAMA_URL):
        return _unavailable("Ollama", "The configured Ollama URL must use local HTTP loopback.")

    prompt = (
        "Inspect the image and report only directly visible visual observations that could be "
        "relevant to image integrity, such as obvious compositing seams, inconsistent lighting, "
        "or distorted text. Do not decide whether the image is authentic or forged, and do not "
        "guarantee that it is genuine. Do not infer editing from missing metadata. Return JSON "
        "only, with observations as an array of strings and limitations as a string. Use an empty "
        "observations array when no useful visual observation can be made. Keep limitations short. "
        'Example: {"observations":["Short visual observation"],"limitations":"Visual cues alone '
        'cannot establish authenticity."}'
    )
    try:
        ollama_image = _prepare_ollama_image(file_bytes)
    except Exception:
        return _unavailable("Pillow", "Could not prepare the image for local visual analysis.")

    encoded_image = base64.b64encode(ollama_image).decode("ascii")
    payload = {
        "model": _MODEL,
        "think": False,
        "keep_alive": "30m",
        "stream": False,
        "format": {
            "type": "object",
            "properties": {
                "observations": {
                    "type": "array",
                    "items": {"type": "string"},
                },
                "limitations": {"type": "string"},
            },
            "required": ["observations", "limitations"],
            "additionalProperties": False,
        },
        "options": {"temperature": 0, "num_predict": 256},
        "messages": [{
            "role": "user",
            "content": prompt,
            "images": [encoded_image],
        }],
    }
    def request_and_parse(session: Any, deadline: float) -> dict[str, Any]:
        response = None
        try:
            response = session.post(
                f"{_OLLAMA_URL}/api/chat",
                json=payload,
                allow_redirects=False,
                stream=True,
                timeout=(
                    min(_OLLAMA_CONNECT_TIMEOUT, _OLLAMA_TIMEOUT),
                    min(_OLLAMA_READ_TIMEOUT, _OLLAMA_TIMEOUT),
                ),
            )
            if 300 <= response.status_code < 400:
                return _unavailable("Ollama", "The local Ollama API returned a redirect; it was not followed.")
            response.raise_for_status()

            response_bytes = bytearray()
            # One-byte iteration makes the absolute deadline observable even
            # if a peer continuously trickles a response body.
            for chunk in response.iter_content(chunk_size=1):
                if time.monotonic() >= deadline:
                    return _unavailable("Ollama", "The local visual analysis exceeded its overall deadline.")
                if chunk:
                    response_bytes.extend(chunk)
                    if len(response_bytes) > _MAX_OLLAMA_RESPONSE_BYTES:
                        return _unavailable("Ollama", "The local model response exceeded the size limit.")
            if time.monotonic() >= deadline:
                return _unavailable("Ollama", "The local visual analysis exceeded its overall deadline.")

            try:
                api_body = json.loads(response_bytes.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                return _unavailable("Ollama", "The Ollama API response was malformed JSON.")
            if not isinstance(api_body, dict):
                return _schema_unavailable("response", "dict", api_body, "", encoded_image)
            message = api_body.get("message", _MISSING)
            if not isinstance(message, dict):
                return _schema_unavailable("message", "dict", message, "", encoded_image)
            content = message.get("content", _MISSING)
            if not isinstance(content, str):
                return _schema_unavailable(
                    "message.content", "str", content, "", encoded_image,
                    "Visual analysis is unavailable.",
                )
            if not content.strip():
                return _schema_unavailable(
                    "message.content", "non-empty JSON string", content, content, encoded_image,
                    "Visual analysis is unavailable.",
                )
            try:
                body = json.loads(content)
            except json.JSONDecodeError:
                return _schema_unavailable(
                    "message.content", "JSON object", content, content, encoded_image,
                    "The content is not valid JSON.",
                )
            if not isinstance(body, dict):
                return _schema_unavailable(
                    "model response", "dict", body, content, encoded_image,
                )
            notes = body.get("observations", _MISSING)
            if notes is _MISSING:
                return _schema_unavailable(
                    "observations", "list[str]", notes, content, encoded_image,
                )
            if not isinstance(notes, list):
                return _schema_unavailable(
                    "observations", "list[str]", notes, content, encoded_image,
                )
            for index, note in enumerate(notes):
                if not isinstance(note, str):
                    return _schema_unavailable(
                        f"observations[{index}]", "str", note, content, encoded_image,
                    )
            limitations = body.get("limitations", _MISSING)
            if limitations is _MISSING:
                return _schema_unavailable(
                    "limitations", "str", limitations, content, encoded_image,
                )
            if not isinstance(limitations, str):
                return _schema_unavailable(
                    "limitations", "str", limitations, content, encoded_image,
                )

            observations = [note.strip()[:300] for note in notes if note.strip()]
            return {
                "status": "complete",
                "result_type": "inconclusive_result",
                "model": _MODEL,
                "observations": observations[:_MAX_VISUAL_NOTES],
                "limitations": limitations[:500],
                "risk_score_contribution": 0,
            }
        except requests.exceptions.Timeout:
            return _unavailable("Ollama", "The local visual analysis timed out.")
        except requests.exceptions.RequestException as exc:
            # Keep the endpoint and any response body out of the user-facing result.
            return _unavailable("Ollama", f"The local Ollama API could not be reached: {type(exc).__name__}.")
        except (ValueError, AttributeError, TypeError):
            return _unavailable("Ollama", "The local Ollama API returned an invalid response.")
        finally:
            if response is not None:
                response.close()

    # The worker lets analyze_file return by the absolute deadline even if a
    # peer keeps the connection active. Connect/read timeouts still bound
    # individual network operations; session.close() is best-effort cleanup.
    try:
        session = requests.Session()
        session.trust_env = False
    except (AttributeError, OSError):
        return _unavailable("Ollama", "Could not create a local HTTP session.")

    deadline = time.monotonic() + _OLLAMA_TIMEOUT
    result_queue: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=1)

    def worker() -> None:
        try:
            result_queue.put(request_and_parse(session, deadline))
        except Exception:
            result_queue.put(_unavailable("Ollama", "The local visual analysis failed unexpectedly."))
        finally:
            session.close()

    thread = threading.Thread(target=worker, name="ollama-forensics-request", daemon=True)
    thread.start()
    try:
        return result_queue.get(timeout=_OLLAMA_TIMEOUT)
    except queue.Empty:
        session.close()
        return _unavailable("Ollama", "The local visual analysis exceeded its overall deadline.")


def _findings(
    image: dict[str, Any],
    metadata: dict[str, Any],
    ocr: dict[str, Any],
    visual: dict[str, Any],
    risk_score: int,
) -> list[dict[str, str]]:
    findings: list[dict[str, str]] = [{
        "type": "confirmed_observation",
        "source": "Pillow",
        "message": (
            f"Decoded a valid {image['format']} image ({image['width']}×{image['height']}, "
            f"{image['size_bytes']} bytes)."
        ),
    }]

    editor_names = metadata.get("editing_software_indicators", [])
    unavailable = [
        f"{name}: {result.get('reason', 'analysis unavailable')}"
        for name, result in (("ExifTool", metadata), ("Tesseract", ocr), ("Ollama", visual))
        if result.get("status") != "complete"
    ]
    if editor_names:
        findings.append({
            "type": "suspicious_indicator",
            "source": "ExifTool",
            "message": (
                "Metadata names image-editing software ("
                + ", ".join(editor_names[:3])
                + "); this can reflect normal editing and does not establish forgery."
            ),
        })
    elif unavailable:
        findings.append({
            "type": "inconclusive_result",
            "source": "analysis_pipeline",
            "message": "Analysis is incomplete; no authenticity conclusion can be made from the available results.",
        })
    elif ocr.get("status") == "complete" and ocr.get("characters_detected", 0) > 0:
        findings.append({
            "type": "confirmed_observation",
            "source": "Tesseract",
            "message": f"OCR extracted {ocr['characters_detected']} characters; OCR text is not authenticity evidence by itself.",
        })
    elif metadata.get("status") == "complete":
        findings.append({
            "type": "confirmed_observation",
            "source": "ExifTool",
            "message": (
                "Metadata extraction completed. Missing or sparse metadata does not increase "
                "the risk score or establish image authenticity."
            ),
        })

    if unavailable:
        findings.append({
            "type": "unavailable_analysis",
            "source": "analysis_pipeline",
            "message": "; ".join(unavailable)[:700],
        })
    else:
        visual_notes = visual.get("observations", [])
        note = "No authenticity conclusion can be made from these automated checks."
        if visual_notes:
            note += " Model notes are unverified and do not affect the risk score: " + "; ".join(visual_notes[:2])[:300]
        findings.append({
            "type": "inconclusive_result",
            "source": "analysis_pipeline",
            "message": f"{note} Deterministic risk score: {risk_score}/100.",
        })

    return findings[:3]


def analyze_file(file_bytes: bytes) -> dict[str, Any]:
    """Analyze JPEG/PNG bytes locally and return a JSON-compatible report.

    Timeout settings (seconds) can be configured with
    ``FRANKENSTEIN_EXIFTOOL_TIMEOUT``, ``FRANKENSTEIN_TESSERACT_TIMEOUT``, and
    ``FRANKENSTEIN_OLLAMA_TIMEOUT``, ``FRANKENSTEIN_OLLAMA_CONNECT_TIMEOUT``,
    and ``FRANKENSTEIN_OLLAMA_READ_TIMEOUT``. The image pixel ceiling can be
    configured with ``FRANKENSTEIN_MAX_IMAGE_PIXELS``. The model and local API base URL can be
    configured with ``FRANKENSTEIN_OLLAMA_MODEL`` and
    ``FRANKENSTEIN_OLLAMA_URL``. The Ollama URL is restricted to local HTTP
    loopback addresses.
    """
    image = _validate_image(file_bytes)
    if image.get("status") != "complete":
        kind = "unavailable_analysis" if image.get("status") == "unavailable" else "inconclusive_result"
        return {
            "status": image.get("status", "invalid"),
            "risk_score": None,
            "assessment": "inconclusive",
            "findings": [{"type": kind, "source": "Pillow", "message": image.get("reason", "Image validation failed.")}, {
                "type": "inconclusive_result",
                "source": "analysis_pipeline",
                "message": "No tampering assessment was made because the image could not be validated.",
            }],
            "analysis": {"image": image, "metadata": None, "ocr": None, "visual": None},
        }

    temp_path: Path | None = None
    try:
        try:
            temp_path = _write_temp_image(bytes(file_bytes), image["format"])
        except OSError as exc:
            unavailable = _unavailable("temporary_file", f"Could not create a temporary image file: {exc}")
            metadata = dict(unavailable)
            ocr = dict(unavailable)
            visual = _visual_analysis(bytes(file_bytes))
        else:
            metadata = _extract_metadata(temp_path)
            ocr = _extract_ocr(temp_path)
            visual = _visual_analysis(bytes(file_bytes))

        # Deterministic and deliberately conservative: only an explicit
        # editing-software metadata tag contributes, and it is a weak cue.
        # Missing metadata, OCR content, and model output contribute zero.
        risk_score = min(100, 15 * len(metadata.get("editing_software_indicators", [])))
        if metadata.get("status") != "complete":
            risk_score = 0

        component_statuses = (metadata.get("status"), ocr.get("status"), visual.get("status"))
        status = "complete" if all(value == "complete" for value in component_statuses) else "partial"
        if metadata.get("status") != "complete":
            assessment = "inconclusive"
        elif risk_score > 0:
            assessment = "suspicious_indicator_present"
        else:
            assessment = "no_scored_indicator"
        return {
            "status": status,
            "risk_score": risk_score,
            "risk_score_method": "15 points per recognized editing-software metadata indicator, capped at 100; other evidence is not scored.",
            "assessment": assessment,
            "findings": _findings(image, metadata, ocr, visual, risk_score),
            "analysis": {
                "image": image,
                "metadata": metadata,
                "ocr": ocr,
                "visual": visual,
            },
        }
    finally:
        if temp_path is not None:
            try:
                temp_path.unlink(missing_ok=True)
            except OSError:
                # Best effort cleanup; do not turn an otherwise useful report
                # into an exception if the OS temporarily refuses deletion.
                pass
