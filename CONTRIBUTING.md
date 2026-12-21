# Contributing to Ambrotype

## Prerequisites

- Python **3.10+** (`uv` recommended)
- Node.js **20+** (frontend ES module checks)
- Google Chrome (only required for live captures; the test suite runs offline)

## Local Setup

```bash
git clone https://github.com/rajshaurya2005/ambrotype.git
cd ambrotype
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"
python run.py --reload --open
```

## Standards & Verification

See [AGENTS.md](AGENTS.md) for architecture layering, code guardrails (zero comments, `<= 300` lines per module, `stderr`-only logging in crawler/MCP, zero-build ES modules), and full verification commands.

Before opening a pull request:

1. Add or update tests under `tests/`.
2. Ensure `ruff`, `compileall`, `pytest`, and Node ES module checks pass cleanly.
3. Open a pull request against `main` linking any relevant issue.
