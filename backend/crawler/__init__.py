from backend.config import DEFAULT_WORKERS
from backend.crawler.capture import (
    crawl_and_capture,
    save_fullpage_screenshot,
    scroll_full_page,
    wait_full_load,
)
from backend.crawler.discovery import discover_pages, get_internal_links
from backend.crawler.driver import get_chromedriver_path, setup_driver
from backend.crawler.errors import PageLoadError, ProgressCallback
from backend.crawler.url_utils import (
    extract_domain_key,
    is_blank_href,
    is_skippable_asset,
    normalize_url,
    url_to_filename,
)

DEFAULT_MAX_WORKERS = DEFAULT_WORKERS

__all__ = [
    "DEFAULT_MAX_WORKERS",
    "PageLoadError",
    "ProgressCallback",
    "crawl_and_capture",
    "discover_pages",
    "extract_domain_key",
    "get_chromedriver_path",
    "get_internal_links",
    "is_blank_href",
    "is_skippable_asset",
    "normalize_url",
    "save_fullpage_screenshot",
    "scroll_full_page",
    "setup_driver",
    "url_to_filename",
    "wait_full_load",
]
