from __future__ import annotations

import pytest

from backend.crawler.errors import PageLoadError
from backend.crawler.url_utils import (
    extract_domain_key,
    is_blank_href,
    is_skippable_asset,
    normalize_url,
    url_to_filename,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("https://example.com/about/#team", "https://example.com/about"),
        ("HTTP://example.com:80/docs/", "http://example.com/docs"),
        ("https://example.com:443/", "https://example.com/"),
        ("http://localhost:3000/app/", "http://localhost:3000/app"),
        ("http://127.0.0.1:8080/api?a=1#hash", "http://127.0.0.1:8080/api?a=1"),
        ("ftp://example.com/file", ""),
        ("mailto:test@example.com", ""),
        ("", ""),
    ],
)
def test_normalize_url(raw, expected):
    assert normalize_url(raw) == expected


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://docs.example.com/guide", "example.com"),
        ("https://example.com/pricing", "example.com"),
        ("http://localhost:3000/page", "localhost:3000"),
        ("http://127.0.0.1:8000/status", "127.0.0.1:8000"),
        ("http://192.168.1.25:5173/", "192.168.1.25:5173"),
        ("ftp://example.com", ""),
    ],
)
def test_extract_domain_key(url, expected):
    assert extract_domain_key(url) == expected


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://example.com/report.pdf", True),
        ("https://example.com/assets/logo.PNG", True),
        ("https://example.com/static/app.js", True),
        ("https://example.com/styles/main.css", True),
        ("https://example.com/fonts/inter.woff2", True),
        ("https://example.com/docs/intro", False),
        ("https://example.com/", False),
    ],
)
def test_is_skippable_asset(url, expected):
    assert is_skippable_asset(url) is expected


def test_url_to_filename():
    assert url_to_filename("https://example.com/") == "index"
    assert url_to_filename("https://example.com") == "index"
    assert url_to_filename("https://example.com/blog/2026/hello world!") == "blog_2026_hello_world_"
    long_path = "a" * 100
    assert len(url_to_filename(f"https://example.com/{long_path}")) == 60


def test_is_blank_href():
    assert is_blank_href("")
    assert is_blank_href("about:blank")
    assert is_blank_href("DATA:,")
    assert not is_blank_href("https://example.com")


def test_page_load_error_attributes():
    err = PageLoadError("HTTP 500 error", category="http_error")
    assert str(err) == "HTTP 500 error"
    assert err.reason == "HTTP 500 error"
    assert err.category == "http_error"
