// Screenshot Pro — Local Desktop Web Application

// ─── Application State ────────────────────────────────────────────────────────

let activeView = "studio"; // "studio" | "mcp"
let activeMcpConfigTab = "claude"; // "claude" | "cursor" | "http"
let mcpInfo = null;
let discoverPollTimer = null;
let capturePollTimer = null;
let discoverElapsedTimer = null;
let captureElapsedTimer = null;
let discoverStartedAt = 0;
let captureStartedAt = 0;
let workerSliderTouched = false;
let isStartingDiscovery = false;
let isStartingCapture = false;
const MAX_CONSECUTIVE_POLL_ERRORS = 3;
const MAX_VISIBLE_TOASTS = 3;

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
    failedCount: 0,
    failedPages: [],
};

// Zoom Modal State
let activeZoomImgIndex = 0;
let currentZoomMode = "fit"; // "fit" | "full" | "custom"
let currentZoomScale = 1.0;
let isPanMode = false;
let isSpacePanHeld = false;
let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let dragScrollLeft = 0;
let dragScrollTop = 0;
let lastZoomTriggerEl = null;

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
        urlInput.addEventListener("input", () => {
            updateUrlClearButton();
            clearUrlValidationError();
        });
        updateUrlClearButton();
    }

    const clearUrlBtn = document.getElementById("btn-clear-url");
    if (clearUrlBtn) {
        clearUrlBtn.addEventListener("click", () => {
            const input = document.getElementById("target-url-input");
            if (input) {
                input.value = "";
                input.focus();
            }
            updateUrlClearButton();
            clearUrlValidationError();
        });
    }

    document.querySelectorAll('input[name="scope-selector"]').forEach((radio) => {
        radio.addEventListener("change", onScopeChange);
    });

    const filterInput = document.getElementById("checklist-filter-input");
    if (filterInput) {
        filterInput.addEventListener("input", applyChecklistFilter);
    }

    const clearFilterBtn = document.getElementById("btn-checklist-clear-filter");
    if (clearFilterBtn) {
        clearFilterBtn.addEventListener("click", () => {
            const input = document.getElementById("checklist-filter-input");
            if (input) {
                input.value = "";
                input.focus();
            }
            applyChecklistFilter();
        });
    }

    const modalImg = document.getElementById("zoom-modal-image");
    if (modalImg) {
        modalImg.addEventListener("load", () => {
            if (currentZoomMode === "fit" || currentZoomMode === "custom") {
                applyZoomStyles();
            } else {
                updateZoomPercentDisplay();
            }
        });
    }

    window.addEventListener("resize", () => {
        const modal = document.getElementById("modal-zoom-container");
        if (modal && !modal.classList.contains("hidden") && currentZoomMode === "fit") {
            updateZoomPercentDisplay();
        }
    });

    // Route directly to Capture Studio or MCP Console based on hash
    handleHashNavigation();
    window.addEventListener("hashchange", handleHashNavigation);

    // Sync initial scope & execution mode UI
    onScopeChange();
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

function getCompactStageLabel(phaseNum) {
    const shortNames = {
        1: "Configure",
        2: "Discover",
        3: "Select",
        4: "Capture",
        5: "Export",
    };
    const label = shortNames[phaseNum] || "Configure";
    return `Step ${phaseNum}/5 · ${label}`;
}

function syncTopbarChrome() {
    const isStudio = activeView === "studio";
    const divider = document.getElementById("topbar-title-divider");
    const stepper = document.getElementById("studio-stepper");
    const compactStep = document.getElementById("studio-step-compact");
    const topbarReset = document.getElementById("topbar-reset-btn");
    const sidebarReset = document.getElementById("sidebar-reset-btn");

    if (divider) {
        divider.classList.add("hidden");
        divider.classList.toggle("xl:inline-block", isStudio);
    }

    if (stepper) {
        stepper.classList.remove("sm:flex");
        stepper.classList.add("hidden");
        stepper.classList.toggle("xl:flex", isStudio);
    }

    if (compactStep) {
        compactStep.textContent = getCompactStageLabel(activeSession.phase);
        compactStep.classList.toggle("hidden", !isStudio);
        compactStep.classList.toggle("inline-flex", isStudio);
        compactStep.classList.toggle("xl:hidden", isStudio);
    }

    if (topbarReset) {
        topbarReset.classList.toggle("hidden", !isStudio || activeSession.phase === 1);
    }

    if (sidebarReset) {
        sidebarReset.classList.toggle("hidden", activeSession.phase === 1);
    }
}

function switchAppView(viewName, updateHash = true) {
    activeView = viewName === "mcp" ? "mcp" : "studio";

    const studioEl = document.getElementById("view-studio");
    const mcpEl = document.getElementById("view-mcp");
    const navStudio = document.getElementById("nav-btn-studio");
    const navMcp = document.getElementById("nav-btn-mcp");
    const topTitle = document.getElementById("topbar-view-title");

    if (activeView === "studio") {
        studioEl.classList.remove("hidden");
        mcpEl.classList.add("hidden");
        topTitle.textContent = "Capture Studio";

        navStudio.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors bg-white text-app-ink shadow-sm border border-app-border";
        navStudio.querySelector("i").className = "fa-solid fa-layer-group w-4 text-center text-app-accent";
        navStudio.setAttribute("aria-current", "page");

        navMcp.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-app-muted hover:text-app-ink hover:bg-white/60 border border-transparent";
        navMcp.querySelector("i").className = "fa-solid fa-plug w-4 text-center";
        navMcp.removeAttribute("aria-current");
    } else {
        studioEl.classList.add("hidden");
        mcpEl.classList.remove("hidden");
        topTitle.textContent = "MCP Console";

        navMcp.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors bg-white text-app-ink shadow-sm border border-app-border";
        navMcp.querySelector("i").className = "fa-solid fa-plug w-4 text-center text-app-accent";
        navMcp.setAttribute("aria-current", "page");

        navStudio.className = "flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-app-muted hover:text-app-ink hover:bg-white/60 border border-transparent";
        navStudio.querySelector("i").className = "fa-solid fa-layer-group w-4 text-center";
        navStudio.removeAttribute("aria-current");

        // Refresh MCP info when opening the console
        fetchMcpInfo(false);
    }

    syncTopbarChrome();

    if (updateHash) {
        const targetHash = activeView === "mcp" ? "#mcp" : "#studio";
        if (window.location.hash !== targetHash) {
            history.replaceState(null, "", targetHash);
        }
    }
}

// ─── Phase 1 Helpers (Validation, Clear Button, Scope-Aware CTA) ─────────────

function updateUrlClearButton() {
    const input = document.getElementById("target-url-input");
    const clearBtn = document.getElementById("btn-clear-url");
    if (!input || !clearBtn) return;
    clearBtn.classList.toggle("hidden", input.value.length === 0);
}

function showUrlValidationError(message) {
    const input = document.getElementById("target-url-input");
    const errEl = document.getElementById("url-validation-error");
    if (errEl) {
        const textSpan = errEl.querySelector("[data-error-text]") || errEl.querySelector("span");
        if (textSpan) {
            textSpan.textContent = message;
        } else {
            errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation shrink-0"></i><span>${escapeHtml(message)}</span>`;
        }
        errEl.classList.remove("hidden");
    }
    if (input) {
        input.classList.add("input-error");
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", "url-validation-error");
        input.focus();
    }
}

function clearUrlValidationError() {
    const input = document.getElementById("target-url-input");
    const errEl = document.getElementById("url-validation-error");
    if (errEl) {
        errEl.classList.add("hidden");
    }
    if (input) {
        input.classList.remove("input-error");
        input.removeAttribute("aria-invalid");
    }
}

function getDiscoveryButtonLabel() {
    return activeSession.scope === "single" ? "Capture Single Page" : "Start Discovery";
}

function onScopeChange() {
    const scopeRadio = document.querySelector('input[name="scope-selector"]:checked');
    const scope = scopeRadio ? scopeRadio.value : "all";
    activeSession.scope = scope;

    const labelEl = document.getElementById("btn-start-discovery-label");
    if (labelEl && !isStartingDiscovery) {
        labelEl.textContent = getDiscoveryButtonLabel();
    }

    const singleNote = document.getElementById("single-page-mode-note");
    if (singleNote) {
        singleNote.classList.toggle("hidden", scope !== "single");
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
    const mcpCpuEl = document.getElementById("mcp-cpu-cores");
    const mcpMaxWorkersEl = document.getElementById("mcp-max-workers");

    if (cpuValue && hasCpu) cpuValue.textContent = `${cpuCount} CPU cores`;
    if (mcpCpuEl && hasCpu) mcpCpuEl.textContent = `${cpuCount} cores`;
    if (mcpMaxWorkersEl) mcpMaxWorkersEl.textContent = `${maxAllowed} workers`;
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

    if (buttonId === "btn-start-discovery") {
        isStartingDiscovery = Boolean(disabled);
        const labelEl = document.getElementById("btn-start-discovery-label");
        const iconEl = btn ? btn.querySelector("i") : null;
        if (labelEl) {
            labelEl.textContent = disabled ? "Starting…" : getDiscoveryButtonLabel();
        }
        if (iconEl) {
            iconEl.className = disabled
                ? "fa-solid fa-spinner fa-spin text-xs"
                : "fa-solid fa-arrow-right text-xs";
        }
    }

    if (buttonId === "btn-start-capture") {
        isStartingCapture = Boolean(disabled);
    }
}

// ─── Elapsed Timers & Terminal Log Helper ─────────────────────────────────────

function formatElapsedTime(ms) {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const mm = String(minutes).padStart(2, "0");
    const ss = String(seconds).padStart(2, "0");
    return hours > 0 ? `${String(hours).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

function startElapsedTimer(kind) {
    stopElapsedTimer(kind);
    const now = Date.now();
    const elId = kind === "discover" ? "discover-elapsed-time" : "capture-elapsed-time";
    const el = document.getElementById(elId);
    if (el) el.textContent = "00:00";

    if (kind === "discover") {
        discoverStartedAt = now;
        discoverElapsedTimer = setInterval(() => {
            const target = document.getElementById("discover-elapsed-time");
            if (target) target.textContent = formatElapsedTime(Date.now() - discoverStartedAt);
        }, 1000);
    } else {
        captureStartedAt = now;
        captureElapsedTimer = setInterval(() => {
            const target = document.getElementById("capture-elapsed-time");
            if (target) target.textContent = formatElapsedTime(Date.now() - captureStartedAt);
        }, 1000);
    }
}

function stopElapsedTimer(kind, resetDisplay = false) {
    if (kind === "discover") {
        if (discoverElapsedTimer) {
            clearInterval(discoverElapsedTimer);
            discoverElapsedTimer = null;
        }
        if (resetDisplay) {
            const el = document.getElementById("discover-elapsed-time");
            if (el) el.textContent = "00:00";
        }
    } else {
        if (captureElapsedTimer) {
            clearInterval(captureElapsedTimer);
            captureElapsedTimer = null;
        }
        if (resetDisplay) {
            const el = document.getElementById("capture-elapsed-time");
            if (el) el.textContent = "00:00";
        }
    }
}

function appendTerminalLine(feedEl, text, className = "text-emerald-400") {
    if (!feedEl) return;
    const line = document.createElement("div");
    line.className = className;
    line.textContent = text;
    feedEl.appendChild(line);
    feedEl.scrollTop = feedEl.scrollHeight;
}

function clearTerminalFeed(feedEl) {
    if (feedEl) feedEl.textContent = "";
}

// ─── Local Engine Status & MCP Console ────────────────────────────────────────

function setRefreshIconsSpinning(spinning) {
    ["sidebar-refresh-icon", "mcp-refresh-icon"].forEach((id) => {
        const icon = document.getElementById(id);
        if (icon) icon.classList.toggle("fa-spin", Boolean(spinning));
    });
}

async function fetchMcpInfo(showFeedback = false) {
    const dot = document.getElementById("engine-status-dot");
    const title = document.getElementById("engine-status-title");
    const hostEl = document.getElementById("engine-status-host");
    const topDot = document.getElementById("topbar-status-dot");
    const topText = document.getElementById("topbar-status-text");
    const offlineBanner = document.getElementById("mcp-offline-banner");

    const currentHost = window.location.host || "127.0.0.1:8000";
    setRefreshIconsSpinning(true);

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
    } finally {
        setRefreshIconsSpinning(false);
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

function formatToolDescriptionHtml(desc) {
    const escaped = escapeHtml(desc);
    return escaped
        .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-zinc-200/70 font-mono text-[10px] text-app-ink">$1</code>')
        .replace(/\r?\n\r?\n/g, '<br><br>')
        .replace(/\r?\n/g, '<br>');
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
                    ${desc ? `<p class="text-[11px] text-app-muted mt-1 leading-relaxed">${formatToolDescriptionHtml(desc)}</p>` : ""}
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
        const isActive = t === tab;
        btn.setAttribute("aria-selected", String(isActive));
        if (isActive) {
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

function flashCopyButton(triggerBtn) {
    if (!triggerBtn) return;
    if (!triggerBtn.dataset.origHtml) {
        triggerBtn.dataset.origHtml = triggerBtn.innerHTML;
    }
    if (triggerBtn._copyResetTimer) {
        clearTimeout(triggerBtn._copyResetTimer);
    }

    const isDarkBtn = triggerBtn.className.includes("text-zinc-200") || triggerBtn.className.includes("bg-zinc-800");
    const checkColor = isDarkBtn ? "text-emerald-400" : "text-emerald-500";
    triggerBtn.innerHTML = `<i class="fa-solid fa-check ${checkColor} text-[10px]"></i><span>Copied</span>`;

    triggerBtn._copyResetTimer = setTimeout(() => {
        triggerBtn.innerHTML = triggerBtn.dataset.origHtml;
        triggerBtn._copyResetTimer = null;
    }, 1600);
}

async function copyText(text, label = "Text", triggerBtn = null) {
    let copied = false;
    try {
        await navigator.clipboard.writeText(text);
        copied = true;
    } catch (err) {
        // Fallback for restricted clipboard contexts
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        try {
            copied = document.execCommand("copy");
        } catch (e) {
            copied = false;
        }
        document.body.removeChild(textarea);
    }

    if (copied) {
        if (triggerBtn) flashCopyButton(triggerBtn);
        showToast(`${label} copied to clipboard.`, "success");
    } else {
        showToast(`Could not copy ${label}.`, "error");
    }
}

function copyTextFromEl(elId, label, triggerBtn = null) {
    const el = document.getElementById(elId);
    if (!el) return;
    copyText(el.textContent.trim(), label, triggerBtn);
}

function copyActiveMcpSnippet(triggerBtn = null) {
    const el = document.getElementById("mcp-config-snippet");
    if (!el) return;
    const labels = {
        claude: "Claude Desktop config",
        cursor: "Cursor config",
        http: "Generic HTTP config",
    };
    copyText(el.textContent.trim(), labels[activeMcpConfigTab] || "MCP config", triggerBtn);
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

function clearToasts(typeFilter = null) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    Array.from(container.children).forEach((toast) => {
        if (!typeFilter || toast.dataset.toastType === typeFilter) {
            toast.remove();
        }
    });
}

function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    // Cap simultaneous visible toasts to MAX_VISIBLE_TOASTS (3)
    while (container.children.length >= MAX_VISIBLE_TOASTS) {
        container.firstElementChild.remove();
    }

    const toast = document.createElement("div");
    toast.dataset.toastType = type;

    let accent = "border-l-app-accent";
    let icon = "fa-circle-info text-app-accent";
    if (type === "success") {
        accent = "border-l-emerald-500";
        icon = "fa-circle-check text-emerald-600";
    } else if (type === "warning") {
        accent = "border-l-amber-500";
        icon = "fa-triangle-exclamation text-amber-600";
    } else if (type === "error") {
        accent = "border-l-rose-500";
        icon = "fa-circle-exclamation text-rose-600";
    }

    toast.className = `pointer-events-auto p-3.5 rounded-lg bg-white border border-app-border border-l-4 ${accent} shadow-lg transition-all duration-200 transform translate-y-2 opacity-0 flex items-start gap-2.5 text-xs`;
    toast.innerHTML = `
        <i class="fa-solid ${icon} mt-0.5 shrink-0"></i>
        <div class="flex-1 text-app-ink leading-snug">${escapeHtml(message)}</div>
        <button type="button" aria-label="Dismiss notification" onclick="this.parentElement.remove()" class="text-zinc-400 hover:text-app-ink transition-colors">
            <i class="fa-solid fa-xmark"></i>
        </button>
    `;

    container.appendChild(toast);
    requestAnimationFrame(() => {
        toast.classList.remove("opacity-0", "translate-y-2");
    });

    setTimeout(() => {
        if (!toast.parentElement) return;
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

    syncTopbarChrome();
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
    if (isStartingDiscovery) return;

    const urlInput = document.getElementById("target-url-input");
    const rawInput = urlInput ? urlInput.value : "";
    if (!rawInput.trim()) {
        showUrlValidationError("Enter a target URL to start.");
        return;
    }

    const fullUrl = cleanTargetInput(rawInput);
    let domain = "";
    try {
        const parsed = new URL(fullUrl);
        if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) {
            throw new Error("Unsupported protocol");
        }
        domain = parsed.hostname.replace(/^www\./, "");
    } catch (e) {
        showUrlValidationError("Invalid URL format. Example: https://example.com");
        return;
    }

    clearUrlValidationError();
    clearToasts("error");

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
    activeSession.failedCount = 0;
    activeSession.failedPages = [];

    if (discoverPollTimer) {
        clearInterval(discoverPollTimer);
        discoverPollTimer = null;
    }
    if (capturePollTimer) {
        clearInterval(capturePollTimer);
        capturePollTimer = null;
    }
    stopElapsedTimer("capture", true);

    setSubmitButtonState("btn-start-discovery", true);
    updateExecutionLabels();
    document.getElementById("discover-target-subtitle").textContent = fullUrl;
    document.getElementById("discover-scope-detail").textContent = getScopeLabel(activeSession.scope);
    document.getElementById("live-discovered-counter").textContent = "0";
    document.getElementById("sidebar-discovered-count").textContent = "0";
    document.getElementById("sidebar-captured-count").textContent = "0";

    const discoverErrorActions = document.getElementById("discover-error-actions");
    if (discoverErrorActions) discoverErrorActions.classList.add("hidden");

    switchWorkspacePhase(2);
    startElapsedTimer("discover");

    const logFeed = document.getElementById("live-scanning-log-feed");
    clearTerminalFeed(logFeed);
    appendTerminalLine(logFeed, "// Connecting to local backend POST /api/discover", "text-zinc-400");
    appendTerminalLine(
        logFeed,
        `// Mode: ${formatExecutionSummary()} · Scope: ${getScopeLabel(activeSession.scope)}`,
        "text-zinc-400"
    );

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

        appendTerminalLine(logFeed, `// Job initialized: ${jobId}`, "text-zinc-400");
        appendTerminalLine(logFeed, `> Polling /api/discover/${jobId}…`, "text-zinc-200");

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
                        appendTerminalLine(
                            logFeed,
                            `> [${String(i + 1).padStart(2, "0")}] ${urls[i]}`,
                            "text-emerald-400"
                        );
                    }
                    printedUrlsCount = urls.length;
                } else if (job.message && job.message !== lastStatusMessage) {
                    appendTerminalLine(logFeed, `> ${job.message}`, "text-zinc-400");
                    lastStatusMessage = job.message;
                }

                activeSession.discoveredUrls = urls;
                document.getElementById("live-discovered-counter").textContent = String(urls.length);
                document.getElementById("sidebar-discovered-count").textContent = String(urls.length);

                if (job.status === "done") {
                    clearInterval(discoverPollTimer);
                    discoverPollTimer = null;
                    stopElapsedTimer("discover");
                    setSubmitButtonState("btn-start-discovery", false);
                    appendTerminalLine(
                        logFeed,
                        `> Discovery complete (${urls.length} page${urls.length === 1 ? "" : "s"}).`,
                        "text-blue-400 font-semibold mt-2"
                    );

                    setTimeout(() => {
                        if (activeSession.jobId !== jobId) return;
                        buildChecklistUI();
                        switchWorkspacePhase(3);
                    }, 600);
                } else if (job.status === "error") {
                    clearInterval(discoverPollTimer);
                    discoverPollTimer = null;
                    stopElapsedTimer("discover");
                    setSubmitButtonState("btn-start-discovery", false);
                    if (discoverErrorActions) discoverErrorActions.classList.remove("hidden");
                    appendTerminalLine(
                        logFeed,
                        `> Error: ${job.message || "Discovery failed"}`,
                        "text-rose-400 font-semibold mt-2"
                    );
                    showToast(`Discovery failed: ${job.message || "Unknown error"}`, "error");
                }
            } catch (err) {
                consecutiveErrors += 1;
                if (consecutiveErrors < MAX_CONSECUTIVE_POLL_ERRORS) {
                    appendTerminalLine(
                        logFeed,
                        `> Transient poll error (${consecutiveErrors}/${MAX_CONSECUTIVE_POLL_ERRORS}): ${err.message}. Retrying…`,
                        "text-amber-400"
                    );
                    return;
                }
                clearInterval(discoverPollTimer);
                discoverPollTimer = null;
                stopElapsedTimer("discover");
                setSubmitButtonState("btn-start-discovery", false);
                if (discoverErrorActions) discoverErrorActions.classList.remove("hidden");
                appendTerminalLine(logFeed, `> Connection lost: ${err.message}`, "text-rose-400 mt-2");
                showToast("Lost connection to local backend.", "error");
            }
        }, 1000);
    } catch (err) {
        stopElapsedTimer("discover");
        setSubmitButtonState("btn-start-discovery", false);
        if (discoverErrorActions) discoverErrorActions.classList.remove("hidden");
        appendTerminalLine(logFeed, `> Request failed: ${err.message}`, "text-rose-400 font-semibold mt-2");
        appendTerminalLine(logFeed, "Verify the local FastAPI server is running.", "text-zinc-400");
        showToast(`Failed to start discovery: ${err.message}`, "error");
    }
}

// ─── Phase 3: Target Page Checklist ───────────────────────────────────────────

function buildChecklistUI() {
    const container = document.getElementById("checklist-wrapper");
    container.innerHTML = "";

    const filterInput = document.getElementById("checklist-filter-input");
    if (filterInput) filterInput.value = "";
    const clearFilterBtn = document.getElementById("btn-checklist-clear-filter");
    if (clearFilterBtn) clearFilterBtn.classList.add("hidden");

    if (activeSession.discoveredUrls.length === 0) {
        container.innerHTML = `
            <div class="p-6 text-center text-xs text-app-muted bg-app-bg rounded-lg border border-app-border">
                No pages were discovered for this URL. Go back and verify the address.
            </div>
        `;
        updateChecklistMetrics();
        applyChecklistFilter();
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
        row.dataset.url = url.toLowerCase();
        row.dataset.filename = predictedFilename.toLowerCase();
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

    const emptyFilterEl = document.createElement("div");
    emptyFilterEl.id = "checklist-filter-empty-state";
    emptyFilterEl.className = "hidden p-5 text-center text-xs text-app-muted bg-app-bg rounded-lg border border-app-border";
    emptyFilterEl.textContent = "No discovered URLs match your filter.";
    container.appendChild(emptyFilterEl);

    updateExecutionLabels();
    updateChecklistMetrics();
    applyChecklistFilter();
}

function applyChecklistFilter() {
    const filterInput = document.getElementById("checklist-filter-input");
    const clearBtn = document.getElementById("btn-checklist-clear-filter");
    const countEl = document.getElementById("checklist-filter-count");
    const emptyState = document.getElementById("checklist-filter-empty-state");

    const query = filterInput ? filterInput.value.trim().toLowerCase() : "";
    if (clearBtn) {
        clearBtn.classList.toggle("hidden", query.length === 0);
    }

    const rows = document.querySelectorAll("#checklist-wrapper .checklist-item-row");
    let visibleCount = 0;

    rows.forEach((row) => {
        const urlText = row.dataset.url || "";
        const baseFilename = row.dataset.filename || "";
        const currentLabel = (row.querySelector(".predicted-filename-label")?.textContent || "").toLowerCase();
        const matches = !query || urlText.includes(query) || baseFilename.includes(query) || currentLabel.includes(query);
        row.classList.toggle("hidden", !matches);
        if (matches) visibleCount += 1;
    });

    if (countEl) {
        countEl.textContent = `Showing ${visibleCount} of ${rows.length}`;
    }

    if (emptyState) {
        emptyState.classList.toggle("hidden", !(rows.length > 0 && visibleCount === 0));
    }
}

function toggleChecklistRow(rowElement) {
    const checkbox = rowElement.querySelector(".row-checkbox");
    if (!checkbox) return;
    checkbox.checked = !checkbox.checked;
    updateChecklistMetrics();
}

function toggleChecklistAll(checked) {
    const rows = document.querySelectorAll("#checklist-wrapper .checklist-item-row");
    rows.forEach((row) => {
        if (row.classList.contains("hidden")) return;
        const cb = row.querySelector(".row-checkbox");
        if (cb) cb.checked = checked;
    });
    updateChecklistMetrics();
}

function updateChecklistMetrics() {
    const allCheckboxes = document.querySelectorAll(".row-checkbox");
    const checkedBoxes = document.querySelectorAll(".row-checkbox:checked");
    const totalCount = allCheckboxes.length;
    const checkedCount = checkedBoxes.length;

    const countEl = document.getElementById("selected-badge-count");
    if (countEl) {
        countEl.textContent = `${checkedCount} of ${totalCount} selected`;
    }

    const captureBtn = document.getElementById("btn-start-capture");
    const captureLabel = document.getElementById("btn-start-capture-label");
    if (captureLabel) {
        captureLabel.textContent = `Capture ${checkedCount} Page${checkedCount === 1 ? "" : "s"}`;
    }
    if (captureBtn && !isStartingCapture) {
        captureBtn.disabled = checkedCount === 0;
    }

    let activeIndex = 1;

    allCheckboxes.forEach((cb) => {
        const row = cb.closest(".checklist-item-row");
        if (!row) return;
        const label = row.querySelector(".predicted-filename-label");
        let pathSegment = "/";
        try {
            pathSegment = new URL(cb.value).pathname;
        } catch (e) { /* keep default */ }

        if (cb.checked) {
            const prefix = String(activeIndex).padStart(2, "0");
            const slug = slugifyPath(pathSegment, prefix);
            if (label) {
                label.textContent = slug;
                label.className = "predicted-filename-label text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded shrink-0 self-start sm:self-auto";
            }
            cb.setAttribute("data-filename", slug);
            row.classList.remove("opacity-60", "bg-zinc-50");
            row.classList.add("bg-app-bg");
            activeIndex++;
        } else {
            if (label) {
                label.textContent = "Excluded";
                label.className = "predicted-filename-label text-[11px] font-mono text-app-muted bg-zinc-100 border border-app-border px-2 py-0.5 rounded shrink-0 self-start sm:self-auto";
            }
            cb.removeAttribute("data-filename");
            row.classList.remove("bg-app-bg");
            row.classList.add("opacity-60", "bg-zinc-50");
        }
    });
}

// ─── Phase 4: Capture Progress ────────────────────────────────────────────────

function formatCaptureProgressText(current, total, pct, failedCount) {
    const base = `${current} of ${total} pages (${pct}%)`;
    return failedCount > 0 ? `${base} · ${failedCount} failed` : base;
}

async function executeCapturePipeline() {
    if (isStartingCapture) return;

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
    activeSession.failedCount = 0;
    activeSession.failedPages = [];

    updateExecutionLabels();
    document.getElementById("capture-current-rendering-url").textContent = "Starting capture job…";
    document.getElementById("capture-progress-text").textContent = `0 of ${activeSession.selectedUrls.length} pages (0%)`;

    const progressBar = document.getElementById("capture-progress-bar-indicator");
    if (progressBar) {
        progressBar.style.width = "0%";
        progressBar.classList.add("progress-bar-indeterminate");
    }

    const captureErrorActions = document.getElementById("capture-error-actions");
    if (captureErrorActions) captureErrorActions.classList.add("hidden");

    switchWorkspacePhase(4);
    startElapsedTimer("capture");

    const logFeed = document.getElementById("capture-live-log-feed");
    clearTerminalFeed(logFeed);
    appendTerminalLine(
        logFeed,
        `// Submitting ${activeSession.selectedUrls.length} URL(s) to POST /api/capture`,
        "text-zinc-400"
    );
    appendTerminalLine(logFeed, `// Mode: ${formatExecutionSummary()}`, "text-zinc-400");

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

        appendTerminalLine(logFeed, `> Capture job started: ${jobId}`, "text-zinc-200");

        let lastLogKey = "";
        let loggedFailedCount = 0;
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
                const failedPages = Array.isArray(job.failed_pages) ? job.failed_pages : [];
                const failedCount = Number.isFinite(Number(job.failed_count))
                    ? Number(job.failed_count)
                    : failedPages.length;

                activeSession.failedCount = failedCount;
                activeSession.failedPages = failedPages;

                document.getElementById("capture-current-rendering-url").textContent = job.current_url || job.message || "Working…";
                document.getElementById("capture-progress-text").textContent = formatCaptureProgressText(current, total, pct, failedCount);
                document.getElementById("sidebar-captured-count").textContent = String(current);

                if (progressBar) {
                    if (pct > 0) {
                        progressBar.classList.remove("progress-bar-indeterminate");
                        progressBar.style.width = `${pct}%`;
                    } else if (job.status !== "done" && job.status !== "error") {
                        progressBar.style.width = "0%";
                        progressBar.classList.add("progress-bar-indeterminate");
                    }
                }

                const logKey = `${current}|${failedCount}|${job.message}|${job.current_url}`;
                if (logKey !== lastLogKey) {
                    lastLogKey = logKey;
                    const msgLine = `> ${job.message || "Processing…"}${job.current_url ? ` — ${job.current_url}` : ""}`;
                    appendTerminalLine(logFeed, msgLine, "text-emerald-400");
                }

                if (failedPages.length > loggedFailedCount) {
                    for (let i = loggedFailedCount; i < failedPages.length; i++) {
                        const entry = failedPages[i];
                        const failReason = entry?.reason || entry?.error || entry?.category || "Load failed";
                        const failText = typeof entry === "string"
                            ? entry
                            : `${entry?.url || "Unknown URL"} — ${failReason}`;
                        appendTerminalLine(logFeed, `> [skipped] ${failText}`, "text-amber-300");
                    }
                    loggedFailedCount = failedPages.length;
                }

                if (job.status === "done") {
                    clearInterval(capturePollTimer);
                    capturePollTimer = null;
                    stopElapsedTimer("capture");
                    setSubmitButtonState("btn-start-capture", false);
                    updateChecklistMetrics();

                    if (progressBar) {
                        progressBar.classList.remove("progress-bar-indeterminate");
                        progressBar.style.width = "100%";
                    }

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

                    document.getElementById("sidebar-captured-count").textContent = String(activeSession.capturedImages.length);
                    if (failedCount > 0) {
                        showToast(
                            activeSession.capturedImages.length > 0
                                ? `Captured ${activeSession.capturedImages.length} screenshot(s); ${failedCount} skipped.`
                                : `No screenshots captured — ${failedCount} page(s) failed to load.`,
                            activeSession.capturedImages.length > 0 ? "warning" : "error"
                        );
                    } else {
                        showToast(`Captured ${activeSession.capturedImages.length} screenshot(s).`, "success");
                    }

                    setTimeout(() => {
                        if (activeSession.jobId !== jobId) return;
                        renderResultsGallery();
                        switchWorkspacePhase(5);
                    }, 500);
                } else if (job.status === "error") {
                    clearInterval(capturePollTimer);
                    capturePollTimer = null;
                    stopElapsedTimer("capture");
                    setSubmitButtonState("btn-start-capture", false);
                    updateChecklistMetrics();
                    if (progressBar) progressBar.classList.remove("progress-bar-indeterminate");
                    if (captureErrorActions) captureErrorActions.classList.remove("hidden");
                    appendTerminalLine(
                        logFeed,
                        `> Capture failed: ${job.message || "Unknown error"}`,
                        "text-rose-400 font-semibold mt-2"
                    );
                    showToast(`Capture failed: ${job.message || "Unknown error"}`, "error");
                }
            } catch (err) {
                consecutiveErrors += 1;
                if (consecutiveErrors < MAX_CONSECUTIVE_POLL_ERRORS) {
                    appendTerminalLine(
                        logFeed,
                        `> Transient poll error (${consecutiveErrors}/${MAX_CONSECUTIVE_POLL_ERRORS}): ${err.message}. Retrying…`,
                        "text-amber-400"
                    );
                    return;
                }
                clearInterval(capturePollTimer);
                capturePollTimer = null;
                stopElapsedTimer("capture");
                setSubmitButtonState("btn-start-capture", false);
                updateChecklistMetrics();
                if (progressBar) progressBar.classList.remove("progress-bar-indeterminate");
                if (captureErrorActions) captureErrorActions.classList.remove("hidden");
                appendTerminalLine(logFeed, `> Status polling error: ${err.message}`, "text-rose-400 mt-2");
                showToast("Lost connection while polling capture status.", "error");
            }
        }, 1000);
    } catch (err) {
        stopElapsedTimer("capture");
        setSubmitButtonState("btn-start-capture", false);
        updateChecklistMetrics();
        if (progressBar) progressBar.classList.remove("progress-bar-indeterminate");
        if (captureErrorActions) captureErrorActions.classList.remove("hidden");
        appendTerminalLine(logFeed, `> Request failed: ${err.message}`, "text-rose-400 font-semibold mt-2");
        showToast(`Failed to start capture job: ${err.message}`, "error");
    }
}

// ─── Phase 5: Results Gallery & Export ────────────────────────────────────────

function formatFilenameWithExt(filename, format) {
    return filename.replace(/\.(png|jpe?g|webp)$/i, `.${format}`);
}

function renderResultsGallery() {
    const grid = document.getElementById("results-gallery-grid");
    const subtitle = document.getElementById("results-summary-subtitle");
    grid.innerHTML = "";

    const format = document.getElementById("export-format-selector").value;
    const failedPages = Array.isArray(activeSession.failedPages) ? activeSession.failedPages : [];
    const effectiveFailedCount = Math.max(activeSession.failedCount || 0, failedPages.length);
    const failedNote = effectiveFailedCount > 0 ? ` · ${effectiveFailedCount} skipped` : "";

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
                    const urlText = typeof fp === "string" ? fp : (fp?.url || "Unknown URL");
                    const reasonText = typeof fp === "string" ? "Failed to load" : (fp?.reason || fp?.error || fp?.category || "Failed to load");
                    return `<li class="font-mono text-[11px] break-words"><span class="font-semibold">${escapeHtml(urlText)}</span> — ${escapeHtml(reasonText)}</li>`;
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

    if (activeSession.capturedImages.length === 0) {
        if (subtitle) {
            subtitle.textContent = `No screenshots were saved${failedNote}.`;
        }
        const empty = document.createElement("div");
        empty.className = "col-span-full p-8 text-center rounded-xl border border-app-border bg-app-bg";
        empty.innerHTML = `
            <div class="w-10 h-10 rounded-full bg-zinc-100 border border-app-border flex items-center justify-center mx-auto mb-3 text-app-muted">
                <i class="fa-regular fa-image"></i>
            </div>
            <div class="text-sm font-semibold text-app-ink">No screenshots available</div>
            <p class="text-xs text-app-muted mt-1">
                ${activeSession.failedCount > 0
                    ? `${activeSession.failedCount} page(s) failed to render. Return to page selection or start a new capture.`
                    : "This capture job returned no images. Try selecting different pages or starting a new session."}
            </p>
            <div class="mt-4 flex items-center justify-center gap-2">
                <button type="button" onclick="switchWorkspacePhase(3)"
                    class="px-3 py-1.5 rounded-lg border border-app-border bg-white hover:bg-zinc-50 text-xs font-medium text-app-ink transition-colors">
                    Back to Selection
                </button>
                <button type="button" onclick="resetWorkspaceSession()"
                    class="px-3 py-1.5 rounded-lg bg-app-accent hover:bg-app-accentDark text-white text-xs font-medium transition-colors">
                    New Capture
                </button>
            </div>
        `;
        grid.appendChild(empty);
        return;
    }

    if (subtitle) {
        subtitle.textContent = `${activeSession.capturedImages.length} file${activeSession.capturedImages.length === 1 ? "" : "s"} ready${failedNote} · Click any thumbnail to inspect at full resolution.`;
    }

    activeSession.capturedImages.forEach((img, idx) => {
        const imageSrc = `${img.dataUrl}?format=${format}`;
        const displayFilename = formatFilenameWithExt(img.filename, format);
        const card = document.createElement("div");
        card.className = "bg-app-bg rounded-xl border border-app-border p-3 hover:border-zinc-300 transition-all flex flex-col justify-between group";

        card.innerHTML = `
            <button type="button" class="relative overflow-hidden rounded-lg border border-app-border bg-white aspect-video mb-3 cursor-zoom-in block w-full text-left focus:outline-none focus:ring-2 focus:ring-app-accent/40" data-zoom-idx="${idx}" aria-label="Inspect ${escapeHtml(displayFilename)}">
                <img src="${escapeHtml(imageSrc)}" alt="${escapeHtml(displayFilename)}" loading="lazy"
                    class="object-cover object-top w-full h-full group-hover:scale-[1.02] transition-transform duration-200">
                <div class="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span class="bg-white text-app-ink px-2.5 py-1 rounded-md text-[11px] font-medium shadow-sm">
                        <i class="fa-solid fa-magnifying-glass-plus mr-1 text-app-accent"></i>Inspect
                    </span>
                </div>
            </button>

            <div class="min-w-0">
                <div class="flex items-center justify-between gap-2">
                    <span class="gallery-card-filename text-xs font-mono font-semibold text-app-ink truncate" title="${escapeHtml(displayFilename)}">${escapeHtml(displayFilename)}</span>
                    <span class="image-format-badge text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-app-accent shrink-0">${escapeHtml(format)}</span>
                </div>
                <p class="text-[11px] font-mono text-app-muted truncate mt-0.5" title="${escapeHtml(img.path)}">${escapeHtml(img.path)}</p>
            </div>

            <div class="mt-3 pt-2.5 border-t border-app-border flex items-center justify-between gap-2">
                <button type="button" data-copy-url-idx="${idx}" data-copy-btn
                    class="inline-flex items-center gap-1.5 text-app-muted hover:text-app-ink font-mono text-[11px] transition-colors">
                    <i class="fa-regular fa-copy text-[10px]"></i>
                    <span>Copy URL</span>
                </button>
                <button type="button" data-download-idx="${idx}"
                    class="inline-flex items-center gap-1.5 text-app-accent hover:text-app-accentDark font-mono font-medium text-xs transition-colors">
                    <i class="fa-solid fa-download text-[10px]"></i>
                    <span>Download</span>
                </button>
            </div>
        `;

        const zoomTrigger = card.querySelector(`[data-zoom-idx="${idx}"]`);
        zoomTrigger.addEventListener("click", () => {
            launchZoomModal(idx, zoomTrigger);
        });

        const copyUrlBtn = card.querySelector(`[data-copy-url-idx="${idx}"]`);
        copyUrlBtn.addEventListener("click", () => {
            copyText(img.path, "Page URL", copyUrlBtn);
        });

        card.querySelector(`[data-download-idx="${idx}"]`).addEventListener("click", () => {
            const fmt = document.getElementById("export-format-selector").value;
            downloadSingleAsset(img.filename, `${img.dataUrl}?format=${fmt}`);
        });

        grid.appendChild(card);
    });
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
        const displayFilename = formatFilenameWithExt(img.filename, format);
        const imgEl = card.querySelector("img");
        if (imgEl) {
            imgEl.src = `${img.dataUrl}?format=${format}`;
            imgEl.alt = displayFilename;
        }
        const filenameEl = card.querySelector(".gallery-card-filename");
        if (filenameEl) {
            filenameEl.textContent = displayFilename;
            filenameEl.title = displayFilename;
        }
        const zoomTrigger = card.querySelector(`[data-zoom-idx="${idx}"]`);
        if (zoomTrigger) {
            zoomTrigger.setAttribute("aria-label", `Inspect ${displayFilename}`);
        }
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
    stopElapsedTimer("discover", true);
    stopElapsedTimer("capture", true);

    setSubmitButtonState("btn-start-discovery", false);
    setSubmitButtonState("btn-start-capture", false);

    activeSession.targetUrl = "";
    activeSession.cleanDomain = "";
    activeSession.jobId = null;
    activeSession.discoveredUrls = [];
    activeSession.selectedUrls = [];
    activeSession.capturedImages = [];
    activeSession.failedCount = 0;
    activeSession.failedPages = [];

    const urlInput = document.getElementById("target-url-input");
    if (urlInput) urlInput.value = "";
    updateUrlClearButton();
    clearUrlValidationError();

    const discoverErrorActions = document.getElementById("discover-error-actions");
    if (discoverErrorActions) discoverErrorActions.classList.add("hidden");
    const captureErrorActions = document.getElementById("capture-error-actions");
    if (captureErrorActions) captureErrorActions.classList.add("hidden");

    const progressBar = document.getElementById("capture-progress-bar-indicator");
    if (progressBar) {
        progressBar.classList.remove("progress-bar-indeterminate");
        progressBar.style.width = "0%";
    }

    document.getElementById("live-discovered-counter").textContent = "0";
    document.getElementById("sidebar-discovered-count").textContent = "0";
    document.getElementById("sidebar-captured-count").textContent = "0";
    document.getElementById("capture-progress-text").textContent = "0 of 0 pages";

    switchWorkspacePhase(1);
    switchAppView("studio");
    showToast("Session reset.", "info");
}

// ─── Interactive Zoom Modal ───────────────────────────────────────────────────

function launchZoomModal(index, triggerEl = null) {
    if (index < 0 || index >= activeSession.capturedImages.length) return;
    lastZoomTriggerEl = triggerEl || document.activeElement;
    activeZoomImgIndex = index;
    currentZoomScale = 1.0;
    isPanMode = false;
    isSpacePanHeld = false;
    isDragging = false;
    currentZoomMode = "fit";

    setZoomShortcutsOpen(false);
    updateZoomModalUI();

    const modal = document.getElementById("modal-zoom-container");
    modal.classList.remove("hidden");
    setupZoomCanvasListeners();

    const canvasWrapper = document.getElementById("zoom-canvas-wrapper");
    if (canvasWrapper) {
        canvasWrapper.scrollLeft = 0;
        canvasWrapper.scrollTop = 0;
    }

    requestAnimationFrame(() => {
        updateZoomPercentDisplay();
        const closeBtn = modal.querySelector('button[aria-label="Close inspector"], button[title^="Close"]');
        if (closeBtn) closeBtn.focus();
    });
}

function closeZoomModal() {
    const modal = document.getElementById("modal-zoom-container");
    if (modal) modal.classList.add("hidden");
    setZoomShortcutsOpen(false);
    isPanMode = false;
    isSpacePanHeld = false;
    isDragging = false;

    if (lastZoomTriggerEl && document.contains(lastZoomTriggerEl)) {
        lastZoomTriggerEl.focus();
    }
    lastZoomTriggerEl = null;
}

function setZoomShortcutsOpen(isOpen) {
    const popover = document.getElementById("zoom-shortcuts-popover");
    const btn = document.getElementById("zoom-shortcuts-btn");
    if (popover) popover.classList.toggle("hidden", !isOpen);
    if (btn) btn.setAttribute("aria-expanded", String(Boolean(isOpen)));
}

function toggleZoomShortcuts(event) {
    if (event) event.stopPropagation();
    const popover = document.getElementById("zoom-shortcuts-popover");
    if (!popover) return;
    const willOpen = popover.classList.contains("hidden");
    setZoomShortcutsOpen(willOpen);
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
    modalImg.alt = displayFilename;
    applyZoomStyles();

    const downloadBtn = document.getElementById("zoom-modal-download-btn");
    downloadBtn.onclick = () => downloadSingleAsset(img.filename, dataUrl);

    buildZoomModalSidebar();
}

function buildZoomModalSidebar() {
    const list = document.getElementById("zoom-modal-sidebar-list");
    list.innerHTML = "";

    const format = document.getElementById("export-format-selector").value;

    activeSession.capturedImages.forEach((img, idx) => {
        const isActive = idx === activeZoomImgIndex;
        const displayFilename = formatFilenameWithExt(img.filename, format);
        const item = document.createElement("button");
        item.type = "button";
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
                <div class="text-[11px] font-mono font-medium text-app-ink truncate" title="${escapeHtml(displayFilename)}">${escapeHtml(displayFilename)}</div>
                <div class="text-[10px] font-mono text-app-muted truncate">${escapeHtml(img.path)}</div>
            </div>
        `;
        list.appendChild(item);
    });
}

function switchZoomImage(idx) {
    if (idx >= 0 && idx < activeSession.capturedImages.length) {
        activeZoomImgIndex = idx;
        const canvasWrapper = document.getElementById("zoom-canvas-wrapper");
        if (canvasWrapper) {
            canvasWrapper.scrollLeft = 0;
            canvasWrapper.scrollTop = 0;
        }
        updateZoomModalUI();
    }
}

function getEffectiveZoomScale() {
    const modalImg = document.getElementById("zoom-modal-image");
    if (!modalImg) return currentZoomScale;
    if (currentZoomMode === "fit") {
        if (modalImg.naturalWidth > 0 && modalImg.clientWidth > 0) {
            return modalImg.clientWidth / modalImg.naturalWidth;
        }
        return 1.0;
    }
    if (currentZoomMode === "full") {
        return 1.0;
    }
    return currentZoomScale;
}

function updateZoomPercentDisplay() {
    const percentDisplay = document.getElementById("zoom-percent-display");
    if (!percentDisplay) return;
    const effective = getEffectiveZoomScale();
    percentDisplay.textContent = `${Math.round(effective * 100)}%`;
}

function setZoomMode(mode) {
    currentZoomMode = mode === "full" ? "full" : "fit";
    currentZoomScale = 1.0;
    const canvasWrapper = document.getElementById("zoom-canvas-wrapper");
    if (canvasWrapper) {
        canvasWrapper.scrollLeft = 0;
        canvasWrapper.scrollTop = 0;
    }
    applyZoomStyles();
}

function zoomIn(factor = 0.15) {
    const base = getEffectiveZoomScale();
    currentZoomScale = Math.min(4.0, base + factor);
    currentZoomMode = "custom";
    applyZoomStyles();
}

function zoomOut(factor = 0.15) {
    const base = getEffectiveZoomScale();
    currentZoomScale = Math.max(0.2, base - factor);
    currentZoomMode = "custom";
    applyZoomStyles();
}

function zoomToLevel(level) {
    if (level === "fit") {
        setZoomMode("fit");
        return;
    }
    if (Number(level) === 1) {
        setZoomMode("full");
        return;
    }
    currentZoomMode = "custom";
    currentZoomScale = Math.max(0.2, Math.min(4.0, Number(level) || 1.0));
    const canvasWrapper = document.getElementById("zoom-canvas-wrapper");
    if (canvasWrapper) {
        canvasWrapper.scrollLeft = 0;
        canvasWrapper.scrollTop = 0;
    }
    applyZoomStyles();
}

function resetView() {
    setZoomMode("fit");
}

function isPanActive() {
    return isPanMode || isSpacePanHeld;
}

function togglePanMode() {
    isPanMode = !isPanMode;
    applyZoomStyles();
}

function applyZoomStyles() {
    const modalImg = document.getElementById("zoom-modal-image");
    const fitBtn = document.getElementById("zoom-btn-fit");
    const fullBtn = document.getElementById("zoom-btn-full");
    const panBtn = document.getElementById("zoom-pan-toggle-btn");

    if (!modalImg) return;
    modalImg.style.transform = "";
    modalImg.style.transformOrigin = "top left";

    const activeBtnClass = "px-2.5 py-1 text-[11px] font-mono font-medium rounded bg-white text-app-accent shadow-sm";
    const idleBtnClass = "px-2.5 py-1 text-[11px] font-mono font-medium rounded text-app-muted hover:text-app-ink";

    if (currentZoomMode === "fit") {
        modalImg.className = "block mx-auto rounded border border-app-border shadow-md max-w-full h-auto";
        modalImg.style.width = "";
        currentZoomScale = 1.0;
        if (fitBtn) fitBtn.className = activeBtnClass;
        if (fullBtn) fullBtn.className = idleBtnClass;
    } else if (currentZoomMode === "full") {
        modalImg.className = "block mx-auto rounded border border-app-border shadow-md max-w-none h-auto";
        modalImg.style.width = "";
        currentZoomScale = 1.0;
        if (fitBtn) fitBtn.className = idleBtnClass;
        if (fullBtn) fullBtn.className = activeBtnClass;
    } else {
        modalImg.className = "block mx-auto rounded border border-app-border shadow-md max-w-none h-auto";
        if (modalImg.naturalWidth > 0) {
            modalImg.style.width = `${Math.max(120, Math.round(modalImg.naturalWidth * currentZoomScale))}px`;
        } else {
            modalImg.style.width = "";
        }
        if (fitBtn) fitBtn.className = idleBtnClass;
        if (fullBtn) fullBtn.className = idleBtnClass;
    }

    updateZoomPercentDisplay();
    updatePanCursorUI(panBtn, modalImg);
}

function updatePanCursorUI(panBtn = document.getElementById("zoom-pan-toggle-btn"), modalImg = document.getElementById("zoom-modal-image")) {
    const active = isPanActive();
    if (panBtn) {
        if (active) {
            panBtn.className = "w-7 h-7 rounded-md border border-app-accent bg-app-accent text-white shadow-sm flex items-center justify-center text-xs transition-colors";
            panBtn.setAttribute("aria-pressed", "true");
        } else {
            panBtn.className = "w-7 h-7 rounded-md border border-app-border bg-app-bg hover:bg-zinc-100 flex items-center justify-center text-app-muted hover:text-app-ink text-xs transition-colors";
            panBtn.setAttribute("aria-pressed", "false");
        }
    }
    if (modalImg) {
        modalImg.style.cursor = active ? (isDragging ? "grabbing" : "grab") : "default";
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
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                if (e.deltaY < 0) zoomIn(0.08);
                else zoomOut(0.08);
            }
        },
        { passive: false }
    );

    canvasWrapper.addEventListener("mousedown", (e) => {
        if (!isPanActive() && e.button !== 1 && !e.shiftKey) return;
        isDragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragScrollLeft = canvasWrapper.scrollLeft;
        dragScrollTop = canvasWrapper.scrollTop;
        updatePanCursorUI();
        e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
        if (!isDragging) return;
        canvasWrapper.scrollLeft = dragScrollLeft - (e.clientX - dragStartX);
        canvasWrapper.scrollTop = dragScrollTop - (e.clientY - dragStartY);
    });

    window.addEventListener("mouseup", () => {
        if (!isDragging) return;
        isDragging = false;
        updatePanCursorUI();
    });

    canvasWrapper.addEventListener("dblclick", () => resetView());
    window.addEventListener("keydown", handleZoomKeyboardShortcuts);
    window.addEventListener("keyup", handleZoomKeyUp);
    window.addEventListener("blur", () => {
        if (isSpacePanHeld || isDragging) {
            isSpacePanHeld = false;
            isDragging = false;
            updatePanCursorUI();
        }
    });
}

function handleZoomKeyboardShortcuts(e) {
    const modal = document.getElementById("modal-zoom-container");
    if (!modal || modal.classList.contains("hidden")) return;

    if (e.key === "Escape") {
        const popover = document.getElementById("zoom-shortcuts-popover");
        if (popover && !popover.classList.contains("hidden")) {
            setZoomShortcutsOpen(false);
        } else {
            closeZoomModal();
        }
        e.preventDefault();
    } else if (e.key === "+" || e.key === "=") {
        zoomIn();
        e.preventDefault();
    } else if (e.key === "-") {
        zoomOut();
        e.preventDefault();
    } else if (e.key === "0") {
        setZoomMode(currentZoomMode === "full" ? "fit" : "full");
        e.preventDefault();
    } else if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        if (!isSpacePanHeld) {
            isSpacePanHeld = true;
            updatePanCursorUI();
        }
    } else if (e.key === "ArrowRight") {
        switchZoomImage(activeZoomImgIndex + 1);
        e.preventDefault();
    } else if (e.key === "ArrowLeft") {
        switchZoomImage(activeZoomImgIndex - 1);
        e.preventDefault();
    }
}

function handleZoomKeyUp(e) {
    if (e.key === " " || e.code === "Space") {
        if (isSpacePanHeld) {
            isSpacePanHeld = false;
            updatePanCursorUI();
        }
    }
}
