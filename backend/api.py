import os
import shutil
import uuid
import tempfile
import zipfile
import io
from PIL import Image
from fastapi import FastAPI, BackgroundTasks, Form, HTTPException, Query
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel
from typing import List
import app as crawler_app

api = FastAPI()

api.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory stores
discover_jobs = {}
capture_jobs = {}


# ─── Discovery ────────────────────────────────────────────────────────────────

def update_discover_progress(job_id: str, current: int, total: int, url: str, status_msg: str):
    if job_id not in discover_jobs:
        return
    discover_jobs[job_id]["current"] = current
    discover_jobs[job_id]["total"] = total
    discover_jobs[job_id]["current_url"] = url

    if status_msg == "done":
        discover_jobs[job_id]["status"] = "done"
        discover_jobs[job_id]["message"] = f"Discovery complete. Found {current} pages."
    elif status_msg == "found":
        discover_jobs[job_id]["status"] = "running"
        discover_jobs[job_id]["message"] = f"Found page {current}..."
        if url and url not in discover_jobs[job_id]["urls"]:
            discover_jobs[job_id]["urls"].append(url)
    elif status_msg == "scanning":
        discover_jobs[job_id]["status"] = "running"
        discover_jobs[job_id]["message"] = "Scanning for links..."
    elif status_msg.startswith("error"):
        discover_jobs[job_id]["message"] = f"Skipped a page ({status_msg})"
    else:
        discover_jobs[job_id]["status"] = "running"
        discover_jobs[job_id]["message"] = status_msg


async def run_discover_job(job_id: str, url: str, max_pages: int = 50):
    discover_jobs[job_id] = {
        "status": "starting",
        "current": 0,
        "total": max_pages,
        "current_url": url,
        "message": "Launching browser...",
        "urls": [],
    }

    def progress_cb(current, total, current_url, status_msg):
        update_discover_progress(job_id, current, max_pages, current_url, status_msg)

    try:
        urls = await run_in_threadpool(crawler_app.discover_pages, url, max_pages, progress_cb)
        discover_jobs[job_id]["urls"] = urls
        discover_jobs[job_id]["status"] = "done"
        discover_jobs[job_id]["message"] = f"Found {len(urls)} pages."
    except Exception as e:
        discover_jobs[job_id]["status"] = "error"
        discover_jobs[job_id]["message"] = str(e)


@api.post("/api/discover")
async def start_discover(background_tasks: BackgroundTasks, url: str = Form(...), scope: str = Form("all")):
    job_id = str(uuid.uuid4())
    max_pages = 50
    if scope == "single":
        max_pages = 1
    elif scope == "top50":
        max_pages = 50
    elif scope == "all":
        max_pages = 100

    background_tasks.add_task(run_discover_job, job_id, url, max_pages)
    return {"job_id": job_id}


@api.get("/api/discover/{job_id}")
async def get_discover_status(job_id: str):
    if job_id not in discover_jobs:
        raise HTTPException(status_code=404, detail="Discovery job not found")
    return discover_jobs[job_id]


# ─── Capture ──────────────────────────────────────────────────────────────────

class CaptureRequest(BaseModel):
    urls: List[str]


def update_capture_progress(job_id: str, current: int, total: int, url: str, status_msg: str):
    if job_id not in capture_jobs:
        return
    capture_jobs[job_id]["current"] = current
    capture_jobs[job_id]["total"] = total
    capture_jobs[job_id]["current_url"] = url
    if status_msg == "done":
        capture_jobs[job_id]["status"] = "done"
        capture_jobs[job_id]["message"] = "All screenshots captured!"
    elif status_msg == "captured":
        capture_jobs[job_id]["status"] = "running"
        capture_jobs[job_id]["message"] = f"Captured {current} of {total}"
    elif status_msg == "capturing":
        capture_jobs[job_id]["status"] = "running"
        capture_jobs[job_id]["message"] = f"Capturing page {current + 1} of {total}..."
    elif status_msg.startswith("error"):
        capture_jobs[job_id]["message"] = f"Error on page: {status_msg}"
    else:
        capture_jobs[job_id]["status"] = "running"
        capture_jobs[job_id]["message"] = status_msg


async def run_capture_job(job_id: str, urls: List[str]):
    output_dir = os.path.join(tempfile.gettempdir(), f"screenshots_{job_id}")
    capture_jobs[job_id] = {
        "status": "starting",
        "current": 0,
        "total": len(urls),
        "current_url": "",
        "message": "Initializing browser...",
        "output_dir": output_dir,
    }

    def progress_cb(current, total, current_url, status_msg):
        update_capture_progress(job_id, current, total, current_url, status_msg)

    try:
        await run_in_threadpool(crawler_app.crawl_and_capture, urls, output_dir, progress_cb)
        if capture_jobs[job_id]["status"] != "error":
            capture_jobs[job_id]["status"] = "done"
            capture_jobs[job_id]["message"] = "All screenshots captured!"
    except Exception as e:
        capture_jobs[job_id]["status"] = "error"
        capture_jobs[job_id]["message"] = str(e)


@api.post("/api/capture")
async def start_capture(background_tasks: BackgroundTasks, req: CaptureRequest):
    job_id = str(uuid.uuid4())
    background_tasks.add_task(run_capture_job, job_id, req.urls)
    return {"job_id": job_id}


@api.get("/api/status/{job_id}")
async def get_capture_status(job_id: str):
    if job_id not in capture_jobs:
        raise HTTPException(status_code=404, detail="Capture job not found")
    return capture_jobs[job_id]





# ─── Image Retrieval ─────────────────────────────────────────────────────────

@api.get("/api/images/{job_id}")
async def get_images(job_id: str):
    if job_id not in capture_jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    output_dir = capture_jobs[job_id]["output_dir"]
    if not os.path.exists(output_dir):
        return {"images": []}
    files = [f for f in os.listdir(output_dir) if f.endswith(".png")]

    def sort_key(f):
        try:
            return int(f.split('_')[0])
        except:
            return 999

    files.sort(key=sort_key)
    return {"images": files}


@api.get("/api/image/{job_id}/{filename}")
async def get_image(job_id: str, filename: str, format: str = Query("png")):
    if job_id not in capture_jobs:
        raise HTTPException(status_code=404, detail="Job not found")

    output_dir = capture_jobs[job_id]["output_dir"]
    file_path = os.path.join(output_dir, filename)

    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Image not found")

    format = format.lower()
    if format not in ["png", "jpg", "jpeg", "webp"]:
        format = "png"

    if format == "png":
        return FileResponse(file_path, media_type="image/png", filename=filename)

    try:
        img = Image.open(file_path)
        if img.mode in ("RGBA", "P") and format in ("jpg", "jpeg"):
            img = img.convert("RGB")

        mem_file = io.BytesIO()
        save_format = "JPEG" if format in ["jpg", "jpeg"] else "WEBP"
        media_type = f"image/{'jpeg' if format in ['jpg', 'jpeg'] else 'webp'}"

        img.save(mem_file, format=save_format)
        mem_file.seek(0)

        new_filename = filename.rsplit('.', 1)[0] + f".{format}"

        return StreamingResponse(mem_file, media_type=media_type, headers={
            "Content-Disposition": f'attachment; filename="{new_filename}"'
        })
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@api.get("/api/download_all/{job_id}")
async def download_all(background_tasks: BackgroundTasks, job_id: str, format: str = Query("png")):
    if job_id not in capture_jobs:
        raise HTTPException(status_code=404, detail="Job not found")

    output_dir = capture_jobs[job_id]["output_dir"]
    if not os.path.exists(output_dir):
        raise HTTPException(status_code=404, detail="Directory not found")

    zip_path = os.path.join(tempfile.gettempdir(), f"screenshots_{job_id}_{format}.zip")
    format = format.lower()

    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
        for root, _, files in os.walk(output_dir):
            for file in files:
                if file.endswith(".png"):
                    file_path = os.path.join(root, file)
                    if format == "png":
                        zipf.write(file_path, file)
                    else:
                        img = Image.open(file_path)
                        if img.mode in ("RGBA", "P") and format in ("jpg", "jpeg"):
                            img = img.convert("RGB")

                        mem_file = io.BytesIO()
                        save_format = "JPEG" if format in ["jpg", "jpeg"] else "WEBP"
                        img.save(mem_file, format=save_format)

                        new_filename = file.rsplit('.', 1)[0] + f".{format}"
                        zipf.writestr(new_filename, mem_file.getvalue())

    def cleanup_zip():
        if os.path.exists(zip_path):
            os.remove(zip_path)

    background_tasks.add_task(cleanup_zip)

    return FileResponse(
        zip_path,
        media_type="application/zip",
        filename=f"screenshots_{format}.zip"
    )

# Serve static frontend assets (index.html, styles.css, app.js)
api.mount("/", StaticFiles(directory="../frontend", html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("api:api", host="127.0.0.1", port=8000, reload=True)