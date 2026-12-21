# Contributing to Ambrotype

Thank you for contributing to **Ambrotype**! This project is organized for both human developers and AI coding agents: small focused modules, zero build step on the frontend, and strict automated verification.

## Prerequisites

- Python **3.10+** (tested on 3.11 & 3.12)
- [`uv`](https://docs.astral.sh/uv/) (recommended) or `pip`
- Google Chrome (only required for live crawling/capture; the unit and integration test suite runs fully offline)
- Node.js **20+** (for ES module syntax validation)

## Local Development Setup

```bash
git clone https://github.com/rajshaurya2005/ss-website.git
cd ss-website
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"
```

Run the development server with auto-reload:

```bash
python run.py --reload --open
```

## Architecture & Coding Standards

1. **Small Focused Modules (`<= 300` lines):** Every `.py` and `.js` source file must stay at or below 300 lines (enforced by `tests/test_repo_hygiene.py`).
2. **Strict Zero-Comment Codebase:** Code files (`.py`, `.js`, `.css`, `.html`, `.svg`, and embedded browser JS in `backend/crawler/scripts.py`) must contain zero comments (enforced by `tests/test_no_comments.py`). Express intent through clear names, explicit types, `@mcp.tool(description=...)`, and Pydantic `Field(description=...)`.
3. **Unidirectional Dependency Layering:** Follow **Foundation → Core → Interfaces → Entrypoints** with zero circular imports (see [AGENTS.md](AGENTS.md)).
4. **Zero-Build Native ES Modules:** Frontend logic lives in `frontend/js/*.js` using native ES modules. Do not add inline `on*=` HTML event handlers or introduce a JS bundler.
5. **Stderr-Only Logging:** Never write to `stdout` from MCP or crawler modules so JSON-RPC over stdio stays uncorrupted.

## Verification Before Opening a Pull Request

Run all checks locally and ensure they exit with status `0`:

```bash
ruff check .
ruff format --check .
python -W error::SyntaxWarning -m compileall -q run.py backend tests
pytest -v
node --check frontend/js/tailwind-config.js
for f in frontend/js/*.js; do
  [ "$f" = "frontend/js/tailwind-config.js" ] && continue
  node --input-type=module --check < "$f"
done
```

## Pull Request Process

1. Fork the repository and create a descriptive feature or fix branch.
2. Add or update unit/integration tests under `tests/` for your changes.
3. Verify all checks above pass cleanly.
4. Open a Pull Request using the PR template and link any relevant issue.
