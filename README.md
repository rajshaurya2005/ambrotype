<p align="center">
  <img src="assets/logo.png" alt="Ambrotype Logo" width="120" />
</p>

<h1 align="center">Ambrotype</h1>

<p align="center">
  <strong>Local glass-plate web capture &amp; MCP server.</strong><br />
  Headless-Chrome website discovery, full-page screenshot studio, and Model Context Protocol server that run locally.
</p>

<p align="center">
  <a href="https://github.com/rajshaurya2005/ambrotype/actions/workflows/ci.yml">
    <img src="https://github.com/rajshaurya2005/ambrotype/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
  </a>
  <img src="https://img.shields.io/badge/python-%3E%3D3.10-blue" alt="Python 3.10+" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-2563EB" alt="MCP Ready" />
</p>

---

## Key Features

- **5-Step Local Capture Studio** — Configure scope and concurrency, stream live BFS link discovery, filter & select pages, track bounded capture progress, and export PNG, WebP, or JPG files (individually or as a ZIP archive), plus page-by-page or contact-sheet PDFs.
- **Interactive Zoom Inspector** — Inspect full-height captures with Fit / 1:1 modes, smooth zoom controls, hold-Space drag panning, keyboard navigation, and zero left-edge clipping.
- **Resilient Headless Chrome Engine** — Hard-bounded multi-signal page readiness (DOM quiet, network idle, fonts, lazy-image promotion, sticky flattening), fail-fast HTTP/browser/blank detection, and automatic Chrome worker self-healing across 1–8 parallel workers.
- **Built-in MCP Server** — Exposes discovery and full-page capture directly to Claude Desktop, Cursor, and any MCP client over **Streamable HTTP** (`/mcp`) and **stdio** with zero stdout pollution.
- **Public & Localhost Ready** — Captures public domains, `localhost`, loopback (`127.0.0.1`), and LAN dev servers. Ambrotype does not send captured URLs, screenshots, or usage data to a telemetry service. The UI loads Tailwind, fonts, and icons from external CDNs, which receive standard browser connection metadata.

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
      "args": ["/path/to/ambrotype/backend/mcp_server.py"]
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

## Development

See [AGENTS.md](AGENTS.md) for module structure, architecture rules, and guardrails, and [CONTRIBUTING.md](CONTRIBUTING.md) for local setup and PR requirements.

```bash
uv pip install -e ".[dev]"
ruff check . && ruff format --check . && pytest -v
```

## Contributing & License

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a pull request.
- Report security issues privately via [SECURITY.md](SECURITY.md).
- Released under the [MIT License](LICENSE).
