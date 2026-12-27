from __future__ import annotations

import os
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

APP_NAME = "Ambrotype"
APP_SLUG = "ambrotype"
APP_TAGLINE = "Local glass-plate web capture & MCP server."

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
FRONTEND_DIR = REPO_ROOT / "frontend"
ASSETS_DIR = REPO_ROOT / "assets"

MAX_WORKERS_CAP = 8


def _resolve_default_workers() -> int:
    try:
        raw = int(os.environ.get("MAX_WORKERS", "4"))
    except ValueError:
        raw = 4
    return max(1, min(MAX_WORKERS_CAP, raw))


DEFAULT_WORKERS = _resolve_default_workers()

SCOPE_TO_MAX_PAGES: dict[str, int] = {
    "single": 1,
    "top50": 50,
    "all": 100,
}

ALLOWED_FORMATS: tuple[Literal["png", "jpg", "webp"], ...] = ("png", "jpg", "webp")
ALLOWED_COLOR_SCHEMES: tuple[Literal["light", "dark"], ...] = ("light", "dark")
ALLOWED_PDF_LAYOUTS: tuple[Literal["pages", "contact"], ...] = ("pages", "contact")
IMAGE_EXTENSIONS: tuple[str, ...] = (".png", ".jpg", ".jpeg", ".webp")

SKIP_ASSET_EXTENSIONS: frozenset[str] = frozenset(
    {
        ".pdf",
        ".zip",
        ".tar",
        ".gz",
        ".rar",
        ".7z",
        ".png",
        ".jpg",
        ".jpeg",
        ".webp",
        ".gif",
        ".svg",
        ".ico",
        ".bmp",
        ".tiff",
        ".avif",
        ".mp4",
        ".webm",
        ".mov",
        ".avi",
        ".mkv",
        ".mp3",
        ".wav",
        ".ogg",
        ".flac",
        ".m4a",
        ".css",
        ".js",
        ".mjs",
        ".map",
        ".json",
        ".xml",
        ".txt",
        ".csv",
        ".woff",
        ".woff2",
        ".ttf",
        ".otf",
        ".eot",
        ".doc",
        ".docx",
        ".xls",
        ".xlsx",
        ".ppt",
        ".pptx",
        ".dmg",
        ".exe",
        ".pkg",
    }
)

PAGE_LOAD_TIMEOUT = 30
PAGE_SETTLE_TIMEOUT = 8.0
SPA_HYDRATION_GRACE_SECONDS = 4.0
IMAGE_LOAD_TIMEOUT = 5.0
NETWORK_QUIET_SECONDS = 0.5
DOM_QUIET_SECONDS = 0.5
MAX_INFLIGHT_FOR_IDLE = 2
DISCOVER_PAGE_TIMEOUT = 15.0
READINESS_POLL_INTERVAL = 0.1
SCROLL_STEP_PX = 800
SCROLL_STEP_WAIT = 0.08
MAX_CAPTURE_HEIGHT = 16384
STALE_JOB_MAX_AGE_HOURS = 24


def resolve_execution_settings(
    execution_mode: str = "multi",
    max_workers: int = DEFAULT_WORKERS,
) -> tuple[Literal["single", "multi"], int]:
    normalized = str(execution_mode).strip().lower()
    if normalized == "single":
        return "single", 1
    try:
        workers_int = int(max_workers)
    except (TypeError, ValueError):
        workers_int = DEFAULT_WORKERS
    effective = max(1, min(MAX_WORKERS_CAP, workers_int))
    return "multi", effective


def validate_http_url(url: str) -> str:
    cleaned = str(url).strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(
            f"Invalid URL '{url}'. Provide a full URL starting with http:// or https:// (e.g., 'https://example.com')."
        )
    return cleaned


def normalize_format(fmt: str) -> Literal["png", "jpg", "webp"]:
    normalized = str(fmt or "").strip().lower().lstrip(".")
    if normalized == "jpeg":
        normalized = "jpg"
    if normalized == "png":
        return "png"
    if normalized == "jpg":
        return "jpg"
    if normalized == "webp":
        return "webp"
    raise ValueError(f"Unsupported format '{fmt}'. Allowed formats: {', '.join(ALLOWED_FORMATS)}.")


def format_to_pillow(fmt: Literal["png", "jpg", "webp"]) -> str:
    if fmt == "jpg":
        return "JPEG"
    if fmt == "webp":
        return "WEBP"
    return "PNG"


def format_to_media_type(fmt: Literal["png", "jpg", "webp"]) -> str:
    if fmt == "jpg":
        return "image/jpeg"
    if fmt == "webp":
        return "image/webp"
    return "image/png"


def extension_to_format(filename: str) -> Literal["png", "jpg", "webp"] | None:
    ext = Path(filename).suffix.lower()
    if ext == ".png":
        return "png"
    if ext in (".jpg", ".jpeg"):
        return "jpg"
    if ext == ".webp":
        return "webp"
    return None


def normalize_color_schemes(schemes: list[str] | tuple[str, ...] | None) -> list[Literal["light", "dark"]]:
    if not schemes:
        return ["light"]
    result: list[Literal["light", "dark"]] = []
    for raw in schemes:
        normalized = str(raw or "").strip().lower()
        if normalized == "light":
            value: Literal["light", "dark"] = "light"
        elif normalized == "dark":
            value = "dark"
        else:
            raise ValueError(
                f"Unsupported color scheme '{raw}'. Allowed schemes: {', '.join(ALLOWED_COLOR_SCHEMES)}."
            )
        if value not in result:
            result.append(value)
    return result or ["light"]


def normalize_pdf_layout(layout: str) -> Literal["pages", "contact"]:
    normalized = str(layout or "").strip().lower()
    if normalized == "pages":
        return "pages"
    if normalized == "contact":
        return "contact"
    raise ValueError(f"Unsupported PDF layout '{layout}'. Allowed layouts: {', '.join(ALLOWED_PDF_LAYOUTS)}.")
