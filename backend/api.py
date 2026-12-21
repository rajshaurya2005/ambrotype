from __future__ import annotations

import sys
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _BACKEND_DIR.parent
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from backend.app import api, create_app

__all__ = ["api", "create_app"]

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.api:api", host="127.0.0.1", port=8000, reload=True)
