# AGENTS.md — Ambrotype

Local-first headless-Chrome page discovery, full-page screenshot studio, and MCP server (Streamable HTTP + stdio) built on FastAPI and a zero-build ES module frontend.

## Structure

- `run.py` — CLI entrypoint (HTTP studio + `--mcp-stdio`).
- `backend/` — `crawler/` (Chrome driver, readiness, BFS discovery, capture), `services/` (imaging/ZIP), `mcp_service/`, `routes/`, `app.py`, plus `config.py`, `state.py`, `cleanup.py`. Keep thin backward-compat shims `backend/api.py` and `backend/mcp_server.py`.
- `frontend/` — `index.html`, `styles.css`, and native ES modules in `frontend/js/` (no bundler).
- `tests/` — Offline unit, API/MCP integration, and hygiene suites.

## Architecture Rules

- **Unidirectional imports (zero cycles):**
  - Backend: Foundation (`config`, core crawler utils) → Core (`state`, `cleanup`, `services`, crawler engine) → Interfaces (`routes`, `mcp_service`) → Entrypoints (`app`, shims, `run`).
  - Frontend: `state.js` → shared helpers (`dom`, `toast`, `api`) → domain modules → `main.js`.

## Guardrails

- **Zero comments** (`#`, `//`, `/* */`, `<!-- -->`, `# noqa`, `# type: ignore`) in `.py`, `.js`, `.css`, `.html`, `.svg`, and embedded JS strings in `backend/crawler/scripts.py`.
- **≤ 300 lines** per `.py` and `.js` file.
- **No `stdout` writes** in `backend/crawler/` or `backend/mcp_service/`; log to `sys.stderr` only.
- **MCP metadata:** always set explicit `description="..."` on `@mcp.tool(...)` and `Field(description=...)` on parameters.
- **Frontend:** no bundler, no inline `on*=` handlers in `frontend/index.html`.
- **Ask first** before changing REST schemas/routes, MCP tool signatures, `run.py` CLI flags, runtime dependencies, or supported Python versions.

## Verification

```bash
ruff check . && ruff format --check . && python -W error::SyntaxWarning -m compileall -q run.py backend tests && pytest -v
node --check frontend/js/tailwind-config.js && for f in frontend/js/*.js; do [ "$f" = "frontend/js/tailwind-config.js" ] && continue; node --input-type=module --check < "$f"; done
```
