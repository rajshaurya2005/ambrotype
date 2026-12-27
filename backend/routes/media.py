from __future__ import annotations

import io
import os
import tempfile
import uuid

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from fastapi.responses import FileResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool

from backend.config import (
    IMAGE_EXTENSIONS,
    extension_to_format,
    format_to_media_type,
    normalize_format,
    normalize_pdf_layout,
)
from backend.services.imaging import (
    build_zip_archive,
    encode_image_bytes,
    image_sort_key,
    validate_filename_and_resolve,
)
from backend.services.pdf_export import build_pdf_export
from backend.state import job_store

router = APIRouter(prefix="/api", tags=["media"])


@router.get("/images/{job_id}")
async def get_images(job_id: str):
    output_dir = job_store.get_capture_output_dir(job_id)
    if output_dir is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if not os.path.isdir(output_dir):
        return {"images": []}

    try:
        files = [f for f in os.listdir(output_dir) if f.lower().endswith(IMAGE_EXTENSIONS)]
    except OSError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    files.sort(key=image_sort_key)
    return {"images": files}


@router.get("/image/{job_id}/{filename}")
async def get_image(job_id: str, filename: str, format: str = Query("png")):
    output_dir = job_store.get_capture_output_dir(job_id)
    if output_dir is None:
        raise HTTPException(status_code=404, detail="Job not found")

    try:
        target_fmt = normalize_format(format)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        file_path = validate_filename_and_resolve(output_dir, filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Image not found")

    source_fmt = extension_to_format(file_path.name)
    media_type = format_to_media_type(target_fmt)

    if source_fmt == target_fmt:
        return FileResponse(str(file_path), media_type=media_type, filename=file_path.name)

    try:
        encoded = await run_in_threadpool(encode_image_bytes, file_path, target_fmt)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    new_filename = f"{file_path.stem}.{target_fmt}"
    return StreamingResponse(
        io.BytesIO(encoded),
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{new_filename}"'},
    )


@router.get("/download_all/{job_id}")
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
        await run_in_threadpool(build_zip_archive, output_dir, zip_path, target_fmt)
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


@router.get("/download_pdf/{job_id}")
async def download_pdf(
    background_tasks: BackgroundTasks,
    job_id: str,
    layout: str = Query("pages"),
):
    output_dir = job_store.get_capture_output_dir(job_id)
    if output_dir is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if not os.path.isdir(output_dir):
        raise HTTPException(status_code=404, detail="Directory not found")

    try:
        target_layout = normalize_pdf_layout(layout)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    pdf_path = os.path.join(
        tempfile.gettempdir(),
        f"screenshots_{job_id}_{target_layout}_{uuid.uuid4().hex[:8]}.pdf",
    )
    try:
        await run_in_threadpool(build_pdf_export, output_dir, pdf_path, target_layout)
    except ValueError as exc:
        if os.path.exists(pdf_path):
            try:
                os.remove(pdf_path)
            except OSError:
                pass
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        if os.path.exists(pdf_path):
            try:
                os.remove(pdf_path)
            except OSError:
                pass
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    def cleanup_pdf() -> None:
        try:
            if os.path.exists(pdf_path):
                os.remove(pdf_path)
        except OSError:
            pass

    background_tasks.add_task(cleanup_pdf)

    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        filename=f"screenshots_{target_layout}.pdf",
    )
