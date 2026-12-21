from __future__ import annotations

import time
from typing import Any

from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException

from backend.config import (
    DISCOVER_PAGE_TIMEOUT,
    DOM_QUIET_SECONDS,
    MAX_INFLIGHT_FOR_IDLE,
    NETWORK_QUIET_SECONDS,
    PAGE_SETTLE_TIMEOUT,
    READINESS_POLL_INTERVAL,
    SPA_HYDRATION_GRACE_SECONDS,
)
from backend.crawler.driver import reset_to_blank, stop_loading
from backend.crawler.errors import (
    BROWSER_NET_ERROR_RE,
    CHROME_ERROR_PREFIXES,
    PageLoadError,
    log_stderr,
    remaining,
    sleep_bounded,
)
from backend.crawler.scripts import READINESS_PROBE_JS
from backend.crawler.url_utils import is_blank_href


def probe_page_state(driver: webdriver.Chrome) -> dict[str, Any]:
    raw = driver.execute_script(READINESS_PROBE_JS)
    if not isinstance(raw, dict):
        return {}
    return raw


def check_error_state(driver: webdriver.Chrome, url: str, probe: dict[str, Any]) -> None:
    href = str(probe.get("href", "") or "")
    is_chrome_error = bool(probe.get("isChromeError")) or href.lower().startswith(CHROME_ERROR_PREFIXES)

    if not is_chrome_error:
        try:
            driver_url = str(driver.current_url or "").lower()
            if driver_url.startswith(CHROME_ERROR_PREFIXES):
                is_chrome_error = True
        except Exception:
            pass

    if is_chrome_error:
        detail = str(probe.get("errorText") or "").strip()
        if detail:
            raise PageLoadError(f"Browser error loading page ({detail})", category="browser_error")
        raise PageLoadError(f"Browser error page encountered for {url}", category="browser_error")

    status = int(probe.get("responseStatus") or 0)
    if status >= 400:
        raise PageLoadError(f"HTTP {status} error loading {url}", category="http_error")


def start_navigation(driver: webdriver.Chrome, url: str, timeout: float, deadline: float) -> None:
    reset_budget = min(3.0, max(1.0, remaining(deadline)))
    reset_to_blank(driver, timeout=reset_budget)

    left = remaining(deadline)
    if left <= 0:
        raise PageLoadError(
            f"Timed out before navigating to {url} ({timeout:.1f}s limit)", category="timeout"
        )

    try:
        driver.set_page_load_timeout(max(1.0, min(timeout, left)))
        driver.get(url)
    except TimeoutException as exc:
        stopped = stop_loading(driver)
        category = "timeout" if stopped else "driver_error"
        raise PageLoadError(f"Navigation timed out after {timeout:.1f}s", category=category) from exc
    except WebDriverException as exc:
        msg = str(exc)
        match = BROWSER_NET_ERROR_RE.search(msg)
        if match:
            raise PageLoadError(
                f"Browser network error ({match.group(1)})", category="browser_error"
            ) from exc
        raise PageLoadError(
            f"WebDriver navigation error: {msg.splitlines()[0][:180]}", category="driver_error"
        ) from exc


def wait_for_commit_and_complete(
    driver: webdriver.Chrome,
    url: str,
    timeout: float,
    deadline: float,
) -> dict[str, Any]:
    def _finish_on_timeout() -> dict[str, Any]:
        stopped = stop_loading(driver)
        if not stopped:
            raise PageLoadError(
                f"Page hung and CDP Page.stopLoading failed after {timeout:.1f}s",
                category="driver_error",
            )
        try:
            driver.set_script_timeout(3.0)
            probe = probe_page_state(driver)
        except WebDriverException as exc:
            raise PageLoadError(
                f"Page hung and renderer stopped responding after {timeout:.1f}s",
                category="driver_error",
            ) from exc

        try:
            check_error_state(driver, url, probe)
        except PageLoadError as exc:
            if exc.category == "http_error":
                raise
            raise PageLoadError(
                f"Page did not finish loading within {timeout:.1f}s ({exc.reason})", category="timeout"
            ) from exc
        href = str(probe.get("href", "") or "")
        ready_state = str(probe.get("readyState", "") or "")
        if is_blank_href(href):
            raise PageLoadError(f"Page never responded within {timeout:.1f}s", category="timeout")
        if ready_state != "complete":
            raise PageLoadError(
                f"Page did not finish loading within {timeout:.1f}s (readyState={ready_state or 'unknown'})",
                category="timeout",
            )
        return probe

    while True:
        left = remaining(deadline)
        if left <= 0:
            return _finish_on_timeout()

        try:
            driver.set_script_timeout(max(0.25, left))
            probe = probe_page_state(driver)
        except TimeoutException:
            if remaining(deadline) <= 0.1:
                return _finish_on_timeout()
            continue
        except WebDriverException as exc:
            raise PageLoadError(
                f"WebDriver error while checking page load: {str(exc).splitlines()[0][:180]}",
                category="driver_error",
            ) from exc

        check_error_state(driver, url, probe)
        href = str(probe.get("href", "") or "")
        ready_state = str(probe.get("readyState", "") or "")
        if not is_blank_href(href) and ready_state == "complete":
            try:
                driver.set_script_timeout(5.0)
            except Exception:
                pass
            return probe

        sleep_bounded(READINESS_POLL_INTERVAL, deadline)


def wait_for_settle(
    driver: webdriver.Chrome,
    url: str,
    initial_probe: dict[str, Any],
    deadline: float,
) -> dict[str, Any]:
    now = time.monotonic()
    settle_deadline = min(deadline, now + PAGE_SETTLE_TIMEOUT)
    hydration_deadline = min(settle_deadline, now + SPA_HYDRATION_GRACE_SECONDS)
    dom_quiet_ms = DOM_QUIET_SECONDS * 1000.0
    net_quiet_ms = NETWORK_QUIET_SECONDS * 1000.0
    fallback_quiet_since = now

    probe = initial_probe
    while True:
        check_error_state(driver, url, probe)

        has_content = bool(probe.get("hasContent"))
        pending_media = bool(probe.get("pendingMedia"))
        has_probe = bool(probe.get("hasProbe"))
        inflight = int(probe.get("inflight") or 0)
        since_mut = float(probe.get("sinceLastMutationMs") or 0.0)
        since_net_start = float(probe.get("sinceLastNetworkStartMs") or 0.0)
        since_net_end = float(probe.get("sinceLastNetworkEndMs") or 0.0)
        fonts_ready = bool(probe.get("fontsReady", True))
        cur_time = time.monotonic()

        if has_content:
            if has_probe:
                dom_quiet = since_mut >= dom_quiet_ms
                net_quiet = (inflight == 0 and since_net_end >= net_quiet_ms) or (
                    inflight <= MAX_INFLIGHT_FOR_IDLE and since_net_start >= net_quiet_ms
                )
                if dom_quiet and net_quiet and fonts_ready:
                    return probe
            else:
                if fonts_ready and (cur_time - fallback_quiet_since) >= DOM_QUIET_SECONDS:
                    return probe
        else:
            fallback_quiet_since = cur_time
            if not pending_media and cur_time >= hydration_deadline:
                raise PageLoadError(
                    f"Page remained blank after {SPA_HYDRATION_GRACE_SECONDS:.1f}s hydration grace window",
                    category="blank_page",
                )

        if cur_time >= settle_deadline:
            if not has_content:
                raise PageLoadError(
                    "Page remained blank when readiness settle timeout expired",
                    category="blank_page",
                )
            log_stderr(f"Soft settle cap reached for {url}; proceeding with rendered page.")
            return probe

        sleep_bounded(READINESS_POLL_INTERVAL, settle_deadline)
        try:
            probe = probe_page_state(driver)
        except WebDriverException as exc:
            raise PageLoadError(
                f"WebDriver error during page settle: {str(exc).splitlines()[0][:180]}",
                category="driver_error",
            ) from exc


def navigate_for_discover(
    driver: webdriver.Chrome,
    url: str,
    timeout: float = DISCOVER_PAGE_TIMEOUT,
) -> None:
    effective_timeout = max(0.5, float(timeout))
    deadline = time.monotonic() + effective_timeout
    start_navigation(driver, url, effective_timeout, deadline)
    probe = wait_for_commit_and_complete(driver, url, effective_timeout, deadline)
    check_error_state(driver, url, probe)
