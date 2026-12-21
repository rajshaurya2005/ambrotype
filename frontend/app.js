// Screenshot Pro — Local Desktop Web Application

// ─── Application State ────────────────────────────────────────────────────────

let activeView = "studio"; // "studio" | "mcp"
let activeMcpConfigTab = "claude"; // "claude" | "cursor" | "http"
let mcpInfo = null;
let discoverPollTimer = null;
let capturePollTimer = null;
let workerSliderTouched = false;
const MAX_CONSECUTIVE_POLL_ERRORS = 3;

let activeSession = {
    phase: 1,
    targetUrl: "",
    cleanDomain: "",
    scope: "all",
    executionMode: "multi", // "single" | "multi"
    maxWorkers: 4,
    cpuCount: null,
    maxWorkersCap: 8,
    defaultWorkers: 4,
    jobId: null,
    discoveredUrls: [],
    selectedUrls: [],
    capturedImages: [],
    failedPages: [],
};

// Zoom Modal State
let activeZoomImgIndex = 0;
let currentZoomMode = "fit"; // "fit" | "full" | "custom"
let currentZoomScale = 1.0;
let translateX = 0;
let translateY = 0;
let isPanMode = false;
let isDragging = false;
let startX = 0;
let startY = 0;

// ─── Initialization & Navigation ──────────────────────────────────────────────

window.addEventListener("load", () => {
    const urlInput = document.getElementById("target-url-input");
    if (urlInput) {
        urlInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                startScraperPhase();
            }
        });
    }

    // Route directly to Capture Studio or MCP Console based on hash
    handleHashNavigation();
    window.addEventListener("hashchange", handleHashNavigation);

    // Sync initial execution mode UI
    onExecutionModeChange();

    // Fetch live backend & MCP metadata
    fetchMcpInfo(false);
});

function handleHashNavigation() {
    const hash = window.location.hash;
    if (hash === "#mcp") {
        switchAppView("mcp", false);
    } else {
        switchAppView("studio", false);
    }
}

function switchAppView(viewName, updateHash = true) {
    activeView = viewName === "mcp" ? "mcp" : "studio";

    const studioEl = document.getElementById("view-studio");
    const mcpEl = document.getElementById("view-mcp");
    const navStudio = document.getElementById("nav-btn-studio");
    const navMcp = document.getElementById("nav-btn-mcp");
    const topTitle = document.getElementById("topbar-view-title");
    const stepper = document.getElementById("studio-stepper");

    if (activeView === "studio") {
        studioEl.classList.remove("hidden");
        mcpEl.classList.add("hidden");
        topTitle.textContent = "Capture Studio";
        if (stepper) stepper.classList.add("sm:flex");

        navStudio.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors bg-white text-app-ink shadow-sm border border-app-border";
        navStudio.querySelector("i").className = "fa-solid fa-layer-group w-4 text-center text-app-accent";

        navMcp.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-app-muted hover:text-app-ink hover:bg-white/60 border border-transparent";
        navMcp.querySelector("i").className = "fa-solid fa-plug w-4 text-center";
    } else {
        studioEl.classList.add("hidden");
        mcpEl.classList.remove("hidden");
        topTitle.textContent = "MCP Console";
        if (stepper) stepper.classList.remove("sm:flex");

        navMcp.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors bg-white text-app-ink shadow-sm border border-app-border";
        navMcp.querySelector("i").className = "fa-solid fa-plug w-4 text-center text-app-accent";

        navStudio.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-app-muted hover:text-app-ink hover:bg-white/60 border border-transparent";
        navStudio.querySelector("i").className = "fa-solid fa-layer-group w-4 text-center";

        // Refresh MCP info when opening the console
        fetchMcpInfo(false);
    }

    if (updateHash) {
        const targetHash = activeView === "mcp" ? "#mcp" : "#studio";
        if (window.location.hash !== targetHash) {
            history.replaceState(null, "", targetHash);
        }
    }
}

// ─── Execution Mode Controls (Single vs Multi-Threaded) ───────────────────────

function onExecutionModeChange() {
    const selected = document.querySelector('input[name="execution-mode"]:checked');
    const mode = selected ? selected.value : "multi";
    activeSession.executionMode = mode;

    const sliderPanel = document.getElementById("worker-count-panel");
    const slider = document.getElementById("worker-count-slider");

    if (mode === "single") {
        activeSession.maxWorkers = 1;
        if (sliderPanel) sliderPanel.classList.add("hidden");
        if (slider) slider.disabled = true;
    } else {
        if (sliderPanel) sliderPanel.classList.remove("hidden");
        if (slider) {
            slider.disabled = false;
            activeSession.maxWorkers = parseInt(slider.value, 10) || 4;
        }
    }

    updateExecutionLabels();
}

function onWorkerSliderChange(val, isUserInput = true) {
    if (isUserInput) workerSliderTouched = true;
    const workers = parseInt(val, 10) || activeSession.defaultWorkers || 4;
    activeSession.maxWorkers = workers;

    const valEl = document.getElementById("worker-count-value");
    const subEl = document.getElementById("worker-count-subtitle");
    if (valEl) valEl.textContent = String(workers);
    if (subEl) {
        subEl.textContent = `Runs up to ${workers} headless Chrome instances simultaneously.`;
    }

    updateExecutionLabels();
}

function formatExecutionSummary() {
    if (activeSession.executionMode === "single") {
        return "Single-Threaded · 1 browser";
    }
    return `Multi-Threaded · ${activeSession.maxWorkers} workers`;
}

function updateExecutionLabels() {
    const sidebarMode = document.getElementById("sidebar-mode-label");
    if (sidebarMode) {
        sidebarMode.textContent = activeSession.executionMode === "single"
            ? "Single (1x)"
            : `Multi (${activeSession.maxWorkers}x)`;
    }

    const summary = formatExecutionSummary();
    ["discover-mode-pill", "discover-execution-detail", "checklist-mode-summary", "capture-mode-pill", "capture-worker-label"]
        .forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = summary;
        });
}

function applySystemCpuInfo(systemInfo) {
    if (!systemInfo || typeof systemInfo !== "object") return;

    const cpuCount = Number(systemInfo.cpu_count);
    const maxWorkersCap = Number(systemInfo.max_workers_cap);
    const defaultWorkers = Number(systemInfo.default_workers);

    const hasCpu = Number.isFinite(cpuCount) && cpuCount >= 1;
    const maxAllowed = Number.isFinite(maxWorkersCap) && maxWorkersCap >= 1
        ? maxWorkersCap
        : (hasCpu ? Math.min(8, Math.max(2, cpuCount)) : 8);
    const resolvedDefault = Number.isFinite(defaultWorkers) && defaultWorkers >= 1
        ? Math.min(maxAllowed, defaultWorkers)
        : Math.min(maxAllowed, 4);

    if (hasCpu) activeSession.cpuCount = cpuCount;
    activeSession.maxWorkersCap = maxAllowed;
    activeSession.defaultWorkers = resolvedDefault;

    const slider = document.getElementById("worker-count-slider");
    const maxLabel = document.getElementById("worker-slider-max-label");
    const cpuHint = document.getElementById("config-cpu-hint");
    const cpuValue = document.getElementById("engine-cpu-value");

    if (cpuValue && hasCpu) cpuValue.textContent = `${cpuCount} CPU cores`;
    if (cpuHint) {
        cpuHint.textContent = hasCpu
            ? `Detected ${cpuCount} CPU cores (default ${resolvedDefault}, max ${maxAllowed} workers)`
            : `Default: ${resolvedDefault} parallel browsers (max ${maxAllowed})`;
    }
    if (maxLabel) maxLabel.textContent = String(maxAllowed);

    if (slider) {
        slider.max = String(maxAllowed);
        if (!workerSliderTouched) {
            const initialVal = Math.max(parseInt(slider.min, 10) || 2, resolvedDefault);
            slider.value = String(Math.min(maxAllowed, initialVal));
            onWorkerSliderChange(slider.value, false);
        } else if (parseInt(slider.value, 10) > maxAllowed) {
            slider.value = String(maxAllowed);
            onWorkerSliderChange(maxAllowed, false);
        }
    }
}

function setSubmitButtonState(buttonId, disabled) {
    const btn = document.getElementById(buttonId);
    if (btn) btn.disabled = Boolean(disabled);
}

// ─── Local Engine Status & MCP Console ────────────────────────────────────────

async function fetchMcpInfo(showFeedback = false) {
    const dot = document.getElementById("engine-status-dot");
    const title = document.getElementById("engine-status-title");
    const hostEl = document.getElementById("engine-status-host");
    const topDot = document.getElementById("topbar-status-dot");
    const topText = document.getElementById("topbar-status-text");
    const offlineBanner = document.getElementById("mcp-offline-banner");

    const currentHost = window.location.host || "127.0.0.1:8000";

    try {
        const res = await fetch("/api/mcp/info", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        mcpInfo = data;

        // Online indicators
        if (dot) dot.className = "w-2 h-2 rounded-full bg-emerald-500 shrink-0";
        if (title) title.textContent = "Local Engine Online";
        if (hostEl) hostEl.textContent = currentHost;
        if (topDot) topDot.className = "w-1.5 h-1.5 rounded-full bg-emerald-500";
        if (topText) topText.textContent = `Online · ${currentHost}`;
        if (offlineBanner) offlineBanner.classList.add("hidden");

        // System CPU & worker limits info
        if (data?.system) {
            applySystemCpuInfo(data.system);
            if (data.system.app_url && hostEl) {
                try {
                    hostEl.textContent = new URL(data.system.app_url).host;
                } catch (e) { /* keep currentHost */ }
            }
        }

        renderMcpConsole(data);

        if (showFeedback) {
            showToast("Local engine status refreshed.", "success");
        }
    } catch (err) {
        mcpInfo = null;
        if (dot) dot.className = "w-2 h-2 rounded-full bg-rose-500 shrink-0";
        if (title) title.textContent = "Engine Offline";
        if (hostEl) hostEl.textContent = "127.0.0.1:8000";
        if (topDot) topDot.className = "w-1.5 h-1.5 rounded-full bg-rose-500";
        if (topText) topText.textContent = "Offline · 127.0.0.1:8000";
        if (offlineBanner) offlineBanner.classList.remove("hidden");

        renderMcpConsole(null);

        if (showFeedback) {
            showToast("Could not reach /api/mcp/info on localhost.", "error");
        }
    }
}

function getResolvedMcpDetails(data) {
    const defaultOrigin = window.location.origin && window.location.origin.startsWith("http")
        ? window.location.origin
        : "http://127.0.0.1:8000";

    const appUrl = data?.system?.app_url || defaultOrigin;
    const httpUrl = data?.transport?.streamable_http?.url || `${appUrl}/mcp`;
    const stdioCmd = data?.transport?.stdio?.command || "python";
    const stdioArgs = Array.isArray(data?.transport?.stdio?.args)
        ? data.transport.stdio.args
        : ["backend/mcp_server.py"];
    const launchCmd = data?.launch_command || "python run.py --open";
    const tools = Array.isArray(data?.tools) ? data.tools : [];

    return {
        appUrl,
        httpUrl,
        stdioCmd,
        stdioArgs,
        launchCmd,
        tools,
        clients: data?.clients || null,
    };
}

function buildMcpConfigSnippet(tab, details) {
    const serverName = "screenshot-pro";

    if (details.clients) {
        if (tab === "claude" && details.clients.claude_desktop) {
            return JSON.stringify(details.clients.claude_desktop, null, 2);
        }
        if (tab === "cursor" && details.clients.cursor) {
            return JSON.stringify(details.clients.cursor, null, 2);
        }
        if (tab === "http" && details.clients.generic_http) {
            return JSON.stringify(details.clients.generic_http, null, 2);
        }
    }

    if (tab === "claude") {
        return JSON.stringify(
            {
                mcpServers: {
                    [serverName]: {
                        command: details.stdioCmd,
                        args: details.stdioArgs,
                    },
                },
            },
            null,
            2
        );
    }

    if (tab === "cursor") {
        return JSON.stringify(
            {
                mcpServers: {
                    [serverName]: {
                        url: details.httpUrl,
                    },
                },
            },
            null,
            2
        );
    }

    return JSON.stringify(
        {
            url: details.httpUrl,
            transport: "streamable-http",
        },
        null,
        2
    );
}

function renderMcpConsole(data) {
    const details = getResolvedMcpDetails(data);

    const httpEl = document.getElementById("mcp-http-endpoint");
    const stdioEl = document.getElementById("mcp-stdio-command");
    const launchEl = document.getElementById("mcp-launch-command");
    const webUiUrlEl = document.getElementById("mcp-web-ui-url");
    const toolsListEl = document.getElementById("mcp-tools-list");
    const toolsCountEl = document.getElementById("mcp-tools-count");

    if (httpEl) httpEl.textContent = details.httpUrl;
    if (stdioEl) stdioEl.textContent = [details.stdioCmd, ...details.stdioArgs].join(" ");
    if (launchEl) launchEl.textContent = details.launchCmd;
    if (webUiUrlEl) webUiUrlEl.textContent = details.appUrl;

    // Render active snippet
    const snippetEl = document.getElementById("mcp-config-snippet");
    if (snippetEl) {
        snippetEl.textContent = buildMcpConfigSnippet(activeMcpConfigTab, details);
    }

    // Render tools list
    if (toolsListEl && toolsCountEl) {
        if (!data) {
            toolsCountEl.textContent = "Offline";
            toolsListEl.innerHTML = `<div class="text-xs text-app-muted font-mono">Connect to the local server to inspect live MCP tools.</div>`;
        } else if (details.tools.length === 0) {
            toolsCountEl.textContent = "0 tools";
            toolsListEl.innerHTML = `<div class="text-xs text-app-muted font-mono">No tools reported by /api/mcp/info.</div>`;
        } else {
            toolsCountEl.textContent = `${details.tools.length} tool${details.tools.length === 1 ? "" : "s"}`;
            toolsListEl.innerHTML = "";
            details.tools.forEach((tool) => {
                const name = typeof tool === "string" ? tool : tool.name || "unnamed_tool";
                const desc = typeof tool === "string" ? "" : tool.description || "";
                const item = document.createElement("div");
                item.className = "p-3 rounded-lg bg-app-bg border border-app-border";
                item.innerHTML = `
                    <div class="flex items-center gap-2">
                        <span class="w-1.5 h-1.5 rounded-full bg-app-accent shrink-0"></span>
                        <code class="text-xs font-mono font-semibold text-app-ink">${escapeHtml(name)}</code>
                    </div>
                    ${desc ? `<p class="text-[11px] text-app-muted mt-1 leading-relaxed">${escapeHtml(desc)}</p>` : ""}
                `;
                toolsListEl.appendChild(item);
            });
        }
    }
}

function switchMcpConfigTab(tab) {
    activeMcpConfigTab = tab;
    const tabs = ["claude", "cursor", "http"];
    tabs.forEach((t) => {
        const btn = document.getElementById(`mcp-tab-${t}`);
        if (!btn) return;
        if (t === tab) {
            btn.className = "px-3 py-1 rounded-md text-xs font-medium bg-white text-app-ink shadow-sm transition-colors";
        } else {
            btn.className = "px-3 py-1 rounded-md text-xs font-medium text-app-muted hover:text-app-ink transition-colors";
        }
    });

    const details = getResolvedMcpDetails(mcpInfo);
    const snippetEl = document.getElementById("mcp-config-snippet");
    if (snippetEl) {
        snippetEl.textContent = buildMcpConfigSnippet(tab, details);
    }
}

async function copyText(text, label = "Text") {
    try {
        await navigator.clipboard.writeText(text);
        showToast(`${label} copied to clipboard.`, "success");
    } catch (err) {
        // Fallback for restricted clipboard contexts
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        try {
            document.execCommand("copy");
            showToast(`${label} copied to clipboard.`, "success");
        } catch (e) {
            showToast(`Could not copy ${label}.`, "error");
        }
        document.body.removeChild(textarea);
    }
}

function copyTextFromEl(elId, label) {
    const el = document.getElementById(elId);
    if (!el) return;
    copyText(el.textContent.trim(), label);
}

function copyActiveMcpSnippet() {
    const el = document.getElementById("mcp-config-snippet");
    if (!el) return;
    const labels = {
        claude: "Claude Desktop config",
        cursor: "Cursor config",
        http: "Generic HTTP config",
    };
    copyText(el.textContent.trim(), labels[activeMcpConfigTab] || "MCP config");
}

// ─── Toast & Helpers ──────────────────────────────────────────────────────────

function extractApiError(errBody, status) {
    if (errBody && typeof errBody.detail === "string" && errBody.detail.trim()) {
        return errBody.detail;
    }
    if (errBody && Array.isArray(errBody.detail) && errBody.detail.length > 0) {
        return errBody.detail
            .map((item) => {
                if (typeof item === "string") return item;
                if (item && typeof item.msg === "string") {
                    const loc = Array.isArray(item.loc)
                        ? item.loc.filter((part) => part !== "body").join(".")
                        : "";
                    return loc ? `${loc}: ${item.msg}` : item.msg;
                }
                return JSON.stringify(item);
            })
            .join("; ");
    }
    return `Server returned HTTP ${status}`;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    let accent = "border-app-accent";
    let icon = "fa-circle-info text-app-accent";
    if (type === "success") {
        accent = "border-emerald-500";
        icon = "fa-circle-check text-emerald-600";
    } else if (type === "warning") {
        accent = "border-amber-500";
        icon = "fa-triangle-exclamation text-amber-600";
    } else if (type === "error") {
        accent = "border-rose-500";
        icon = "fa-circle-exclamation text-rose-600";
    }

    toast.className = `pointer-events-auto p-3.5 rounded-lg bg-white border border-app-border border-l-4 ${accent} shadow-lg transition-all duration-200 transform translate-y-2 opacity-0 flex items-start gap-2.5 text-xs`;
    toast.innerHTML = `
        <i class="fa-solid ${icon} mt-0.5 shrink-0"></i>
        <div class="flex-1 text-app-ink leading-snug">${escapeHtml(message)}</div>
        <button onclick="this.parentElement.remove()" class="text-zinc-400 hover:text-app-ink transition-colors">
            <i class="fa-solid fa-xmark"></i>
        </button>
    `;

    container.appendChild(toast);
    requestAnimationFrame(() => {
        toast.classList.remove("opacity-0", "translate-y-2");
    });

    setTimeout(() => {
        toast.classList.add("opacity-0", "translate-y-2");
        setTimeout(() => toast.remove(), 220);
    }, 4000);
}

function switchWorkspacePhase(phaseNum) {
    activeSession.phase = phaseNum;

    for (let i = 1; i <= 5; i++) {
        const panel = document.getElementById(`phase-${i}-container`);
        if (panel) {
            panel.classList.toggle("hidden", i !== phaseNum);
        }

        const badge = document.getElementById(`step-badge-${i}`);
        if (badge) {
            if (i < phaseNum) {
                badge.className = "px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium";
            } else if (i === phaseNum) {
                badge.className = "px-2 py-0.5 rounded-md bg-app-accent text-white font-medium";
            } else {
                badge.className = "px-2 py-0.5 rounded-md text-app-muted";
            }
        }
    }

    const stageNames = {
        1: "1. Configure",
        2: "2. Discover",
        3: "3. Select Pages",
        4: "4. Capture",
        5: "5. Export",
    };
    const sidebarStage = document.getElementById("sidebar-stage-label");
    if (sidebarStage) sidebarStage.textContent = stageNames[phaseNum] || "1. Configure";

    const sidebarReset = document.getElementById("sidebar-reset-btn");
    const topbarReset = document.getElementById("topbar-reset-btn");
    if (sidebarReset) sidebarReset.classList.toggle("hidden", phaseNum === 1);
    if (topbarReset) topbarReset.classList.toggle("hidden", phaseNum === 1);
}

function cleanTargetInput(input) {
    let url = input.trim();
    if (!url) return "";
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
        url = "https://" + url;
    }
    return url;
}

function slugifyPath(path, orderPrefix = "") {
    let clean = path.replace(/^\/+/g, "").replace(/\/+$/g, "");
    if (clean === "") clean = "index";
    clean = clean.replace(/[^a-zA-Z0-9\-_]/g, "_").replace(/_+/g, "_").substring(0, 60);
    return `${orderPrefix}_${clean}.png`;
}

function getScopeLabel(scope) {
    if (scope === "single") return "This URL Only";
    if (scope === "top50") return "Top 50 Pages";
    return "All Links Found";
}

// ─── Phase 1 → Phase 2: Discovery ─────────────────────────────────────────────

async function startScraperPhase() {
    const rawInput = document.getElementById("target-url-input").value;
    if (!rawInput.trim()) {
        showToast("Enter a target URL to start.", "error");
        return;
    }

    const fullUrl = cleanTargetInput(rawInput);
    let domain = "";
    try {
        const parsed = new URL(fullUrl);
        domain = parsed.hostname.replace(/^www\./, "");
    } catch (e) {
        showToast("Invalid URL format. Example: https://example.com", "error");
        return;
    }

    const scopeRadio = document.querySelector('input[name="scope-selector"]:checked');
    const modeRadio = document.querySelector('input[name="execution-mode"]:checked');
    const workerSlider = document.getElementById("worker-count-slider");

    activeSession.targetUrl = fullUrl;
    activeSession.cleanDomain = domain;
    activeSession.scope = scopeRadio ? scopeRadio.value : "all";
    activeSession.executionMode = modeRadio ? modeRadio.value : "multi";
    activeSession.maxWorkers = activeSession.executionMode === "single"
        ? 1
        : (parseInt(workerSlider?.value, 10) || 4);
    activeSession.discoveredUrls = [];
    activeSession.selectedUrls = [];
    activeSession.capturedImages = [];
    activeSession.failedPages = [];

    if (discoverPollTimer) {
        clearInterval(discoverPollTimer);
        discoverPollTimer = null;
    }
    if (capturePollTimer) {
        clearInterval(capturePollTimer);
        capturePollTimer = null;
    }

    setSubmitButtonState("btn-start-discovery", true);
    updateExecutionLabels();
    document.getElementById("discover-target-subtitle").textContent = fullUrl;
    document.getElementById("discover-scope-detail").textContent = getScopeLabel(activeSession.scope);
    document.getElementById("live-discovered-counter").textContent = "0";
    document.getElementById("sidebar-discovered-count").textContent = "0";
    document.getElementById("sidebar-captured-count").textContent = "0";

    switchWorkspacePhase(2);

    const logFeed = document.getElementById("live-scanning-log-feed");
    logFeed.innerHTML = `
        <div class="text-zinc-400">// Connecting to local backend POST /api/discover</div>
        <div class="text-zinc-400">// Mode: ${escapeHtml(formatExecutionSummary())} · Scope: ${escapeHtml(getScopeLabel(activeSession.scope))}</div>
    `;

    try {
        const formData = new FormData();
        formData.append("url", fullUrl);
        formData.append("scope", activeSession.scope);
        formData.append("execution_mode", activeSession.executionMode);
        formData.append("max_workers", String(activeSession.maxWorkers));

        const response = await fetch("/api/discover", {
            method: "POST",
            body: formData,
        });

        if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            throw new Error(extractApiError(errBody, response.status));
        }

        const data = await response.json();
        const jobId = data.job_id;
        activeSession.jobId = jobId;

        logFeed.innerHTML += `
            <div class="text-zinc-400">// Job initialized: ${escapeHtml(jobId)}</div>
            <div class="text-zinc-200">&gt; Polling /api/discover/${escapeHtml(jobId)}…</div>
        `;
        logFeed.scrollTop = logFeed.scrollHeight;

        let printedUrlsCount = 0;
        let lastStatusMessage = "";
        let consecutiveErrors = 0;

        discoverPollTimer = setInterval(async () => {
            if (activeSession.jobId !== jobId) return;
            try {
                const pollRes = await fetch(`/api/discover/${jobId}`, { cache: "no-store" });
                if (activeSession.jobId !== jobId) return;
                if (!pollRes.ok) throw new Error(`HTTP ${pollRes.status}`);

                const job = await pollRes.json();
                if (activeSession.jobId !== jobId) return;
                consecutiveErrors = 0;
                const urls = Array.isArray(job.urls) ? job.urls : [];

                if (urls.length > printedUrlsCount) {
                    for (let i = printedUrlsCount; i < urls.length; i++) {
                        logFeed.innerHTML += `
                            <div class="text-emerald-400">&gt; [${String(i + 1).padStart(2, "0")}] ${escapeHtml(urls[i])}</div>
                        `;
                    }
                    printedUrlsCount = urls.length;
                    logFeed.scrollTop = logFeed.scrollHeight;
                } else if (job.message && job.message !== lastStatusMessage) {
                    logFeed.innerHTML += `<div class="text-zinc-400">&gt; ${escapeHtml(job.message)}</div>`;
                    lastStatusMessage = job.message;
                    logFeed.scrollTop = logFeed.scrollHeight;
                }

                activeSession.discoveredUrls = urls;
                document.getElementById("live-discovered-counter").textContent = String(urls.length);
                document.getElementById("sidebar-discovered-count").textContent = String(urls.length);

                if (job.status === "done") {
                    clearInterval(discoverPollTimer);
                    discoverPollTimer = null;
                    setSubmitButtonState("btn-start-discovery", false);
                    logFeed.innerHTML += `
                        <div class="text-blue-400 font-semibold mt-2">&gt; Discovery complete (${urls.length} page${urls.length === 1 ? "" : "s"}).</div>
                    `;
                    logFeed.scrollTop = logFeed.scrollHeight;

                    setTimeout(() => {
                        if (activeSession.jobId !== jobId) return;
                        buildChecklistUI();
                        switchWorkspacePhase(3);
                    }, 600);
                } else if (job.status === "error") {
                    clearInterval(discoverPollTimer);
                    discoverPollTimer = null;
                    setSubmitButtonState("btn-start-discovery", false);
                    logFeed.innerHTML += `
                        <div class="text-rose-400 font-semibold mt-2">&gt; Error: ${escapeHtml(job.message || "Discovery failed")}</div>
                    `;
                    logFeed.scrollTop = logFeed.scrollHeight;
                    showToast(`Discovery failed: ${job.message || "Unknown error"}`, "error");
                }
            } catch (err) {
                consecutiveErrors += 1;
                if (consecutiveErrors < MAX_CONSECUTIVE_POLL_ERRORS) {
                    logFeed.innerHTML += `<div class="text-amber-400">&gt; Transient poll error (${consecutiveErrors}/${MAX_CONSECUTIVE_POLL_ERRORS}): ${escapeHtml(err.message)}. Retrying…</div>`;
                    logFeed.scrollTop = logFeed.scrollHeight;
                    return;
                }
                clearInterval(discoverPollTimer);
                discoverPollTimer = null;
                setSubmitButtonState("btn-start-discovery", false);
                logFeed.innerHTML += `<div class="text-rose-400 mt-2">&gt; Connection lost: ${escapeHtml(err.message)}</div>`;
                logFeed.scrollTop = logFeed.scrollHeight;
                showToast("Lost connection to local backend.", "error");
            }
        }, 1000);
    } catch (err) {
        setSubmitButtonState("btn-start-discovery", false);
        logFeed.innerHTML += `
            <div class="text-rose-400 font-semibold mt-2">&gt; Request failed: ${escapeHtml(err.message)}</div>
            <div class="text-zinc-400">Verify the local FastAPI server is running.</div>
        `;
        logFeed.scrollTop = logFeed.scrollHeight;
        showToast(`Failed to start discovery: ${err.message}`, "error");
    }
}

// ─── Phase 3: Target Page Checklist ───────────────────────────────────────────

function buildChecklistUI() {
    const container = document.getElementById("checklist-wrapper");
    container.innerHTML = "";

    if (activeSession.discoveredUrls.length === 0) {
        container.innerHTML = `
            <div class="p-6 text-center text-xs text-app-muted bg-app-bg rounded-lg border border-app-border">
                No pages were discovered for this URL. Go back and verify the address.
            </div>
        `;
        updateChecklistMetrics();
        return;
    }

    activeSession.discoveredUrls.forEach((url, index) => {
        let pathSegment = "/";
        try {
            pathSegment = new URL(url).pathname;
        } catch (e) { /* keep default */ }

        const prefixIndex = String(index + 1).padStart(2, "0");
        const predictedFilename = slugifyPath(pathSegment, prefixIndex);

        const row = document.createElement("div");
        row.className = "checklist-item-row px-3.5 py-2.5 bg-app-bg hover:bg-zinc-100/80 rounded-lg border border-app-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors cursor-pointer";
        row.addEventListener("click", () => toggleChecklistRow(row));

        row.innerHTML = `
            <div class="flex items-center gap-3 min-w-0">
                <input type="checkbox" checked value="${escapeHtml(url)}" data-original-index="${index}"
                    class="row-checkbox w-4 h-4 accent-blue-600 rounded shrink-0"
                    onclick="event.stopPropagation(); updateChecklistMetrics();">
                <span class="text-xs font-mono text-app-ink truncate" title="${escapeHtml(url)}">${escapeHtml(url)}</span>
            </div>
            <span class="predicted-filename-label text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded shrink-0 self-start sm:self-auto">
                ${escapeHtml(predictedFilename)}
            </span>
        `;

        container.appendChild(row);
    });

    updateExecutionLabels();
    updateChecklistMetrics();
}

function toggleChecklistRow(rowElement) {
    const checkbox = rowElement.querySelector(".row-checkbox");
    if (!checkbox) return;
    checkbox.checked = !checkbox.checked;
    updateChecklistMetrics();
}

function toggleChecklistAll(checked) {
    document.querySelectorAll(".row-checkbox").forEach((cb) => {
        cb.checked = checked;
    });
    updateChecklistMetrics();
}

function updateChecklistMetrics() {
    const checkedBoxes = document.querySelectorAll(".row-checkbox:checked");
    const countEl = document.getElementById("selected-badge-count");
    if (countEl) {
        countEl.textContent = `${checkedBoxes.length} page${checkedBoxes.length === 1 ? "" : "s"} selected`;
    }

    const allCheckboxes = document.querySelectorAll(".row-checkbox");
    let activeIndex = 1;

    allCheckboxes.forEach((cb) => {
        const row = cb.closest(".checklist-item-row");
        const label = row.querySelector(".predicted-filename-label");
        let pathSegment = "/";
        try {
            pathSegment = new URL(cb.value).pathname;
        } catch (e) { /* keep default */ }

        if (cb.checked) {
            const prefix = String(activeIndex).padStart(2, "0");
            const slug = slugifyPath(pathSegment, prefix);
            label.textContent = slug;
            label.className = "predicted-filename-label text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded shrink-0 self-start sm:self-auto";
            cb.setAttribute("data-filename", slug);
            row.classList.remove("opacity-50");
            activeIndex++;
        } else {
            label.textContent = "Excluded";
            label.className = "predicted-filename-label text-[11px] font-mono text-app-muted bg-zinc-100 border border-app-border px-2 py-0.5 rounded shrink-0 self-start sm:self-auto";
            cb.removeAttribute("data-filename");
            row.classList.add("opacity-50");
        }
    });
}

// ─── Phase 4: Capture Progress ────────────────────────────────────────────────

async function executeCapturePipeline() {
    const checkedBoxes = document.querySelectorAll(".row-checkbox:checked");
    if (checkedBoxes.length === 0) {
        showToast("Select at least one page to capture.", "error");
        return;
    }

    if (capturePollTimer) {
        clearInterval(capturePollTimer);
        capturePollTimer = null;
    }

    setSubmitButtonState("btn-start-capture", true);
    activeSession.selectedUrls = [];
    checkedBoxes.forEach((cb) => {
        activeSession.selectedUrls.push({
            url: cb.value,
            filename: cb.getAttribute("data-filename"),
        });
    });
    activeSession.capturedImages = [];
    activeSession.failedPages = [];

    updateExecutionLabels();
    document.getElementById("capture-current-rendering-url").textContent = "Starting capture job…";
    document.getElementById("capture-progress-text").textContent = `0 of ${activeSession.selectedUrls.length} pages`;
    document.getElementById("capture-progress-bar-indicator").style.width = "0%";

    switchWorkspacePhase(4);

    const logFeed = document.getElementById("capture-live-log-feed");
    logFeed.innerHTML = `
        <div class="text-zinc-400">// Submitting ${activeSession.selectedUrls.length} URL(s) to POST /api/capture</div>
        <div class="text-zinc-400">// Mode: ${escapeHtml(formatExecutionSummary())}</div>
    `;

    try {
        const urlsArray = activeSession.selectedUrls.map((u) => u.url);
        const response = await fetch("/api/capture", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                urls: urlsArray,
                execution_mode: activeSession.executionMode,
                max_workers: activeSession.maxWorkers,
            }),
        });

        if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            throw new Error(extractApiError(errBody, response.status));
        }

        const data = await response.json();
        const jobId = data.job_id;
        activeSession.jobId = jobId;

        logFeed.innerHTML += `<div class="text-zinc-200">&gt; Capture job started: ${escapeHtml(jobId)}</div>`;
        logFeed.scrollTop = logFeed.scrollHeight;

        let lastLogKey = "";
        let consecutiveErrors = 0;

        capturePollTimer = setInterval(async () => {
            if (activeSession.jobId !== jobId) return;
            try {
                const statusRes = await fetch(`/api/status/${jobId}`, { cache: "no-store" });
                if (activeSession.jobId !== jobId) return;
                if (!statusRes.ok) throw new Error(`HTTP ${statusRes.status}`);

                const job = await statusRes.json();
                if (activeSession.jobId !== jobId) return;
                consecutiveErrors = 0;
                const current = job.current || 0;
                const total = job.total || activeSession.selectedUrls.length;
                const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;

                document.getElementById("capture-current-rendering-url").textContent = job.current_url || job.message || "Working…";
                document.getElementById("capture-progress-text").textContent = `${current} of ${total} pages (${pct}%)`;
                document.getElementById("capture-progress-bar-indicator").style.width = `${pct}%`;
                document.getElementById("sidebar-captured-count").textContent = String(current);

                const logKey = `${current}|${job.message}|${job.current_url}`;
                if (logKey !== lastLogKey) {
                    lastLogKey = logKey;
                    logFeed.innerHTML += `
                        <div class="text-emerald-400">&gt; ${escapeHtml(job.message || "Processing…")}${job.current_url ? ` — ${escapeHtml(job.current_url)}` : ""}</div>
                    `;
                    logFeed.scrollTop = logFeed.scrollHeight;
                }

                if (job.status === "done") {
                    clearInterval(capturePollTimer);
                    capturePollTimer = null;
                    setSubmitButtonState("btn-start-capture", false);

                    const imgListRes = await fetch(`/api/images/${jobId}`, { cache: "no-store" });
                    if (activeSession.jobId !== jobId) return;
                    if (!imgListRes.ok) throw new Error(`HTTP ${imgListRes.status}`);
                    const imgListData = await imgListRes.json();
                    if (activeSession.jobId !== jobId) return;
                    const files = Array.isArray(imgListData.images) ? imgListData.images : [];

                    activeSession.capturedImages = files.map((filename) => {
                        const idx = parseInt(filename.split("_")[0], 10) - 1;
                        const matched = Number.isInteger(idx) && idx >= 0 && idx < activeSession.selectedUrls.length
                            ? activeSession.selectedUrls[idx]
                            : null;
                        return {
                            filename,
                            path: matched ? matched.url : activeSession.targetUrl,
                            dataUrl: `/api/image/${jobId}/${encodeURIComponent(filename)}`,
                        };
                    });

                    const failedPages = Array.isArray(job.failed_pages) ? job.failed_pages : [];
                    const failedCount = Number.isInteger(job.failed_count) ? job.failed_count : failedPages.length;
                    activeSession.failedPages = failedPages;

                    if (failedCount > 0) {
                        logFeed.innerHTML += `<div class="text-amber-400 font-semibold mt-2">&gt; Skipped ${failedCount} page(s) that failed to load:</div>`;
                        failedPages.forEach((fp) => {
                            logFeed.innerHTML += `<div class="text-amber-300/90 pl-3">&bull; ${escapeHtml(fp.url || "")} — ${escapeHtml(fp.reason || fp.category || "Load failed")}</div>`;
                        });
                        logFeed.scrollTop = logFeed.scrollHeight;
                    }

                    document.getElementById("sidebar-captured-count").textContent = String(activeSession.capturedImages.length);
                    if (failedCount === 0) {
                        showToast(`Captured ${activeSession.capturedImages.length} screenshot(s).`, "success");
                    } else if (activeSession.capturedImages.length === 0) {
                        showToast(`No screenshots captured — ${failedCount} page(s) failed to load.`, "error");
                    } else {
                        showToast(`Captured ${activeSession.capturedImages.length} screenshot(s); ${failedCount} skipped.`, "warning");
                    }

                    setTimeout(() => {
                        if (activeSession.jobId !== jobId) return;
                        renderResultsGallery();
                        switchWorkspacePhase(5);
                    }, 500);
                } else if (job.status === "error") {
                    clearInterval(capturePollTimer);
                    capturePollTimer = null;
                    setSubmitButtonState("btn-start-capture", false);
                    logFeed.innerHTML += `<div class="text-rose-400 font-semibold mt-2">&gt; Capture failed: ${escapeHtml(job.message || "Unknown error")}</div>`;
                    logFeed.scrollTop = logFeed.scrollHeight;
                    showToast(`Capture failed: ${job.message || "Unknown error"}`, "error");
                }
            } catch (err) {
                consecutiveErrors += 1;
                if (consecutiveErrors < MAX_CONSECUTIVE_POLL_ERRORS) {
                    logFeed.innerHTML += `<div class="text-amber-400">&gt; Transient poll error (${consecutiveErrors}/${MAX_CONSECUTIVE_POLL_ERRORS}): ${escapeHtml(err.message)}. Retrying…</div>`;
                    logFeed.scrollTop = logFeed.scrollHeight;
                    return;
                }
                clearInterval(capturePollTimer);
                capturePollTimer = null;
                setSubmitButtonState("btn-start-capture", false);
                logFeed.innerHTML += `<div class="text-rose-400 mt-2">&gt; Status polling error: ${escapeHtml(err.message)}</div>`;
                logFeed.scrollTop = logFeed.scrollHeight;
                showToast("Lost connection while polling capture status.", "error");
            }
        }, 1000);
    } catch (err) {
        setSubmitButtonState("btn-start-capture", false);
        logFeed.innerHTML += `<div class="text-rose-400 font-semibold mt-2">&gt; Request failed: ${escapeHtml(err.message)}</div>`;
        logFeed.scrollTop = logFeed.scrollHeight;
        showToast(`Failed to start capture job: ${err.message}`, "error");
    }
}

// ─── Phase 5: Results Gallery & Export ────────────────────────────────────────

function renderResultsGallery() {
    const grid = document.getElementById("results-gallery-grid");
    const subtitle = document.getElementById("results-summary-subtitle");
    grid.innerHTML = "";

    const format = document.getElementById("export-format-selector").value;
    const failedPages = Array.isArray(activeSession.failedPages) ? activeSession.failedPages : [];
    const capturedCount = activeSession.capturedImages.length;

    if (subtitle) {
        const base = `${capturedCount} file${capturedCount === 1 ? "" : "s"} ready`;
        const skipped = failedPages.length > 0 ? ` · ${failedPages.length} skipped` : "";
        subtitle.textContent = `${base}${skipped} · Click any thumbnail to inspect at full resolution.`;
    }

    let failedBanner = document.getElementById("results-failed-pages-banner");
    if (failedPages.length > 0) {
        if (!failedBanner && grid.parentElement) {
            failedBanner = document.createElement("div");
            failedBanner.id = "results-failed-pages-banner";
            grid.parentElement.insertBefore(failedBanner, grid);
        }
        if (failedBanner) {
            const itemsHtml = failedPages
                .map((fp) => {
                    const reason = fp.reason || fp.category || "Failed to load";
                    return `<li class="font-mono text-[11px] break-all"><span class="font-semibold">${escapeHtml(fp.url || "Unknown URL")}</span> — ${escapeHtml(reason)}</li>`;
                })
                .join("");
            failedBanner.className = "mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900";
            failedBanner.innerHTML = `
                <div class="flex items-start gap-2.5">
                    <i class="fa-solid fa-triangle-exclamation text-amber-600 mt-0.5 shrink-0"></i>
                    <div class="min-w-0 flex-1">
                        <p class="text-xs font-semibold">${failedPages.length} page${failedPages.length === 1 ? "" : "s"} skipped (failed to load or remained blank)</p>
                        <ul class="mt-1.5 space-y-1 text-amber-800/90">${itemsHtml}</ul>
                    </div>
                </div>
            `;
        }
    } else if (failedBanner) {
        failedBanner.className = "hidden";
        failedBanner.innerHTML = "";
    }

    activeSession.capturedImages.forEach((img, idx) => {
        const imageSrc = `${img.dataUrl}?format=${format}`;
        const card = document.createElement("div");
        card.className = "bg-app-bg rounded-xl border border-app-border p-3 hover:border-zinc-300 transition-all flex flex-col justify-between group";

        card.innerHTML = `
            <div class="relative overflow-hidden rounded-lg border border-app-border bg-white aspect-video mb-3 cursor-zoom-in" data-zoom-idx="${idx}">
                <img src="${escapeHtml(imageSrc)}" alt="${escapeHtml(img.filename)}" loading="lazy"
                    class="object-cover object-top w-full h-full group-hover:scale-[1.02] transition-transform duration-200">
                <div class="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span class="bg-white text-app-ink px-2.5 py-1 rounded-md text-[11px] font-medium shadow-sm">
                        <i class="fa-solid fa-magnifying-glass-plus mr-1 text-app-accent"></i>Inspect
                    </span>
                </div>
            </div>

            <div class="min-w-0">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-mono font-semibold text-app-ink truncate" title="${escapeHtml(img.filename)}">${escapeHtml(img.filename)}</span>
                    <span class="image-format-badge text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-app-accent shrink-0">${escapeHtml(format)}</span>
                </div>
                <p class="text-[11px] font-mono text-app-muted truncate mt-0.5" title="${escapeHtml(img.path)}">${escapeHtml(img.path)}</p>
            </div>

            <div class="mt-3 pt-2.5 border-t border-app-border flex items-center justify-end">
                <button data-download-idx="${idx}"
                    class="inline-flex items-center gap-1.5 text-app-accent hover:text-app-accentDark font-mono font-medium text-xs transition-colors">
                    <i class="fa-solid fa-download text-[10px]"></i>
                    <span>Download</span>
                </button>
            </div>
        `;

        card.querySelector(`[data-zoom-idx="${idx}"]`).addEventListener("click", () => {
            launchZoomModal(idx);
        });
        card.querySelector(`[data-download-idx="${idx}"]`).addEventListener("click", () => {
            const fmt = document.getElementById("export-format-selector").value;
            downloadSingleAsset(img.filename, `${img.dataUrl}?format=${fmt}`);
        });

        grid.appendChild(card);
    });
}

function formatFilenameWithExt(filename, format) {
    return filename.replace(/\.(png|jpe?g|webp)$/i, `.${format}`);
}

function updateFormatTagDisplay() {
    const format = document.getElementById("export-format-selector").value;
    document.querySelectorAll(".image-format-badge").forEach((b) => {
        b.textContent = format;
    });

    const cards = document.querySelectorAll("#results-gallery-grid > div");
    activeSession.capturedImages.forEach((img, idx) => {
        const card = cards[idx];
        if (!card) return;
        const imgEl = card.querySelector("img");
        if (imgEl) imgEl.src = `${img.dataUrl}?format=${format}`;
    });

    const modal = document.getElementById("modal-zoom-container");
    if (modal && !modal.classList.contains("hidden")) {
        updateZoomModalUI();
    }
}

async function downloadSingleAsset(filename, imageUrl) {
    const format = document.getElementById("export-format-selector").value;
    const targetFilename = formatFilenameWithExt(filename, format);

    try {
        const response = await fetch(imageUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);

        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = targetFilename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 150);

        showToast(`Downloaded ${targetFilename}`, "success");
    } catch (err) {
        showToast(`Download failed: ${err.message}`, "error");
    }
}

function downloadAllZip() {
    if (!activeSession.jobId || activeSession.capturedImages.length === 0) {
        showToast("No screenshots available to export.", "error");
        return;
    }

    const format = document.getElementById("export-format-selector").value;
    const zipUrl = `/api/download_all/${activeSession.jobId}?format=${format}`;

    const a = document.createElement("a");
    a.href = zipUrl;
    a.download = `screenshots_${activeSession.cleanDomain || "archive"}_${format}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    showToast(`Exporting ZIP archive (${format.toUpperCase()})…`, "info");
}

function resetWorkspaceSession() {
    if (discoverPollTimer) {
        clearInterval(discoverPollTimer);
        discoverPollTimer = null;
    }
    if (capturePollTimer) {
        clearInterval(capturePollTimer);
        capturePollTimer = null;
    }

    setSubmitButtonState("btn-start-discovery", false);
    setSubmitButtonState("btn-start-capture", false);

    activeSession.targetUrl = "";
    activeSession.cleanDomain = "";
    activeSession.jobId = null;
    activeSession.discoveredUrls = [];
    activeSession.selectedUrls = [];
    activeSession.capturedImages = [];
    activeSession.failedPages = [];

    document.getElementById("target-url-input").value = "";
    document.getElementById("live-discovered-counter").textContent = "0";
    document.getElementById("sidebar-discovered-count").textContent = "0";
    document.getElementById("sidebar-captured-count").textContent = "0";
    document.getElementById("capture-progress-bar-indicator").style.width = "0%";
    document.getElementById("capture-progress-text").textContent = "0 of 0 pages";

    switchWorkspacePhase(1);
    switchAppView("studio");
    showToast("Session reset.", "info");
}

// ─── Interactive Zoom Modal ───────────────────────────────────────────────────

function launchZoomModal(index) {
    if (index < 0 || index >= activeSession.capturedImages.length) return;
    activeZoomImgIndex = index;
    currentZoomScale = 1.0;
    translateX = 0;
    translateY = 0;
    isPanMode = false;
    currentZoomMode = "fit";

    updateZoomModalUI();
    document.getElementById("modal-zoom-container").classList.remove("hidden");
    setupZoomCanvasListeners();
}

function closeZoomModal() {
    document.getElementById("modal-zoom-container").classList.add("hidden");
}

function updateZoomModalUI() {
    const img = activeSession.capturedImages[activeZoomImgIndex];
    if (!img) return;

    const format = document.getElementById("export-format-selector").value;
    const dataUrl = `${img.dataUrl}?format=${format}`;
    const displayFilename = formatFilenameWithExt(img.filename, format);

    document.getElementById("zoom-modal-footer-filename").textContent = displayFilename;
    document.getElementById("zoom-modal-address-bar").textContent = img.path.replace(/^https?:\/\//, "");

    const modalImg = document.getElementById("zoom-modal-image");
    modalImg.src = dataUrl;
    applyZoomStyles();

    const downloadBtn = document.getElementById("zoom-modal-download-btn");
    downloadBtn.onclick = () => downloadSingleAsset(img.filename, dataUrl);

    buildZoomModalSidebar();
}

function buildZoomModalSidebar() {
    const list = document.getElementById("zoom-modal-sidebar-list");
    list.innerHTML = "";

    activeSession.capturedImages.forEach((img, idx) => {
        const isActive = idx === activeZoomImgIndex;
        const item = document.createElement("button");
        item.className = `w-full text-left p-2 rounded-lg border transition-colors flex items-start gap-2 ${
            isActive
                ? "bg-white border-app-accent/50 shadow-sm"
                : "bg-transparent border-transparent hover:bg-white/70"
        }`;
        item.onclick = () => switchZoomImage(idx);

        item.innerHTML = `
            <span class="w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono font-semibold shrink-0 mt-0.5 ${
                isActive ? "bg-app-accent text-white" : "bg-zinc-200/80 text-app-muted"
            }">${String(idx + 1).padStart(2, "0")}</span>
            <div class="min-w-0 flex-1">
                <div class="text-[11px] font-mono font-medium text-app-ink truncate" title="${escapeHtml(img.filename)}">${escapeHtml(img.filename)}</div>
                <div class="text-[10px] font-mono text-app-muted truncate">${escapeHtml(img.path)}</div>
            </div>
        `;
        list.appendChild(item);
    });
}

function switchZoomImage(idx) {
    if (idx >= 0 && idx < activeSession.capturedImages.length) {
        activeZoomImgIndex = idx;
        translateX = 0;
        translateY = 0;
        updateZoomModalUI();
    }
}

function setZoomMode(mode) {
    currentZoomMode = mode;
    currentZoomScale = 1.0;
    translateX = 0;
    translateY = 0;
    applyZoomStyles();
}

function zoomIn(factor = 0.15) {
    currentZoomScale = Math.min(4.0, currentZoomScale + factor);
    currentZoomMode = "custom";
    applyZoomStyles();
}

function zoomOut(factor = 0.15) {
    currentZoomScale = Math.max(0.2, currentZoomScale - factor);
    currentZoomMode = "custom";
    applyZoomStyles();
}

function zoomToLevel(level) {
    if (level === "fit") {
        currentZoomMode = "fit";
        currentZoomScale = 1.0;
    } else {
        currentZoomMode = "custom";
        currentZoomScale = Number(level);
    }
    translateX = 0;
    translateY = 0;
    applyZoomStyles();
}

function resetView() {
    currentZoomScale = 1.0;
    translateX = 0;
    translateY = 0;
    currentZoomMode = "fit";
    applyZoomStyles();
}

function togglePanMode() {
    isPanMode = !isPanMode;
    applyZoomStyles();
}

function applyZoomStyles() {
    const modalImg = document.getElementById("zoom-modal-image");
    const fitBtn = document.getElementById("zoom-btn-fit");
    const fullBtn = document.getElementById("zoom-btn-full");
    const percentDisplay = document.getElementById("zoom-percent-display");
    const panBtn = document.getElementById("zoom-pan-toggle-btn");

    if (!modalImg) return;
    modalImg.style.transformOrigin = "top center";

    const activeBtnClass = "px-2.5 py-1 text-[11px] font-mono font-medium rounded bg-white text-app-accent shadow-sm";
    const idleBtnClass = "px-2.5 py-1 text-[11px] font-mono font-medium rounded text-app-muted hover:text-app-ink";

    if (currentZoomMode === "fit") {
        modalImg.style.transform = `translate(${translateX}px, ${translateY}px) scale(1)`;
        modalImg.className = "rounded border border-app-border shadow-md transition-transform duration-100 ease-out origin-top max-w-full h-auto";
        modalImg.style.width = "";
        currentZoomScale = 1.0;
        if (fitBtn) fitBtn.className = activeBtnClass;
        if (fullBtn) fullBtn.className = idleBtnClass;
    } else if (currentZoomMode === "full") {
        modalImg.style.transform = `translate(${translateX}px, ${translateY}px) scale(1)`;
        modalImg.className = "rounded border border-app-border shadow-md transition-transform duration-100 ease-out origin-top max-w-none";
        modalImg.style.width = "";
        currentZoomScale = 1.0;
        if (fitBtn) fitBtn.className = idleBtnClass;
        if (fullBtn) fullBtn.className = activeBtnClass;
    } else {
        modalImg.style.transform = `translate(${translateX}px, ${translateY}px) scale(${currentZoomScale})`;
        modalImg.className = "rounded border border-app-border shadow-md transition-transform duration-100 ease-out origin-top max-w-none";
        modalImg.style.width = "";
        if (fitBtn) fitBtn.className = idleBtnClass;
        if (fullBtn) fullBtn.className = idleBtnClass;
    }

    if (percentDisplay) {
        percentDisplay.textContent = `${Math.round(currentZoomScale * 100)}%`;
    }

    if (panBtn) {
        if (isPanMode) {
            panBtn.className = "w-7 h-7 rounded-full bg-app-accent text-white flex items-center justify-center text-xs";
            modalImg.style.cursor = isDragging ? "grabbing" : "grab";
        } else {
            panBtn.className = "w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300 hover:text-white text-xs";
            modalImg.style.cursor = "default";
        }
    }
}

function setupZoomCanvasListeners() {
    const canvasWrapper = document.getElementById("zoom-canvas-wrapper");
    const modalImg = document.getElementById("zoom-modal-image");
    if (!canvasWrapper || !modalImg || canvasWrapper.dataset.listenersInitialized) return;

    canvasWrapper.dataset.listenersInitialized = "true";

    canvasWrapper.addEventListener(
        "wheel",
        (e) => {
            if (e.ctrlKey || e.metaKey || isPanMode) {
                e.preventDefault();
                if (e.deltaY < 0) zoomIn(0.08);
                else zoomOut(0.08);
            }
        },
        { passive: false }
    );

    canvasWrapper.addEventListener("mousedown", (e) => {
        if (!isPanMode && e.button !== 1 && !e.shiftKey) return;
        isDragging = true;
        modalImg.classList.remove("transition-transform");
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
        modalImg.style.cursor = "grabbing";
        e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
        if (!isDragging) return;
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        applyZoomStyles();
    });

    window.addEventListener("mouseup", () => {
        if (!isDragging) return;
        isDragging = false;
        modalImg.classList.add("transition-transform");
        modalImg.style.cursor = isPanMode ? "grab" : "default";
    });

    canvasWrapper.addEventListener("dblclick", () => resetView());
    window.addEventListener("keydown", handleZoomKeyboardShortcuts);
}

function handleZoomKeyboardShortcuts(e) {
    const modal = document.getElementById("modal-zoom-container");
    if (!modal || modal.classList.contains("hidden")) return;

    if (e.key === "Escape") {
        closeZoomModal();
        e.preventDefault();
    } else if (e.key === "+" || e.key === "=") {
        zoomIn();
        e.preventDefault();
    } else if (e.key === "-") {
        zoomOut();
        e.preventDefault();
    } else if (e.key === "0") {
        zoomToLevel(1);
        e.preventDefault();
    } else if (e.key === " " || e.code === "Space") {
        togglePanMode();
        e.preventDefault();
    } else if (e.key === "ArrowRight") {
        switchZoomImage(activeZoomImgIndex + 1);
        e.preventDefault();
    } else if (e.key === "ArrowLeft") {
        switchZoomImage(activeZoomImgIndex - 1);
        e.preventDefault();
    }
}
