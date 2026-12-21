from backend.routes.capture import router as capture_router
from backend.routes.discover import router as discover_router
from backend.routes.mcp import router as mcp_router
from backend.routes.media import router as media_router

__all__ = [
    "capture_router",
    "discover_router",
    "mcp_router",
    "media_router",
]
