from __future__ import annotations

import logging
import sys
from typing import Literal

from mcp.server.mcpserver import MCPServer

from backend.config import APP_NAME, APP_SLUG
from backend.mcp_service.tools import register_tools


def configure_stderr_logging() -> logging.Logger:
    logging.basicConfig(
        stream=sys.stderr,
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    return logging.getLogger(f"{APP_SLUG}.mcp")


logger = configure_stderr_logging()


def create_mcp_server() -> MCPServer:
    server = MCPServer(
        name=APP_SLUG,
        title=APP_NAME,
        description=(
            "Local headless-Chrome website discovery and full-page screenshot capture engine "
            "with configurable single-threaded and multi-threaded execution."
        ),
        instructions=(
            "Use `get_engine_status` to inspect local CPU capacity and threading guidance. "
            "Use `discover_site_pages` first to crawl internal links of a website, then pass "
            "the desired URLs to `capture_page_screenshots`. Use `execution_mode='single'` "
            "for rate-limited or JS-heavy sites, and `execution_mode='multi'` (up to 8 workers) "
            "for fast parallel crawling and capture. Use `list_capture_jobs` to inspect recent jobs."
        ),
    )
    register_tools(server)
    return server


mcp = create_mcp_server()


def _parse_transport(argv: list[str] | None = None) -> Literal["stdio", "sse", "streamable-http"]:
    args = sys.argv[1:] if argv is None else argv
    if len(args) >= 2 and args[0] == "--transport":
        candidate = args[1].strip().lower()
        if candidate == "sse":
            return "sse"
        if candidate == "streamable-http":
            return "streamable-http"
    return "stdio"


def main(argv: list[str] | None = None) -> None:
    transport = _parse_transport(argv)
    logger.info("Starting %s MCP server (transport=%s)", APP_NAME, transport)
    mcp.run(transport=transport)
