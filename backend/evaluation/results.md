# Controlled pHash transformation evaluation

Threshold: Hamming distance ≤ 10 bits. Hash size: 8×8 (64 bits).

| Variant | Category | SHA-256 equal | Hamming | Similarity % | Candidate? |
|---|---|---:|---:|---:|---:|
| Original | reference | true | 0 | 100.00 | true |
| Resized_75pct | representation | false | 0 | 100.00 | true |
| JPEG_quality_95 | representation | false | 0 | 100.00 | true |
| JPEG_quality_75 | representation | false | 0 | 100.00 | true |
| JPEG_quality_40 | representation | false | 0 | 100.00 | true |
| JPEG_quality_15 | representation | false | 2 | 96.88 | true |
| PNG_to_JPEG_quality_85 | representation | false | 0 | 100.00 | true |
| Moderate_crop_56pct_area | benign_crop | false | 18 | 71.88 | false |
| Aggressive_crop_14pct_area | benign_crop | false | 34 | 46.88 | false |
| Added_border_40px | representation | false | 12 | 81.25 | false |
| Screenshot_frame | representation_context | false | 20 | 68.75 | false |
| Slight_brightness_contrast | benign_adjustment | false | 0 | 100.00 | true |
| Mild_perspective_warp | geometric_transform | false | 4 | 93.75 | true |
| Inserted_magenta_star | content_manipulation | false | 4 | 93.75 | true |
| Removed_lower_right_object | content_removal | false | 6 | 90.62 | true |
| Unrelated_checkerboard | unrelated_negative | false | 24 | 62.50 | false |
| Unrelated_bands_star | unrelated_negative | false | 38 | 40.62 | false |

## Observed threshold outcomes

Unrelated-negative candidates: none in these controls.

Known related variants outside the threshold: Moderate_crop_56pct_area, Aggressive_crop_14pct_area, Added_border_40px, Screenshot_frame.

The inserted-object example has distance 4 and candidate=true. A candidate result does not establish whether the visible change is harmless or manipulative.


## Reproducibility

Generated with Python 3.15.2 and Pillow 13.0.0. All sources are drawn in code; no random seed or downloaded asset is used.

pHash uses a pure-Python implementation of the standard ImageHash 8×8 pHash transform (32×32 grayscale LANCZOS input, 2D type-II DCT, median threshold). The local checkout does not include `backend/hashing.py` or the `imagehash` dependency, so the project runtime function could not be called directly. Compare this reference implementation against the integrated project implementation before using the measurements as release evidence.

`fixtures/` contains the generated PNG/JPEG bytes used for the measurements. SHA-256 is computed over each saved file's exact bytes. Similarity is `max(0, 1 - distance/64) × 100`; it is not a probability.
