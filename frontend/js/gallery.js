import { fetchImageBlob } from "./api.js";
import { stopCapturePolling } from "./capture.js";
import { stopDiscoveryPolling } from "./discovery.js";
import { byId, escapeHtml, formatFilenameWithExt, stopElapsedTimer } from "./dom.js";
import { switchAppView, switchWorkspacePhase } from "./navigation.js";
import { clearUrlValidationError, setSubmitButtonState, updateUrlClearButton } from "./setup.js";
import { activeSession, resetSessionState } from "./state.js";
import { copyText, showToast } from "./toast.js";

export async function downloadSingleAsset(filename, imageUrl) {
    const format = byId("export-format-selector").value;
    const targetFilename = formatFilenameWithExt(filename, format);

    try {
        const blob = await fetchImageBlob(imageUrl);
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

export function downloadAllZip() {
    if (!activeSession.jobId || activeSession.capturedImages.length === 0) {
        showToast("No screenshots available to export.", "error");
        return;
    }

    const format = byId("export-format-selector").value;
    const zipUrl = `/api/download_all/${activeSession.jobId}?format=${format}`;

    const a = document.createElement("a");
    a.href = zipUrl;
    a.download = `screenshots_${activeSession.cleanDomain || "archive"}_${format}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    showToast(`Exporting ZIP archive (${format.toUpperCase()})…`, "info");
}

export function downloadPdf(layout = "pages") {
    if (!activeSession.jobId || activeSession.capturedImages.length === 0) {
        showToast("No screenshots available to export.", "error");
        return;
    }

    const safeLayout = layout === "contact" ? "contact" : "pages";
    const pdfUrl = `/api/download_pdf/${activeSession.jobId}?layout=${safeLayout}`;
    const label = safeLayout === "contact" ? "contact sheet" : "pages";

    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = `screenshots_${activeSession.cleanDomain || "export"}_${safeLayout}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    showToast(`Exporting PDF (${label})…`, "info");
}

export function resetWorkspaceSession() {
    stopDiscoveryPolling();
    stopCapturePolling();
    stopElapsedTimer("discover", true);
    stopElapsedTimer("capture", true);

    setSubmitButtonState("btn-start-discovery", false);
    setSubmitButtonState("btn-start-capture", false);
    resetSessionState();

    const urlInput = byId("target-url-input");
    if (urlInput) urlInput.value = "";
    updateUrlClearButton();
    clearUrlValidationError();

    const discoverErrorActions = byId("discover-error-actions");
    if (discoverErrorActions) discoverErrorActions.classList.add("hidden");
    const captureErrorActions = byId("capture-error-actions");
    if (captureErrorActions) captureErrorActions.classList.add("hidden");

    const progressBar = byId("capture-progress-bar-indicator");
    if (progressBar) {
        progressBar.classList.remove("progress-bar-indeterminate");
        progressBar.style.width = "0%";
    }

    byId("live-discovered-counter").textContent = "0";
    byId("sidebar-discovered-count").textContent = "0";
    byId("sidebar-captured-count").textContent = "0";
    byId("capture-progress-text").textContent = "0 of 0 pages";

    switchWorkspacePhase(1);
    switchAppView("studio");
    showToast("Session reset.", "info");
}

export function renderResultsGallery({ onOpenZoom } = {}) {
    const grid = byId("results-gallery-grid");
    const subtitle = byId("results-summary-subtitle");
    grid.innerHTML = "";

    const format = byId("export-format-selector").value;
    const failedPages = Array.isArray(activeSession.failedPages) ? activeSession.failedPages : [];
    const effectiveFailedCount = Math.max(activeSession.failedCount || 0, failedPages.length);
    const failedNote = effectiveFailedCount > 0 ? ` · ${effectiveFailedCount} skipped` : "";

    let failedBanner = byId("results-failed-pages-banner");
    if (failedPages.length > 0) {
        if (!failedBanner && grid.parentElement) {
            failedBanner = document.createElement("div");
            failedBanner.id = "results-failed-pages-banner";
            grid.parentElement.insertBefore(failedBanner, grid);
        }
        if (failedBanner) {
            const itemsHtml = failedPages
                .map((fp) => {
                    const urlText = typeof fp === "string" ? fp : fp?.url || "Unknown URL";
                    const reasonText =
                        typeof fp === "string"
                            ? "Failed to load"
                            : fp?.reason || fp?.error || fp?.category || "Failed to load";
                    return `<li class="font-mono text-[11px] break-words"><span class="font-semibold">${escapeHtml(urlText)}</span> — ${escapeHtml(reasonText)}</li>`;
                })
                .join("");
            failedBanner.className = "mb-5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-amber-900 dark:text-amber-200";
            failedBanner.innerHTML = `
                <div class="flex items-start gap-2.5">
                    <i class="fa-solid fa-triangle-exclamation text-amber-600 dark:text-amber-400 mt-0.5 shrink-0"></i>
                    <div class="min-w-0 flex-1">
                        <p class="text-xs font-semibold">${failedPages.length} page${failedPages.length === 1 ? "" : "s"} skipped (failed to load or remained blank)</p>
                        <ul class="mt-1.5 space-y-1 text-amber-800/90 dark:text-amber-200/90">${itemsHtml}</ul>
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
            <div class="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-app-border flex items-center justify-center mx-auto mb-3 text-app-muted">
                <i class="fa-regular fa-image"></i>
            </div>
            <div class="text-sm font-semibold text-app-ink">No screenshots available</div>
            <p class="text-xs text-app-muted mt-1">
                ${
                    activeSession.failedCount > 0
                        ? `${activeSession.failedCount} page(s) failed to render. Return to page selection or start a new capture.`
                        : "This capture job returned no images. Try selecting different pages or starting a new session."
                }
            </p>
            <div class="mt-4 flex items-center justify-center gap-2">
                <button type="button" data-empty-back
                    class="px-3 py-1.5 rounded-lg border border-app-border bg-app-surface hover:bg-zinc-50 dark:hover:bg-white/5 text-xs font-medium text-app-ink transition-colors">
                    Back to Selection
                </button>
                <button type="button" data-empty-reset
                    class="px-3 py-1.5 rounded-lg bg-app-accent hover:bg-app-accentDark text-white text-xs font-medium transition-colors">
                    New Capture
                </button>
            </div>
        `;
        empty.querySelector("[data-empty-back]").addEventListener("click", () => switchWorkspacePhase(3));
        empty.querySelector("[data-empty-reset]").addEventListener("click", () => resetWorkspaceSession());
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
        card.className =
            "bg-app-bg rounded-xl border border-app-border p-3 hover:border-zinc-300 dark:hover:border-zinc-600 transition-all flex flex-col justify-between group";

        card.innerHTML = `
            <button type="button" class="relative overflow-hidden rounded-lg border border-app-border bg-app-surface aspect-video mb-3 cursor-zoom-in block w-full text-left focus:outline-none focus:ring-2 focus:ring-app-accent/40" data-zoom-idx="${idx}" aria-label="Inspect ${escapeHtml(displayFilename)}">
                <img src="${escapeHtml(imageSrc)}" alt="${escapeHtml(displayFilename)}" loading="lazy"
                    class="object-cover object-top w-full h-full group-hover:scale-[1.02] transition-transform duration-200">
                <div class="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span class="bg-app-surface text-app-ink px-2.5 py-1 rounded-md text-[11px] font-medium shadow-sm border border-app-border">
                        <i class="fa-solid fa-magnifying-glass-plus mr-1 text-app-accent"></i>Inspect
                    </span>
                </div>
            </button>

            <div class="min-w-0">
                <div class="flex items-center justify-between gap-2">
                    <span class="gallery-card-filename text-xs font-mono font-semibold text-app-ink truncate" title="${escapeHtml(displayFilename)}">${escapeHtml(displayFilename)}</span>
                    <div class="flex items-center gap-1 shrink-0">
                        ${img.colorScheme ? `<span class="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-app-ink">${escapeHtml(img.colorScheme)}</span>` : ""}
                        <span class="image-format-badge text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-app-accent">${escapeHtml(format)}</span>
                    </div>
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
            if (onOpenZoom) onOpenZoom(idx, zoomTrigger);
        });

        const copyUrlBtn = card.querySelector(`[data-copy-url-idx="${idx}"]`);
        copyUrlBtn.addEventListener("click", () => {
            copyText(img.path, "Page URL", copyUrlBtn);
        });

        card.querySelector(`[data-download-idx="${idx}"]`).addEventListener("click", () => {
            const fmt = byId("export-format-selector").value;
            downloadSingleAsset(img.filename, `${img.dataUrl}?format=${fmt}`);
        });

        grid.appendChild(card);
    });
}

export function updateFormatTagDisplay({ onZoomRefresh } = {}) {
    const format = byId("export-format-selector").value;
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

    const modal = byId("modal-zoom-container");
    if (modal && !modal.classList.contains("hidden") && onZoomRefresh) {
        onZoomRefresh();
    }
}
