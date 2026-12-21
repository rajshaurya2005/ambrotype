# AGENTS.md — Ambrotype

Concise architecture map and guardrails for AI coding agents working in this repository.

## Commands

```bash
uv pip install -e ".[dev]"
python run.py --reload --open
ruff check .
ruff format --check .
python -W error::SyntaxWarning -m compileall -q run.py backend tests
pytest -v
node --check frontend/js/tailwind-config.js
for f in frontend/js/*.js; do [ "$f" = "frontend/js/tailwind-config.js" ] && continue; node --input-type=module --check < "$f"; done
```

## Architecture Map

| Path | Responsibility |
| :--- | :--- |
| `run.py` | Single-command CLI launcher (`--host`, `--port`, `--open`, `--reload`, `--mcp-stdio`). |
| `backend/config.py` | Brand constants (`APP_NAME`, `APP_SLUG`), paths, timeouts, URL/format/worker validators. |
| `backend/cleanup.py` | Stale `screenshots_*` temp directory and ZIP archive pruner. |
| `backend/state.py` | Thread-safe `JobStore` registry and `job_store` singleton. |
| `backend/crawler/errors.py` | `PageLoadError`, `ProgressCallback`, error regexes, stderr logger, bounded deadline helpers. |
| `backend/crawler/url_utils.py` | URL normalization, canonical domain key (incl. localhost/IP), asset filtering, slugify. |
| `backend/crawler/scripts.py` | Comment-free injected browser JS strings (readiness observer/probe, lazy images, sticky flatten). |
| `backend/crawler/driver.py` | ChromeDriver resolution (`WDM_LOG=0`), headless Chrome setup, health check, recycle, tab reset. |
| `backend/crawler/readiness.py` | Navigation start, HTTP/browser error detection, commit/complete wait, SPA settle loop. |
| `backend/crawler/discovery.py` | Internal link extraction and parallel BFS `discover_pages()`. |
| `backend/crawler/capture_prep.py` | Scroll/prep, lazy-image promotion, sticky flatten, CDP full-page screenshot. |
| `backend/crawler/capture.py` | Parallel `crawl_and_capture()` pool and worker recycling. |
| `backend/crawler/__init__.py` | Public crawler facade re-exporting stable symbols. |
| `backend/services/imaging.py` | Path-traversal guard, Pillow PNG/JPG/WebP encoding & conversion, ZIP export builder. |
| `backend/mcp_service/formatting.py` | MCP response builders, job collector (memory + temp dirs), engine status payload. |
| `backend/mcp_service/tools.py` | Registers 4 MCP tools with explicit `@mcp.tool(description=...)` and `Field(description=...)`. |
| `backend/mcp_service/server.py` | Stderr-only logging, `create_mcp_server()`, `mcp` singleton, CLI `main()`. |
| `backend/routes/*.py` | FastAPI routers: `discover.py`, `capture.py`, `media.py`, `mcp.py`. |
| `backend/app.py` | `create_app()`, lifespan, CORS, `/mcp` mount, `/assets` mount, static `/` frontend mount. |
| `backend/api.py`, `backend/mcp_server.py` | Thin backward-compatible shims (`uvicorn backend.api:api`, `python backend/mcp_server.py`). |
| `frontend/index.html`, `frontend/styles.css` | Declarative UI shell (zero comments, zero inline `on*=` handlers) and custom CSS. |
| `frontend/js/*.js` | Zero-build native ES modules (`state`, `dom`, `toast`, `api`, `navigation`, `setup`, `mcp`, `discovery`, `checklist`, `capture`, `gallery`, `zoom`, `zoom_controls`, `main`). |
| `tests/` | Offline unit tests, FastAPI + MCP HTTP/stdio integration tests, `test_no_comments.py`, `test_repo_hygiene.py`. |

## Layer Boundaries (Unidirectional — Zero Circular Imports)

- **Backend:** Foundation (`config`, `crawler/{errors,url_utils,scripts}`) → Core (`cleanup`, `state`, `services/imaging`, `crawler/{driver,readiness,discovery,capture_prep,capture}`) → Interfaces (`mcp_service/*`, `routes/*`) → Entrypoints (`app`, `api`, `mcp_server`, `run`).
- **Frontend:** `state.js` → `dom.js`, `toast.js`, `api.js` → domain modules (`navigation`, `setup`, `mcp`, `discovery`, `checklist`, `capture`, `gallery`, `zoom`, `zoom_controls`) → `main.js` (wires cross-module callbacks).

## Guardrails

### Always
- Keep every `.py` and `.js` module at or below **300 lines**.
- Provide explicit `description="..."` on `@mcp.tool(...)` and `Field(description=...)` on tool parameters.
- Log exclusively to `sys.stderr` inside `backend/mcp_service/` and `backend/crawler/`.
- Run `ruff check .`, `ruff format --check .`, `pytest -v`, and Node JS checks before finishing.

### Ask First
- Changing REST API routes/payload schemas, MCP tool names/arguments, or `run.py` CLI flags.
- Adding new runtime Python dependencies or changing supported Python versions.

### Never
- Add comments (`#`, `//`, `/* */`, `<!-- -->`, `# noqa`, `# type: ignore`) to `.py`, `.js`, `.css`, `.html`, or `.svg` files.
- Print to `stdout` in MCP or crawler modules.
- Add inline `on*=` attributes to `frontend/index.html` or introduce a frontend bundler.
