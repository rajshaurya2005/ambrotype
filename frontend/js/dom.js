import { activeSession, appState } from "./state.js";

export function byId(id) {
    return document.getElementById(id);
}

export function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function formatElapsedTime(ms) {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const mm = String(minutes).padStart(2, "0");
    const ss = String(seconds).padStart(2, "0");
    return hours > 0 ? `${String(hours).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function cleanTargetInput(input) {
    let url = input.trim();
    if (!url) return "";
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
        url = "https://" + url;
    }
    return url;
}

export function slugifyPath(path, orderPrefix = "") {
    let clean = path.replace(/^\/+/g, "").replace(/\/+$/g, "");
    if (clean === "") clean = "index";
    clean = clean.replace(/[^a-zA-Z0-9\-_]/g, "_").replace(/_+/g, "_").substring(0, 60);
    return `${orderPrefix}_${clean}.png`;
}

export function getScopeLabel(scope) {
    if (scope === "single") return "This URL Only";
    if (scope === "top50") return "Top 50 Pages";
    return "All Links Found";
}

export function formatFilenameWithExt(filename, format) {
    return filename.replace(/\.(png|jpe?g|webp)$/i, `.${format}`);
}

export function appendTerminalLine(feedEl, text, className = "text-emerald-400") {
    if (!feedEl) return;
    const line = document.createElement("div");
    line.className = className;
    line.textContent = text;
    feedEl.appendChild(line);
    feedEl.scrollTop = feedEl.scrollHeight;
}

export function clearTerminalFeed(feedEl) {
    if (feedEl) feedEl.textContent = "";
}

export function startElapsedTimer(kind) {
    stopElapsedTimer(kind);
    const now = Date.now();
    const elId = kind === "discover" ? "discover-elapsed-time" : "capture-elapsed-time";
    const el = byId(elId);
    if (el) el.textContent = "00:00";

    if (kind === "discover") {
        appState.discoverStartedAt = now;
        appState.discoverElapsedTimer = setInterval(() => {
            const target = byId("discover-elapsed-time");
            if (target) target.textContent = formatElapsedTime(Date.now() - appState.discoverStartedAt);
        }, 1000);
    } else {
        appState.captureStartedAt = now;
        appState.captureElapsedTimer = setInterval(() => {
            const target = byId("capture-elapsed-time");
            if (target) target.textContent = formatElapsedTime(Date.now() - appState.captureStartedAt);
        }, 1000);
    }
}

export function stopElapsedTimer(kind, resetDisplay = false) {
    if (kind === "discover") {
        if (appState.discoverElapsedTimer) {
            clearInterval(appState.discoverElapsedTimer);
            appState.discoverElapsedTimer = null;
        }
        if (resetDisplay) {
            const el = byId("discover-elapsed-time");
            if (el) el.textContent = "00:00";
        }
    } else {
        if (appState.captureElapsedTimer) {
            clearInterval(appState.captureElapsedTimer);
            appState.captureElapsedTimer = null;
        }
        if (resetDisplay) {
            const el = byId("capture-elapsed-time");
            if (el) el.textContent = "00:00";
        }
    }
}

export function formatExecutionSummary() {
    if (activeSession.executionMode === "single") {
        return "Single-Threaded · 1 browser";
    }
    return `Multi-Threaded · ${activeSession.maxWorkers} workers`;
}

export function updateExecutionLabels() {
    const sidebarMode = byId("sidebar-mode-label");
    if (sidebarMode) {
        sidebarMode.textContent =
            activeSession.executionMode === "single" ? "Single (1x)" : `Multi (${activeSession.maxWorkers}x)`;
    }

    const summary = formatExecutionSummary();
    [
        "discover-mode-pill",
        "discover-execution-detail",
        "checklist-mode-summary",
        "capture-mode-pill",
        "capture-worker-label",
    ].forEach((id) => {
        const el = byId(id);
        if (el) el.textContent = summary;
    });
}
