from __future__ import annotations

import threading
from collections import deque
from concurrent.futures import ThreadPoolExecutor

from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException

from backend.config import DEFAULT_WORKERS, DISCOVER_PAGE_TIMEOUT
from backend.crawler.driver import (
    get_chromedriver_path,
    is_driver_healthy,
    recycle_driver,
    safe_quit,
    setup_driver,
)
from backend.crawler.errors import PageLoadError, ProgressCallback, log_stderr
from backend.crawler.readiness import navigate_for_discover
from backend.crawler.url_utils import extract_domain_key, is_skippable_asset, normalize_url


def get_internal_links(driver: webdriver.Chrome, base_domain: str) -> set[str]:
    if not base_domain:
        return set()

    anchors = driver.find_elements("tag name", "a")
    links: set[str] = set()
    for anchor in anchors:
        try:
            href = anchor.get_attribute("href")
            if not href:
                continue
            clean_href = normalize_url(href)
            if not clean_href or is_skippable_asset(clean_href):
                continue
            if extract_domain_key(clean_href) == base_domain:
                links.add(clean_href)
        except Exception:
            continue
    return links


def discover_pages(
    start_url: str,
    max_pages: int = 50,
    progress_callback: ProgressCallback | None = None,
    max_workers: int = DEFAULT_WORKERS,
    page_timeout: float = DISCOVER_PAGE_TIMEOUT,
) -> list[str]:
    if max_pages <= 0:
        if progress_callback:
            progress_callback(0, max_pages, "", "done")
        return []

    clean_start = normalize_url(start_url)
    base_domain = extract_domain_key(clean_start)
    if not clean_start or not base_domain:
        raise ValueError(f"Invalid URL '{start_url}'. Must start with http:// or https://.")

    worker_count = 1 if max_pages <= 1 else min(max(1, int(max_workers)), max_pages)
    driver_path = get_chromedriver_path()

    condition = threading.Condition()
    callback_lock = threading.Lock()
    bfs_queue: deque[str] = deque([clean_start])
    enqueued: set[str] = {clean_start}
    visited: set[str] = set()
    discovered: list[str] = []
    in_flight = 0
    driver_errors: list[Exception] = []
    driver_errors_lock = threading.Lock()

    def report(url: str, status_msg: str) -> None:
        if not progress_callback:
            return
        with callback_lock:
            with condition:
                current_count = len(discovered)
            progress_callback(current_count, max_pages, url, status_msg)

    def get_next_url() -> str | None:
        nonlocal in_flight
        with condition:
            while True:
                if len(discovered) >= max_pages:
                    return None
                if bfs_queue and (len(discovered) + in_flight) < max_pages:
                    url = bfs_queue.popleft()
                    in_flight += 1
                    return url
                if in_flight == 0 and not bfs_queue:
                    return None
                condition.wait()

    def worker() -> None:
        nonlocal in_flight
        driver: webdriver.Chrome | None = None
        try:
            driver = setup_driver(driver_path)
        except Exception as exc:
            with driver_errors_lock:
                driver_errors.append(exc)
            with condition:
                condition.notify_all()
            return

        try:
            while True:
                url = get_next_url()
                if url is None:
                    break
                needs_recycle = False
                try:
                    with condition:
                        current_count = len(discovered)
                    log_stderr(f"[discover {current_count + 1}] Visiting: {url}")
                    report(url, "scanning")

                    navigate_for_discover(driver, url, timeout=page_timeout)

                    with condition:
                        visited.add(url)
                        added = len(discovered) < max_pages
                        if added:
                            discovered.append(url)
                        need_links = added and len(discovered) < max_pages
                        condition.notify_all()

                    if added:
                        report(url, "found")

                    if need_links:
                        links = get_internal_links(driver, base_domain)
                        with condition:
                            for link in links:
                                if link not in visited and link not in enqueued:
                                    enqueued.add(link)
                                    bfs_queue.append(link)
                            condition.notify_all()

                except PageLoadError as exc:
                    log_stderr(f"Discovery skipped {url} [{exc.category}]: {exc.reason}")
                    with condition:
                        visited.add(url)
                    report(url, f"error: {exc.reason}")
                    if exc.category == "driver_error" or (
                        exc.category == "timeout" and not is_driver_healthy(driver)
                    ):
                        needs_recycle = True
                except (TimeoutException, WebDriverException) as exc:
                    log_stderr(f"Discovery driver error on {url}: {exc}")
                    with condition:
                        visited.add(url)
                    report(url, f"error: {exc}")
                    needs_recycle = True
                except Exception as exc:
                    log_stderr(f"Discovery error on {url}: {exc}")
                    with condition:
                        visited.add(url)
                    report(url, f"error: {exc}")
                finally:
                    with condition:
                        in_flight -= 1
                        condition.notify_all()

                if needs_recycle:
                    try:
                        driver = recycle_driver(driver, driver_path)
                    except Exception as recycle_exc:
                        log_stderr(f"Failed to recreate discovery driver: {recycle_exc}")
                        with driver_errors_lock:
                            driver_errors.append(recycle_exc)
                        driver = None
                        break
        finally:
            safe_quit(driver)

    with ThreadPoolExecutor(max_workers=worker_count) as executor:
        futures = [executor.submit(worker) for _ in range(worker_count)]
        for future in futures:
            future.result()

    if len(driver_errors) == worker_count:
        raise driver_errors[0]

    report("", "done")
    log_stderr(f"\nDiscovery done. Found {len(discovered)} pages.")
    return discovered
