import { byId, escapeHtml, slugifyPath, updateExecutionLabels } from "./dom.js";
import { activeSession, appState } from "./state.js";

export function updateChecklistMetrics() {
    const allCheckboxes = document.querySelectorAll(".row-checkbox");
    const checkedBoxes = document.querySelectorAll(".row-checkbox:checked");
    const totalCount = allCheckboxes.length;
    const checkedCount = checkedBoxes.length;

    const countEl = byId("selected-badge-count");
    if (countEl) {
        countEl.textContent = `${checkedCount} of ${totalCount} selected`;
    }

    const captureBtn = byId("btn-start-capture");
    const captureLabel = byId("btn-start-capture-label");
    if (captureLabel) {
        captureLabel.textContent = `Capture ${checkedCount} Page${checkedCount === 1 ? "" : "s"}`;
    }
    if (captureBtn && !appState.isStartingCapture) {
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
        } catch {
            pathSegment = "/";
        }

        if (cb.checked) {
            const prefix = String(activeIndex).padStart(2, "0");
            const slug = slugifyPath(pathSegment, prefix);
            if (label) {
                label.textContent = slug;
                label.className =
                    "predicted-filename-label text-[11px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/70 px-2 py-0.5 rounded shrink-0 self-start sm:self-auto";
            }
            cb.setAttribute("data-filename", slug);
            row.classList.remove("opacity-60", "bg-zinc-50", "dark:bg-zinc-900/40");
            row.classList.add("bg-app-bg");
            activeIndex++;
        } else {
            if (label) {
                label.textContent = "Excluded";
                label.className =
                    "predicted-filename-label text-[11px] font-mono text-app-muted bg-zinc-100 dark:bg-zinc-800/80 border border-app-border px-2 py-0.5 rounded shrink-0 self-start sm:self-auto";
            }
            cb.removeAttribute("data-filename");
            row.classList.remove("bg-app-bg");
            row.classList.add("opacity-60", "bg-zinc-50", "dark:bg-zinc-900/40");
        }
    });
}

export function applyChecklistFilter() {
    const filterInput = byId("checklist-filter-input");
    const clearBtn = byId("btn-checklist-clear-filter");
    const countEl = byId("checklist-filter-count");
    const emptyState = byId("checklist-filter-empty-state");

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
        const matches =
            !query || urlText.includes(query) || baseFilename.includes(query) || currentLabel.includes(query);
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

export function toggleChecklistRow(rowElement) {
    const checkbox = rowElement.querySelector(".row-checkbox");
    if (!checkbox) return;
    checkbox.checked = !checkbox.checked;
    updateChecklistMetrics();
}

export function toggleChecklistAll(checked) {
    const rows = document.querySelectorAll("#checklist-wrapper .checklist-item-row");
    rows.forEach((row) => {
        if (row.classList.contains("hidden")) return;
        const cb = row.querySelector(".row-checkbox");
        if (cb) cb.checked = checked;
    });
    updateChecklistMetrics();
}

export function buildChecklistUI() {
    const container = byId("checklist-wrapper");
    container.innerHTML = "";

    const filterInput = byId("checklist-filter-input");
    if (filterInput) filterInput.value = "";
    const clearFilterBtn = byId("btn-checklist-clear-filter");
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
        } catch {
            pathSegment = "/";
        }

        const prefixIndex = String(index + 1).padStart(2, "0");
        const predictedFilename = slugifyPath(pathSegment, prefixIndex);

        const row = document.createElement("div");
        row.className =
            "checklist-item-row px-3.5 py-2.5 bg-app-bg hover:bg-zinc-100/80 dark:hover:bg-white/5 rounded-lg border border-app-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors cursor-pointer";
        row.dataset.url = url.toLowerCase();
        row.dataset.filename = predictedFilename.toLowerCase();
        row.addEventListener("click", () => toggleChecklistRow(row));

        row.innerHTML = `
            <div class="flex items-center gap-3 min-w-0">
                <input type="checkbox" checked value="${escapeHtml(url)}" data-original-index="${index}"
                    class="row-checkbox w-4 h-4 accent-blue-600 rounded shrink-0">
                <span class="text-xs font-mono text-app-ink truncate" title="${escapeHtml(url)}">${escapeHtml(url)}</span>
            </div>
            <span class="predicted-filename-label text-[11px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/70 px-2 py-0.5 rounded shrink-0 self-start sm:self-auto">
                ${escapeHtml(predictedFilename)}
            </span>
        `;

        const checkbox = row.querySelector(".row-checkbox");
        if (checkbox) {
            checkbox.addEventListener("click", (e) => {
                e.stopPropagation();
                updateChecklistMetrics();
            });
        }

        container.appendChild(row);
    });

    const emptyFilterEl = document.createElement("div");
    emptyFilterEl.id = "checklist-filter-empty-state";
    emptyFilterEl.className =
        "hidden p-5 text-center text-xs text-app-muted bg-app-bg rounded-lg border border-app-border";
    emptyFilterEl.textContent = "No discovered URLs match your filter.";
    container.appendChild(emptyFilterEl);

    updateExecutionLabels();
    updateChecklistMetrics();
    applyChecklistFilter();
}

export function initChecklistControls() {
    const filterInput = byId("checklist-filter-input");
    if (filterInput) {
        filterInput.addEventListener("input", applyChecklistFilter);
    }

    const clearFilterBtn = byId("btn-checklist-clear-filter");
    if (clearFilterBtn) {
        clearFilterBtn.addEventListener("click", () => {
            const input = byId("checklist-filter-input");
            if (input) {
                input.value = "";
                input.focus();
            }
            applyChecklistFilter();
        });
    }
}
