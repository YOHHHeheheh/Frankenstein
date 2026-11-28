"""Run the offline ORB prototype over the Task 3 fixture set."""

from __future__ import annotations

import csv
import json
import time
from pathlib import Path

from orb_match import DEFAULT_CONFIG, match_images_orb


HERE = Path(__file__).resolve().parent
FIXTURES = HERE / "fixtures"
PHASH_RESULTS = HERE / "results.csv"


def main() -> None:
    with PHASH_RESULTS.open(newline="", encoding="utf-8") as source:
        phash_rows = list(csv.DictReader(source))
    original_row = next(row for row in phash_rows if row["variant"] == "Original")
    original_path = FIXTURES / "original.png"
    original_bytes = original_path.read_bytes()
    rows = []

    # Include a self-match to make the positive control explicit.
    variants = [original_row] + [row for row in phash_rows if row["variant"] != "Original"]
    for variant in variants:
        path = original_path if variant["variant"] == "Original" else FIXTURES / (
            variant["variant"].lower() + (".jpeg" if variant["variant"].startswith("JPEG_") or
            variant["variant"].startswith("PNG_to_JPEG") else ".png")
        )
        candidate_bytes = path.read_bytes()
        started = time.perf_counter()
        result = match_images_orb(original_bytes, candidate_bytes, DEFAULT_CONFIG)
        elapsed_ms = (time.perf_counter() - started) * 1000
        metrics = result["metrics"]
        coverage = metrics["match_coverage"]
        rows.append({
            "variant": variant["variant"],
            "category": variant["category"],
            "phash_candidate_at_10": variant["candidate_at_threshold_10"],
            "orb_status": result["status"],
            "elapsed_ms": round(elapsed_ms, 3),
            "relationship_found": result["relationship_found"],
            "original_keypoint_count": metrics["original_keypoint_count"],
            "candidate_keypoint_count": metrics["candidate_keypoint_count"],
            "good_match_count": metrics["good_match_count"],
            "inlier_count": metrics["inlier_count"],
            "inlier_ratio": metrics["inlier_ratio"],
            "original_keypoint_coverage": coverage["original_inlier_keypoint_fraction"],
            "candidate_keypoint_coverage": coverage["candidate_inlier_keypoint_fraction"],
            "original_spatial_coverage": coverage["original_inlier_hull_area_fraction"],
            "candidate_spatial_coverage": coverage["candidate_inlier_hull_area_fraction"],
            "reason": result["reason"],
            "diagnostics": json.dumps(result["diagnostics"], sort_keys=True),
        })

    csv_path = HERE / "orb_results.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    markdown_path = HERE / "orb_results.md"
    with markdown_path.open("w", encoding="utf-8") as output:
        output.write("# ORB local-feature evaluation\n\n")
        output.write(
            f"Thresholds: {DEFAULT_CONFIG.min_good_matches} good matches, "
            f"{DEFAULT_CONFIG.min_inliers} inliers, inlier ratio ≥ {DEFAULT_CONFIG.min_inlier_ratio}, "
            f"and at least {DEFAULT_CONFIG.min_spatial_coverage:.1%} spatial coverage in each image.\n\n"
        )
        output.write("| Variant | Category | pHash candidate | ORB status | Relationship | Good | Inliers | Ratio | Original area | Candidate area | Elapsed ms |\n")
        output.write("|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|\n")
        for row in rows:
            output.write(
                f"| {row['variant']} | {row['category']} | {row['phash_candidate_at_10']} "
                f"| {row['orb_status']} | {row['relationship_found']} | {row['good_match_count']} "
                f"| {row['inlier_count']} | {row['inlier_ratio']} "
                f"| {row['original_spatial_coverage']} | {row['candidate_spatial_coverage']} | {row['elapsed_ms']} |\n"
            )
        output.write("\nElapsed time is recorded in `orb_results.csv`; unavailable timings measure only dependency detection.\n")
        if any(row["orb_status"] == "unavailable" for row in rows):
            output.write("\n## Execution limitation\n\n")
            output.write("At least one comparison could not run because OpenCV/NumPy was unavailable or an OpenCV error occurred. `orb_results.csv` records the component status and diagnostic for every fixture; unavailable rows are not ORB measurements.\n")
        else:
            output.write("\n## Interpretation\n\n")
            output.write("`relationship_found` reports a local geometric-overlap test only. For crop cases, inspect both images' spatial coverage: a positive local match does not validate non-overlapping content.\n")

    print(f"Wrote {csv_path} and {markdown_path}")
    for row in rows:
        print(f"{row['variant']:<32} status={row['orb_status']:<11} "
              f"relationship={row['relationship_found']} good={row['good_match_count']} "
              f"inliers={row['inlier_count']} reason={row['reason']}")


if __name__ == "__main__":
    main()
