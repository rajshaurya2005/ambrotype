from __future__ import annotations

import os
import threading
import time
from typing import Literal

from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service

from backend.config import PAGE_LOAD_TIMEOUT
from backend.crawler.errors import PageLoadError, log_stderr
from backend.crawler.scripts import READINESS_OBSERVER_JS
from backend.crawler.url_utils import is_blank_href

os.environ.setdefault("WDM_LOG", "0")

_driver_path_lock = threading.Lock()
_driver_path: str | None = None


def get_chromedriver_path() -> str:
    global _driver_path
    with _driver_path_lock:
        if not _driver_path or not os.path.exists(_driver_path):
            os.environ.setdefault("WDM_LOG", "0")
            from webdriver_manager.chrome import ChromeDriverManager

            _driver_path = ChromeDriverManager().install()
        return _driver_path


def set_emulated_color_scheme(
    driver: webdriver.Chrome,
    color_scheme: Literal["light", "dark"] = "light",
) -> None:
    try:
        driver.execute_cdp_cmd(
            "Emulation.setEmulatedMedia",
            {"features": [{"name": "prefers-color-scheme", "value": color_scheme}]},
        )
    except Exception as exc:
        log_stderr(f"Warning: could not set emulated color scheme: {exc}")


def setup_driver(
    driver_path: str | None = None,
    color_scheme: Literal["light", "dark"] = "light",
) -> webdriver.Chrome:
    options = Options()
    options.page_load_strategy = "none"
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
    driver.set_script_timeout(5)

    set_emulated_color_scheme(driver, color_scheme)

    try:
        driver.execute_cdp_cmd(
            "Page.addScriptToEvaluateOnNewDocument",
            {"source": READINESS_OBSERVER_JS},
        )
    except Exception as exc:
        log_stderr(f"Warning: could not install readiness observer: {exc}")

    return driver


def safe_quit(driver: webdriver.Chrome | None) -> None:
    if driver is None:
        return
    try:
        driver.quit()
    except Exception:
        pass


def stop_loading(driver: webdriver.Chrome) -> bool:
    try:
        driver.execute_cdp_cmd("Page.stopLoading", {})
        return True
    except Exception as exc:
        log_stderr(f"Warning: CDP Page.stopLoading failed: {exc}")
        return False


def is_driver_healthy(driver: webdriver.Chrome) -> bool:
    try:
        return driver.execute_script("return 1") == 1
    except Exception:
        return False


def recycle_driver(
    driver: webdriver.Chrome | None,
    driver_path: str,
    color_scheme: Literal["light", "dark"] = "light",
) -> webdriver.Chrome:
    log_stderr("Recreating Chrome worker driver after hang/error...")
    safe_quit(driver)
    return setup_driver(driver_path, color_scheme=color_scheme)


def reset_to_blank(driver: webdriver.Chrome, timeout: float = 3.0) -> None:
    try:
        current = str(driver.execute_script("return String(location.href || '');") or "")
    except WebDriverException as exc:
        raise PageLoadError(
            f"Browser unresponsive before navigation: {exc}", category="driver_error"
        ) from exc

    if is_blank_href(current):
        return

    reset_deadline = time.monotonic() + max(0.5, timeout)
    try:
        driver.set_page_load_timeout(max(2.0, timeout))
        driver.get("about:blank")
    except (TimeoutException, WebDriverException) as exc:
        raise PageLoadError(f"Failed to reset tab before navigation: {exc}", category="driver_error") from exc

    while time.monotonic() < reset_deadline:
        try:
            href = str(driver.execute_script("return String(location.href || '');") or "")
            if is_blank_href(href):
                return
        except WebDriverException as exc:
            raise PageLoadError(
                f"Browser unresponsive while resetting tab: {exc}", category="driver_error"
            ) from exc
        time.sleep(0.05)

    stop_loading(driver)
    raise PageLoadError("Timed out resetting browser tab before navigation", category="driver_error")
