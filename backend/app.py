from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.routing import Route

from backend.config import APP_NAME, ASSETS_DIR, FRONTEND_DIR, STALE_JOB_MAX_AGE_HOURS
from backend.mcp_service.server import mcp as mcp_server
from backend.routes import capture_router, discover_router, mcp_router, media_router
from backend.state import job_store

mcp_http_app = mcp_server.streamable_http_app(streamable_http_path="/mcp")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    job_store.cleanup_stale_job_dirs(max_age_hours=STALE_JOB_MAX_AGE_HOURS)
    async with mcp_server.session_manager.run():
        yield


def create_app() -> FastAPI:
    app = FastAPI(title=APP_NAME, lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Mcp-Session-Id"],
    )

    app.include_router(discover_router)
    app.include_router(capture_router)
    app.include_router(media_router)
    app.include_router(mcp_router)

    for mcp_route in mcp_http_app.routes:
        app.router.routes.append(mcp_route)
        if getattr(mcp_route, "path", None) == "/mcp":
            app.router.routes.append(
                Route("/mcp/", endpoint=mcp_route.endpoint, name="StreamableHTTPASGIAppSlash")
            )

    if ASSETS_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
    return app


api = create_app()
