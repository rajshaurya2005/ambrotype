from __future__ import annotations

import re
import sys
import time
from collections.abc import Callable

ProgressCallback = Callable[[int, int, str, str], None]

CHROME_ERROR_PREFIXES = (
    "chrome-error://",
    "data:text/html,chromewebdata",
    "chrome://",
)

BROWSER_NET_ERROR_RE = re.compile(r"(net::ERR_[A-Z0-9_]+|ERR_[A-Z0-9_]+)")


class PageLoadError(RuntimeError):
    def __init__(self, reason: str, category: str = "load_error") -> None:
        super().__init__(reason)
        self.reason = reason
        self.category = category


def log_stderr(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def remaining(deadline: float) -> float:
    return max(0.0, deadline - time.monotonic())


def sleep_bounded(seconds: float, deadline: float) -> None:
    wait = min(max(0.0, seconds), remaining(deadline))
    if wait > 0:
        time.sleep(wait)
