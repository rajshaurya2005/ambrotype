"""FastAPI application: REST API, safe image serving/conversion, ZIP export, MCP mount, and static UI."""

from __future__ import annotations

import io
import os
import sys
import tempfile
import uuid
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List

from fastapi import BackgroundTasks, FastAPI, Form, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.routing import Route

# Ensure repo root is importable if executed directly as `python backend/api.py`
_BACKEND_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _BACKEND_DIR.parent
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from backend import crawler as crawler_app  # noqa: E402
from backend.config import (  # noqa: E402
    BACKEND_DIR,
    DEFAULT_WORKERS,
    FRONTEND_DIR,
    IMAGE_EXTENSIONS,
    MAX_WORKERS_CAP,
    REPO_ROOT,
    SCOPE_TO_MAX_PAGES,
    STALE_JOB_MAX_AGE_HOURS,
    extension_to_format,
    format_to_media_type,
    format_to_pillow,
    normalize_format,
    resolve_execution_settings,
    validate_http_url,
)
from backend.mcp_server import mcp as mcp_server  # noqa: E402
from backend.state import job_store  # noqa: E402

# Initialize Streamable HTTP sub-app before lifespan starts `session_manager.run()`
mcp_http_app = mcp_server.streamable_http_app(streamable_http_path="/mcp")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    job_store.cleanup_stale_job_dirs(max_age_hours=STALE_JOB_MAX_AGE_HOURS)
    async with mcp_server.session_manager.run():
        yield


api = FastAPI(title="Screenshot Pro", lifespan=lifespan)

api.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Mcp-Session-Id"],
)


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _validate_filename_and_resolve(output_dir: str, filename: str) -> Path:
    """Protect against path traversal when resolving user-supplied filenames."""
    if (
        not filename
        or ".." in filename
        or "/" in filename
        or "\\" in filename
        or Path(filename).name != filename
    ):
        raise HTTPException(status_code=400, detail="Invalid filename.")

    base_dir = Path(output_dir).resolve()
    target = (base_dir / filename).resolve()
    if not target.is_relative_to(base_dir):
        raise HTTPException(status_code=400, detail="Invalid filename path.")
    return target


def _encode_image_bytes(file_path: Path, target_format: str) -> bytes:
    """Convert an image file to target_format ('png'|'jpg'|'webp') in memory."""
    save_format = format_to_pillow(target_format)  # type: ignore[arg-type]
    with Image.open(file_path) as img:
        if target_format == "jpg" and img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format=save_format)
        return buf.getvalue()


def _dedupe_zip_name(candidate: str, seen: set[str]) -> str:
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


def _build_zip_archive(output_dir: str, zip_path: str, target_format: str) -> int:
    """Create a ZIP containing all captured images converted to target_format if needed."""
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
                    arcname = _dedupe_zip_name(filename, seen_names)
                    zipf.write(file_path, arcname)
                else:
                    raw = _encode_image_bytes(file_path, target_format)
                    arcname = _dedupe_zip_name(f"{file_path.stem}.{target_format}", seen_names)
                    zipf.writestr(arcname, raw)
                count += 1
    return count


def _image_sort_key(filename: str) -> tuple[int, str]:
    try:
        return int(filename.split("_", 1)[0]), filename
    except (ValueError, IndexError):
        return 999999, filename


# ─── Discovery ────────────────────────────────────────────────────────────────

async def run_discover_job(
    job_id: str,
    url: str,
    max_pages: int = 50,
    execution_mode: str = "multi",
    max_workers: int = DEFAULT_WORKERS,
) -> None:
    def progress_cb(current: int, total: int, current_url: str, status_msg: str) -> None:
        job_store.update_discover_progress(job_id, current, max_pages, current_url, status_msg)

    try:
        urls = await run_in_threadpool(
            crawler_app.discover_pages,
            url,
            max_pages,
            progress_cb,
            max_workers,
        )
        job_store.complete_discover_job(job_id, urls)
    except Exception as exc:
        job_store.fail_discover_job(job_id, str(exc))


@api.post("/api/discover")
async def start_discover(
    background_tasks: BackgroundTasks,
    url: str = Form(...),
    scope: str = Form("all"),
    execution_mode: str = Form("multi"),
    max_workers: int = Form(DEFAULT_WORKERS),
):
    try:
        validated_url = validate_http_url(url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    max_pages = SCOPE_TO_MAX_PAGES.get(scope.strip().lower(), 100)
    mode, effective_workers = resolve_execution_settings(execution_mode, max_workers)
    job_id = str(uuid.uuid4())

    job_store.create_discover_job(
        job_id,
        url=validated_url,
        max_pages=max_pages,
        execution_mode=mode,
        max_workers=effective_workers,
    )

    background_tasks.add_task(
        run_discover_job,
        job_id,
        validated_url,
        max_pages,
        mode,
        effective_workers,
    )
    return {"job_id": job_id, "execution_mode": mode, "max_workers": effective_workers}


@api.get("/api/discover/{job_id}")
async def get_discover_status(job_id: str):
    job = job_store.get_discover_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Discovery job not found")
    return job


# ─── Capture ──────────────────────────────────────────────────────────────────

class CaptureRequest(BaseModel):
    urls: List[str] = Field(min_length=1)
    execution_mode: str = "multi"
    max_workers: int = DEFAULT_WORKERS


async def run_capture_job(
    job_id: str,
    urls: List[str],
    output_dir: str,
    execution_mode: str = "multi",
    max_workers: int = DEFAULT_WORKERS,
) -> None:
    failed_pages: list[dict[str, str]] = []

    def progress_cb(current: int, total: int, current_url: str, status_msg: str) -> None:
        # Defer flipping status to "done" until complete_capture_job records failed_pages atomically.
        if status_msg == "done":
            return
        job_store.update_capture_progress(job_id, current, total, current_url, status_msg)

    try:
        saved = await run_in_threadpool(
            crawler_app.crawl_and_capture,
            urls,
            output_dir,
            progress_cb,
            max_workers,
            failed_pages=failed_pages,
        )
        job_store.complete_capture_job(
            job_id,
            captured_count=len(saved),
            failed_pages=failed_pages,
        )
    except Exception as exc:
        job_store.fail_capture_job(job_id, str(exc))


@api.post("/api/capture")
async def start_capture(background_tasks: BackgroundTasks, req: CaptureRequest):
    if not req.urls:
        raise HTTPException(status_code=422, detail="urls must contain at least one URL.")

    try:
        validated_urls = [validate_http_url(u) for u in req.urls]
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    job_id = str(uuid.uuid4())
    mode, effective_workers = resolve_execution_settings(req.execution_mode, req.max_workers)
    output_dir = os.path.join(tempfile.gettempdir(), f"screenshots_{job_id}")

    job_store.create_capture_job(
        job_id,
        total=len(validated_urls),
        output_dir=output_dir,
        execution_mode=mode,
        max_workers=effective_workers,
        source="web",
    )

    background_tasks.add_task(
        run_capture_job,
        job_id,
        validated_urls,
        output_dir,
        mode,
        effective_workers,
    )
    return {"job_id": job_id, "execution_mode": mode, "max_workers": effective_workers}


@api.get("/api/status/{job_id}")
async def get_capture_status(job_id: str):
    job = job_store.get_capture_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Capture job not found")
    return job


# ─── Image Retrieval ──────────────────────────────────────────────────────────

@api.get("/api/images/{job_id}")
async def get_images(job_id: str):
    output_dir = job_store.get_capture_output_dir(job_id)
    if output_dir is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if not os.path.isdir(output_dir):
        return {"images": []}

    try:
        files = [
            f for f in os.listdir(output_dir)
            if f.lower().endswith(IMAGE_EXTENSIONS)
        ]
    except OSError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    files.sort(key=_image_sort_key)
    return {"images": files}


@api.get("/api/image/{job_id}/{filename}")
async def get_image(job_id: str, filename: str, format: str = Query("png")):
    output_dir = job_store.get_capture_output_dir(job_id)
    if output_dir is None:
        raise HTTPException(status_code=404, detail="Job not found")

    try:
        target_fmt = normalize_format(format)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    file_path = _validate_filename_and_resolve(output_dir, filename)
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Image not found")

    source_fmt = extension_to_format(file_path.name)
    media_type = format_to_media_type(target_fmt)

    if source_fmt == target_fmt:
        return FileResponse(str(file_path), media_type=media_type, filename=file_path.name)

    try:
        encoded = await run_in_threadpool(_encode_image_bytes, file_path, target_fmt)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    new_filename = f"{file_path.stem}.{target_fmt}"
    return StreamingResponse(
        io.BytesIO(encoded),
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{new_filename}"'},
    )


@api.get("/api/download_all/{job_id}")
async def download_all(
    background_tasks: BackgroundTasks,
    job_id: str,
    format: str = Query("png"),
):
    output_dir = job_store.get_capture_output_dir(job_id)
    if output_dir is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if not os.path.isdir(output_dir):
        raise HTTPException(status_code=404, detail="Directory not found")

    try:
        target_fmt = normalize_format(format)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    zip_path = os.path.join(
        tempfile.gettempdir(),
        f"screenshots_{job_id}_{target_fmt}_{uuid.uuid4().hex[:8]}.zip",
    )
    try:
        await run_in_threadpool(_build_zip_archive, output_dir, zip_path, target_fmt)
    except Exception as exc:
        if os.path.exists(zip_path):
            try:
                os.remove(zip_path)
            except OSError:
                pass
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    def cleanup_zip() -> None:
        try:
            if os.path.exists(zip_path):
                os.remove(zip_path)
        except OSError:
            pass

    background_tasks.add_task(cleanup_zip)

    return FileResponse(
        zip_path,
        media_type="application/zip",
        filename=f"screenshots_{target_fmt}.zip",
    )


# ─── MCP Connection Info & Streamable HTTP Mount ──────────────────────────────

@api.get("/api/mcp/info")
async def get_mcp_info(request: Request):
    app_url = str(request.base_url).rstrip("/")
    mcp_url = f"{app_url}/mcp"
    python_cmd = str(Path(sys.executable).resolve())
    mcp_script = str((BACKEND_DIR / "mcp_server.py").resolve())
    launch_command = f"{python_cmd} {REPO_ROOT / 'run.py'} --open"

    registered_tools = await mcp_server.list_tools()
    tools_info = [
        {"name": tool.name, "description": (tool.description or "").strip()}
        for tool in registered_tools
    ]

    return {
        "name": "screenshot-pro",
        "status": "active",
        "launch_command": launch_command,
        "transport": {
            "streamable_http": {
                "url": mcp_url,
                "description": "Local Streamable HTTP MCP endpoint",
            },
            "stdio": {
                "command": python_cmd,
                "args": [mcp_script],
                "cwd": str(REPO_ROOT),
            },
        },
        "clients": {
            "claude_desktop": {
                "mcpServers": {
                    "screenshot-pro": {
                        "command": python_cmd,
                        "args": [mcp_script],
                    }
                }
            },
            "cursor": {
                "mcpServers": {
                    "screenshot-pro": {
                        "url": mcp_url,
                    }
                }
            },
            "generic_http": {
                "url": mcp_url,
                "transport": "streamable-http",
            },
        },
        "tools": tools_info,
        "system": {
            "cpu_count": os.cpu_count() or 4,
            "default_workers": DEFAULT_WORKERS,
            "max_workers_cap": MAX_WORKERS_CAP,
            "app_url": app_url,
        },
    }


# Register Streamable HTTP MCP endpoint at /mcp (and /mcp/) BEFORE StaticFiles at /
for _mcp_route in mcp_http_app.routes:
    api.router.routes.append(_mcp_route)
    if getattr(_mcp_route, "path", None) == "/mcp":
        api.router.routes.append(
            Route("/mcp/", endpoint=_mcp_route.endpoint, name="StreamableHTTPASGIAppSlash")
        )

# Serve static frontend assets (index.html, styles.css, app.js)
api.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.api:api", host="127.0.0.1", port=8000, reload=True)
