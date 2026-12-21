from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Form, HTTPException
from starlette.concurrency import run_in_threadpool

from backend import crawler as crawler_app
from backend.config import (
    DEFAULT_WORKERS,
    SCOPE_TO_MAX_PAGES,
    resolve_execution_settings,
    validate_http_url,
)
from backend.state import job_store

router = APIRouter(prefix="/api", tags=["discover"])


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


@router.post("/discover")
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


@router.get("/discover/{job_id}")
async def get_discover_status(job_id: str):
    job = job_store.get_discover_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Discovery job not found")
    return job
