from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import urldefrag, urlparse, urlunparse

import tldextract

from backend.config import SKIP_ASSET_EXTENSIONS


def normalize_url(url: str) -> str:
    try:
        clean_href, _ = urldefrag(str(url).strip())
        if not clean_href:
            return ""
        parsed = urlparse(clean_href)
        scheme = parsed.scheme.lower()
        hostname = parsed.hostname
        if scheme not in ("http", "https") or not hostname:
            return ""
        port = parsed.port
    except ValueError:
        return ""

    host_part = f"[{hostname}]" if ":" in hostname else hostname
    if port is not None and not ((scheme == "http" and port == 80) or (scheme == "https" and port == 443)):
        netloc = f"{host_part}:{port}"
    else:
        netloc = host_part

    path = parsed.path or "/"
    if path != "/":
        path = path.rstrip("/") or "/"

    return urlunparse((scheme, netloc, path, parsed.params, parsed.query, ""))


def extract_domain_key(url: str) -> str:
    try:
        parsed = urlparse(url)
    except ValueError:
        return ""
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return ""
    extracted = tldextract.extract(url)
    if not extracted.suffix:
        return parsed.netloc.lower()
    return f"{extracted.domain}.{extracted.suffix}".lower()


def is_skippable_asset(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except ValueError:
        return True
    suffix = Path(parsed.path.lower()).suffix
    return suffix in SKIP_ASSET_EXTENSIONS


def url_to_filename(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.strip("/")
    if not path:
        return "index"
    clean_path = re.sub(r"[^a-zA-Z0-9\-_]", "_", path)
    clean_path = re.sub(r"_+", "_", clean_path)
    return clean_path[:60]


def is_blank_href(href: str) -> bool:
    lower = (href or "").strip().lower()
    return lower in ("", "about:blank", "data:,")
