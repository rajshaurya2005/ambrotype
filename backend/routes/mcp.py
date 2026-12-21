from __future__ import annotations

import os
import sys
from pathlib import Path

from fastapi import APIRouter, Request

from backend.config import (
    APP_NAME,
    APP_SLUG,
    BACKEND_DIR,
    DEFAULT_WORKERS,
    MAX_WORKERS_CAP,
    REPO_ROOT,
)
from backend.mcp_service.server import mcp as mcp_server

router = APIRouter(prefix="/api", tags=["mcp"])


@router.get("/mcp/info")
async def get_mcp_info(request: Request):
    app_url = str(request.base_url).rstrip("/")
    mcp_url = f"{app_url}/mcp"
    python_cmd = str(Path(sys.executable).resolve())
    mcp_script = str((BACKEND_DIR / "mcp_server.py").resolve())
    launch_command = f"{python_cmd} {REPO_ROOT / 'run.py'} --open"

    registered_tools = await mcp_server.list_tools()
    tools_info = [
        {"name": tool.name, "description": (tool.description or "").strip()} for tool in registered_tools
    ]

    return {
        "name": APP_SLUG,
        "title": APP_NAME,
        "status": "active",
        "launch_command": launch_command,
        "transport": {
            "streamable_http": {
                "url": mcp_url,
                "description": "Local Streamable HTTP MCP endpoint",
            },
            "stdio": {
                "command": python_cmd,
                "args": [mcp_script],
                "cwd": str(REPO_ROOT),
            },
        },
        "clients": {
            "claude_desktop": {
                "mcpServers": {
                    APP_SLUG: {
                        "command": python_cmd,
                        "args": [mcp_script],
                    }
                }
            },
            "cursor": {
                "mcpServers": {
                    APP_SLUG: {
                        "url": mcp_url,
                    }
                }
            },
            "generic_http": {
                "url": mcp_url,
                "transport": "streamable-http",
            },
        },
        "tools": tools_info,
        "system": {
            "cpu_count": os.cpu_count() or 4,
            "default_workers": DEFAULT_WORKERS,
            "max_workers_cap": MAX_WORKERS_CAP,
            "app_url": app_url,
        },
    }
