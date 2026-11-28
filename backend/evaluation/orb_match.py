"""Offline ORB feature matching prototype for image-pair comparison.

This module is intentionally separate from the production API. A positive
result means that the pair contains a sufficiently large, geometrically
consistent local feature overlap under this configuration. It does not prove
authenticity, malicious editing, or that the complete candidate derives from
the complete reference.
"""

from __future__ import annotations

import io
import warnings
from dataclasses import asdict, dataclass
from typing import Any

try:
    import cv2
    import numpy as np
except ImportError:  # Allow discovery and diagnostics when OpenCV is unavailable.
    cv2 = None  # type: ignore[assignment]
    np = None  # type: ignore[assignment]

try:
    from PIL import Image, UnidentifiedImageError
except ImportError:
    Image = None  # type: ignore[assignment,misc]

    class UnidentifiedImageError(Exception):
        """Fallback exception when Pillow is unavailable."""


@dataclass(frozen=True)
class ORBConfig:
    """Explicit detector and geometric-verification thresholds."""

    nfeatures: int = 2000
    scale_factor: float = 1.2
    pyramid_levels: int = 8
    ratio_test: float = 0.75
    ransac_reprojection_threshold: float = 3.0
    ransac_max_iterations: int = 2000
    ransac_confidence: float = 0.995
    min_good_matches: int = 12
    min_inliers: int = 10
    min_inlier_ratio: float = 0.35
    min_spatial_coverage: float = 0.01
    max_image_bytes: int = 50 * 1024 * 1024
    max_image_pixels: int = 40_000_000


DEFAULT_CONFIG = ORBConfig()

LIMITATIONS = [
    "A positive result indicates local visual overlap only; it does not establish authenticity or intent.",
    "For a crop, the verified region can be only a small part of the reference; the rest of the candidate is not authenticated.",
    "Repeated patterns, low texture, blur, heavy compression, occlusion, and strong perspective changes can cause false or missed matches.",
    "A single homography approximates a planar projective transform and may not describe 3D scenes or non-rigid changes.",
    "The prototype needs reference image bytes or retained descriptors plus keypoint coordinates; SHA-256 and pHash alone are insufficient.",
]


def _empty_metrics() -> dict[str, Any]:
    return {
        "original_keypoint_count": None,
        "candidate_keypoint_count": None,
        "good_match_count": None,
        "inlier_count": None,
        "inlier_ratio": None,
        "match_coverage": {
            "original_inlier_keypoint_fraction": None,
            "candidate_inlier_keypoint_fraction": None,
            "original_inlier_hull_area_fraction": None,
            "candidate_inlier_hull_area_fraction": None,
        },
    }


def _result(
    status: str,
    reason: str,
    *,
    relationship_found: bool | None = False,
    metrics: dict[str, Any] | None = None,
    diagnostics: dict[str, Any] | None = None,
    config: ORBConfig = DEFAULT_CONFIG,
) -> dict[str, Any]:
    return {
        "status": status,
        "relationship_found": relationship_found,
        "metrics": metrics if metrics is not None else _empty_metrics(),
        "thresholds": asdict(config),
        "reason": reason,
        "diagnostics": diagnostics or {},
        "limitations": list(LIMITATIONS),
    }


def _decode_gray(image_bytes: bytes, config: ORBConfig, label: str):
    if not isinstance(image_bytes, (bytes, bytearray, memoryview)):
        raise ValueError(f"{label} input must be bytes-like.")
    if not image_bytes:
        raise ValueError(f"{label} image is empty.")
    if len(image_bytes) > config.max_image_bytes:
        raise ValueError(f"{label} image exceeds the {config.max_image_bytes}-byte limit.")

    if Image is not None:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(image_bytes)) as image:
                    width, height = image.size
                    if width <= 0 or height <= 0 or width * height > config.max_image_pixels:
                        raise ValueError(
                            f"{label} image dimensions exceed the {config.max_image_pixels}-pixel limit."
                        )
        except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError,
                Image.DecompressionBombWarning) as exc:
            raise ValueError(f"{label} image could not be decoded safely: {type(exc).__name__}.") from None

    encoded = np.frombuffer(image_bytes, dtype=np.uint8)
    decoded = cv2.imdecode(encoded, cv2.IMREAD_GRAYSCALE)
    if decoded is None:
        raise ValueError(f"{label} image could not be decoded by OpenCV.")
    height, width = decoded.shape[:2]
    if width <= 0 or height <= 0 or width * height > config.max_image_pixels:
        raise ValueError(f"{label} image dimensions exceed the {config.max_image_pixels}-pixel limit.")
    return decoded


def _hull_area_fraction(points, width: int, height: int) -> float:
    if len(points) < 3 or width <= 0 or height <= 0:
        return 0.0
    hull = cv2.convexHull(np.asarray(points, dtype=np.float32).reshape(-1, 1, 2))
    area = float(cv2.contourArea(hull))
    return round(min(1.0, max(0.0, area / float(width * height))), 6)


def match_images_orb(
    reference_bytes: bytes,
    candidate_bytes: bytes,
    config: ORBConfig = DEFAULT_CONFIG,
) -> dict[str, Any]:
    """Measure local ORB correspondence and RANSAC homography consistency.

    Args:
        reference_bytes: Bytes for the registered/reference image.
        candidate_bytes: Bytes for the image being compared.
        config: Explicit ORB, Lowe-ratio, RANSAC, coverage, and size thresholds.

    Returns a JSON-compatible result. ``relationship_found`` describes only
    this local geometric test and must not be used as an authenticity verdict.
    """
    if cv2 is None or np is None:
        return _result(
            "unavailable",
            "OpenCV and NumPy are required for ORB matching but are unavailable in this Python environment.",
            relationship_found=None,
            diagnostics={"component": "dependency", "missing": [
                name for name, module in (("cv2", cv2), ("numpy", np)) if module is None
            ]},
            config=config,
        )
    if not 0.0 < config.ratio_test < 1.0:
        return _result("invalid", "ratio_test must be between 0 and 1.", config=config)
    if config.nfeatures <= 0 or config.min_good_matches < 4 or config.min_inliers < 4:
        return _result("invalid", "Feature and match-count thresholds are invalid.", config=config)

    try:
        reference = _decode_gray(reference_bytes, config, "Reference")
        candidate = _decode_gray(candidate_bytes, config, "Candidate")
    except ValueError as exc:
        return _result("invalid", str(exc), diagnostics={"component": "image_decode"}, config=config)

    try:
        detector = cv2.ORB_create(
            nfeatures=config.nfeatures,
            scaleFactor=config.scale_factor,
            nlevels=config.pyramid_levels,
        )
        reference_keypoints, reference_descriptors = detector.detectAndCompute(reference, None)
        candidate_keypoints, candidate_descriptors = detector.detectAndCompute(candidate, None)
        reference_keypoints = reference_keypoints or []
        candidate_keypoints = candidate_keypoints or []
        metrics = _empty_metrics()
        metrics["original_keypoint_count"] = len(reference_keypoints)
        metrics["candidate_keypoint_count"] = len(candidate_keypoints)
        metrics["good_match_count"] = 0
        metrics["inlier_count"] = 0
        metrics["inlier_ratio"] = 0.0
        metrics["match_coverage"] = {
            "original_inlier_keypoint_fraction": 0.0,
            "candidate_inlier_keypoint_fraction": 0.0,
            "original_inlier_hull_area_fraction": 0.0,
            "candidate_inlier_hull_area_fraction": 0.0,
        }

        if reference_descriptors is None or candidate_descriptors is None:
            return _result(
                "complete",
                "No usable ORB descriptors were found in one or both images.",
                relationship_found=False,
                metrics=metrics,
                diagnostics={"component": "feature_detection", "detail": "empty_descriptors"},
                config=config,
            )

        matcher = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=False)
        pairs = matcher.knnMatch(reference_descriptors, candidate_descriptors, k=2)
        ratio_passed = [
            first for pair in pairs if len(pair) >= 2
            for first, second in [pair[:2]]
            if first.distance < config.ratio_test * second.distance
        ]
        # Enforce one-to-one keypoint correspondence before RANSAC. Keep the
        # lowest-distance match when repeated texture maps to the same point.
        unique_matches = []
        used_reference: set[int] = set()
        used_candidate: set[int] = set()
        for match in sorted(ratio_passed, key=lambda item: item.distance):
            if match.queryIdx in used_reference or match.trainIdx in used_candidate:
                continue
            used_reference.add(match.queryIdx)
            used_candidate.add(match.trainIdx)
            unique_matches.append(match)

        metrics["good_match_count"] = len(unique_matches)
        if len(unique_matches) < 4:
            return _result(
                "complete",
                "Fewer than four unique ratio-test matches; a homography cannot be estimated.",
                relationship_found=False,
                metrics=metrics,
                diagnostics={
                    "component": "matching",
                    "ratio_test_passed_count": len(ratio_passed),
                    "unique_match_count": len(unique_matches),
                },
                config=config,
            )

        source_points = np.float32([reference_keypoints[m.queryIdx].pt for m in unique_matches]).reshape(-1, 1, 2)
        target_points = np.float32([candidate_keypoints[m.trainIdx].pt for m in unique_matches]).reshape(-1, 1, 2)
        homography, inlier_mask = cv2.findHomography(
            source_points,
            target_points,
            cv2.RANSAC,
            config.ransac_reprojection_threshold,
            maxIters=config.ransac_max_iterations,
            confidence=config.ransac_confidence,
        )
        if homography is None or inlier_mask is None:
            return _result(
                "complete",
                "RANSAC did not find a geometrically consistent homography.",
                relationship_found=False,
                metrics=metrics,
                diagnostics={"component": "ransac", "detail": "homography_not_found"},
                config=config,
            )

        inlier_flags = inlier_mask.ravel().astype(bool).tolist()
        inlier_matches = [match for match, keep in zip(unique_matches, inlier_flags) if keep]
        inlier_count = len(inlier_matches)
        inlier_ratio = inlier_count / len(unique_matches) if unique_matches else 0.0
        reference_inlier_indices = {match.queryIdx for match in inlier_matches}
        candidate_inlier_indices = {match.trainIdx for match in inlier_matches}
        reference_inlier_points = [reference_keypoints[index].pt for index in reference_inlier_indices]
        candidate_inlier_points = [candidate_keypoints[index].pt for index in candidate_inlier_indices]
        reference_height, reference_width = reference.shape[:2]
        candidate_height, candidate_width = candidate.shape[:2]
        reference_area_coverage = _hull_area_fraction(reference_inlier_points, reference_width, reference_height)
        candidate_area_coverage = _hull_area_fraction(candidate_inlier_points, candidate_width, candidate_height)
        reference_point_coverage = len(reference_inlier_indices) / len(reference_keypoints) if reference_keypoints else 0.0
        candidate_point_coverage = len(candidate_inlier_indices) / len(candidate_keypoints) if candidate_keypoints else 0.0

        metrics.update({
            "inlier_count": inlier_count,
            "inlier_ratio": round(inlier_ratio, 6),
            "match_coverage": {
                "original_inlier_keypoint_fraction": round(reference_point_coverage, 6),
                "candidate_inlier_keypoint_fraction": round(candidate_point_coverage, 6),
                "original_inlier_hull_area_fraction": reference_area_coverage,
                "candidate_inlier_hull_area_fraction": candidate_area_coverage,
            },
        })
        found = (
            len(unique_matches) >= config.min_good_matches
            and inlier_count >= config.min_inliers
            and inlier_ratio >= config.min_inlier_ratio
            and reference_area_coverage >= config.min_spatial_coverage
            and candidate_area_coverage >= config.min_spatial_coverage
        )
        reason = (
            "A local geometrically consistent overlap met the configured thresholds. "
            "This does not validate image regions outside the inlier overlap."
            if found else
            "The measured matches did not meet all configured count, inlier, ratio, and spatial-coverage thresholds."
        )
        return _result(
            "complete",
            reason,
            relationship_found=found,
            metrics=metrics,
            diagnostics={
                "component": "orb_ransac",
                "ratio_test_passed_count": len(ratio_passed),
                "unique_match_count": len(unique_matches),
                "homography_found": True,
                "ransac_reprojection_threshold_pixels": config.ransac_reprojection_threshold,
            },
            config=config,
        )
    except cv2.error as exc:
        return _result(
            "unavailable",
            "OpenCV could not complete the feature-matching operation.",
            relationship_found=None,
            diagnostics={"component": "opencv", "error_type": type(exc).__name__},
            config=config,
        )
