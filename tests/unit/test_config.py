from __future__ import annotations

import pytest

from backend.config import (
    APP_NAME,
    APP_SLUG,
    DEFAULT_WORKERS,
    MAX_WORKERS_CAP,
    extension_to_format,
    format_to_media_type,
    format_to_pillow,
    normalize_color_schemes,
    normalize_format,
    normalize_pdf_layout,
    resolve_execution_settings,
    validate_http_url,
)


def test_brand_constants():
    assert APP_NAME == "Ambrotype"
    assert APP_SLUG == "ambrotype"


@pytest.mark.parametrize(
    ("mode", "workers", "expected"),
    [
        ("single", 8, ("single", 1)),
        ("SINGLE", 4, ("single", 1)),
        ("multi", 0, ("multi", 1)),
        ("multi", -5, ("multi", 1)),
        ("multi", 4, ("multi", 4)),
        ("multi", 99, ("multi", MAX_WORKERS_CAP)),
        ("multi", "invalid", ("multi", DEFAULT_WORKERS)),
        ("other", 3, ("multi", 3)),
    ],
)
def test_resolve_execution_settings(mode, workers, expected):
    assert resolve_execution_settings(mode, workers) == expected


@pytest.mark.parametrize(
    "valid_url",
    [
        "https://example.com",
        "http://localhost:3000/dashboard",
        "http://127.0.0.1:8080",
        "  https://sub.domain.org/path?x=1  ",
    ],
)
def test_validate_http_url_accepts_valid(valid_url):
    assert validate_http_url(valid_url) == valid_url.strip()


@pytest.mark.parametrize(
    "invalid_url",
    [
        "",
        "example.com",
        "ftp://example.com",
        "javascript:alert(1)",
        "http://",
        "https:///no-host",
    ],
)
def test_validate_http_url_rejects_invalid(invalid_url):
    with pytest.raises(ValueError):
        validate_http_url(invalid_url)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("png", "png"),
        ("PNG", "png"),
        (".png", "png"),
        ("jpg", "jpg"),
        ("JPEG", "jpg"),
        (".jpeg", "jpg"),
        ("webp", "webp"),
    ],
)
def test_normalize_format_valid(raw, expected):
    assert normalize_format(raw) == expected


@pytest.mark.parametrize("bad", ["", "gif", "bmp", "tiff", "svg"])
def test_normalize_format_invalid(bad):
    with pytest.raises(ValueError):
        normalize_format(bad)


def test_format_helpers():
    assert format_to_pillow("png") == "PNG"
    assert format_to_pillow("jpg") == "JPEG"
    assert format_to_pillow("webp") == "WEBP"
    assert format_to_media_type("png") == "image/png"
    assert format_to_media_type("jpg") == "image/jpeg"
    assert format_to_media_type("webp") == "image/webp"
    assert extension_to_format("01_home.png") == "png"
    assert extension_to_format("01_home.JPEG") == "jpg"
    assert extension_to_format("01_home.webp") == "webp"
    assert extension_to_format("notes.txt") is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, ["light"]),
        ([], ["light"]),
        (["light"], ["light"]),
        (["DARK"], ["dark"]),
        (["light", "dark", "light"], ["light", "dark"]),
        (["dark", "light"], ["dark", "light"]),
    ],
)
def test_normalize_color_schemes_valid(raw, expected):
    assert normalize_color_schemes(raw) == expected


def test_normalize_color_schemes_invalid():
    with pytest.raises(ValueError):
        normalize_color_schemes(["sepia"])


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("pages", "pages"),
        ("PAGES", "pages"),
        ("contact", "contact"),
        (" Contact ", "contact"),
    ],
)
def test_normalize_pdf_layout_valid(raw, expected):
    assert normalize_pdf_layout(raw) == expected


def test_normalize_pdf_layout_invalid():
    with pytest.raises(ValueError):
        normalize_pdf_layout("grid")
