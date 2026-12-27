from __future__ import annotations

import os
import queue
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException

from backend.config import DEFAULT_WORKERS, PAGE_LOAD_TIMEOUT, normalize_color_schemes
from backend.crawler.capture_prep import (
    navigate_and_wait_ready,
    save_fullpage_screenshot,
    scroll_full_page,
    wait_full_load,
)
from backend.crawler.driver import (
    get_chromedriver_path,
    is_driver_healthy,
    recycle_driver,
    safe_quit,
    set_emulated_color_scheme,
    setup_driver,
)
from backend.crawler.errors import PageLoadError, ProgressCallback, log_stderr
from backend.crawler.url_utils import url_to_filename

__all__ = [
    "crawl_and_capture",
    "navigate_and_wait_ready",
    "save_fullpage_screenshot",
    "scroll_full_page",
    "wait_full_load",
]


def _build_capture_filename(
    url_idx: int,
    slug: str,
    scheme: Literal["light", "dark"],
    include_scheme_suffix: bool,
) -> str:
    if include_scheme_suffix:
        return f"{url_idx + 1:02d}_{slug}_{scheme}.png"
    return f"{url_idx + 1:02d}_{slug}.png"


def crawl_and_capture(
    urls: list[str],
    output_dir: str = "screenshots",
    progress_callback: ProgressCallback | None = None,
    max_workers: int = DEFAULT_WORKERS,
    page_timeout: float = PAGE_LOAD_TIMEOUT,
    failed_pages: list[dict[str, str]] | None = None,
    color_schemes: list[str] | tuple[str, ...] | None = None,
) -> list[str]:
    os.makedirs(output_dir, exist_ok=True)
    schemes = normalize_color_schemes(color_schemes)
    include_scheme_suffix = schemes != ["light"]

    tasks: list[tuple[int, int, str, Literal["light", "dark"]]] = []
    task_idx = 0
    for url_idx, url in enumerate(urls):
        for scheme in schemes:
            tasks.append((task_idx, url_idx, url, scheme))
            task_idx += 1

    total = len(tasks)
    if total == 0:
        if progress_callback:
            progress_callback(0, 0, "", "done")
        log_stderr("\nDone. Captured 0 pages.")
        return []

    worker_count = min(max(1, int(max_workers)), total)
    driver_path = get_chromedriver_path()

    work_queue: queue.Queue[tuple[int, int, str, Literal["light", "dark"]]] = queue.Queue()
    for task in tasks:
        work_queue.put(task)

    progress_lock = threading.Lock()
    count = 0
    saved_files: list[tuple[int, str]] = []
    driver_errors: list[Exception] = []
    driver_errors_lock = threading.Lock()

    def record_failure(url: str, reason: str, category: str, scheme: Literal["light", "dark"]) -> None:
        nonlocal count
        with progress_lock:
            count += 1
            if failed_pages is not None:
                entry = {"url": url, "reason": reason, "category": category}
                if include_scheme_suffix:
                    entry["color_scheme"] = scheme
                failed_pages.append(entry)
            if progress_callback:
                progress_callback(count, total, url, f"error: {reason}")

    def worker() -> None:
        nonlocal count
        driver: webdriver.Chrome | None = None
        current_scheme: Literal["light", "dark"] = schemes[0]
        try:
            driver = setup_driver(driver_path, color_scheme=current_scheme)
        except Exception as exc:
            with driver_errors_lock:
                driver_errors.append(exc)
            return

        try:
            while True:
                try:
                    item_idx, url_idx, url, scheme = work_queue.get_nowait()
                except queue.Empty:
                    break

                if scheme != current_scheme:
                    set_emulated_color_scheme(driver, scheme)
                    current_scheme = scheme

                label = f"{url} [{scheme}]" if include_scheme_suffix else url
                log_stderr(f"[{item_idx + 1}/{total}] Capturing: {label}")
                if progress_callback:
                    with progress_lock:
                        progress_callback(count, total, label, "capturing")

                needs_recycle = False
                try:
                    navigate_and_wait_ready(driver, url, timeout=page_timeout)

                    slug = url_to_filename(url)
                    filename = _build_capture_filename(url_idx, slug, scheme, include_scheme_suffix)
                    filepath = os.path.join(output_dir, filename)
                    save_fullpage_screenshot(driver, filepath)

                    with progress_lock:
                        count += 1
                        saved_files.append((item_idx, filepath))
                        if progress_callback:
                            progress_callback(count, total, label, "captured")

                except PageLoadError as exc:
                    log_stderr(f"Skipped {label} [{exc.category}]: {exc.reason}")
                    record_failure(url, exc.reason, exc.category, scheme)
                    if exc.category == "driver_error" or (
                        exc.category == "timeout" and not is_driver_healthy(driver)
                    ):
                        needs_recycle = True
                except (TimeoutException, WebDriverException) as exc:
                    reason = str(exc).splitlines()[0][:180] if str(exc) else type(exc).__name__
                    log_stderr(f"Driver error capturing {label}: {reason}")
                    record_failure(url, reason, "driver_error", scheme)
                    needs_recycle = True
                except Exception as exc:
                    reason = str(exc).splitlines()[0][:180] if str(exc) else type(exc).__name__
                    log_stderr(f"Error capturing {label}: {reason}")
                    record_failure(url, reason, "load_error", scheme)

                if needs_recycle:
                    try:
                        driver = recycle_driver(driver, driver_path, color_scheme=current_scheme)
                    except Exception as recycle_exc:
                        log_stderr(f"Failed to recreate worker driver: {recycle_exc}")
                        with driver_errors_lock:
                            driver_errors.append(recycle_exc)
                        driver = None
                        return
        finally:
            safe_quit(driver)

    with ThreadPoolExecutor(max_workers=worker_count) as executor:
        futures = [executor.submit(worker) for _ in range(worker_count)]
        for future in futures:
            future.result()

    if len(driver_errors) == worker_count:
        raise driver_errors[0]

    if progress_callback:
        with progress_lock:
            progress_callback(count, total, "", "done")
    log_stderr(f"\nDone. Captured {len(saved_files)}/{total} pages.")
    saved_files.sort(key=lambda item: item[0])
    return [path for _, path in saved_files]
