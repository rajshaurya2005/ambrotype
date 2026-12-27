from __future__ import annotations

import os
import threading
from typing import Any

from backend.cleanup import cleanup_stale_job_dirs as prune_stale_job_dirs
from backend.config import DEFAULT_WORKERS, STALE_JOB_MAX_AGE_HOURS


class JobStore:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._discover_jobs: dict[str, dict[str, Any]] = {}
        self._capture_jobs: dict[str, dict[str, Any]] = {}

    def create_discover_job(
        self,
        job_id: str,
        *,
        url: str,
        max_pages: int,
        execution_mode: str,
        max_workers: int,
    ) -> dict[str, Any]:
        record: dict[str, Any] = {
            "status": "starting",
            "current": 0,
            "total": max_pages,
            "current_url": url,
            "message": "Launching browser...",
            "urls": [],
            "execution_mode": execution_mode,
            "max_workers": max_workers,
        }
        with self._lock:
            self._discover_jobs[job_id] = record
            return {**record, "urls": list(record["urls"])}

    def get_discover_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self._discover_jobs.get(job_id)
            if job is None:
                return None
            return {**job, "urls": list(job["urls"])}

    def update_discover_progress(
        self,
        job_id: str,
        current: int,
        total: int,
        url: str,
        status_msg: str,
    ) -> None:
        with self._lock:
            job = self._discover_jobs.get(job_id)
            if job is None:
                return
            job["current"] = current
            job["total"] = total
            job["current_url"] = url

            if status_msg == "done":
                job["status"] = "done"
                job["message"] = f"Discovery complete. Found {current} pages."
            elif status_msg == "found":
                job["status"] = "running"
                job["message"] = f"Found page {current}..."
                if url and url not in job["urls"]:
                    job["urls"].append(url)
            elif status_msg == "scanning":
                job["status"] = "running"
                job["message"] = "Scanning for links..."
            elif status_msg.startswith("error"):
                job["message"] = f"Skipped a page ({status_msg})"
            else:
                job["status"] = "running"
                job["message"] = status_msg

    def complete_discover_job(self, job_id: str, urls: list[str]) -> None:
        with self._lock:
            job = self._discover_jobs.get(job_id)
            if job is None:
                return
            job["urls"] = list(urls)
            job["current"] = len(urls)
            job["status"] = "done"
            job["message"] = f"Found {len(urls)} pages."

    def fail_discover_job(self, job_id: str, error_message: str) -> None:
        with self._lock:
            job = self._discover_jobs.get(job_id)
            if job is None:
                return
            job["status"] = "error"
            job["message"] = error_message

    def create_capture_job(
        self,
        job_id: str,
        *,
        total: int,
        output_dir: str,
        execution_mode: str,
        max_workers: int = DEFAULT_WORKERS,
        current_url: str = "",
        message: str = "Initializing browser...",
        status: str = "starting",
        source: str = "web",
        color_schemes: list[str] | None = None,
    ) -> dict[str, Any]:
        schemes = list(color_schemes) if color_schemes else ["light"]
        record: dict[str, Any] = {
            "status": status,
            "current": 0,
            "total": total,
            "current_url": current_url,
            "message": message,
            "output_dir": output_dir,
            "execution_mode": execution_mode,
            "max_workers": max_workers,
            "color_schemes": schemes,
            "source": source,
            "captured_count": 0,
            "failed_count": 0,
            "failed_pages": [],
        }
        with self._lock:
            self._capture_jobs[job_id] = record
            return {**record, "color_schemes": list(schemes), "failed_pages": []}

    def get_capture_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self._capture_jobs.get(job_id)
            if job is None:
                return None
            return {
                **job,
                "failed_pages": [dict(item) for item in job.get("failed_pages", [])],
            }

    def get_capture_output_dir(self, job_id: str) -> str | None:
        with self._lock:
            job = self._capture_jobs.get(job_id)
            return str(job["output_dir"]) if job is not None else None

    def update_capture_progress(
        self,
        job_id: str,
        current: int,
        total: int,
        url: str,
        status_msg: str,
    ) -> None:
        with self._lock:
            job = self._capture_jobs.get(job_id)
            if job is None:
                return
            job["current"] = current
            job["total"] = total
            job["current_url"] = url

            if status_msg == "done":
                job["status"] = "done"
                job["message"] = "All screenshots captured!"
            elif status_msg == "captured":
                job["status"] = "running"
                job["message"] = f"Captured {current} of {total}"
            elif status_msg == "capturing":
                job["status"] = "running"
                job["message"] = f"Capturing page {current + 1} of {total}..."
            elif status_msg.startswith("error"):
                job["message"] = f"Error on page: {status_msg}"
            else:
                job["status"] = "running"
                job["message"] = status_msg

    def complete_capture_job(
        self,
        job_id: str,
        *,
        captured_count: int | None = None,
        failed_pages: list[dict[str, str]] | None = None,
        message: str | None = None,
    ) -> None:
        with self._lock:
            job = self._capture_jobs.get(job_id)
            if job is None:
                return
            if job["status"] != "error":
                failures = [dict(item) for item in (failed_pages or [])]
                failed_count = len(failures)
                effective_captured = (
                    int(captured_count) if captured_count is not None else int(job.get("current", 0))
                )
                if message is None:
                    if failed_count == 0:
                        final_message = "All screenshots captured!"
                    elif effective_captured == 0:
                        final_message = f"No screenshots captured — {failed_count} page(s) failed to load."
                    else:
                        final_message = (
                            f"Captured {effective_captured} screenshot(s); "
                            f"{failed_count} page(s) failed to load."
                        )
                else:
                    final_message = message

                job["status"] = "done"
                job["current_url"] = ""
                job["message"] = final_message
                job["captured_count"] = effective_captured
                job["failed_pages"] = failures
                job["failed_count"] = failed_count
                if captured_count is not None:
                    job["current"] = effective_captured

    def fail_capture_job(self, job_id: str, error_message: str) -> None:
        with self._lock:
            job = self._capture_jobs.get(job_id)
            if job is None:
                return
            job["status"] = "error"
            job["current_url"] = ""
            job["message"] = error_message

    def list_capture_jobs(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            return {
                jid: {
                    **data,
                    "failed_pages": [dict(item) for item in data.get("failed_pages", [])],
                }
                for jid, data in self._capture_jobs.items()
            }

    def clear(self) -> None:
        with self._lock:
            self._discover_jobs.clear()
            self._capture_jobs.clear()

    def cleanup_stale_job_dirs(self, max_age_hours: float = STALE_JOB_MAX_AGE_HOURS) -> int:
        with self._lock:
            active_dirs = {
                os.path.abspath(str(data["output_dir"]))
                for data in self._capture_jobs.values()
                if data.get("status") in ("starting", "running") and data.get("output_dir")
            }
        return prune_stale_job_dirs(active_dirs=active_dirs, max_age_hours=max_age_hours)


job_store = JobStore()
