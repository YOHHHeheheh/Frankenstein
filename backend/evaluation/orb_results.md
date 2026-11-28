# ORB local-feature evaluation

Thresholds: 12 good matches, 10 inliers, inlier ratio ≥ 0.35, and at least 1.0% spatial coverage in each image.

| Variant | Category | pHash candidate | ORB status | Relationship | Good | Inliers | Ratio | Original area | Candidate area | Elapsed ms |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| Original | reference | true | unavailable | None | None | None | None | None | None | 0.008 |
| Resized_75pct | representation | true | unavailable | None | None | None | None | None | None | 0.006 |
| JPEG_quality_95 | representation | true | unavailable | None | None | None | None | None | None | 0.004 |
| JPEG_quality_75 | representation | true | unavailable | None | None | None | None | None | None | 0.003 |
| JPEG_quality_40 | representation | true | unavailable | None | None | None | None | None | None | 0.003 |
| JPEG_quality_15 | representation | true | unavailable | None | None | None | None | None | None | 0.003 |
| PNG_to_JPEG_quality_85 | representation | true | unavailable | None | None | None | None | None | None | 0.003 |
| Moderate_crop_56pct_area | benign_crop | false | unavailable | None | None | None | None | None | None | 0.003 |
| Aggressive_crop_14pct_area | benign_crop | false | unavailable | None | None | None | None | None | None | 0.003 |
| Added_border_40px | representation | false | unavailable | None | None | None | None | None | None | 0.003 |
| Screenshot_frame | representation_context | false | unavailable | None | None | None | None | None | None | 0.003 |
| Slight_brightness_contrast | benign_adjustment | true | unavailable | None | None | None | None | None | None | 0.003 |
| Mild_perspective_warp | geometric_transform | true | unavailable | None | None | None | None | None | None | 0.004 |
| Inserted_magenta_star | content_manipulation | true | unavailable | None | None | None | None | None | None | 0.003 |
| Removed_lower_right_object | content_removal | true | unavailable | None | None | None | None | None | None | 0.003 |
| Unrelated_checkerboard | unrelated_negative | false | unavailable | None | None | None | None | None | None | 0.003 |
| Unrelated_bands_star | unrelated_negative | false | unavailable | None | None | None | None | None | None | 0.003 |

Elapsed time is recorded in `orb_results.csv`; unavailable timings measure only dependency detection.

## Execution limitation

At least one comparison could not run because OpenCV/NumPy was unavailable or an OpenCV error occurred. `orb_results.csv` records the component status and diagnostic for every fixture; unavailable rows are not ORB measurements.
