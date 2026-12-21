# Screenshot Pro

Local desktop Capture Studio and MCP Server for headless-Chrome website discovery and full-page screenshot capture.

## Features

- **5-Step Capture Studio UI** (`frontend/`): Configure URL/scope/threading, watch live BFS link discovery, pick pages with filename previews, monitor parallel capture progress, and export in **PNG**, **JPG**, or **WebP** (single files or ZIP archive).
- **Zoom Inspector Modal**: Fit-to-width and true `1:1` natural-resolution inspection with pan, zoom controls, and keyboard shortcuts (`←`, `→`, `+`, `-`, `0`, `Space`, `Esc`).
- **Single & Multi-Threaded Execution**: Run 1 browser deterministically or up to 8 parallel headless Chrome workers for faster multi-page crawls and captures.
- **Built-in MCP Server** (`backend/mcp_server.py`): Official Python MCP SDK server supporting both **Streamable HTTP** (`/mcp`) and **stdio** transports.
- **Localhost & IP Friendly**: Discovers internal links on public domains as well as `localhost`, `127.0.0.1`, and LAN IP dev servers while skipping non-HTML assets.

## Directory Layout

```text
ss_website/
├── pyproject.toml              # Package metadata, dependencies, `screenshot-pro` CLI
├── run.py                      # Single-command launcher (`--host`, `--port`, `--open`, `--reload`, `--mcp-stdio`)
├── README.md
├── .gitignore
├── backend/
│   ├── __init__.py
│   ├── config.py               # Shared constants, validation, format & worker helpers
│   ├── state.py                # Thread-safe `JobStore` + stale temp directory cleanup
│   ├── crawler.py              # Headless Chrome/Selenium BFS discovery & capture engine
│   ├── mcp_server.py           # Official MCP SDK server (Streamable HTTP + stdio)
│   └── api.py                  # FastAPI REST API, image conversion/ZIP, `/api/mcp/info`, `/mcp`, static UI
└── frontend/
    ├── index.html
    ├── styles.css
    └── app.js
```

## Requirements

- Python `>=3.10`
- Google Chrome installed locally (ChromeDriver is resolved automatically by `webdriver-manager`)

## Install & Run

```bash
# Install in editable mode (using uv or pip)
uv venv
source .venv/bin/activate
uv pip install -e .

# Start Capture Studio + REST API + Streamable HTTP MCP server
python run.py --open
```

Options for `run.py`:

| Flag | Default | Description |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Host interface to bind |
| `--port` | `8000` | Port to listen on |
| `--open` | `false` | Open browser once server binds |
| `--reload` | `false` | Enable auto-reload for development |
| `--mcp-stdio` | `false` | Run MCP server over stdio only |

You can also run the installed script entrypoint directly:

```bash
screenshot-pro --open
```

## REST API

| Method & Path | Purpose |
| --- | --- |
| `POST /api/discover` | Start BFS page discovery (`url`, `scope`, `execution_mode`, `max_workers`) |
| `GET /api/discover/{job_id}` | Poll discovery progress and discovered URLs |
| `POST /api/capture` | Start full-page screenshot capture (`urls`, `execution_mode`, `max_workers`) |
| `GET /api/status/{job_id}` | Poll capture progress |
| `GET /api/images/{job_id}` | List captured image filenames |
| `GET /api/image/{job_id}/{filename}?format=png\|jpg\|webp` | Fetch or convert a single screenshot (path-traversal protected) |
| `GET /api/download_all/{job_id}?format=png\|jpg\|webp` | Download all captured screenshots as a ZIP |
| `GET /api/mcp/info` | Dynamic MCP URLs, stdio paths, client config snippets, tools, and system CPU info |
| `POST /mcp` | Streamable HTTP MCP endpoint |

## MCP Integration

Open the **MCP Console** tab inside the web UI to copy live, dynamically resolved configuration snippets for:

- **Claude Desktop** (stdio): runs `python /abs/path/to/backend/mcp_server.py` (or `python -m backend.mcp_server`)
- **Cursor** (Streamable HTTP): connects to `http://127.0.0.1:8000/mcp`
- **Generic HTTP clients**: Streamable HTTP endpoint at `/mcp`

Available MCP tools:

- `discover_site_pages` — BFS internal link discovery (`single`, `top50`, `all`)
- `capture_page_screenshots` — Full-page captures in `png`, `jpg`, or `webp`
- `list_capture_jobs` — Inspect active in-memory and recent temp capture jobs
- `get_engine_status` — Inspect local CPU capacity, worker limits, and threading guidance

## Notes

- Stale temporary job directories (`screenshots_*`) older than 24 hours are cleaned up automatically on server startup.
- Set `MAX_WORKERS` in the environment to override the default worker count (clamped to `1..8`).
