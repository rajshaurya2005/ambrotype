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
from typing import Any, Callable
from urllib.parse import urldefrag, urlparse, urlunparse

# Suppress webdriver-manager stdout logs so stdio MCP transport is never polluted
os.environ.setdefault("WDM_LOG", "0")

import tldextract
from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from webdriver_manager.chrome import ChromeDriverManager

from backend.config import (
    DEFAULT_WORKERS,
    DISCOVER_PAGE_TIMEOUT,
    DOM_QUIET_SECONDS,
    IMAGE_LOAD_TIMEOUT,
    MAX_CAPTURE_HEIGHT,
    MAX_INFLIGHT_FOR_IDLE,
    NETWORK_QUIET_SECONDS,
    PAGE_LOAD_TIMEOUT,
    PAGE_SETTLE_TIMEOUT,
    READINESS_POLL_INTERVAL,
    SCROLL_STEP_PX,
    SCROLL_STEP_WAIT,
    SKIP_ASSET_EXTENSIONS,
    SPA_HYDRATION_GRACE_SECONDS,
)

DEFAULT_MAX_WORKERS = DEFAULT_WORKERS

_driver_path_lock = threading.Lock()
_driver_path: str | None = None

ProgressCallback = Callable[[int, int, str, str], None]

_CHROME_ERROR_PREFIXES = (
    "chrome-error://",
    "data:text/html,chromewebdata",
    "chrome://",
)

_BROWSER_NET_ERROR_RE = re.compile(r"(net::ERR_[A-Z0-9_]+|ERR_[A-Z0-9_]+)")

# Installed via CDP Page.addScriptToEvaluateOnNewDocument so it tracks network/DOM/fonts
# from the moment each new document starts executing.
_READINESS_OBSERVER_JS = r"""
(() => {
    if (window.__spReadiness) return;
    try {
        const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const state = {
            inflight: 0,
            lastNetworkStartMs: 0,
            lastNetworkEndMs: 0,
            lastMutationMs: now(),
            fontsReady: !document.fonts,
        };

        Object.defineProperty(window, '__spReadiness', {
            value: state,
            writable: false,
            enumerable: false,
            configurable: false,
        });

        // Track document fonts readiness
        if (document.fonts && typeof document.fonts.ready?.then === 'function') {
            document.fonts.ready.then(
                () => { state.fontsReady = true; },
                () => { state.fontsReady = true; }
            );
        }

        // Track structural DOM mutations (ignore attribute churn from hover/spinners)
        if (typeof MutationObserver === 'function') {
            const mo = new MutationObserver(() => {
                state.lastMutationMs = now();
            });
            mo.observe(document, {
                childList: true,
                subtree: true,
                characterData: true,
            });
        }

        const markStart = () => {
            state.inflight += 1;
            state.lastNetworkStartMs = now();
        };
        const markEnd = () => {
            state.inflight = Math.max(0, state.inflight - 1);
            state.lastNetworkEndMs = now();
        };

        // Wrap fetch
        if (typeof window.fetch === 'function') {
            const origFetch = window.fetch;
            window.fetch = function(...args) {
                markStart();
                let res;
                try {
                    res = origFetch.apply(this, args);
                } catch (err) {
                    markEnd();
                    throw err;
                }
                if (res && typeof res.then === 'function') {
                    return res.then(
                        (v) => { markEnd(); return v; },
                        (e) => { markEnd(); throw e; }
                    );
                }
                markEnd();
                return res;
            };
        }

        // Wrap XMLHttpRequest
        if (typeof XMLHttpRequest === 'function' && XMLHttpRequest.prototype) {
            const origSend = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.send = function(...args) {
                let done = false;
                const finish = () => {
                    if (done) return;
                    done = true;
                    markEnd();
                };
                markStart();
                try {
                    this.addEventListener('loadend', finish, { once: true });
                    return origSend.apply(this, args);
                } catch (err) {
                    finish();
                    throw err;
                }
            };
        }
    } catch (_) {
        // Never break page scripts if a restrictive environment blocks hooking.
    }
})();
"""

_READINESS_PROBE_JS = r"""
const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
const href = String((typeof location !== 'undefined' && location.href) ? location.href : '');
const lowerHref = href.toLowerCase();
const isChromeError =
    lowerHref.startsWith('chrome-error://') ||
    lowerHref.startsWith('data:text/html,chromewebdata') ||
    lowerHref.startsWith('chrome://');

let responseStatus = 0;
try {
    const navEntries = performance.getEntriesByType('navigation');
    if (navEntries && navEntries.length > 0 && typeof navEntries[0].responseStatus === 'number') {
        responseStatus = navEntries[0].responseStatus;
    }
} catch (_) {}

let errorText = '';
if (isChromeError) {
    try {
        const codeEl = document.querySelector('.error-code, #error-code');
        if (codeEl && codeEl.textContent) {
            errorText = codeEl.textContent.trim().slice(0, 120);
        }
        if (!errorText && document.body && document.body.innerText) {
            const firstLine = document.body.innerText.split('\n').map(s => s.trim()).find(Boolean);
            if (firstLine) errorText = firstLine.slice(0, 120);
        }
    } catch (_) {}
}

let hasContent = false;
let pendingMedia = false;

const isElementVisible = (el) => {
    try {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    } catch (_) {
        return false;
    }
};

try {
    if (document.body) {
        const text = (document.body.innerText || '').trim();
        if (text.length > 0) {
            hasContent = true;
        }
    }
    const imgs = document.querySelectorAll('img');
    for (let i = 0; i < imgs.length; i++) {
        const img = imgs[i];
        const hasSrc = Boolean(
            img.getAttribute('src') || img.currentSrc || img.getAttribute('srcset') ||
            (img.dataset && (img.dataset.src || img.dataset.srcset))
        );
        if (!hasSrc) continue;
        if (img.complete && img.naturalWidth > 0 && isElementVisible(img)) {
            hasContent = true;
        } else if (!img.complete) {
            const style = window.getComputedStyle(img);
            if (style.display !== 'none' && style.visibility !== 'hidden') {
                pendingMedia = true;
            }
        }
    }
    if (!hasContent) {
        const mediaEls = document.querySelectorAll('svg, canvas, video, iframe, embed, object');
        for (let i = 0; i < mediaEls.length; i++) {
            if (isElementVisible(mediaEls[i])) {
                hasContent = true;
                break;
            }
        }
    }
    if (!hasContent && document.body) {
        const all = document.body.querySelectorAll('*');
        const limit = Math.min(all.length, 250);
        for (let i = 0; i < limit; i++) {
            const el = all[i];
            if (!isElementVisible(el)) continue;
            const bg = window.getComputedStyle(el).backgroundImage;
            if (bg && bg !== 'none') {
                hasContent = true;
                break;
            }
        }
    }
} catch (_) {}

const state = window.__spReadiness || null;
const inflight = state ? Math.max(0, Number(state.inflight || 0)) : 0;
const sinceLastMutationMs = state ? Math.max(0, now - state.lastMutationMs) : now;
const sinceLastNetworkStartMs = state
    ? (state.lastNetworkStartMs > 0 ? Math.max(0, now - state.lastNetworkStartMs) : now)
    : now;
const sinceLastNetworkEndMs = state
    ? (state.lastNetworkEndMs > 0 ? Math.max(0, now - state.lastNetworkEndMs) : now)
    : now;
let fontsReady = true;
try {
    if (document.fonts) {
        fontsReady = Boolean((state && state.fontsReady) || document.fonts.status === 'loaded');
    }
} catch (_) {
    fontsReady = true;
}

return {
    href,
    readyState: String(document.readyState || ''),
    responseStatus,
    isChromeError,
    errorText,
    hasContent,
    pendingMedia,
    inflight,
    sinceLastMutationMs,
    sinceLastNetworkStartMs,
    sinceLastNetworkEndMs,
    fontsReady,
    hasProbe: Boolean(state),
    pageAgeMs: now,
};
"""

_PROMOTE_LAZY_IMAGES_JS = r"""
document.querySelectorAll('picture source[data-srcset]').forEach(source => {
    const val = source.getAttribute('data-srcset');
    if (val && source.getAttribute('srcset') !== val) {
        source.srcset = val;
    }
});
document.querySelectorAll('img').forEach(img => {
    img.loading = 'eager';
    if (img.dataset && img.dataset.src && img.getAttribute('src') !== img.dataset.src) {
        img.src = img.dataset.src;
    }
    if (img.dataset && img.dataset.srcset && img.getAttribute('srcset') !== img.dataset.srcset) {
        img.srcset = img.dataset.srcset;
    }
});
"""

_CHECK_IMAGES_READY_JS = r"""
const imgs = document.querySelectorAll('img');
let pending = 0;
let decoding = 0;
for (let i = 0; i < imgs.length; i++) {
    const img = imgs[i];
    const hasSrc = Boolean(img.getAttribute('src') || img.currentSrc || img.getAttribute('srcset'));
    if (!hasSrc) continue;
    let style;
    try {
        style = window.getComputedStyle(img);
    } catch (_) {
        continue;
    }
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (!img.complete) {
        pending += 1;
        continue;
    }
    if (img.naturalWidth > 0 && typeof img.decode === 'function' && !img.__spDecodeDone) {
        if (!img.__spDecodeStarted) {
            img.__spDecodeStarted = true;
            img.decode().then(
                () => { img.__spDecodeDone = true; },
                () => { img.__spDecodeDone = true; }
            );
        }
        decoding += 1;
    }
}
return { pending, decoding };
"""


class PageLoadError(RuntimeError):
    """Structured error raised when a page fails to load, errors, or stays blank."""

    def __init__(self, reason: str, category: str = "load_error") -> None:
        super().__init__(reason)
        self.reason = reason
        self.category = category


def _log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def _remaining(deadline: float) -> float:
    return max(0.0, deadline - time.monotonic())


def _sleep_bounded(seconds: float, deadline: float) -> None:
    wait = min(max(0.0, seconds), _remaining(deadline))
    if wait > 0:
        time.sleep(wait)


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

    # Force light mode to avoid dark-mode white text on light backgrounds
    try:
        driver.execute_cdp_cmd(
            "Emulation.setEmulatedMedia",
            {"features": [{"name": "prefers-color-scheme", "value": "light"}]},
        )
    except Exception as exc:
        _log(f"Warning: could not set emulated color scheme: {exc}")

    # Install lightweight network/DOM/font readiness observer for every new document
    try:
        driver.execute_cdp_cmd(
            "Page.addScriptToEvaluateOnNewDocument",
            {"source": _READINESS_OBSERVER_JS},
        )
    except Exception as exc:
        _log(f"Warning: could not install readiness observer: {exc}")

    return driver


def _safe_quit(driver: webdriver.Chrome | None) -> None:
    if driver is None:
        return
    try:
        driver.quit()
    except Exception:
        pass


def _stop_loading(driver: webdriver.Chrome) -> bool:
    """Issue CDP Page.stopLoading to unstick pending navigation/subresources."""
    try:
        driver.execute_cdp_cmd("Page.stopLoading", {})
        return True
    except Exception as exc:
        _log(f"Warning: CDP Page.stopLoading failed: {exc}")
        return False


def _is_driver_healthy(driver: webdriver.Chrome) -> bool:
    try:
        return driver.execute_script("return 1") == 1
    except Exception:
        return False


def _recycle_driver(
    driver: webdriver.Chrome | None,
    driver_path: str,
) -> webdriver.Chrome:
    _log("Recreating Chrome worker driver after hang/error...")
    _safe_quit(driver)
    return setup_driver(driver_path)


def _is_blank_href(href: str) -> bool:
    lower = (href or "").strip().lower()
    return lower in ("", "about:blank", "data:,")


def _reset_to_blank(driver: webdriver.Chrome, timeout: float = 3.0) -> None:
    """Clear the previous document so a hanging next navigation never shows stale content."""
    try:
        current = str(driver.execute_script("return String(location.href || '');") or "")
    except WebDriverException as exc:
        raise PageLoadError(f"Browser unresponsive before navigation: {exc}", category="driver_error") from exc

    if _is_blank_href(current):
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
            if _is_blank_href(href):
                return
        except WebDriverException as exc:
            raise PageLoadError(f"Browser unresponsive while resetting tab: {exc}", category="driver_error") from exc
        time.sleep(0.05)

    _stop_loading(driver)
    raise PageLoadError("Timed out resetting browser tab before navigation", category="driver_error")


def _probe_page_state(driver: webdriver.Chrome) -> dict[str, Any]:
    raw = driver.execute_script(_READINESS_PROBE_JS)
    if not isinstance(raw, dict):
        return {}
    return raw


def _check_error_state(driver: webdriver.Chrome, url: str, probe: dict[str, Any]) -> None:
    """Raise PageLoadError immediately on browser error pages or HTTP >= 400."""
    href = str(probe.get("href", "") or "")
    is_chrome_error = bool(probe.get("isChromeError")) or href.lower().startswith(_CHROME_ERROR_PREFIXES)

    if not is_chrome_error:
        try:
            driver_url = str(driver.current_url or "").lower()
            if driver_url.startswith(_CHROME_ERROR_PREFIXES):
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


def _start_navigation(driver: webdriver.Chrome, url: str, timeout: float, deadline: float) -> None:
    """Reset tab to about:blank and initiate bounded non-blocking navigation."""
    reset_budget = min(3.0, max(1.0, _remaining(deadline)))
    _reset_to_blank(driver, timeout=reset_budget)

    remaining = _remaining(deadline)
    if remaining <= 0:
        raise PageLoadError(f"Timed out before navigating to {url} ({timeout:.1f}s limit)", category="timeout")

    try:
        driver.set_page_load_timeout(max(1.0, min(timeout, remaining)))
        driver.get(url)
    except TimeoutException as exc:
        stopped = _stop_loading(driver)
        category = "timeout" if stopped else "driver_error"
        raise PageLoadError(f"Navigation timed out after {timeout:.1f}s", category=category) from exc
    except WebDriverException as exc:
        msg = str(exc)
        match = _BROWSER_NET_ERROR_RE.search(msg)
        if match:
            raise PageLoadError(f"Browser network error ({match.group(1)})", category="browser_error") from exc
        raise PageLoadError(f"WebDriver navigation error: {msg.splitlines()[0][:180]}", category="driver_error") from exc


def _wait_for_commit_and_complete(
    driver: webdriver.Chrome,
    url: str,
    timeout: float,
    deadline: float,
) -> dict[str, Any]:
    """Poll until the new document commits, passes error checks, and reaches readyState=complete."""
    def _finish_on_timeout() -> dict[str, Any]:
        stopped = _stop_loading(driver)
        if not stopped:
            raise PageLoadError(
                f"Page hung and CDP Page.stopLoading failed after {timeout:.1f}s",
                category="driver_error",
            )
        try:
            driver.set_script_timeout(3.0)
            probe = _probe_page_state(driver)
        except WebDriverException as exc:
            raise PageLoadError(
                f"Page hung and renderer stopped responding after {timeout:.1f}s",
                category="driver_error",
            ) from exc

        try:
            _check_error_state(driver, url, probe)
        except PageLoadError as exc:
            if exc.category == "http_error":
                raise
            raise PageLoadError(f"Page did not finish loading within {timeout:.1f}s ({exc.reason})", category="timeout") from exc
        href = str(probe.get("href", "") or "")
        ready_state = str(probe.get("readyState", "") or "")
        if _is_blank_href(href):
            raise PageLoadError(f"Page never responded within {timeout:.1f}s", category="timeout")
        if ready_state != "complete":
            raise PageLoadError(
                f"Page did not finish loading within {timeout:.1f}s (readyState={ready_state or 'unknown'})",
                category="timeout",
            )
        return probe

    while True:
        remaining = _remaining(deadline)
        if remaining <= 0:
            return _finish_on_timeout()

        try:
            # ChromeDriver blocks execute_script while a main-frame navigation commit is pending,
            # so bounding script_timeout to remaining ensures we wake up right at the deadline.
            driver.set_script_timeout(max(0.25, remaining))
            probe = _probe_page_state(driver)
        except TimeoutException:
            if _remaining(deadline) <= 0.1:
                return _finish_on_timeout()
            continue
        except WebDriverException as exc:
            raise PageLoadError(
                f"WebDriver error while checking page load: {str(exc).splitlines()[0][:180]}",
                category="driver_error",
            ) from exc

        _check_error_state(driver, url, probe)

        href = str(probe.get("href", "") or "")
        ready_state = str(probe.get("readyState", "") or "")
        if not _is_blank_href(href) and ready_state == "complete":
            try:
                driver.set_script_timeout(5.0)
            except Exception:
                pass
            return probe

        _sleep_bounded(READINESS_POLL_INTERVAL, deadline)


def _wait_for_settle(
    driver: webdriver.Chrome,
    url: str,
    initial_probe: dict[str, Any],
    deadline: float,
) -> dict[str, Any]:
    """Wait for SPA hydration, fonts, and network/DOM quiet within the soft settle cap."""
    now = time.monotonic()
    settle_deadline = min(deadline, now + PAGE_SETTLE_TIMEOUT)
    hydration_deadline = min(settle_deadline, now + SPA_HYDRATION_GRACE_SECONDS)
    dom_quiet_ms = DOM_QUIET_SECONDS * 1000.0
    net_quiet_ms = NETWORK_QUIET_SECONDS * 1000.0
    fallback_quiet_since = now

    probe = initial_probe
    while True:
        _check_error_state(driver, url, probe)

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
                net_quiet = (
                    (inflight == 0 and since_net_end >= net_quiet_ms)
                    or (inflight <= MAX_INFLIGHT_FOR_IDLE and since_net_start >= net_quiet_ms)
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
            _log(f"Soft settle cap reached for {url}; proceeding with rendered page.")
            return probe

        _sleep_bounded(READINESS_POLL_INTERVAL, settle_deadline)
        try:
            probe = _probe_page_state(driver)
        except WebDriverException as exc:
            raise PageLoadError(
                f"WebDriver error during page settle: {str(exc).splitlines()[0][:180]}",
                category="driver_error",
            ) from exc


def _inject_instant_animation_css(driver: webdriver.Chrome) -> None:
    driver.execute_script("""
        if (document.head && !document.getElementById('__sp-no-anim')) {
            const style = document.createElement('style');
            style.id = '__sp-no-anim';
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


def _flatten_fixed_sticky(driver: webdriver.Chrome) -> None:
    driver.execute_script("""
        document.querySelectorAll('*').forEach(el => {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                el.style.position = 'static';
            }
        });
    """)


def _wait_for_images(driver: webdriver.Chrome, deadline: float) -> None:
    img_deadline = min(deadline, time.monotonic() + IMAGE_LOAD_TIMEOUT)
    while True:
        try:
            status = driver.execute_script(_CHECK_IMAGES_READY_JS)
        except Exception:
            return
        if not isinstance(status, dict):
            return
        pending = int(status.get("pending") or 0)
        decoding = int(status.get("decoding") or 0)
        if pending == 0 and decoding == 0:
            return
        if time.monotonic() >= img_deadline:
            _log(f"Image wait cap reached (pending={pending}, decoding={decoding}); continuing.")
            return
        _sleep_bounded(READINESS_POLL_INTERVAL, img_deadline)


def _flush_paint(driver: webdriver.Chrome) -> None:
    """Wait for two animation frames so layout/paint settles cleanly after resize."""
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
        if deadline is not None and _remaining(deadline) <= 0.25:
            break
        driver.execute_script(f"window.scrollTo(0, {y});")
        if deadline is not None:
            _sleep_bounded(SCROLL_STEP_WAIT, deadline)
        else:
            time.sleep(SCROLL_STEP_WAIT)

    if clamped_height > 0:
        driver.execute_script(f"window.scrollTo(0, {clamped_height});")
        if deadline is not None:
            _sleep_bounded(0.15, deadline)
        else:
            time.sleep(0.15)


def _prepare_loaded_page_for_capture(driver: webdriver.Chrome, deadline: float) -> None:
    _inject_instant_animation_css(driver)
    driver.execute_script("window.scrollTo(0, 0);")
    scroll_full_page(driver, deadline=deadline)

    # Promote lazy-loaded images BEFORE waiting for image completion/decode
    driver.execute_script(_PROMOTE_LAZY_IMAGES_JS)
    _wait_for_images(driver, deadline)

    # Return to top and flatten fixed/sticky elements right before screenshot
    driver.execute_script("window.scrollTo(0, 0);")
    _flatten_fixed_sticky(driver)


def wait_full_load(
    driver: webdriver.Chrome,
    timeout: float = PAGE_LOAD_TIMEOUT,
    deadline: float | None = None,
) -> None:
    """Wait until the current document is loaded, rendered, settled, and image-ready."""
    effective_deadline = deadline if deadline is not None else (time.monotonic() + max(0.5, float(timeout)))
    url = ""
    try:
        url = str(driver.execute_script("return String(location.href || '');") or "")
    except Exception:
        pass

    probe = _wait_for_commit_and_complete(driver, url, float(timeout), effective_deadline)
    _wait_for_settle(driver, url, probe, effective_deadline)
    _prepare_loaded_page_for_capture(driver, effective_deadline)


def _navigate_and_wait_ready(
    driver: webdriver.Chrome,
    url: str,
    timeout: float = PAGE_LOAD_TIMEOUT,
) -> None:
    """Navigate under a single monotonic hard deadline and prepare page for capture."""
    effective_timeout = max(0.5, float(timeout))
    deadline = time.monotonic() + effective_timeout
    _start_navigation(driver, url, effective_timeout, deadline)
    probe = _wait_for_commit_and_complete(driver, url, effective_timeout, deadline)
    _wait_for_settle(driver, url, probe, deadline)
    _prepare_loaded_page_for_capture(driver, deadline)


def _navigate_for_discover(
    driver: webdriver.Chrome,
    url: str,
    timeout: float = DISCOVER_PAGE_TIMEOUT,
) -> None:
    """Navigate under a hard deadline for BFS link discovery (fast, no scroll/image wait)."""
    effective_timeout = max(0.5, float(timeout))
    deadline = time.monotonic() + effective_timeout
    _start_navigation(driver, url, effective_timeout, deadline)
    probe = _wait_for_commit_and_complete(driver, url, effective_timeout, deadline)
    _check_error_state(driver, url, probe)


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
    _flush_paint(driver)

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
    page_timeout: float = DISCOVER_PAGE_TIMEOUT,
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
                needs_recycle = False
                try:
                    with condition:
                        current_count = len(discovered)
                    _log(f"[discover {current_count + 1}] Visiting: {url}")
                    report(url, "scanning")

                    _navigate_for_discover(driver, url, timeout=page_timeout)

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
                    _log(f"Discovery skipped {url} [{exc.category}]: {exc.reason}")
                    with condition:
                        visited.add(url)
                    report(url, f"error: {exc.reason}")
                    if exc.category == "driver_error" or (
                        exc.category == "timeout" and not _is_driver_healthy(driver)
                    ):
                        needs_recycle = True
                except (TimeoutException, WebDriverException) as exc:
                    _log(f"Discovery driver error on {url}: {exc}")
                    with condition:
                        visited.add(url)
                    report(url, f"error: {exc}")
                    needs_recycle = True
                except Exception as exc:
                    _log(f"Discovery error on {url}: {exc}")
                    with condition:
                        visited.add(url)
                    report(url, f"error: {exc}")
                finally:
                    with condition:
                        in_flight -= 1
                        condition.notify_all()

                if needs_recycle:
                    try:
                        driver = _recycle_driver(driver, driver_path)
                    except Exception as recycle_exc:
                        _log(f"Failed to recreate discovery driver: {recycle_exc}")
                        with driver_errors_lock:
                            driver_errors.append(recycle_exc)
                        driver = None
                        break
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
    page_timeout: float = PAGE_LOAD_TIMEOUT,
    failed_pages: list[dict[str, str]] | None = None,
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

    def record_failure(url: str, reason: str, category: str) -> None:
        nonlocal count
        with progress_lock:
            count += 1
            if failed_pages is not None:
                failed_pages.append({"url": url, "reason": reason, "category": category})
            if progress_callback:
                progress_callback(count, total, url, f"error: {reason}")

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

                needs_recycle = False
                try:
                    _navigate_and_wait_ready(driver, url, timeout=page_timeout)

                    slug = url_to_filename(url)
                    filename = f"{idx + 1:02d}_{slug}.png"
                    filepath = os.path.join(output_dir, filename)
                    save_fullpage_screenshot(driver, filepath)

                    with progress_lock:
                        count += 1
                        saved_files.append((idx, filepath))
                        if progress_callback:
                            progress_callback(count, total, url, "captured")

                except PageLoadError as exc:
                    _log(f"Skipped {url} [{exc.category}]: {exc.reason}")
                    record_failure(url, exc.reason, exc.category)
                    if exc.category == "driver_error" or (
                        exc.category == "timeout" and not _is_driver_healthy(driver)
                    ):
                        needs_recycle = True
                except (TimeoutException, WebDriverException) as exc:
                    reason = str(exc).splitlines()[0][:180] if str(exc) else type(exc).__name__
                    _log(f"Driver error capturing {url}: {reason}")
                    record_failure(url, reason, "driver_error")
                    needs_recycle = True
                except Exception as exc:
                    reason = str(exc).splitlines()[0][:180] if str(exc) else type(exc).__name__
                    _log(f"Error capturing {url}: {reason}")
                    record_failure(url, reason, "load_error")

                if needs_recycle:
                    try:
                        driver = _recycle_driver(driver, driver_path)
                    except Exception as recycle_exc:
                        _log(f"Failed to recreate worker driver: {recycle_exc}")
                        with driver_errors_lock:
                            driver_errors.append(recycle_exc)
                        driver = None
                        return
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
    _log(f"\nDone. Captured {len(saved_files)}/{total} pages.")
    saved_files.sort(key=lambda item: item[0])
    return [path for _, path in saved_files]
