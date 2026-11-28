"""Generate a deterministic image-transformation set and measure pHash matches.

This standalone experiment mirrors the project's ImageHash pHash path
(8x8 hash, 4x high-frequency input, median threshold) using Pillow only. It
does not import or change the verification pipeline.
"""

from __future__ import annotations

import csv
import hashlib
import io
import math
import platform
import statistics
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageOps


HERE = Path(__file__).resolve().parent
FIXTURES = HERE / "fixtures"
HASH_SIZE = 8
HIGHFREQ_FACTOR = 4
THRESHOLD = 10


def make_original() -> Image.Image:
    """Build a fixed synthetic scene with no external files or random inputs."""
    width, height = 512, 384
    image = Image.new("RGB", (width, height), (226, 231, 224))
    draw = ImageDraw.Draw(image)

    # Deterministic broad bands and grid marks provide a repeatable texture.
    for y in range(height):
        shade = 226 - int(18 * y / (height - 1))
        draw.line((0, y, width, y), fill=(shade, shade + 5, shade - 2))
    for x in range(0, width, 32):
        draw.line((x, 0, x, height), fill=(205, 211, 205), width=1)
    for y in range(0, height, 32):
        draw.line((0, y, width, y), fill=(205, 211, 205), width=1)

    draw.rectangle((38, 42, 208, 185), fill=(38, 116, 155), outline=(20, 55, 70), width=5)
    draw.ellipse((280, 48, 438, 206), fill=(236, 159, 55), outline=(95, 54, 20), width=5)
    draw.polygon([(45, 320), (175, 205), (270, 320)], fill=(50, 137, 91))
    draw.polygon([(185, 320), (327, 185), (478, 320)], fill=(72, 103, 74))
    draw.rectangle((330, 238, 443, 335), fill=(183, 66, 68), outline=(75, 25, 30), width=4)
    draw.ellipse((347, 254, 426, 333), fill=(245, 220, 111), outline=(75, 25, 30), width=3)
    draw.line((22, 354, 487, 354), fill=(37, 43, 42), width=7)
    return image


def make_unrelated_checkerboard() -> Image.Image:
    image = Image.new("RGB", (512, 384), (245, 245, 245))
    draw = ImageDraw.Draw(image)
    tile = 24
    for y in range(0, 384, tile):
        for x in range(0, 512, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                draw.rectangle((x, y, x + tile - 1, y + tile - 1), fill=(15, 35, 150))
    draw.ellipse((170, 80, 340, 250), fill=(255, 210, 0), outline=(0, 0, 0), width=8)
    return image


def make_unrelated_bands() -> Image.Image:
    image = Image.new("RGB", (512, 384), (25, 25, 45))
    draw = ImageDraw.Draw(image)
    for index in range(9):
        top = 20 + index * 39
        color = ((35 + index * 17) % 256, (205 - index * 13) % 256, (90 + index * 19) % 256)
        draw.rounded_rectangle((28 + index * 9, top, 475 - index * 7, top + 22), radius=9, fill=color)
    draw.polygon([(255, 45), (295, 150), (405, 155), (315, 220), (345, 330),
                  (255, 265), (165, 330), (195, 220), (105, 155), (215, 150)],
                 fill=(230, 50, 180))
    return image


def solve_linear(matrix: list[list[float]], vector: list[float]) -> list[float]:
    """Solve a small dense linear system by Gaussian elimination."""
    augmented = [row[:] + [value] for row, value in zip(matrix, vector)]
    size = len(vector)
    for col in range(size):
        pivot = max(range(col, size), key=lambda row: abs(augmented[row][col]))
        if abs(augmented[pivot][col]) < 1e-12:
            raise ValueError("Perspective transform is singular.")
        augmented[col], augmented[pivot] = augmented[pivot], augmented[col]
        scale = augmented[col][col]
        augmented[col] = [item / scale for item in augmented[col]]
        for row in range(size):
            if row == col:
                continue
            factor = augmented[row][col]
            augmented[row] = [a - factor * b for a, b in zip(augmented[row], augmented[col])]
    return [augmented[row][-1] for row in range(size)]


def perspective_coefficients(width: int, height: int) -> tuple[float, ...]:
    """Return Pillow output-to-input coefficients for a mild perspective warp."""
    destination = [
        (18.0, 12.0),
        (width - 24.0, 2.0),
        (width - 4.0, height - 18.0),
        (4.0, height - 2.0),
    ]
    source = [(0.0, 0.0), (width - 1.0, 0.0),
              (width - 1.0, height - 1.0), (0.0, height - 1.0)]
    matrix: list[list[float]] = []
    vector: list[float] = []
    for (u, v), (x, y) in zip(destination, source):
        matrix.append([u, v, 1.0, 0.0, 0.0, 0.0, -x * u, -x * v])
        vector.append(x)
        matrix.append([0.0, 0.0, 0.0, u, v, 1.0, -y * u, -y * v])
        vector.append(y)
    return tuple(solve_linear(matrix, vector))


def generate_variants() -> list[tuple[str, str, bytes]]:
    FIXTURES.mkdir(parents=True, exist_ok=True)
    original = make_original()
    unrelated_a = make_unrelated_checkerboard()
    unrelated_b = make_unrelated_bands()

    variants: list[tuple[str, str, bytes]] = []

    def add(name: str, category: str, image: Image.Image, fmt: str = "PNG", **save_options) -> None:
        path = FIXTURES / f"{name.lower()}.{fmt.lower()}"
        image.save(path, format=fmt, **save_options)
        variants.append((name, category, path.read_bytes()))

    add("Original", "reference", original)
    add("Resized_75pct", "representation", original.resize((384, 288), Image.Resampling.LANCZOS))
    for quality in (95, 75, 40, 15):
        add(f"JPEG_quality_{quality}", "representation", original, "JPEG", quality=quality, subsampling=0)
    add("PNG_to_JPEG_quality_85", "representation", original, "JPEG", quality=85, subsampling=0)

    moderate = original.crop((64, 48, 448, 336))
    aggressive = original.crop((160, 120, 352, 264))
    add("Moderate_crop_56pct_area", "benign_crop", moderate)
    add("Aggressive_crop_14pct_area", "benign_crop", aggressive)

    bordered = ImageOps.expand(original, border=40, fill=(247, 247, 244))
    add("Added_border_40px", "representation", bordered)

    frame = Image.new("RGB", (700, 560), (62, 66, 72))
    draw = ImageDraw.Draw(frame)
    draw.rounded_rectangle((36, 34, 664, 524), radius=16, fill=(245, 245, 242))
    draw.rectangle((36, 34, 664, 82), fill=(37, 40, 45))
    screenshot_image = original.resize((560, 420), Image.Resampling.LANCZOS)
    frame.paste(screenshot_image, (70, 100))
    draw.rectangle((70, 100, 630, 520), outline=(24, 24, 24), width=3)
    add("Screenshot_frame", "representation_context", frame)

    adjusted = ImageEnhance.Contrast(ImageEnhance.Brightness(original).enhance(1.04)).enhance(1.07)
    add("Slight_brightness_contrast", "benign_adjustment", adjusted)

    warped = original.transform(
        original.size,
        Image.Transform.PERSPECTIVE,
        perspective_coefficients(*original.size),
        resample=Image.Resampling.BICUBIC,
        fillcolor=(240, 240, 236),
    )
    add("Mild_perspective_warp", "geometric_transform", warped)

    manipulated = original.copy()
    draw = ImageDraw.Draw(manipulated)
    cx, cy, outer, inner = 250, 205, 62, 27
    star = []
    for point in range(10):
        angle = -math.pi / 2 + point * math.pi / 5
        radius = outer if point % 2 == 0 else inner
        star.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    draw.polygon(star, fill=(255, 0, 220), outline=(20, 0, 20))
    draw.ellipse((cx - 12, cy - 12, cx + 12, cy + 12), fill=(0, 255, 255))
    add("Inserted_magenta_star", "content_manipulation", manipulated)

    removed = original.copy()
    ImageDraw.Draw(removed).rectangle((321, 230, 451, 341), fill=(205, 210, 203))
    add("Removed_lower_right_object", "content_removal", removed)

    add("Unrelated_checkerboard", "unrelated_negative", unrelated_a)
    add("Unrelated_bands_star", "unrelated_negative", unrelated_b)
    return variants


def imagehash_phash(image: Image.Image) -> str:
    """Pure-Python equivalent of ImageHash.phash(image, hash_size=8)."""
    size = HASH_SIZE * HIGHFREQ_FACTOR
    gray = image.convert("L").resize((size, size), Image.Resampling.LANCZOS)
    pixels = [[float(gray.getpixel((x, y))) for x in range(size)] for y in range(size)]
    cosines = [
        [math.cos(math.pi * (2 * position + 1) * frequency / (2 * size))
         for position in range(size)]
        for frequency in range(size)
    ]

    # scipy.fftpack.dct(type=2, norm=None) uses a common factor of 2 per axis;
    # that scale does not affect the median-thresholded bit pattern.
    vertical = [[
        2.0 * sum(pixels[y][x] * cosines[k][y] for y in range(size))
        for x in range(size)
    ] for k in range(size)]
    dct = [[
        2.0 * sum(vertical[y][x] * cosines[k][x] for x in range(size))
        for k in range(size)
    ] for y in range(size)]

    low = [dct[y][x] for y in range(HASH_SIZE) for x in range(HASH_SIZE)]
    median = statistics.median(low)
    bits = [value > median for value in low]
    packed = []
    for offset in range(0, len(bits), 8):
        byte = 0
        for bit_index, value in enumerate(bits[offset:offset + 8]):
            if value:
                byte |= 1 << (7 - bit_index)
        packed.append(f"{byte:02x}")
    return "".join(packed)


def hamming(a: str, b: str) -> int:
    return (int(a, 16) ^ int(b, 16)).bit_count()


def main() -> None:
    variants = generate_variants()
    rows = []
    original_bytes = variants[0][2]
    with Image.open(FIXTURES / "original.png") as original_image:
        original_hash = imagehash_phash(original_image.convert("RGB"))
    original_sha = hashlib.sha256(original_bytes).hexdigest()

    for name, category, data in variants:
        with Image.open(io.BytesIO(data)) as image:
            phash = imagehash_phash(image.convert("RGB"))
        sha_equal = hashlib.sha256(data).hexdigest() == original_sha
        distance = hamming(original_hash, phash)
        similarity = round(max(0.0, 1.0 - distance / (HASH_SIZE * HASH_SIZE)) * 100.0, 2)
        rows.append({
            "variant": name,
            "category": category,
            "sha256_matches_original": str(sha_equal).lower(),
            "phash": phash,
            "hamming_distance": distance,
            "similarity_percent": f"{similarity:.2f}",
            "candidate_at_threshold_10": str(distance <= THRESHOLD).lower(),
        })

    csv_path = HERE / "results.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    report_path = HERE / "results.md"
    with report_path.open("w", encoding="utf-8") as output:
        output.write("# Controlled pHash transformation evaluation\n\n")
        output.write(f"Threshold: Hamming distance ≤ {THRESHOLD} bits. Hash size: {HASH_SIZE}×{HASH_SIZE} ({HASH_SIZE * HASH_SIZE} bits).\n\n")
        output.write("| Variant | Category | SHA-256 equal | Hamming | Similarity % | Candidate? |\n")
        output.write("|---|---|---:|---:|---:|---:|\n")
        for row in rows:
            output.write(
                f"| {row['variant']} | {row['category']} | {row['sha256_matches_original']} "
                f"| {row['hamming_distance']} | {row['similarity_percent']} "
                f"| {row['candidate_at_threshold_10']} |\n"
            )
        unrelated_hits = [
            row["variant"] for row in rows
            if row["category"] == "unrelated_negative" and row["candidate_at_threshold_10"] == "true"
        ]
        related_misses = [
            row["variant"] for row in rows
            if row["category"] not in {"reference", "unrelated_negative"}
            and row["candidate_at_threshold_10"] == "false"
        ]
        manipulation_row = next(row for row in rows if row["category"] == "content_manipulation")
        output.write("\n## Observed threshold outcomes\n\n")
        output.write("Unrelated-negative candidates: " + (", ".join(unrelated_hits) if unrelated_hits else "none in these controls") + ".\n\n")
        output.write("Known related variants outside the threshold: " + (", ".join(related_misses) if related_misses else "none") + ".\n\n")
        output.write(
            f"The inserted-object example has distance {manipulation_row['hamming_distance']} "
            f"and candidate={manipulation_row['candidate_at_threshold_10']}. A candidate result "
            "does not establish whether the visible change is harmless or manipulative.\n\n"
        )
        output.write("\n## Reproducibility\n\n")
        output.write(f"Generated with Python {platform.python_version()} and Pillow {Image.__version__}. All sources are drawn in code; no random seed or downloaded asset is used.\n\n")
        output.write("pHash uses a pure-Python implementation of the standard ImageHash 8×8 pHash transform (32×32 grayscale LANCZOS input, 2D type-II DCT, median threshold). The local checkout does not include `backend/hashing.py` or the `imagehash` dependency, so the project runtime function could not be called directly. Compare this reference implementation against the integrated project implementation before using the measurements as release evidence.\n\n")
        output.write("`fixtures/` contains the generated PNG/JPEG bytes used for the measurements. SHA-256 is computed over each saved file's exact bytes. Similarity is `max(0, 1 - distance/64) × 100`; it is not a probability.\n")

    print(f"Created {len(rows)} variants under {FIXTURES}")
    print(f"Wrote {csv_path} and {report_path}")
    for row in rows:
        print(f"{row['variant']:<32} sha={row['sha256_matches_original']:<5} "
              f"dist={row['hamming_distance']:>2} sim={row['similarity_percent']:>6}% "
              f"candidate={row['candidate_at_threshold_10']}")


if __name__ == "__main__":
    main()
