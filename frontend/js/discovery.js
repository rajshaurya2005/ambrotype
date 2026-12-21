import { pollDiscoverRequest, startDiscoverRequest } from "./api.js";
import {
    appendTerminalLine,
    byId,
    cleanTargetInput,
    clearTerminalFeed,
    formatExecutionSummary,
    getScopeLabel,
    startElapsedTimer,
    stopElapsedTimer,
    updateExecutionLabels,
} from "./dom.js";
import { switchWorkspacePhase } from "./navigation.js";
import { clearUrlValidationError, setSubmitButtonState, showUrlValidationError } from "./setup.js";
import { MAX_CONSECUTIVE_POLL_ERRORS, activeSession, appState } from "./state.js";
import { clearToasts, showToast } from "./toast.js";

export function stopDiscoveryPolling() {
    if (appState.discoverPollTimer) {
        clearInterval(appState.discoverPollTimer);
        appState.discoverPollTimer = null;
    }
}

export async function startScraperPhase({ onDiscoveryComplete } = {}) {
    if (appState.isStartingDiscovery) return;

    const urlInput = byId("target-url-input");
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
    } catch {
        showUrlValidationError("Invalid URL format. Example: https://example.com");
        return;
    }

    clearUrlValidationError();
    clearToasts("error");

    const scopeRadio = document.querySelector('input[name="scope-selector"]:checked');
    const modeRadio = document.querySelector('input[name="execution-mode"]:checked');
    const workerSlider = byId("worker-count-slider");

    activeSession.targetUrl = fullUrl;
    activeSession.cleanDomain = domain;
    activeSession.scope = scopeRadio ? scopeRadio.value : "all";
    activeSession.executionMode = modeRadio ? modeRadio.value : "multi";
    activeSession.maxWorkers =
        activeSession.executionMode === "single" ? 1 : parseInt(workerSlider?.value, 10) || 4;
    activeSession.discoveredUrls = [];
    activeSession.selectedUrls = [];
    activeSession.capturedImages = [];
    activeSession.failedCount = 0;
    activeSession.failedPages = [];

    stopDiscoveryPolling();
    if (appState.capturePollTimer) {
        clearInterval(appState.capturePollTimer);
        appState.capturePollTimer = null;
    }
    stopElapsedTimer("capture", true);

    setSubmitButtonState("btn-start-discovery", true);
    updateExecutionLabels();
    byId("discover-target-subtitle").textContent = fullUrl;
    byId("discover-scope-detail").textContent = getScopeLabel(activeSession.scope);
    byId("live-discovered-counter").textContent = "0";
    byId("sidebar-discovered-count").textContent = "0";
    byId("sidebar-captured-count").textContent = "0";

    const discoverErrorActions = byId("discover-error-actions");
    if (discoverErrorActions) discoverErrorActions.classList.add("hidden");

    switchWorkspacePhase(2);
    startElapsedTimer("discover");

    const logFeed = byId("live-scanning-log-feed");
    clearTerminalFeed(logFeed);
    appendTerminalLine(logFeed, "[system] Connecting to local backend POST /api/discover", "text-zinc-400");
    appendTerminalLine(
        logFeed,
        `[system] Mode: ${formatExecutionSummary()} · Scope: ${getScopeLabel(activeSession.scope)}`,
        "text-zinc-400"
    );

    try {
        const data = await startDiscoverRequest({
            url: fullUrl,
            scope: activeSession.scope,
            executionMode: activeSession.executionMode,
            maxWorkers: activeSession.maxWorkers,
        });
        const jobId = data.job_id;
        activeSession.jobId = jobId;

        appendTerminalLine(logFeed, `[system] Job initialized: ${jobId}`, "text-zinc-400");
        appendTerminalLine(logFeed, `> Polling /api/discover/${jobId}…`, "text-zinc-200");

        let printedUrlsCount = 0;
        let lastStatusMessage = "";
        let consecutiveErrors = 0;

        appState.discoverPollTimer = setInterval(async () => {
            if (activeSession.jobId !== jobId) return;
            try {
                const job = await pollDiscoverRequest(jobId);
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
                byId("live-discovered-counter").textContent = String(urls.length);
                byId("sidebar-discovered-count").textContent = String(urls.length);

                if (job.status === "done") {
                    stopDiscoveryPolling();
                    stopElapsedTimer("discover");
                    setSubmitButtonState("btn-start-discovery", false);
                    appendTerminalLine(
                        logFeed,
                        `> Discovery complete (${urls.length} page${urls.length === 1 ? "" : "s"}).`,
                        "text-blue-400 font-semibold mt-2"
                    );

                    setTimeout(() => {
                        if (activeSession.jobId !== jobId) return;
                        if (onDiscoveryComplete) onDiscoveryComplete();
                        switchWorkspacePhase(3);
                    }, 600);
                } else if (job.status === "error") {
                    stopDiscoveryPolling();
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
                stopDiscoveryPolling();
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
