from __future__ import annotations

import os
import tempfile
import uuid

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from backend import crawler as crawler_app
from backend.config import DEFAULT_WORKERS, resolve_execution_settings, validate_http_url
from backend.state import job_store

router = APIRouter(prefix="/api", tags=["capture"])


class CaptureRequest(BaseModel):
    urls: list[str] = Field(min_length=1)
    execution_mode: str = "multi"
    max_workers: int = DEFAULT_WORKERS


async def run_capture_job(
    job_id: str,
    urls: list[str],
    output_dir: str,
    execution_mode: str = "multi",
    max_workers: int = DEFAULT_WORKERS,
) -> None:
    failed_pages: list[dict[str, str]] = []

    def progress_cb(current: int, total: int, current_url: str, status_msg: str) -> None:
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


@router.post("/capture")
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


@router.get("/status/{job_id}")
async def get_capture_status(job_id: str):
    job = job_store.get_capture_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Capture job not found")
    return job
