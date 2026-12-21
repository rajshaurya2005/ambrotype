"""Headless Chrome / Selenium BFS discovery and full-page screenshot capture engine."""

from __future__ import annotations

import base64
import os
import queue
import re
import sys
import threading
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable
from urllib.parse import urldefrag, urlparse, urlunparse

# Suppress webdriver-manager stdout logs so stdio MCP transport is never polluted
os.environ.setdefault("WDM_LOG", "0")

import tldextract
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from webdriver_manager.chrome import ChromeDriverManager

from backend.config import (
    DEFAULT_WORKERS,
    MAX_CAPTURE_HEIGHT,
    PAGE_LOAD_TIMEOUT,
    SKIP_ASSET_EXTENSIONS,
)

DEFAULT_MAX_WORKERS = DEFAULT_WORKERS

_driver_path_lock = threading.Lock()
_driver_path: str | None = None

ProgressCallback = Callable[[int, int, str, str], None]


def _log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def get_chromedriver_path() -> str:
    global _driver_path
    with _driver_path_lock:
        if not _driver_path or not os.path.exists(_driver_path):
            _driver_path = ChromeDriverManager().install()
        return _driver_path


def _normalize_url(url: str) -> str:
    """Normalize an http(s) URL for deduplication (fragment, case, default port, trailing slash)."""
    try:
        clean_href, _ = urldefrag(str(url).strip())
        if not clean_href:
            return ""
        parsed = urlparse(clean_href)
        scheme = parsed.scheme.lower()
        hostname = parsed.hostname
        if scheme not in ("http", "https") or not hostname:
            return ""
        port = parsed.port
    except ValueError:
        return ""

    host_part = f"[{hostname}]" if ":" in hostname else hostname
    if port is not None and not ((scheme == "http" and port == 80) or (scheme == "https" and port == 443)):
        netloc = f"{host_part}:{port}"
    else:
        netloc = host_part

    path = parsed.path or "/"
    if path != "/":
        path = path.rstrip("/") or "/"

    return urlunparse((scheme, netloc, path, parsed.params, parsed.query, ""))


def _extract_domain_key(url: str) -> str:
    """Return canonical domain key for internal link matching.

    Supports localhost, loopback, and LAN IPs by comparing `parsed.netloc.lower()`
    whenever `tldextract` yields an empty suffix.
    """
    try:
        parsed = urlparse(url)
    except ValueError:
        return ""
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return ""
    extracted = tldextract.extract(url)
    if not extracted.suffix:
        return parsed.netloc.lower()
    return f"{extracted.domain}.{extracted.suffix}".lower()


def _is_skippable_asset(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except ValueError:
        return True
    suffix = Path(parsed.path.lower()).suffix
    return suffix in SKIP_ASSET_EXTENSIONS


def setup_driver(driver_path: str | None = None) -> webdriver.Chrome:
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--window-size=1920,1080")
    options.add_argument("--force-device-scale-factor=1")
    options.add_argument("--disable-blink-features=AutomationControlled")
    options.add_argument("--hide-scrollbars")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")

    path = driver_path or get_chromedriver_path()
    driver = webdriver.Chrome(service=Service(path), options=options)
    driver.set_page_load_timeout(PAGE_LOAD_TIMEOUT)

    # Force light mode to avoid dark-mode white text on light backgrounds
    try:
        driver.execute_cdp_cmd(
            "Emulation.setEmulatedMedia",
            {"features": [{"name": "prefers-color-scheme", "value": "light"}]},
        )
    except Exception as exc:
        _log(f"Warning: could not set emulated color scheme: {exc}")

    return driver


def _safe_quit(driver: webdriver.Chrome | None) -> None:
    if driver is None:
        return
    try:
        driver.quit()
    except Exception:
        pass


def scroll_full_page(driver: webdriver.Chrome) -> None:
    raw_height = driver.execute_script(
        "return document.body ? document.body.scrollHeight "
        ": (document.documentElement ? document.documentElement.scrollHeight : 0);"
    )
    try:
        height = int(raw_height or 0)
    except (TypeError, ValueError):
        height = 0

    clamped_height = min(max(height, 0), MAX_CAPTURE_HEIGHT)
    step = 500
    for y in range(0, clamped_height, step):
        driver.execute_script(f"window.scrollTo(0, {y});")
        time.sleep(0.25)

    driver.execute_script(f"window.scrollTo(0, {clamped_height});")
    time.sleep(0.6)


def wait_full_load(driver: webdriver.Chrome, timeout: int = PAGE_LOAD_TIMEOUT) -> None:
    start = time.time()
    while time.time() - start < timeout:
        try:
            if driver.execute_script("return document.readyState") == "complete":
                break
        except Exception:
            pass
        time.sleep(0.5)

    # Inject CSS to make animations/transitions instant
    driver.execute_script("""
        if (document.head) {
            const style = document.createElement('style');
            style.textContent = `
                * {
                    animation-duration: 0.001s !important;
                    animation-delay: 0s !important;
                    transition-duration: 0.001s !important;
                    transition-delay: 0s !important;
                }
            `;
            document.head.appendChild(style);
        }
    """)

    time.sleep(0.5)
    driver.execute_script("window.scrollTo(0, 0);")
    scroll_full_page(driver)
    time.sleep(0.5)

    driver.execute_script("""
        document.querySelectorAll('img').forEach(img => {
            img.loading = 'eager';
            if (img.dataset.src) img.src = img.dataset.src;
        });
    """)

    driver.execute_script("""
        document.querySelectorAll('*').forEach(el => {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                el.style.position = 'static';
            }
        });
    """)


def save_fullpage_screenshot(driver: webdriver.Chrome, path: str) -> None:
    raw_width = driver.execute_script(
        "return Math.max("
        "document.documentElement ? document.documentElement.scrollWidth : 0, "
        "document.body ? document.body.scrollWidth : 0, 1920);"
    )
    raw_height = driver.execute_script(
        "return Math.max("
        "document.documentElement ? document.documentElement.scrollHeight : 0, "
        "document.body ? document.body.scrollHeight : 0, 1080);"
    )

    try:
        width = max(1920, min(int(raw_width or 1920), 4096))
    except (TypeError, ValueError, OverflowError):
        width = 1920
    try:
        height = max(1080, min(int(raw_height or 1080), MAX_CAPTURE_HEIGHT))
    except (TypeError, ValueError, OverflowError):
        height = 1080

    # Resize window so everything fits in the viewport and triggers IntersectionObservers
    driver.set_window_size(width, height)
    time.sleep(1.0)

    result = driver.execute_cdp_cmd(
        "Page.captureScreenshot",
        {
            "format": "png",
            "captureBeyondViewport": True,
            "fromSurface": True,
        },
    )

    with open(path, "wb") as f:
        f.write(base64.b64decode(result["data"]))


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
            clean_href = _normalize_url(href)
            if not clean_href or _is_skippable_asset(clean_href):
                continue
            if _extract_domain_key(clean_href) == base_domain:
                links.add(clean_href)
        except Exception:
            continue
    return links


def discover_pages(
    start_url: str,
    max_pages: int = 50,
    progress_callback: ProgressCallback | None = None,
    max_workers: int = DEFAULT_WORKERS,
) -> list[str]:
    """Crawl a website BFS-style and return discovered internal URLs (up to max_pages)."""
    if max_pages <= 0:
        if progress_callback:
            progress_callback(0, max_pages, "", "done")
        return []

    clean_start = _normalize_url(start_url)
    base_domain = _extract_domain_key(clean_start)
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
                try:
                    with condition:
                        current_count = len(discovered)
                    _log(f"[discover {current_count + 1}] Visiting: {url}")
                    report(url, "scanning")

                    driver.get(url)
                    start = time.time()
                    while time.time() - start < 15:
                        try:
                            if driver.execute_script("return document.readyState") == "complete":
                                break
                        except Exception:
                            pass
                        time.sleep(0.3)
                    time.sleep(0.5)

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

                except Exception as exc:
                    _log(f"Discovery error on {url}: {exc}")
                    with condition:
                        visited.add(url)
                    report(url, f"error: {exc}")
                finally:
                    with condition:
                        in_flight -= 1
                        condition.notify_all()
        finally:
            _safe_quit(driver)

    with ThreadPoolExecutor(max_workers=worker_count) as executor:
        futures = [executor.submit(worker) for _ in range(worker_count)]
        for future in futures:
            future.result()

    if len(driver_errors) == worker_count:
        raise driver_errors[0]

    report("", "done")
    _log(f"\nDiscovery done. Found {len(discovered)} pages.")
    return discovered


def url_to_filename(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.strip("/")
    if not path:
        return "index"
    clean_path = re.sub(r"[^a-zA-Z0-9\-_]", "_", path)
    clean_path = re.sub(r"_+", "_", clean_path)
    return clean_path[:60]


def crawl_and_capture(
    urls: list[str],
    output_dir: str = "screenshots",
    progress_callback: ProgressCallback | None = None,
    max_workers: int = DEFAULT_WORKERS,
) -> list[str]:
    """Capture full-page screenshots for a given list of URLs."""
    os.makedirs(output_dir, exist_ok=True)
    total = len(urls)
    if total == 0:
        if progress_callback:
            progress_callback(0, 0, "", "done")
        _log("\nDone. Captured 0 pages.")
        return []

    worker_count = min(max(1, int(max_workers)), total)
    driver_path = get_chromedriver_path()

    work_queue: queue.Queue[tuple[int, str]] = queue.Queue()
    for idx, url in enumerate(urls):
        work_queue.put((idx, url))

    progress_lock = threading.Lock()
    count = 0
    saved_files: list[tuple[int, str]] = []
    driver_errors: list[Exception] = []
    driver_errors_lock = threading.Lock()

    def worker() -> None:
        nonlocal count
        driver: webdriver.Chrome | None = None
        try:
            driver = setup_driver(driver_path)
        except Exception as exc:
            with driver_errors_lock:
                driver_errors.append(exc)
            return

        try:
            while True:
                try:
                    idx, url = work_queue.get_nowait()
                except queue.Empty:
                    break

                _log(f"[{idx + 1}/{total}] Capturing: {url}")
                if progress_callback:
                    with progress_lock:
                        progress_callback(count, total, url, "capturing")

                try:
                    driver.get(url)
                    wait_full_load(driver)

                    slug = url_to_filename(url)
                    filename = f"{idx + 1:02d}_{slug}.png"
                    filepath = os.path.join(output_dir, filename)
                    save_fullpage_screenshot(driver, filepath)

                    with progress_lock:
                        count += 1
                        saved_files.append((idx, filepath))
                        if progress_callback:
                            progress_callback(count, total, url, "captured")

                except Exception as exc:
                    _log(f"Error capturing {url}: {exc}")
                    with progress_lock:
                        count += 1
                        if progress_callback:
                            progress_callback(count, total, url, f"error: {exc}")
        finally:
            _safe_quit(driver)

    with ThreadPoolExecutor(max_workers=worker_count) as executor:
        futures = [executor.submit(worker) for _ in range(worker_count)]
        for future in futures:
            future.result()

    if len(driver_errors) == worker_count:
        raise driver_errors[0]

    if progress_callback:
        with progress_lock:
            progress_callback(count, total, "", "done")
    _log(f"\nDone. Captured {count} pages.")
    saved_files.sort(key=lambda item: item[0])
    return [path for _, path in saved_files]
