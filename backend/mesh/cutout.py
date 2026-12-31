import io
import os
import sys

import numpy as np
from PIL import Image, ImageFilter, ImageOps, UnidentifiedImageError

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reconstruct import foreground, report


def box(values, radius):
    image = Image.fromarray(values.astype(np.float32), mode="F")
    pad = np.pad(np.asarray(image), radius + 1, mode="edge").cumsum(0).cumsum(1)
    size = 2 * radius + 1
    total = pad[size:, size:] - pad[:-size, size:] - pad[size:, :-size] + pad[:-size, :-size]
    return total[: values.shape[0], : values.shape[1]] / size**2


def refine(image, alpha):
    guide = np.asarray(image.convert("L"), dtype=np.float64) / 255
    mask = np.asarray(alpha, dtype=np.float64) / 255
    radius = max(4, round(max(image.size) / 90))
    mean_g, mean_m = box(guide, radius), box(mask, radius)
    slope = (box(guide * mask, radius) - mean_g * mean_m) / (box(guide**2, radius) - mean_g**2 + 1e-4)
    offset = mean_m - slope * mean_g
    result = box(slope, radius) * guide + box(offset, radius)
    result = np.clip((result - 0.12) / 0.76, 0, 1)
    return Image.fromarray(np.round(result * 255).astype(np.uint8))


def cutout(segmenter, output):
    report(0.1, "Reading the image")
    try:
        with Image.open(io.BytesIO(sys.stdin.buffer.read()), formats=["JPEG", "PNG", "WEBP"]) as photo:
            image = ImageOps.exif_transpose(photo).convert("RGBA")
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise ValueError("Could not read this image. Use a PNG, JPEG or WebP file.") from exc
    image.thumbnail((3072, 3072), Image.Resampling.LANCZOS)
    report(0.35, "Finding the subject")
    alpha = foreground(image, segmenter)
    report(0.75, "Refining the edges")
    image.putalpha(refine(image, alpha))
    with open(output, "xb") as stream:
        image.save(stream, "PNG")


if __name__ == "__main__":
    try:
        cutout(*sys.argv[1:])
    except ValueError as error:
        sys.exit(str(error))
