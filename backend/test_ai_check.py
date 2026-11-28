"""Isolated regression tests for the local image-forensics safeguards."""

import base64
import json
import time
from pathlib import Path
from types import SimpleNamespace

from PIL import Image

import ai_check


def _jpeg_bytes(width=2, height=2):
    from io import BytesIO

    image_data = BytesIO()
    Image.new("RGB", (width, height), color="white").save(image_data, format="JPEG")
    return image_data.getvalue()


class FakeResponse:
    def __init__(self, status_code=200, body=b""):
        self.status_code = status_code
        self.body = body
        self.closed = False

    def raise_for_status(self):
        return None

    def iter_content(self, chunk_size=1):
        for offset in range(0, len(self.body), chunk_size):
            if self.closed:
                return
            yield self.body[offset : offset + chunk_size]

    def close(self):
        self.closed = True


class FakeSession:
    def __init__(self, response):
        self.response = response
        self.trust_env = True
        self.calls = []

    def post(self, *args, **kwargs):
        self.calls.append((args, kwargs))
        return self.response

    def close(self):
        self.response.close()


def _use_session(monkeypatch, response):
    session = FakeSession(response)
    monkeypatch.setattr(ai_check.requests, "Session", lambda: session)
    # Keep HTTP/schema tests independent from Pillow preprocessing.
    monkeypatch.setattr(ai_check, "_prepare_ollama_image", lambda image_bytes: image_bytes)
    return session


def _extract_metadata_from_record(monkeypatch, record):
    completed = SimpleNamespace(
        returncode=0,
        stdout=json.dumps([record]),
        stderr="",
    )
    monkeypatch.setattr(ai_check.subprocess, "run", lambda *args, **kwargs: completed)
    return ai_check._extract_metadata(Path("mock-image.jpg"))


def test_jpeg_and_png_software_tags_are_recognized(monkeypatch):
    jpeg = _extract_metadata_from_record(monkeypatch, {"EXIF:Software": "Adobe Photoshop 25.0 (Windows)"})
    png = _extract_metadata_from_record(monkeypatch, {"PNG:Software": "GIMP 3.0.2"})

    assert jpeg["editing_software_indicators"] == ["Adobe Photoshop"]
    assert jpeg["editing_software_evidence"] == [{
        "application": "Adobe Photoshop", "tags": ["EXIF:Software"],
    }]
    assert png["editing_software_indicators"] == ["GIMP"]
    assert png["editing_software_evidence"] == [{
        "application": "GIMP", "tags": ["PNG:Software"],
    }]


def test_creator_tool_and_processing_software_tags_are_recognized(monkeypatch):
    creator_tool = _extract_metadata_from_record(monkeypatch, {
        "XMP-xmp:CreatorTool": "Adobe Lightroom Classic 14.0",
    })
    processing = _extract_metadata_from_record(monkeypatch, {
        "EXIF:ProcessingSoftware": "Capture One 23",
    })

    assert creator_tool["editing_software_indicators"] == ["Adobe Lightroom"]
    assert creator_tool["editing_software_evidence"][0]["tags"] == ["XMP-xmp:CreatorTool"]
    assert processing["editing_software_indicators"] == ["Capture One"]
    assert processing["editing_software_evidence"][0]["tags"] == ["EXIF:ProcessingSoftware"]


def test_supported_editor_names_are_recognized_as_whole_values(monkeypatch):
    expected = {
        "Adobe Photoshop 26.1": "Adobe Photoshop",
        "Adobe Lightroom": "Adobe Lightroom",
        "Adobe Illustrator 2025": "Adobe Illustrator",
        "GIMP": "GIMP",
        "Canva": "Canva",
        "Affinity Photo 2.5": "Affinity Photo",
        "Capture One Pro 23": "Capture One",
        "Pixlr X": "Pixlr",
        "Snapseed": "Snapseed",
        "Picsart": "Picsart",
        "Krita 5.2": "Krita",
        "Inkscape 1.4": "Inkscape",
        "Paint.NET 5.1": "Paint.NET",
    }
    for raw_value, application in expected.items():
        result = _extract_metadata_from_record(monkeypatch, {"XMP-xmp:CreatorTool": raw_value})
        assert result["editing_software_indicators"] == [application], raw_value


def test_unrelated_software_and_creator_identity_are_not_indicators(monkeypatch):
    result = _extract_metadata_from_record(monkeypatch, {
        "EXIF:Software": "Nikon firmware",
        "XMP-xmp:CreatorTool": "family-photo-final.jpg",
        "XMP-dc:Creator": ["Jane Doe", "A person who uses Photoshop"],
        "XMP-dc:Description": "Canva Photoshop export notes",
        "EXIF:Make": "Canon",
    })

    assert result["editing_software_indicators"] == []
    assert result["editing_software_evidence"] == []


def test_list_and_structured_software_metadata_are_handled_and_deduplicated(monkeypatch):
    result = _extract_metadata_from_record(monkeypatch, {
        "EXIF:Software": ["Adobe Photoshop 25.0", "Adobe Photoshop 25.0"],
        "XMP-xmp:CreatorTool": {"value": "Photoshop CC 2024"},
        "XMP-xmpMM:History": [{"SoftwareAgent": "Adobe Photoshop 25.0"}],
    })

    assert result["editing_software_indicators"] == ["Adobe Photoshop"]
    assert result["editing_software_evidence"] == [{
        "application": "Adobe Photoshop",
        "tags": [
            "EXIF:Software",
            "XMP-xmp:CreatorTool",
            "XMP-xmpMM:History[0].SoftwareAgent",
        ],
    }]


def test_missing_and_malformed_metadata_are_reported_safely(monkeypatch):
    missing = _extract_metadata_from_record(monkeypatch, {})
    assert missing["status"] == "complete"
    assert missing["metadata_present"] is False
    assert missing["editing_software_indicators"] == []

    malformed = SimpleNamespace(returncode=0, stdout='{"not": "an ExifTool list"}', stderr="")
    monkeypatch.setattr(ai_check.subprocess, "run", lambda *args, **kwargs: malformed)
    failed = ai_check._extract_metadata(Path("mock-image.jpg"))
    assert failed["status"] == "unavailable"
    assert "invalid metadata structure" in failed["reason"]


def test_ocr_and_visual_observations_do_not_independently_increase_score(monkeypatch, tmp_path):
    monkeypatch.setattr(ai_check, "_write_temp_image", lambda *args: tmp_path / "unused.jpg")
    monkeypatch.setattr(ai_check, "_extract_metadata", lambda path: {
        "status": "complete",
        "metadata_present": False,
        "field_count": 0,
        "selected_fields": {},
        "editing_software_indicators": [],
        "editing_software_evidence": [],
    })
    monkeypatch.setattr(ai_check, "_extract_ocr", lambda path: {
        "status": "complete", "text": "ALERT: SAMPLE", "truncated": False,
        "characters_detected": 13,
    })
    monkeypatch.setattr(ai_check, "_visual_analysis", lambda image: {
        "status": "complete", "observations": ["Visible dark overlay"],
        "limitations": "Visual observation only.", "risk_score_contribution": 0,
    })

    report = ai_check.analyze_file(_jpeg_bytes())

    assert report["risk_score"] == 0
    assert report["assessment"] == "no_scored_indicator"
    assert report["analysis"]["ocr"]["text"] == "ALERT: SAMPLE"
    assert report["analysis"]["visual"]["observations"] == ["Visible dark overlay"]


def test_metadata_score_remains_one_weak_cue_per_distinct_application(monkeypatch, tmp_path):
    monkeypatch.setattr(ai_check, "_write_temp_image", lambda *args: tmp_path / "unused.jpg")
    monkeypatch.setattr(ai_check, "_extract_metadata", lambda path: {
        "status": "complete",
        "metadata_present": True,
        "field_count": 2,
        "selected_fields": {},
        "editing_software_indicators": ["Adobe Photoshop"],
        "editing_software_evidence": [{
            "application": "Adobe Photoshop", "tags": ["EXIF:Software", "XMP-xmp:CreatorTool"],
        }],
    })
    monkeypatch.setattr(ai_check, "_extract_ocr", lambda path: {
        "status": "complete", "text": "Recognized words", "truncated": False,
        "characters_detected": 15,
    })
    monkeypatch.setattr(ai_check, "_visual_analysis", lambda image: {
        "status": "complete", "observations": ["Possible visual anomaly"],
        "limitations": "Unverified model observation.", "risk_score_contribution": 0,
    })

    report = ai_check.analyze_file(_jpeg_bytes())

    assert report["risk_score"] == 15
    assert report["risk_score_method"].startswith("15 points per recognized editing-software metadata indicator")
    assert "does not establish forgery" in report["findings"][1]["message"]


def test_ollama_redirect_is_unavailable_and_never_followed(monkeypatch):
    response = FakeResponse(status_code=302)
    session = _use_session(monkeypatch, response)

    result = ai_check._visual_analysis(b"image")

    assert result["status"] == "unavailable"
    assert "redirect" in result["reason"].lower()
    assert len(session.calls) == 1
    assert session.calls[0][1]["allow_redirects"] is False
    assert session.calls[0][1]["stream"] is True


def test_image_over_pixel_limit_is_rejected_before_decode(monkeypatch):
    monkeypatch.setattr(ai_check, "_MAX_IMAGE_PIXELS", 15)

    def verify_must_not_run(self):
        raise AssertionError("Pillow verify must not run for oversized images")

    monkeypatch.setattr(Image.Image, "verify", verify_must_not_run)

    result = ai_check._validate_image(_jpeg_bytes(width=4, height=4))

    assert result["status"] == "invalid"
    assert "16 pixels" in result["reason"]
    assert "maximum of 15 pixels" in result["reason"]


def test_ollama_schema_is_validated_and_model_notes_do_not_score(monkeypatch):
    malformed_envelope = json.dumps({"message": {"content": "not model JSON"}}).encode()
    _use_session(monkeypatch, FakeResponse(body=malformed_envelope))
    malformed_json = ai_check._visual_analysis(b"image")

    assert malformed_json["status"] == "unavailable"
    assert "not valid JSON" in malformed_json["reason"]

    malformed_model_json = json.dumps({"observations": [7], "limitations": "uncertain"})
    envelope = json.dumps({"message": {"content": malformed_model_json}}).encode()
    session = _use_session(monkeypatch, FakeResponse(body=envelope))

    malformed = ai_check._visual_analysis(b"image")

    assert malformed["status"] == "unavailable"
    assert malformed["diagnostics"]["field"] == "observations[0]"
    assert malformed["diagnostics"]["received_type"] == "int"
    assert session.calls[0][1]["allow_redirects"] is False

    valid_model_json = json.dumps({"observations": ["possible seam"], "limitations": "visual cue only"})
    valid_envelope = json.dumps({"message": {"content": valid_model_json}}).encode()
    valid_session = _use_session(monkeypatch, FakeResponse(body=valid_envelope))
    valid = ai_check._visual_analysis(b"image")

    assert valid["status"] == "complete"
    assert valid["result_type"] == "inconclusive_result"
    assert valid["risk_score_contribution"] == 0
    assert valid["observations"] == ["possible seam"]
    request_args, request_kwargs = valid_session.calls[0]
    payload = request_kwargs["json"]
    assert request_args[0] == "http://127.0.0.1:11434/api/chat"
    assert payload["model"] == "qwen3.5:2b"
    assert payload["think"] is False
    assert payload["keep_alive"] == "30m"
    assert "think" not in payload["options"]
    assert payload["format"] == {
        "type": "object",
        "properties": {
            "observations": {"type": "array", "items": {"type": "string"}},
            "limitations": {"type": "string"},
        },
        "required": ["observations", "limitations"],
        "additionalProperties": False,
    }
    prompt = payload["messages"][0]["content"]
    assert "JSON only" in prompt
    assert "empty observations array" in prompt
    assert '"limitations":"Visual cues alone cannot establish authenticity."' in prompt
    assert payload["messages"][0]["images"] == [base64.b64encode(b"image").decode("ascii")]
    assert request_kwargs["timeout"] == (3.0, 40.0)

    invalid_schema_envelope = json.dumps({"message": {"content": malformed_model_json}}).encode()
    _use_session(monkeypatch, FakeResponse(body=invalid_schema_envelope))
    monkeypatch.setattr(ai_check, "_extract_metadata", lambda path: {
        "status": "complete",
        "metadata_present": False,
        "field_count": 0,
        "selected_fields": {},
        "editing_software_indicators": [],
    })
    monkeypatch.setattr(ai_check, "_extract_ocr", lambda path: {
        "status": "complete", "text": "", "truncated": False, "characters_detected": 0,
    })
    report = ai_check.analyze_file(_jpeg_bytes())

    assert report["status"] == "partial"
    assert report["analysis"]["visual"]["status"] == "unavailable"
    assert report["risk_score"] == 0


def test_schema_rejects_wrong_types_and_missing_fields(monkeypatch):
    invalid_outputs = [
        ({"observations": [], "limitations": None}, "limitations", "NoneType"),
        ({"observations": None, "limitations": ""}, "observations", "NoneType"),
        ({"observations": ["ok", 4], "limitations": ""}, "observations[1]", "int"),
        ({"limitations": ""}, "observations", "missing"),
        ({"observations": []}, "limitations", "missing"),
    ]
    for model_output, expected_field, expected_received in invalid_outputs:
        content = json.dumps(model_output)
        envelope = json.dumps({"message": {"content": content}}).encode()
        _use_session(monkeypatch, FakeResponse(body=envelope))

        result = ai_check._visual_analysis(b"image")

        assert result["status"] == "unavailable"
        assert result["diagnostics"]["field"] == expected_field
        assert result["diagnostics"]["received_type"] == expected_received
        assert "response_excerpt" in result["diagnostics"]


def test_schema_error_excerpt_is_bounded_escaped_and_redacts_image_data(monkeypatch):
    image_bytes = b"image" * 30
    encoded_image = base64.b64encode(image_bytes).decode("ascii")
    raw_model_content = json.dumps({
        "observations": [],
        "limitations": None,
        "extra": encoded_image,
    })
    envelope = json.dumps({"message": {"content": raw_model_content}}).encode()
    _use_session(monkeypatch, FakeResponse(body=envelope))

    result = ai_check._visual_analysis(image_bytes)
    excerpt = result["diagnostics"]["response_excerpt"]

    assert result["status"] == "unavailable"
    assert len(excerpt) <= 250
    assert encoded_image not in excerpt
    assert "redacted" in excerpt


def test_empty_content_does_not_fall_back_to_thinking(monkeypatch):
    envelope = json.dumps({
        "message": {
            "content": "",
            "thinking": "This must not be treated as the answer.",
        },
    }).encode()
    _use_session(monkeypatch, FakeResponse(body=envelope))

    result = ai_check._visual_analysis(b"image")

    assert result["status"] == "unavailable"
    assert "message.content" in result["reason"]
    assert "non-empty JSON string" in result["reason"]
    assert "thinking" not in result


def test_ollama_timeout_defaults_preserve_overall_deadline():
    assert ai_check._OLLAMA_CONNECT_TIMEOUT == 3.0
    assert ai_check._OLLAMA_READ_TIMEOUT == 75.0
    assert ai_check._OLLAMA_TIMEOUT == 40.0


def test_ollama_image_is_normalized_to_bounded_rgb_jpeg(monkeypatch):
    from io import BytesIO

    source = BytesIO()
    Image.new("RGBA", (1600, 800), color=(20, 40, 60, 120)).save(source, format="PNG")
    original_normalizer = ai_check._prepare_ollama_image
    monkeypatch.setattr(ai_check, "_prepare_ollama_image", original_normalizer)
    valid_content = json.dumps({"observations": [], "limitations": "Visual review only."})
    envelope = json.dumps({"message": {"content": valid_content}}).encode()
    session = _use_session(monkeypatch, FakeResponse(body=envelope))
    monkeypatch.setattr(ai_check, "_prepare_ollama_image", original_normalizer)

    result = ai_check._visual_analysis(source.getvalue())

    assert result["status"] == "complete"
    encoded = session.calls[0][1]["json"]["messages"][0]["images"][0]
    normalized_bytes = base64.b64decode(encoded)
    with Image.open(BytesIO(normalized_bytes)) as normalized:
        assert normalized.format == "JPEG"
        assert normalized.mode == "RGB"
        assert normalized.size == (1024, 512)


def test_temp_image_is_removed_after_analysis(monkeypatch):
    written_paths = []
    write_temp_image = ai_check._write_temp_image

    def record_temp_image(file_bytes, image_format):
        path = write_temp_image(file_bytes, image_format)
        written_paths.append(path)
        return path

    monkeypatch.setattr(ai_check, "_write_temp_image", record_temp_image)
    monkeypatch.setattr(ai_check, "_extract_metadata", lambda path: {
        "status": "complete", "editing_software_indicators": [],
    })
    monkeypatch.setattr(ai_check, "_extract_ocr", lambda path: {
        "status": "complete", "text": "", "characters_detected": 0,
    })
    monkeypatch.setattr(ai_check, "_visual_analysis", lambda image: {
        "status": "complete", "observations": [], "limitations": "Mocked.",
    })

    report = ai_check.analyze_file(_jpeg_bytes())

    assert report["status"] == "complete"
    assert len(written_paths) == 1
    assert not written_paths[0].exists()


def test_ollama_total_deadline_stops_continuous_response(monkeypatch):
    monkeypatch.setattr(ai_check, "_OLLAMA_TIMEOUT", 0.08)
    monkeypatch.setattr(ai_check, "_OLLAMA_READ_TIMEOUT", 0.03)

    class TrickleResponse(FakeResponse):
        def iter_content(self, chunk_size=1):
            while not self.closed:
                time.sleep(0.005)
                if not self.closed:
                    yield b"x"

    _use_session(monkeypatch, TrickleResponse(body=b""))
    started = time.monotonic()

    result = ai_check._visual_analysis(b"image")
    elapsed = time.monotonic() - started

    assert result["status"] == "unavailable"
    assert "deadline" in result["reason"].lower()
    assert elapsed < 0.5
