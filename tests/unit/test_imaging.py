from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest
from PIL import Image

from backend.services.imaging import (
    build_zip_archive,
    convert_captured_images,
    dedupe_zip_name,
    encode_image_bytes,
    image_sort_key,
    validate_filename_and_resolve,
)
from tests.conftest import make_sample_png


def test_validate_filename_and_resolve_blocks_traversal(tmp_path: Path):
    sample = make_sample_png(tmp_path / "01_index.png")
    resolved = validate_filename_and_resolve(str(tmp_path), "01_index.png")
    assert resolved == sample.resolve()

    for bad_name in ("", "../secret.png", "sub/file.png", "sub\\file.png", ".."):
        with pytest.raises(ValueError):
            validate_filename_and_resolve(str(tmp_path), bad_name)

    outside = tmp_path.parent / "outside_test_target.png"
    outside.write_bytes(b"outside")
    symlink = tmp_path / "link.png"
    symlink.symlink_to(outside)
    try:
        with pytest.raises(ValueError):
            validate_filename_and_resolve(str(tmp_path), "link.png")
    finally:
        outside.unlink(missing_ok=True)


def test_encode_image_bytes_converts_rgba_to_jpg_and_webp(tmp_path: Path):
    src = make_sample_png(tmp_path / "01_alpha.png", mode="RGBA")

    jpg_bytes = encode_image_bytes(src, "jpg")
    with Image.open(io.BytesIO(jpg_bytes)) as img:
        assert img.format == "JPEG"
        assert img.mode == "RGB"

    webp_bytes = encode_image_bytes(src, "webp")
    with Image.open(io.BytesIO(webp_bytes)) as img:
        assert img.format == "WEBP"


def test_convert_captured_images_replaces_png_for_webp(tmp_path: Path):
    src = make_sample_png(tmp_path / "01_page.png")
    converted = convert_captured_images([str(src)], "webp")
    assert len(converted) == 1
    out = Path(converted[0])
    assert out.suffix == ".webp"
    assert out.is_file()
    assert not src.exists()


def test_dedupe_zip_name():
    seen: set[str] = set()
    assert dedupe_zip_name("01_home.webp", seen) == "01_home.webp"
    assert dedupe_zip_name("01_home.webp", seen) == "01_home_2.webp"
    assert dedupe_zip_name("01_home.webp", seen) == "01_home_3.webp"


def test_build_zip_archive_converts_and_skips_non_images(tmp_path: Path):
    out_dir = tmp_path / "job"
    make_sample_png(out_dir / "01_home.png")
    make_sample_png(out_dir / "02_about.png")
    (out_dir / "notes.txt").write_text("ignore", encoding="utf-8")

    zip_path = tmp_path / "export.zip"
    count = build_zip_archive(str(out_dir), str(zip_path), "webp")
    assert count == 2
    with zipfile.ZipFile(zip_path, "r") as zf:
        names = sorted(zf.namelist())
        assert names == ["01_home.webp", "02_about.webp"]
        with Image.open(io.BytesIO(zf.read("01_home.webp"))) as img:
            assert img.format == "WEBP"


def test_image_sort_key():
    files = ["10_ten.png", "02_two.png", "misc.png", "01_one.png"]
    assert sorted(files, key=image_sort_key) == ["01_one.png", "02_two.png", "10_ten.png", "misc.png"]
