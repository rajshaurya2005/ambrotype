from __future__ import annotations

import logging
import os
import shutil
import tempfile
import time

from backend.config import APP_SLUG, STALE_JOB_MAX_AGE_HOURS

logger = logging.getLogger(f"{APP_SLUG}.cleanup")


def cleanup_stale_job_dirs(
    active_dirs: set[str] | None = None,
    max_age_hours: float = STALE_JOB_MAX_AGE_HOURS,
) -> int:
    temp_root = tempfile.gettempdir()
    cutoff = time.time() - max(0.0, max_age_hours) * 3600.0
    protected = active_dirs or set()
    removed = 0

    try:
        entries = list(os.scandir(temp_root))
    except OSError as exc:
        logger.warning("Unable to scan temp dir %s for cleanup: %s", temp_root, exc)
        return 0

    for entry in entries:
        if not entry.name.startswith("screenshots_"):
            continue
        try:
            stat_info = entry.stat(follow_symlinks=False)
            if stat_info.st_mtime >= cutoff:
                continue
            if entry.is_dir(follow_symlinks=False):
                if os.path.abspath(entry.path) in protected:
                    continue
                shutil.rmtree(entry.path, ignore_errors=False)
                removed += 1
            elif entry.is_file(follow_symlinks=False) and entry.name.endswith(".zip"):
                os.remove(entry.path)
                removed += 1
        except OSError as exc:
            logger.warning("Failed to remove stale temp entry %s: %s", entry.path, exc)
            continue

    if removed:
        logger.info("Cleaned up %d stale temp screenshot artifact(s).", removed)
    return removed
