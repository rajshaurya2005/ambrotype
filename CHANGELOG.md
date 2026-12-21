# Changelog

All notable changes to **Ambrotype** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-21

### Added
- **Ambrotype** brand identity, geometric SVG logo (`assets/logo.svg`), and raster hero icon (`assets/logo.png`).
- Modular backend architecture split into `backend/crawler/`, `backend/services/`, `backend/routes/`, `backend/mcp_service/`, `backend/app.py`, and `backend/cleanup.py`.
- Native ES Module frontend architecture under `frontend/js/` with declarative `data-action` event delegation and zero build step.
- Hard-bounded multi-signal page readiness engine with fail-fast HTTP/browser/blank detection, CDP `Page.stopLoading`, and automatic Chrome worker driver self-healing.
- Built-in MCP server supporting both Streamable HTTP (`/mcp`) and stdio (`python run.py --mcp-stdio`, `python -m backend.mcp_server`) with zero stdout pollution.
- Automated offline test suite (`tests/unit/`, `tests/integration/`, `tests/test_no_comments.py`, `tests/test_repo_hygiene.py`) and GitHub Actions CI workflow.
- Open-source repository documentation (`README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `LICENSE`, issue & PR templates).
