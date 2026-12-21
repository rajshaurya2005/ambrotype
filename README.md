<p align="center">
  <img src="assets/logo.png" alt="Ambrotype Logo" width="120" />
</p>

<h1 align="center">Ambrotype</h1>

<p align="center">
  <strong>Local glass-plate web capture &amp; MCP server.</strong><br />
  Headless-Chrome website discovery, full-page screenshot studio, and Model Context Protocol server running 100% locally.
</p>

<p align="center">
  <a href="https://github.com/rajshaurya2005/ss-website/actions/workflows/ci.yml">
    <img src="https://github.com/rajshaurya2005/ss-website/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
  </a>
  <img src="https://img.shields.io/badge/python-%3E%3D3.10-blue" alt="Python 3.10+" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-2563EB" alt="MCP Ready" />
</p>

---

## Key Features

- **5-Step Local Capture Studio** — Configure scope and concurrency, stream live BFS link discovery, filter & select pages, track bounded capture progress, and export PNG, WebP, or JPG files (individually or as a ZIP archive).
- **Interactive Zoom Inspector** — Inspect full-height captures with Fit / 1:1 modes, smooth zoom controls, hold-Space drag panning, keyboard navigation, and zero left-edge clipping.
- **Resilient Headless Chrome Engine** — Hard-bounded multi-signal page readiness (DOM quiet, network idle, fonts, lazy-image promotion, sticky flattening), fail-fast HTTP/browser/blank detection, and automatic Chrome worker self-healing across 1–8 parallel workers.
- **Built-in MCP Server** — Exposes discovery and full-page capture directly to Claude Desktop, Cursor, and any MCP client over **Streamable HTTP** (`/mcp`) and **stdio** with zero stdout pollution.
- **Public & Localhost Ready** — Captures public domains, `localhost`, loopback (`127.0.0.1`), and LAN dev servers with zero external telemetry.

## Quick Start

```bash
uv venv && source .venv/bin/activate
uv pip install -e .
python run.py --open
```

Or run via the installed CLI entrypoint:

```bash
ambrotype --open
```

### CLI Options

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--host` | `127.0.0.1` | Host interface to bind |
| `--port` | `8000` | Port to listen on |
| `--open` | `false` | Open the Capture Studio UI in your default browser once ready |
| `--reload` | `false` | Enable auto-reload for development |
| `--mcp-stdio` | `false` | Run the MCP server directly over stdio instead of starting HTTP |

## MCP Integration

Open the **MCP Console** tab in the web UI (or visit `http://127.0.0.1:8000/#mcp`) to copy live environment-resolved configs.

### Claude Desktop (stdio)

```json
{
  "mcpServers": {
    "ambrotype": {
      "command": "/path/to/.venv/bin/python",
      "args": ["/path/to/ss-website/backend/mcp_server.py"]
    }
  }
}
```

### Cursor / Streamable HTTP Clients

```json
{
  "mcpServers": {
    "ambrotype": {
      "url": "http://127.0.0.1:8000/mcp"
    }
  }
}
```

### Available MCP Tools

| Tool | Description |
| :--- | :--- |
| `discover_site_pages` | Crawl a website breadth-first to discover internal page URLs (`single`, `top50`, `all`). |
| `capture_page_screenshots` | Capture full-page screenshots for a list of URLs in `png`, `jpg`, or `webp` with 1–8 workers. |
| `list_capture_jobs` | Inspect active and recent capture jobs along with saved output file paths. |
| `get_engine_status` | Return local CPU capacity, worker limits, supported formats, and threading guidance. |

## Architecture

Ambrotype is structured into small, single-responsibility modules (`<= 300` lines each) with strict unidirectional imports and a zero-build native ES Module frontend. See [AGENTS.md](AGENTS.md) for the complete module map and engineering guardrails.

```text
├── run.py                  # CLI entrypoint (HTTP studio + --mcp-stdio)
├── assets/                 # Ambrotype vector (logo.svg) & raster (logo.png) marks
├── backend/
│   ├── config.py           # Brand constants, paths, timeouts, validators
│   ├── state.py            # Thread-safe JobStore
│   ├── cleanup.py          # Stale temp artifact pruner
│   ├── crawler/            # Headless Chrome driver, readiness, BFS discovery & capture
│   ├── services/           # Safe path resolution, Pillow encoding, ZIP export
│   ├── routes/             # FastAPI REST routers (/api/discover, /capture, /media, /mcp/info)
│   ├── mcp_service/        # MCP server, formatting, and 4 registered tools
│   └── app.py              # FastAPI app factory, /mcp mount, /assets & static UI
├── frontend/
│   ├── index.html          # Declarative UI shell (zero inline event handlers)
│   ├── styles.css          # Custom styling
│   └── js/                 # Native ES modules (state, api, setup, mcp, studio phases, zoom)
└── tests/                  # Offline unit, API, MCP HTTP/stdio, and hygiene suites
```

## Development & Testing

```bash
uv pip install -e ".[dev]"
ruff check .
ruff format --check .
python -W error::SyntaxWarning -m compileall -q run.py backend tests
pytest -v
```

Validate frontend ES modules with Node.js:

```bash
node --check frontend/js/tailwind-config.js
for f in frontend/js/*.js; do
  [ "$f" = "frontend/js/tailwind-config.js" ] && continue
  node --input-type=module --check < "$f"
done
```

## Contributing & License

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a pull request.
- Report security issues privately via [SECURITY.md](SECURITY.md).
- Released under the [MIT License](LICENSE).
