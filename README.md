# 📸 Screenshot Pro — Bulk Visual Auditing & Mapping Engine

Screenshot Pro is an asynchronous, high-fidelity bulk visual QA and sitemap crawling suite. Built with a modern responsive frontend and a robust asynchronous Selenium worker backend powered by FastAPI, it automates site layouts mapping, schedules visual checkpoint audits, and delivers pixel-perfect viewport rendering at scale.

---

## 📁 Repository Architecture & Folder Structure

The repository is structured following a highly clean, decoupled paradigm to separate layout components (Frontend SPA) from engine microservices (Backend API).

```
ss-website/
├── .gitignore                   # Standard files and cache excludes
├── README.md                    # Technical alignment & setup blueprint
├── frontend/                    # User interface layer (HTML5, CSS3, ES6)
│   ├── index.html               # Main SPA portal layout with hash-change panels
│   ├── styles.css               # Curated premium design system & canvas animations
│   └── app.js                   # Client-side canvas calculations & API polling controllers
└── backend/                     # High-performance crawler microservices
    ├── api.py                   # FastAPI server, routing configurations & Pillow ZIP compiler
    └── app.py                   # Selenium headless Chrome crawler & BFS recursive sitemap engine
```

---

## 🖥️ Frontend Structure & Layout Pages

The user interface operates as an ultra-smooth **Single-Page Application (SPA)** using native location hash change routing (`window.addEventListener('hashchange')`). This guarantees client-side state persistence (e.g., preserving Selenium background crawl sessions in memory) while providing the feel of multi-page transitions.

### 1. 🏠 Product Hub (Landing Page — `view-home`)
* **Aesthetic**: Rich dark/cream modern grid layouts decorated with rotating ambient radial background glows and interactive canvas badge elements.
* **Marquee Brand Track**: Continuous infinite horizontal scrolling banner showcasing client logos with scaling active hover transitions.
* **Timeline Auditor Pipeline**: Equal-height, horizontally connected step panels that animate and expand dynamically. Adjacent SVG connector arrows auto-illuminate on card hover via custom DOM sibling cascades.
* **FAQ Accordion Accordance**: Sleek responsive accordions displaying detailed platform capabilities.

### 2. 🎛️ Sandbox Workspace (Interactive Console — `view-workspace`)
* **Workspace Setup Panel (Phase 1)**: User inputs domain, targets discovery depth (Single page, Top 50, or Full site), and starts crawler workers.
* **Checklist Sitemap Filter (Phase 2)**: Visual list of recursively discovered URLs with individual toggle checkboxes, select-all switches, and real-time BFS search progress streams.
* **Audited Screenshots Grid (Phase 3)**: Serves captured assets inside interactive responsive frames with download buttons, asset format selections (PNG, JPEG, WebP), and individual file actions.

### 3. 🔍 High-Fidelity Figma-Style Zoom Canvas Modal (`modal-zoom-container`)
* Floating modern glassmorphic dock offering zoom in (`+`), zoom out (`-`), `1:1` scale matching, and `Fit Width` presets.
* Grab-and-drag smooth panning around vertical web screenshot canvases.
* Dynamic mouse scroll wheel zooming (triggered with `Ctrl + Scroll`).
* Active keyboard bindings (Arrow keys navigation, Escape dismissal, and Spacebar pan toggle).

---

## ⚙️ Backend Endpoints & API Blueprint

The backend is built as a lightweight FastAPI server, exposing asynchronous, non-blocking endpoints that delegate long-running Selenium crawlers to Python background threads via `run_in_threadpool`.

### 🔗 1. Page Discovery Endpoint (`POST /api/discover`)
Initiates a BFS links traversal of the target domain in a background browser worker.
* **Payload**: `url` (string), `scope` (string: `"single" | "top50" | "all"`)
* **Response**: `{"job_id": "<uuid>"}`

### 🔗 2. Discovery Status Endpoint (`GET /api/discover/{job_id}`)
Retrieves progress logs, discovered URL checklist arrays, and queue status metrics.
* **Response**:
  ```json
  {
    "status": "running | done | error",
    "current": 12,
    "total": 50,
    "current_url": "https://example.com/about",
    "message": "Found page 12...",
    "urls": ["https://example.com/", "https://example.com/about"]
  }
  ```

### 🔗 3. Screen Capture Endpoint (`POST /api/capture`)
Spawns background parallel Selenium Chrome nodes to capture full-page viewports.
* **Payload**: `{"urls": ["https://example.com/", "https://example.com/about"]}`
* **Response**: `{"job_id": "<uuid>"}`

### 🔗 4. Capture Status Endpoint (`GET /api/status/{job_id}`)
Monitors page screenshot compilation queues.
* **Response**: `{"status": "running | done", "current": 2, "total": 10, "current_url": "..."}`

### 🔗 5. Discovered Images List (`GET /api/images/{job_id}`)
Fetches list of successfully written high-fidelity PNG filenames for the job session.
* **Response**: `{"images": ["01_index.png", "02_about.png"]}`

### 🔗 6. Dynamic Format Converter Response (`GET /api/image/{job_id}/{filename}`)
Returns requested screenshot in standard format (PNG, JPG, WebP) converted dynamically in-memory using Python PIL/Pillow.
* **Parameters**: `format` (Query parameter: `"png" | "jpg" | "webp"`)

### 🔗 7. Pillow ZIP Compiler (`GET /api/download_all/{job_id}`)
Packages all captured images in a single ZIP container converted to the user's selected format (PNG, JPEG, WebP) on-the-fly and downloads it.

---

## 🚀 Setup & Launch Manual

### 1. Prerequisites
* **Python**: Python 3.10+
* **Google Chrome**: Google Chrome browser must be installed (Selenium headless worker requires it).
* **Package Manager**: UV or standard pip.

### 2. Environment Setup & Installs
Navigate to the repository folder:
```bash
# Set up a clean virtual environment and install standard dependencies
uv venv
source .venv/bin/activate
uv pip install fastapi uvicorn selenium webdriver-manager Pillow pydantic tldextract
```

### 3. Running the Server
Launch the FastAPI backend engine:
```bash
cd backend
python3 api.py
```
The server will boot up locally at **`http://127.0.0.1:8000`**.

Visiting `http://127.0.0.1:8000/` in any browser will load the beautiful, fully operational Single-Page Application interface served directly from the mounted `frontend` directory!

---

## 🎨 Design Systems & UI Layout Specifications
The frontend UI incorporates a meticulously curated modern design system detailed in **`frontend/styles.css`**:
* **Theme Colors**: Royal Electric Blue (`#0F52FF`), Contrast Gold (`#FFA500`), Soft Charcoal (`#111111`), Cream-Gold background (`#F7F6F0`), and Soft Card elements (`#FCFCFB`).
* **Micro-Animations**: Elastic hover translations, continuous smooth banner tickers, custom vertical and horizontal chevron nudges, left-side glowing indicator lines, and smooth modal fade overlays.
