from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.mcp_service.server import create_mcp_server, main, mcp

__all__ = ["create_mcp_server", "main", "mcp"]

if __name__ == "__main__":
    main()
