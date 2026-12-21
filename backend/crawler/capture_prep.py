from __future__ import annotations

import base64
import time

from selenium import webdriver

from backend.config import (
    IMAGE_LOAD_TIMEOUT,
    MAX_CAPTURE_HEIGHT,
    PAGE_LOAD_TIMEOUT,
    READINESS_POLL_INTERVAL,
    SCROLL_STEP_PX,
    SCROLL_STEP_WAIT,
)
from backend.crawler.errors import PageLoadError, log_stderr, remaining, sleep_bounded
from backend.crawler.readiness import start_navigation, wait_for_commit_and_complete, wait_for_settle
from backend.crawler.scripts import (
    CHECK_IMAGES_READY_JS,
    FLATTEN_FIXED_STICKY_JS,
    INSTANT_ANIMATION_CSS_JS,
    PROMOTE_LAZY_IMAGES_JS,
)


def inject_instant_animation_css(driver: webdriver.Chrome) -> None:
    driver.execute_script(INSTANT_ANIMATION_CSS_JS)


def flatten_fixed_sticky(driver: webdriver.Chrome) -> None:
    driver.execute_script(FLATTEN_FIXED_STICKY_JS)


def wait_for_images(driver: webdriver.Chrome, deadline: float) -> None:
    img_deadline = min(deadline, time.monotonic() + IMAGE_LOAD_TIMEOUT)
    while True:
        try:
            status = driver.execute_script(CHECK_IMAGES_READY_JS)
        except Exception:
            return
        if not isinstance(status, dict):
            return
        pending = int(status.get("pending") or 0)
        decoding = int(status.get("decoding") or 0)
        if pending == 0 and decoding == 0:
            return
        if time.monotonic() >= img_deadline:
            log_stderr(f"Image wait cap reached (pending={pending}, decoding={decoding}); continuing.")
            return
        sleep_bounded(READINESS_POLL_INTERVAL, img_deadline)


def flush_paint(driver: webdriver.Chrome) -> None:
    try:
        driver.set_script_timeout(2.0)
        driver.execute_async_script(
            "const done = arguments[arguments.length - 1];"
            "requestAnimationFrame(() => requestAnimationFrame(() => done(true)));"
        )
    except Exception:
        time.sleep(0.15)
    finally:
        try:
            driver.set_script_timeout(5.0)
        except Exception:
            pass


def scroll_full_page(driver: webdriver.Chrome, deadline: float | None = None) -> None:
    raw_height = driver.execute_script(
        "return document.body ? document.body.scrollHeight "
        ": (document.documentElement ? document.documentElement.scrollHeight : 0);"
    )
    try:
        height = int(raw_height or 0)
    except (TypeError, ValueError):
        height = 0

    clamped_height = min(max(height, 0), MAX_CAPTURE_HEIGHT)
    step = max(200, SCROLL_STEP_PX)
    for y in range(0, clamped_height, step):
        if deadline is not None and remaining(deadline) <= 0.25:
            break
        driver.execute_script(f"window.scrollTo(0, {y});")
        if deadline is not None:
            sleep_bounded(SCROLL_STEP_WAIT, deadline)
        else:
            time.sleep(SCROLL_STEP_WAIT)

    if clamped_height > 0:
        driver.execute_script(f"window.scrollTo(0, {clamped_height});")
        if deadline is not None:
            sleep_bounded(0.15, deadline)
        else:
            time.sleep(0.15)


def prepare_loaded_page_for_capture(driver: webdriver.Chrome, deadline: float) -> None:
    inject_instant_animation_css(driver)
    driver.execute_script("window.scrollTo(0, 0);")
    scroll_full_page(driver, deadline=deadline)
    driver.execute_script(PROMOTE_LAZY_IMAGES_JS)
    wait_for_images(driver, deadline)
    driver.execute_script("window.scrollTo(0, 0);")
    flatten_fixed_sticky(driver)


def wait_full_load(
    driver: webdriver.Chrome,
    timeout: float = PAGE_LOAD_TIMEOUT,
    deadline: float | None = None,
) -> None:
    effective_deadline = deadline if deadline is not None else (time.monotonic() + max(0.5, float(timeout)))
    url = ""
    try:
        url = str(driver.execute_script("return String(location.href || '');") or "")
    except Exception:
        pass

    probe = wait_for_commit_and_complete(driver, url, float(timeout), effective_deadline)
    wait_for_settle(driver, url, probe, effective_deadline)
    prepare_loaded_page_for_capture(driver, effective_deadline)


def navigate_and_wait_ready(
    driver: webdriver.Chrome,
    url: str,
    timeout: float = PAGE_LOAD_TIMEOUT,
) -> None:
    effective_timeout = max(0.5, float(timeout))
    deadline = time.monotonic() + effective_timeout
    start_navigation(driver, url, effective_timeout, deadline)
    probe = wait_for_commit_and_complete(driver, url, effective_timeout, deadline)
    wait_for_settle(driver, url, probe, deadline)
    prepare_loaded_page_for_capture(driver, deadline)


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

    driver.set_window_size(width, height)
    flush_paint(driver)

    result = driver.execute_cdp_cmd(
        "Page.captureScreenshot",
        {
            "format": "png",
            "captureBeyondViewport": True,
            "fromSurface": True,
        },
    )

    data = result.get("data") if isinstance(result, dict) else None
    if not data:
        raise PageLoadError("Empty screenshot data returned by Chrome", category="driver_error")

    with open(path, "wb") as f:
        f.write(base64.b64decode(data))
