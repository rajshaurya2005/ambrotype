"""Screenshot Pro MCP Server.

Exposes full-page website discovery and screenshot capture tools over the
Model Context Protocol (MCP) using the official Python MCP SDK (`MCPServer`).

Supports:
- Streamable HTTP transport (mounted inside `backend/api.py` at `/mcp`)
- Stdio transport (`python -m backend.mcp_server` or `python /abs/path/to/backend/mcp_server.py`)

IMPORTANT: Never print to stdout in this module so JSON-RPC over stdio is never corrupted.
"""

from __future__ import annotations

import logging
import os
import sys
import tempfile
import time
import uuid
from pathlib import Path
from typing import Annotated, Any, Literal

import anyio
from PIL import Image
from pydantic import Field
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

# Ensure repo root is importable when invoked directly (e.g. `python /abs/path/to/backend/mcp_server.py`)
BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend import crawler as crawler_app  # noqa: E402
from backend.config import (  # noqa: E402
    ALLOWED_FORMATS,
    DEFAULT_WORKERS,
    IMAGE_EXTENSIONS,
    MAX_WORKERS_CAP,
    SCOPE_TO_MAX_PAGES,
    format_to_pillow,
    normalize_format,
    resolve_execution_settings,
    validate_http_url,
)
from backend.state import job_store  # noqa: E402

# Configure logging strictly to stderr (never stdout)
logging.basicConfig(
    stream=sys.stderr,
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("screenshot-pro.mcp")


def _convert_captured_images(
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


mcp = MCPServer(
    name="screenshot-pro",
    title="Screenshot Pro",
    description=(
        "Local headless-Chrome website discovery and full-page screenshot capture engine "
        "with configurable single-threaded and multi-threaded execution."
    ),
    instructions=(
        "Use `get_engine_status` to inspect local CPU capacity and threading guidance. "
        "Use `discover_site_pages` first to crawl internal links of a website, then pass "
        "the desired URLs to `capture_page_screenshots`. Use `execution_mode='single'` "
        "for rate-limited or JS-heavy sites, and `execution_mode='multi'` (up to 8 workers) "
        "for fast parallel crawling and capture. Use `list_capture_jobs` to inspect recent jobs."
    ),
)


@mcp.tool(
    annotations=ToolAnnotations(
        title="Discover Site Pages",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        open_world_hint=True,
    )
)
async def discover_site_pages(
    url: Annotated[
        str,
        Field(description="Starting website URL including scheme (e.g., 'https://example.com')."),
    ],
    scope: Annotated[
        Literal["single", "top50", "all"],
        Field(description="Discovery limit: 'single' (1 page), 'top50' (up to 50 pages), or 'all' (up to 100 pages)."),
    ] = "top50",
    execution_mode: Annotated[
        Literal["single", "multi"],
        Field(description="Threading mode: 'single' forces 1 browser worker; 'multi' runs parallel workers."),
    ] = "multi",
    max_workers: Annotated[
        int,
        Field(ge=1, le=MAX_WORKERS_CAP, description="Maximum parallel browser workers (1-8) when execution_mode='multi'."),
    ] = DEFAULT_WORKERS,
) -> dict[str, Any]:
    """Crawl a website breadth-first to discover internal page URLs.

    Returns the discovered URLs, total count, effective threading configuration, and elapsed time.
    """
    validated_url = validate_http_url(url)
    max_pages = SCOPE_TO_MAX_PAGES.get(scope, 50)
    mode, effective_workers = resolve_execution_settings(execution_mode, max_workers)

    started = time.perf_counter()
    try:
        urls = await anyio.to_thread.run_sync(
            lambda: crawler_app.discover_pages(
                validated_url,
                max_pages=max_pages,
                progress_callback=None,
                max_workers=effective_workers,
            )
        )
    except Exception as exc:
        logger.exception("Discovery failed for %s", validated_url)
        raise RuntimeError(
            f"Failed to discover pages on '{validated_url}': {exc}. "
            "Verify the URL is reachable and local Chrome/ChromeDriver is available, "
            "or retry with execution_mode='single'."
        ) from exc

    elapsed = round(time.perf_counter() - started, 2)
    return {
        "start_url": validated_url,
        "scope": scope,
        "max_pages": max_pages,
        "execution_mode": mode,
        "max_workers": effective_workers,
        "count": len(urls),
        "elapsed_seconds": elapsed,
        "urls": urls,
    }


@mcp.tool(
    annotations=ToolAnnotations(
        title="Capture Page Screenshots",
        read_only_hint=False,
        destructive_hint=False,
        idempotent_hint=False,
        open_world_hint=True,
    )
)
async def capture_page_screenshots(
    urls: Annotated[
        list[str],
        Field(min_length=1, description="List of full http(s) URLs to capture as full-page screenshots."),
    ],
    execution_mode: Annotated[
        Literal["single", "multi"],
        Field(description="Threading mode: 'single' forces 1 worker; 'multi' uses parallel headless browsers."),
    ] = "multi",
    max_workers: Annotated[
        int,
        Field(ge=1, le=MAX_WORKERS_CAP, description="Maximum parallel browser workers (1-8) when execution_mode='multi'."),
    ] = DEFAULT_WORKERS,
    format: Annotated[
        Literal["png", "jpg", "webp"],
        Field(description="Output image format: 'png' (lossless), 'jpg', or 'webp'."),
    ] = "png",
    output_dir: Annotated[
        str | None,
        Field(description="Optional absolute/relative directory path to save screenshots. Defaults to a new temp job folder."),
    ] = None,
) -> dict[str, Any]:
    """Capture full-page screenshots for a list of URLs and save them to disk.

    Scrolls each page to trigger lazy-loaded images, flattens sticky/fixed elements,
    and saves full-height screenshots in the requested format.
    """
    if not urls:
        raise ValueError("`urls` must contain at least one URL. Run `discover_site_pages` first to gather URLs.")

    validated_urls = [validate_http_url(u) for u in urls]
    normalized_fmt = normalize_format(format)
    mode, effective_workers = resolve_execution_settings(execution_mode, max_workers)
    job_id = str(uuid.uuid4())

    if output_dir:
        target_dir = os.path.abspath(os.path.expanduser(output_dir))
    else:
        target_dir = os.path.join(tempfile.gettempdir(), f"screenshots_{job_id}")

    job_store.create_capture_job(
        job_id,
        total=len(validated_urls),
        output_dir=target_dir,
        execution_mode=mode,
        max_workers=effective_workers,
        current_url=validated_urls[0],
        message="Capturing via MCP...",
        status="running",
        source="mcp",
    )

    failed_pages: list[dict[str, str]] = []

    def progress_cb(current: int, total: int, current_url: str, status_msg: str) -> None:
        if status_msg == "done":
            return
        job_store.update_capture_progress(job_id, current, total, current_url, status_msg)

    started = time.perf_counter()
    try:
        png_files = await anyio.to_thread.run_sync(
            lambda: crawler_app.crawl_and_capture(
                validated_urls,
                output_dir=target_dir,
                progress_callback=progress_cb,
                max_workers=effective_workers,
                failed_pages=failed_pages,
            )
        )
        saved_files = await anyio.to_thread.run_sync(
            lambda: _convert_captured_images(png_files or [], normalized_fmt)
        )
    except Exception as exc:
        logger.exception("Capture failed for job %s", job_id)
        job_store.fail_capture_job(job_id, str(exc))
        raise RuntimeError(
            f"Screenshot capture failed for job '{job_id}': {exc}. "
            "Check that target URLs are accessible or retry with execution_mode='single'."
        ) from exc

    elapsed = round(time.perf_counter() - started, 2)
    failed_count = len(failed_pages)
    summary_msg = (
        f"Captured {len(saved_files)} screenshots via MCP."
        if failed_count == 0
        else f"Captured {len(saved_files)} screenshots via MCP; {failed_count} failed to load."
    )
    job_store.complete_capture_job(
        job_id,
        captured_count=len(saved_files),
        failed_pages=failed_pages,
        message=summary_msg,
    )

    return {
        "job_id": job_id,
        "status": "done",
        "execution_mode": mode,
        "max_workers": effective_workers,
        "format": normalized_fmt,
        "output_dir": target_dir,
        "requested_count": len(validated_urls),
        "captured_count": len(saved_files),
        "failed_count": failed_count,
        "failed_pages": failed_pages,
        "elapsed_seconds": elapsed,
        "files": saved_files,
    }


@mcp.tool(
    annotations=ToolAnnotations(
        title="List Capture Jobs",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        open_world_hint=False,
    )
)
async def list_capture_jobs() -> dict[str, Any]:
    """List active and recent screenshot capture jobs along with their saved file paths.

    Combines live in-memory jobs (when connected to the running web server) with
    recent `screenshots_*` output directories in the system temp folder.
    """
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

    # Scan temp directory for persisted `screenshots_<job_id>` folders (standalone stdio mode)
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


@mcp.tool(
    annotations=ToolAnnotations(
        title="Get Engine Status",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        open_world_hint=False,
    )
)
async def get_engine_status() -> dict[str, Any]:
    """Return local Screenshot Pro engine capabilities, CPU info, worker limits, and threading guidance."""
    cpu_count = os.cpu_count() or 4
    recommended_multi = min(MAX_WORKERS_CAP, max(2, cpu_count // 2))
    return {
        "name": "screenshot-pro",
        "status": "active",
        "cpu_count": cpu_count,
        "default_workers": DEFAULT_WORKERS,
        "max_workers_cap": MAX_WORKERS_CAP,
        "recommended_multi_workers": recommended_multi,
        "supported_scopes": list(SCOPE_TO_MAX_PAGES.keys()),
        "supported_formats": list(ALLOWED_FORMATS),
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


def main() -> None:
    transport: Literal["stdio", "sse", "streamable-http"] = "stdio"
    if len(sys.argv) > 2 and sys.argv[1] == "--transport":
        arg = sys.argv[2].strip().lower()
        if arg in ("stdio", "sse", "streamable-http"):
            transport = arg  # type: ignore[assignment]
    logger.info("Starting Screenshot Pro MCP server (transport=%s)", transport)
    mcp.run(transport=transport)


if __name__ == "__main__":
    main()
