from __future__ import annotations

import io
import os
import zipfile
from pathlib import Path
from typing import Literal

from PIL import Image

from backend.config import IMAGE_EXTENSIONS, extension_to_format, format_to_pillow


def validate_filename_and_resolve(output_dir: str, filename: str) -> Path:
    if (
        not filename
        or ".." in filename
        or "/" in filename
        or "\\" in filename
        or Path(filename).name != filename
    ):
        raise ValueError("Invalid filename.")

    base_dir = Path(output_dir).resolve()
    target = (base_dir / filename).resolve()
    if not target.is_relative_to(base_dir):
        raise ValueError("Invalid filename path.")
    return target


def encode_image_bytes(file_path: Path, target_format: Literal["png", "jpg", "webp"]) -> bytes:
    save_format = format_to_pillow(target_format)
    with Image.open(file_path) as img:
        if target_format == "jpg" and img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format=save_format)
        return buf.getvalue()


def convert_captured_images(
    png_paths: list[str],
    target_format: Literal["png", "jpg", "webp"],
) -> list[str]:
    if target_format == "png":
        return [p for p in png_paths if os.path.exists(p)]

    converted: list[str] = []
    save_format = format_to_pillow(target_format)
    for png_path in png_paths:
        if not os.path.exists(png_path):
            continue
        out_path = os.path.splitext(png_path)[0] + f".{target_format}"
        with Image.open(png_path) as img:
            if target_format == "jpg" and img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.save(out_path, format=save_format)
        try:
            os.remove(png_path)
        except OSError:
            pass
        converted.append(out_path)
    return converted


def dedupe_zip_name(candidate: str, seen: set[str]) -> str:
    if candidate not in seen:
        seen.add(candidate)
        return candidate
    stem = Path(candidate).stem
    suffix = Path(candidate).suffix
    counter = 2
    while True:
        alt = f"{stem}_{counter}{suffix}"
        if alt not in seen:
            seen.add(alt)
            return alt
        counter += 1


def build_zip_archive(
    output_dir: str,
    zip_path: str,
    target_format: Literal["png", "jpg", "webp"],
) -> int:
    count = 0
    seen_names: set[str] = set()
    base_dir = Path(output_dir)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zipf:
        for root, _, files in os.walk(base_dir):
            for filename in sorted(files):
                if not filename.lower().endswith(IMAGE_EXTENSIONS):
                    continue
                file_path = Path(root) / filename
                source_fmt = extension_to_format(filename)
                if source_fmt == target_format:
                    arcname = dedupe_zip_name(filename, seen_names)
                    zipf.write(file_path, arcname)
                else:
                    raw = encode_image_bytes(file_path, target_format)
                    arcname = dedupe_zip_name(f"{file_path.stem}.{target_format}", seen_names)
                    zipf.writestr(arcname, raw)
                count += 1
    return count


def image_sort_key(filename: str) -> tuple[int, str]:
    try:
        return int(filename.split("_", 1)[0]), filename
    except (ValueError, IndexError):
        return 999999, filename
