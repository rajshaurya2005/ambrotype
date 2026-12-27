import { listCapturedImagesRequest, pollCaptureStatusRequest, startCaptureRequest } from "./api.js";
import { updateChecklistMetrics } from "./checklist.js";
import {
    appendTerminalLine,
    byId,
    clearTerminalFeed,
    formatExecutionSummary,
    startElapsedTimer,
    stopElapsedTimer,
    updateExecutionLabels,
} from "./dom.js";
import { switchWorkspacePhase } from "./navigation.js";
import { setSubmitButtonState } from "./setup.js";
import { MAX_CONSECUTIVE_POLL_ERRORS, activeSession, appState } from "./state.js";
import { showToast } from "./toast.js";

export function stopCapturePolling() {
    if (appState.capturePollTimer) {
        clearInterval(appState.capturePollTimer);
        appState.capturePollTimer = null;
    }
}

export function formatCaptureProgressText(current, total, pct, failedCount) {
    const base = `${current} of ${total} pages (${pct}%)`;
    return failedCount > 0 ? `${base} · ${failedCount} failed` : base;
}

export async function executeCapturePipeline({ onCaptureComplete } = {}) {
    if (appState.isStartingCapture) return;

    const checkedBoxes = document.querySelectorAll(".row-checkbox:checked");
    if (checkedBoxes.length === 0) {
        showToast("Select at least one page to capture.", "error");
        return;
    }

    stopCapturePolling();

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

    const schemes = Array.isArray(activeSession.colorSchemes) && activeSession.colorSchemes.length > 0
        ? activeSession.colorSchemes
        : ["light"];
    const plannedTotal = activeSession.selectedUrls.length * schemes.length;

    updateExecutionLabels();
    byId("capture-current-rendering-url").textContent = "Starting capture job…";
    byId("capture-progress-text").textContent = `0 of ${plannedTotal} pages (0%)`;

    const progressBar = byId("capture-progress-bar-indicator");
    if (progressBar) {
        progressBar.style.width = "0%";
        progressBar.classList.add("progress-bar-indeterminate");
    }

    const captureErrorActions = byId("capture-error-actions");
    if (captureErrorActions) captureErrorActions.classList.add("hidden");

    switchWorkspacePhase(4);
    startElapsedTimer("capture");

    const logFeed = byId("capture-live-log-feed");
    clearTerminalFeed(logFeed);
    appendTerminalLine(
        logFeed,
        `[system] Submitting ${activeSession.selectedUrls.length} URL(s) to POST /api/capture`,
        "text-zinc-400"
    );
    appendTerminalLine(logFeed, `[system] Mode: ${formatExecutionSummary()}`, "text-zinc-400");

    try {
        const urlsArray = activeSession.selectedUrls.map((u) => u.url);
        const data = await startCaptureRequest({
            urls: urlsArray,
            executionMode: activeSession.executionMode,
            maxWorkers: activeSession.maxWorkers,
            colorSchemes: schemes,
        });
        const jobId = data.job_id;
        activeSession.jobId = jobId;

        appendTerminalLine(logFeed, `> Capture job started: ${jobId}`, "text-zinc-200");

        let lastLogKey = "";
        let loggedFailedCount = 0;
        let consecutiveErrors = 0;

        appState.capturePollTimer = setInterval(async () => {
            if (activeSession.jobId !== jobId) return;
            try {
                const job = await pollCaptureStatusRequest(jobId);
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

                byId("capture-current-rendering-url").textContent = job.current_url || job.message || "Working…";
                byId("capture-progress-text").textContent = formatCaptureProgressText(
                    current,
                    total,
                    pct,
                    failedCount
                );
                byId("sidebar-captured-count").textContent = String(current);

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
                        const failText =
                            typeof entry === "string"
                                ? entry
                                : `${entry?.url || "Unknown URL"} — ${failReason}`;
                        appendTerminalLine(logFeed, `> [skipped] ${failText}`, "text-amber-300");
                    }
                    loggedFailedCount = failedPages.length;
                }

                if (job.status === "done") {
                    stopCapturePolling();
                    stopElapsedTimer("capture");
                    setSubmitButtonState("btn-start-capture", false);
                    updateChecklistMetrics();

                    if (progressBar) {
                        progressBar.classList.remove("progress-bar-indeterminate");
                        progressBar.style.width = "100%";
                    }

                    const imgListData = await listCapturedImagesRequest(jobId);
                    if (activeSession.jobId !== jobId) return;
                    const files = Array.isArray(imgListData.images) ? imgListData.images : [];

                    activeSession.capturedImages = files.map((filename) => {
                        const idx = parseInt(filename.split("_")[0], 10) - 1;
                        const matched =
                            Number.isInteger(idx) && idx >= 0 && idx < activeSession.selectedUrls.length
                                ? activeSession.selectedUrls[idx]
                                : null;
                        const schemeMatch = filename.match(/_(light|dark)\.[^.]+$/i);
                        return {
                            filename,
                            colorScheme: schemeMatch ? schemeMatch[1].toLowerCase() : null,
                            path: matched ? matched.url : activeSession.targetUrl,
                            dataUrl: `/api/image/${jobId}/${encodeURIComponent(filename)}`,
                        };
                    });

                    byId("sidebar-captured-count").textContent = String(activeSession.capturedImages.length);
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
                        if (onCaptureComplete) onCaptureComplete();
                        switchWorkspacePhase(5);
                    }, 500);
                } else if (job.status === "error") {
                    stopCapturePolling();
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
                stopCapturePolling();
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
