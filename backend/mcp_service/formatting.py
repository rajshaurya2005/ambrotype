from __future__ import annotations

import logging
import os
import tempfile
from typing import Any

from backend.config import (
    ALLOWED_COLOR_SCHEMES,
    ALLOWED_FORMATS,
    APP_SLUG,
    DEFAULT_WORKERS,
    IMAGE_EXTENSIONS,
    MAX_WORKERS_CAP,
    SCOPE_TO_MAX_PAGES,
)
from backend.state import job_store

logger = logging.getLogger(f"{APP_SLUG}.mcp")


def build_discover_response(
    *,
    start_url: str,
    scope: str,
    max_pages: int,
    execution_mode: str,
    max_workers: int,
    urls: list[str],
    elapsed_seconds: float,
) -> dict[str, Any]:
    return {
        "start_url": start_url,
        "scope": scope,
        "max_pages": max_pages,
        "execution_mode": execution_mode,
        "max_workers": max_workers,
        "count": len(urls),
        "elapsed_seconds": elapsed_seconds,
        "urls": urls,
    }


def build_capture_response(
    *,
    job_id: str,
    execution_mode: str,
    max_workers: int,
    fmt: str,
    output_dir: str,
    requested_count: int,
    saved_files: list[str],
    failed_pages: list[dict[str, str]],
    elapsed_seconds: float,
    color_schemes: list[str] | None = None,
) -> dict[str, Any]:
    return {
        "job_id": job_id,
        "status": "done",
        "execution_mode": execution_mode,
        "max_workers": max_workers,
        "color_schemes": list(color_schemes) if color_schemes else ["light"],
        "format": fmt,
        "output_dir": output_dir,
        "requested_count": requested_count,
        "captured_count": len(saved_files),
        "failed_count": len(failed_pages),
        "failed_pages": failed_pages,
        "elapsed_seconds": elapsed_seconds,
        "files": saved_files,
    }


def collect_capture_jobs() -> dict[str, Any]:
    jobs_by_id: dict[str, dict[str, Any]] = {}
    snapshot = job_store.list_capture_jobs()

    for jid, data in snapshot.items():
        out_dir = str(data.get("output_dir", ""))
        files: list[str] = []
        mtime = 0.0
        if out_dir and os.path.isdir(out_dir):
            try:
                files = sorted(
                    os.path.join(out_dir, f)
                    for f in os.listdir(out_dir)
                    if f.lower().endswith(IMAGE_EXTENSIONS)
                )
                mtime = os.path.getmtime(out_dir)
            except OSError:
                files = []
                mtime = 0.0
        jobs_by_id[jid] = {
            "job_id": jid,
            "status": data.get("status", "unknown"),
            "execution_mode": data.get("execution_mode", "multi"),
            "max_workers": data.get("max_workers", DEFAULT_WORKERS),
            "current": data.get("current", len(files)),
            "total": data.get("total", len(files)),
            "output_dir": out_dir,
            "file_count": len(files),
            "files": files[:50],
            "modified_time": mtime,
        }

    temp_root = tempfile.gettempdir()
    try:
        entries = list(os.scandir(temp_root))
    except OSError as exc:
        logger.warning("Unable to scan temp dir %s: %s", temp_root, exc)
        entries = []

    for entry in entries:
        try:
            if not entry.is_dir() or not entry.name.startswith("screenshots_"):
                continue
            jid = entry.name.removeprefix("screenshots_")
            if jid in jobs_by_id:
                continue
            files = sorted(
                os.path.join(entry.path, f)
                for f in os.listdir(entry.path)
                if f.lower().endswith(IMAGE_EXTENSIONS)
            )
            stat_mtime = entry.stat().st_mtime
        except OSError:
            continue

        jobs_by_id[jid] = {
            "job_id": jid,
            "status": "done" if files else "empty",
            "execution_mode": "unknown",
            "max_workers": None,
            "current": len(files),
            "total": len(files),
            "output_dir": entry.path,
            "file_count": len(files),
            "files": files[:50],
            "modified_time": stat_mtime,
        }

    sorted_jobs = sorted(jobs_by_id.values(), key=lambda j: j["modified_time"], reverse=True)[:25]
    for job in sorted_jobs:
        job.pop("modified_time", None)

    return {
        "total_jobs": len(jobs_by_id),
        "returned_jobs": len(sorted_jobs),
        "jobs": sorted_jobs,
    }


def build_engine_status_payload() -> dict[str, Any]:
    cpu_count = os.cpu_count() or 4
    recommended_multi = min(MAX_WORKERS_CAP, max(2, cpu_count // 2))
    return {
        "name": APP_SLUG,
        "status": "active",
        "cpu_count": cpu_count,
        "default_workers": DEFAULT_WORKERS,
        "max_workers_cap": MAX_WORKERS_CAP,
        "recommended_multi_workers": recommended_multi,
        "supported_scopes": list(SCOPE_TO_MAX_PAGES.keys()),
        "supported_formats": list(ALLOWED_FORMATS),
        "supported_color_schemes": list(ALLOWED_COLOR_SCHEMES),
        "transports": ["streamable-http", "stdio"],
        "threading_guidance": {
            "single": (
                "Forces 1 headless Chrome worker. Best for strict rate limits, low-memory machines, "
                "or debugging JS-heavy pages deterministically."
            ),
            "multi": (
                f"Runs 1..{MAX_WORKERS_CAP} parallel headless Chrome workers (default {DEFAULT_WORKERS}). "
                "Best for fast multi-page discovery and batch screenshot capture."
            ),
        },
    }
