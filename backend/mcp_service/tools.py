from __future__ import annotations

import logging
import os
import tempfile
import time
import uuid
from typing import Annotated, Any, Literal

import anyio
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations
from pydantic import Field

from backend import crawler as crawler_app
from backend.config import (
    APP_NAME,
    APP_SLUG,
    DEFAULT_WORKERS,
    MAX_WORKERS_CAP,
    SCOPE_TO_MAX_PAGES,
    normalize_color_schemes,
    normalize_format,
    resolve_execution_settings,
    validate_http_url,
)
from backend.mcp_service.formatting import (
    build_capture_response,
    build_discover_response,
    build_engine_status_payload,
    collect_capture_jobs,
)
from backend.services.imaging import convert_captured_images
from backend.state import job_store

logger = logging.getLogger(f"{APP_SLUG}.mcp")


def register_tools(mcp: MCPServer) -> None:
    @mcp.tool(
        description=(
            "Crawl a website breadth-first to discover internal page URLs. "
            "Returns the discovered URLs, total count, effective threading configuration, and elapsed time."
        ),
        annotations=ToolAnnotations(
            title="Discover Site Pages",
            read_only_hint=True,
            destructive_hint=False,
            idempotent_hint=True,
            open_world_hint=True,
        ),
    )
    async def discover_site_pages(
        url: Annotated[
            str,
            Field(description="Starting website URL including scheme (e.g., 'https://example.com')."),
        ],
        scope: Annotated[
            Literal["single", "top50", "all"],
            Field(
                description="Discovery limit: 'single' (1 page), 'top50' (up to 50 pages), or 'all' (up to 100 pages)."
            ),
        ] = "top50",
        execution_mode: Annotated[
            Literal["single", "multi"],
            Field(
                description="Threading mode: 'single' forces 1 browser worker; 'multi' runs parallel workers."
            ),
        ] = "multi",
        max_workers: Annotated[
            int,
            Field(
                ge=1,
                le=MAX_WORKERS_CAP,
                description="Maximum parallel browser workers (1-8) when execution_mode='multi'.",
            ),
        ] = DEFAULT_WORKERS,
    ) -> dict[str, Any]:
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
        return build_discover_response(
            start_url=validated_url,
            scope=scope,
            max_pages=max_pages,
            execution_mode=mode,
            max_workers=effective_workers,
            urls=urls,
            elapsed_seconds=elapsed,
        )

    @mcp.tool(
        description=(
            "Capture full-page screenshots for a list of URLs and save them to disk. "
            "Scrolls each page to trigger lazy-loaded images, flattens sticky/fixed elements, "
            "and saves full-height screenshots in the requested format."
        ),
        annotations=ToolAnnotations(
            title="Capture Page Screenshots",
            read_only_hint=False,
            destructive_hint=False,
            idempotent_hint=False,
            open_world_hint=True,
        ),
    )
    async def capture_page_screenshots(
        urls: Annotated[
            list[str],
            Field(min_length=1, description="List of full http(s) URLs to capture as full-page screenshots."),
        ],
        execution_mode: Annotated[
            Literal["single", "multi"],
            Field(
                description="Threading mode: 'single' forces 1 worker; 'multi' uses parallel headless browsers."
            ),
        ] = "multi",
        max_workers: Annotated[
            int,
            Field(
                ge=1,
                le=MAX_WORKERS_CAP,
                description="Maximum parallel browser workers (1-8) when execution_mode='multi'.",
            ),
        ] = DEFAULT_WORKERS,
        format: Annotated[
            Literal["png", "jpg", "webp"],
            Field(description="Output image format: 'png' (lossless), 'jpg', or 'webp'."),
        ] = "png",
        output_dir: Annotated[
            str | None,
            Field(
                description="Optional absolute/relative directory path to save screenshots. Defaults to a new temp job folder."
            ),
        ] = None,
        color_schemes: Annotated[
            list[Literal["light", "dark"]] | None,
            Field(
                description="Emulated prefers-color-scheme values to capture per URL: ['light'], ['dark'], or ['light', 'dark']."
            ),
        ] = None,
    ) -> dict[str, Any]:
        if not urls:
            raise ValueError(
                "`urls` must contain at least one URL. Run `discover_site_pages` first to gather URLs."
            )

        validated_urls = [validate_http_url(u) for u in urls]
        normalized_fmt = normalize_format(format)
        schemes = normalize_color_schemes(color_schemes)
        mode, effective_workers = resolve_execution_settings(execution_mode, max_workers)
        job_id = str(uuid.uuid4())
        target_dir = (
            os.path.abspath(os.path.expanduser(output_dir))
            if output_dir
            else os.path.join(tempfile.gettempdir(), f"screenshots_{job_id}")
        )
        job_store.create_capture_job(
            job_id,
            total=len(validated_urls) * len(schemes),
            output_dir=target_dir,
            execution_mode=mode,
            max_workers=effective_workers,
            color_schemes=schemes,
            current_url=validated_urls[0],
            message="Capturing via MCP...",
            status="running",
            source="mcp",
        )
        failed_pages: list[dict[str, str]] = []

        def progress_cb(current: int, total: int, current_url: str, status_msg: str) -> None:
            if status_msg != "done":
                job_store.update_capture_progress(job_id, current, total, current_url, status_msg)

        started = time.perf_counter()
        try:
            kwargs: dict[str, Any] = {"failed_pages": failed_pages}
            if schemes != ["light"]:
                kwargs["color_schemes"] = schemes
            png_files = await anyio.to_thread.run_sync(
                lambda: crawler_app.crawl_and_capture(
                    validated_urls,
                    output_dir=target_dir,
                    progress_callback=progress_cb,
                    max_workers=effective_workers,
                    **kwargs,
                )
            )
            saved_files = await anyio.to_thread.run_sync(
                lambda: convert_captured_images(png_files or [], normalized_fmt)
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
        return build_capture_response(
            job_id=job_id,
            execution_mode=mode,
            max_workers=effective_workers,
            fmt=normalized_fmt,
            output_dir=target_dir,
            requested_count=len(validated_urls) * len(schemes),
            saved_files=saved_files,
            failed_pages=failed_pages,
            elapsed_seconds=elapsed,
            color_schemes=schemes,
        )

    @mcp.tool(
        description=(
            "List active and recent screenshot capture jobs along with their saved file paths. "
            "Combines live in-memory jobs with recent `screenshots_*` output directories in the system temp folder."
        ),
        annotations=ToolAnnotations(
            title="List Capture Jobs",
            read_only_hint=True,
            destructive_hint=False,
            idempotent_hint=True,
            open_world_hint=False,
        ),
    )
    async def list_capture_jobs() -> dict[str, Any]:
        return collect_capture_jobs()

    @mcp.tool(
        description=(
            f"Return local {APP_NAME} engine capabilities, CPU info, worker limits, and threading guidance."
        ),
        annotations=ToolAnnotations(
            title="Get Engine Status",
            read_only_hint=True,
            destructive_hint=False,
            idempotent_hint=True,
            open_world_hint=False,
        ),
    )
    async def get_engine_status() -> dict[str, Any]:
        return build_engine_status_payload()
