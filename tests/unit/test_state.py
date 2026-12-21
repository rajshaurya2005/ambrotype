from __future__ import annotations

import os
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from backend.state import JobStore


def test_discover_job_lifecycle():
    store = JobStore()
    created = store.create_discover_job(
        "d1",
        url="https://example.com",
        max_pages=10,
        execution_mode="multi",
        max_workers=4,
    )
    assert created["status"] == "starting"

    store.update_discover_progress("d1", 1, 10, "https://example.com/", "found")
    store.update_discover_progress("d1", 2, 10, "https://example.com/about", "found")
    mid = store.get_discover_job("d1")
    assert mid is not None
    assert mid["status"] == "running"
    assert len(mid["urls"]) == 2
    mid["urls"].append("https://mutated.invalid")
    assert len(store.get_discover_job("d1")["urls"]) == 2

    store.complete_discover_job("d1", ["https://example.com/", "https://example.com/about"])
    done = store.get_discover_job("d1")
    assert done["status"] == "done"
    assert done["current"] == 2

    store.create_discover_job(
        "d2", url="https://bad.test", max_pages=5, execution_mode="single", max_workers=1
    )
    store.fail_discover_job("d2", "timeout")
    failed = store.get_discover_job("d2")
    assert failed["status"] == "error"
    assert failed["message"] == "timeout"


def test_capture_job_lifecycle_and_failures(tmp_path: Path):
    store = JobStore()
    store.create_capture_job(
        "c1",
        total=3,
        output_dir=str(tmp_path),
        execution_mode="single",
        max_workers=1,
    )
    store.update_capture_progress("c1", 1, 3, "https://example.com/", "captured")
    store.complete_capture_job(
        "c1",
        captured_count=2,
        failed_pages=[{"url": "https://example.com/404", "reason": "HTTP 404", "category": "http_error"}],
    )
    job = store.get_capture_job("c1")
    assert job is not None
    assert job["status"] == "done"
    assert job["captured_count"] == 2
    assert job["failed_count"] == 1
    assert "failed to load" in job["message"]


def test_job_store_thread_safety():
    store = JobStore()
    store.create_discover_job(
        "t1", url="https://example.com", max_pages=100, execution_mode="multi", max_workers=4
    )

    def push(idx: int) -> None:
        store.update_discover_progress("t1", idx, 100, f"https://example.com/p/{idx}", "found")

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(push, range(1, 51)))

    snap = store.get_discover_job("t1")
    assert snap is not None
    assert len(snap["urls"]) == 50


def test_cleanup_stale_job_dirs(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(tempfile, "gettempdir", lambda: str(tmp_path))

    old_dir = tmp_path / "screenshots_old_job"
    old_dir.mkdir()
    old_zip = tmp_path / "screenshots_old_job.zip"
    old_zip.write_bytes(b"zip")

    active_dir = tmp_path / "screenshots_active_job"
    active_dir.mkdir()

    fresh_dir = tmp_path / "screenshots_fresh_job"
    fresh_dir.mkdir()

    unrelated = tmp_path / "other_dir"
    unrelated.mkdir()

    stale_time = time.time() - 48 * 3600
    for target in (old_dir, old_zip, active_dir):
        os.utime(target, (stale_time, stale_time))

    store = JobStore()
    store.create_capture_job(
        "active_job",
        total=1,
        output_dir=str(active_dir),
        execution_mode="single",
        max_workers=1,
        status="running",
    )

    removed = store.cleanup_stale_job_dirs(max_age_hours=24)
    assert removed == 2
    assert not old_dir.exists()
    assert not old_zip.exists()
    assert active_dir.exists()
    assert fresh_dir.exists()
    assert unrelated.exists()
