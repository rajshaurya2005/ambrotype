#!/usr/bin/env python3
"""Single-command launcher for Screenshot Pro (Capture Studio UI + REST API + MCP Server)."""

from __future__ import annotations

import argparse
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def _wait_and_open_browser(host: str, port: int, timeout: float = 15.0) -> None:
    connect_host = "127.0.0.1" if host in ("0.0.0.0", "::", "") else host
    url_host = f"[{connect_host}]" if ":" in connect_host and not connect_host.startswith("[") else connect_host
    url = f"http://{url_host}:{port}"
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection((connect_host, port), timeout=0.5):
                webbrowser.open(url)
                return
        except OSError:
            time.sleep(0.15)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="screenshot-pro",
        description="Launch the local Screenshot Pro Capture Studio web UI and MCP server.",
    )
    parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="Host interface to bind (default: 127.0.0.1).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=8000,
        help="Port to listen on (default: 8000).",
    )
    parser.add_argument(
        "--open",
        action="store_true",
        help="Open the Capture Studio web UI in the default browser once the server is ready.",
    )
    parser.add_argument(
        "--reload",
        action="store_true",
        help="Enable auto-reload on source code changes (development mode).",
    )
    parser.add_argument(
        "--mcp-stdio",
        action="store_true",
        help="Run the MCP server directly over stdio instead of starting the HTTP server.",
    )
    return parser


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)

    if args.mcp_stdio:
        from backend.mcp_server import main as mcp_main

        # Run MCP server strictly over stdio
        sys.argv = [sys.argv[0], "--transport", "stdio"]
        mcp_main()
        return

    import uvicorn

    if args.open:
        opener = threading.Thread(
            target=_wait_and_open_browser,
            args=(args.host, args.port),
            daemon=True,
        )
        opener.start()

    uvicorn.run(
        "backend.api:api",
        host=args.host,
        port=args.port,
        reload=args.reload,
    )


if __name__ == "__main__":
    main()
