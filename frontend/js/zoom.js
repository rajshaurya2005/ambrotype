import { byId, escapeHtml, formatFilenameWithExt } from "./dom.js";
import { downloadSingleAsset } from "./gallery.js";
import { activeSession, zoomState } from "./state.js";

export function isPanActive() {
    return zoomState.isPanMode || zoomState.isSpacePanHeld;
}

export function getEffectiveZoomScale() {
    const modalImg = byId("zoom-modal-image");
    if (!modalImg) return zoomState.scale;
    if (zoomState.mode === "fit") {
        if (modalImg.naturalWidth > 0 && modalImg.clientWidth > 0) {
            return modalImg.clientWidth / modalImg.naturalWidth;
        }
        return 1.0;
    }
    if (zoomState.mode === "full") {
        return 1.0;
    }
    return zoomState.scale;
}

export function updateZoomPercentDisplay() {
    const percentDisplay = byId("zoom-percent-display");
    if (!percentDisplay) return;
    const effective = getEffectiveZoomScale();
    percentDisplay.textContent = `${Math.round(effective * 100)}%`;
}

export function updatePanCursorUI(panBtn = byId("zoom-pan-toggle-btn"), modalImg = byId("zoom-modal-image")) {
    const active = isPanActive();
    if (panBtn) {
        if (active) {
            panBtn.className =
                "w-7 h-7 rounded-md border border-app-accent bg-app-accent text-white shadow-sm flex items-center justify-center text-xs transition-colors";
            panBtn.setAttribute("aria-pressed", "true");
        } else {
            panBtn.className =
                "w-7 h-7 rounded-md border border-app-border bg-app-bg hover:bg-zinc-100 dark:hover:bg-white/10 flex items-center justify-center text-app-muted hover:text-app-ink text-xs transition-colors";
            panBtn.setAttribute("aria-pressed", "false");
        }
    }
    if (modalImg) {
        modalImg.style.cursor = active ? (zoomState.isDragging ? "grabbing" : "grab") : "default";
    }
}

export function applyZoomStyles() {
    const modalImg = byId("zoom-modal-image");
    const fitBtn = byId("zoom-btn-fit");
    const fullBtn = byId("zoom-btn-full");
    const panBtn = byId("zoom-pan-toggle-btn");

    if (!modalImg) return;
    modalImg.style.transform = "";
    modalImg.style.transformOrigin = "top left";

    const activeBtnClass = "px-2.5 py-1 text-[11px] font-mono font-medium rounded bg-app-surface text-app-accent shadow-sm";
    const idleBtnClass = "px-2.5 py-1 text-[11px] font-mono font-medium rounded text-app-muted hover:text-app-ink";

    if (zoomState.mode === "fit") {
        modalImg.className = "block mx-auto rounded border border-app-border shadow-md max-w-full h-auto";
        modalImg.style.width = "";
        zoomState.scale = 1.0;
        if (fitBtn) fitBtn.className = activeBtnClass;
        if (fullBtn) fullBtn.className = idleBtnClass;
    } else if (zoomState.mode === "full") {
        modalImg.className = "block mx-auto rounded border border-app-border shadow-md max-w-none h-auto";
        modalImg.style.width = "";
        zoomState.scale = 1.0;
        if (fitBtn) fitBtn.className = idleBtnClass;
        if (fullBtn) fullBtn.className = activeBtnClass;
    } else {
        modalImg.className = "block mx-auto rounded border border-app-border shadow-md max-w-none h-auto";
        if (modalImg.naturalWidth > 0) {
            modalImg.style.width = `${Math.max(120, Math.round(modalImg.naturalWidth * zoomState.scale))}px`;
        } else {
            modalImg.style.width = "";
        }
        if (fitBtn) fitBtn.className = idleBtnClass;
        if (fullBtn) fullBtn.className = idleBtnClass;
    }

    updateZoomPercentDisplay();
    updatePanCursorUI(panBtn, modalImg);
}

export function setZoomShortcutsOpen(isOpen) {
    const popover = byId("zoom-shortcuts-popover");
    const btn = byId("zoom-shortcuts-btn");
    if (popover) popover.classList.toggle("hidden", !isOpen);
    if (btn) btn.setAttribute("aria-expanded", String(Boolean(isOpen)));
}

export function toggleZoomShortcuts(event) {
    if (event) event.stopPropagation();
    const popover = byId("zoom-shortcuts-popover");
    if (!popover) return;
    const willOpen = popover.classList.contains("hidden");
    setZoomShortcutsOpen(willOpen);
}

export function buildZoomModalSidebar() {
    const list = byId("zoom-modal-sidebar-list");
    list.innerHTML = "";

    const format = byId("export-format-selector").value;

    activeSession.capturedImages.forEach((img, idx) => {
        const isActive = idx === zoomState.activeImgIndex;
        const displayFilename = formatFilenameWithExt(img.filename, format);
        const item = document.createElement("button");
        item.type = "button";
        item.className = `w-full text-left p-2 rounded-lg border transition-colors flex items-start gap-2 ${
            isActive
                ? "bg-app-surface border-app-accent/50 shadow-sm"
                : "bg-transparent border-transparent hover:bg-white/70 dark:hover:bg-white/5"
        }`;
        item.addEventListener("click", () => switchZoomImage(idx));

        item.innerHTML = `
            <span class="w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono font-semibold shrink-0 mt-0.5 ${
                isActive ? "bg-app-accent text-white" : "bg-zinc-200/80 dark:bg-zinc-700/70 text-app-muted"
            }">${String(idx + 1).padStart(2, "0")}</span>
            <div class="min-w-0 flex-1">
                <div class="text-[11px] font-mono font-medium text-app-ink truncate" title="${escapeHtml(displayFilename)}">${escapeHtml(displayFilename)}</div>
                <div class="text-[10px] font-mono text-app-muted truncate">${escapeHtml(img.path)}</div>
            </div>
        `;
        list.appendChild(item);
    });
}

export function updateZoomModalUI() {
    const img = activeSession.capturedImages[zoomState.activeImgIndex];
    if (!img) return;

    const format = byId("export-format-selector").value;
    const dataUrl = `${img.dataUrl}?format=${format}`;
    const displayFilename = formatFilenameWithExt(img.filename, format);

    byId("zoom-modal-footer-filename").textContent = displayFilename;
    byId("zoom-modal-address-bar").textContent = img.path.replace(/^https?:\/\//, "");

    const modalImg = byId("zoom-modal-image");
    modalImg.src = dataUrl;
    modalImg.alt = displayFilename;
    applyZoomStyles();

    const downloadBtn = byId("zoom-modal-download-btn");
    downloadBtn.onclick = () => downloadSingleAsset(img.filename, dataUrl);

    buildZoomModalSidebar();
}

export function switchZoomImage(idx) {
    if (idx >= 0 && idx < activeSession.capturedImages.length) {
        zoomState.activeImgIndex = idx;
        const canvasWrapper = byId("zoom-canvas-wrapper");
        if (canvasWrapper) {
            canvasWrapper.scrollLeft = 0;
            canvasWrapper.scrollTop = 0;
        }
        updateZoomModalUI();
    }
}

export function setZoomMode(mode) {
    zoomState.mode = mode === "full" ? "full" : "fit";
    zoomState.scale = 1.0;
    const canvasWrapper = byId("zoom-canvas-wrapper");
    if (canvasWrapper) {
        canvasWrapper.scrollLeft = 0;
        canvasWrapper.scrollTop = 0;
    }
    applyZoomStyles();
}

export function zoomIn(factor = 0.15) {
    const base = getEffectiveZoomScale();
    zoomState.scale = Math.min(4.0, base + factor);
    zoomState.mode = "custom";
    applyZoomStyles();
}

export function zoomOut(factor = 0.15) {
    const base = getEffectiveZoomScale();
    zoomState.scale = Math.max(0.2, base - factor);
    zoomState.mode = "custom";
    applyZoomStyles();
}

export function zoomToLevel(level) {
    if (level === "fit") {
        setZoomMode("fit");
        return;
    }
    if (Number(level) === 1) {
        setZoomMode("full");
        return;
    }
    zoomState.mode = "custom";
    zoomState.scale = Math.max(0.2, Math.min(4.0, Number(level) || 1.0));
    const canvasWrapper = byId("zoom-canvas-wrapper");
    if (canvasWrapper) {
        canvasWrapper.scrollLeft = 0;
        canvasWrapper.scrollTop = 0;
    }
    applyZoomStyles();
}

export function resetView() {
    setZoomMode("fit");
}

export function togglePanMode() {
    zoomState.isPanMode = !zoomState.isPanMode;
    applyZoomStyles();
}

export function launchZoomModal(index, triggerEl = null, onCanvasInit = null) {
    if (index < 0 || index >= activeSession.capturedImages.length) return;
    zoomState.lastTriggerEl = triggerEl || document.activeElement;
    zoomState.activeImgIndex = index;
    zoomState.scale = 1.0;
    zoomState.isPanMode = false;
    zoomState.isSpacePanHeld = false;
    zoomState.isDragging = false;
    zoomState.mode = "fit";

    setZoomShortcutsOpen(false);
    updateZoomModalUI();

    const modal = byId("modal-zoom-container");
    modal.classList.remove("hidden");
    if (onCanvasInit) onCanvasInit();

    const canvasWrapper = byId("zoom-canvas-wrapper");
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

export function closeZoomModal() {
    const modal = byId("modal-zoom-container");
    if (modal) modal.classList.add("hidden");
    setZoomShortcutsOpen(false);
    zoomState.isPanMode = false;
    zoomState.isSpacePanHeld = false;
    zoomState.isDragging = false;

    if (zoomState.lastTriggerEl && document.contains(zoomState.lastTriggerEl)) {
        zoomState.lastTriggerEl.focus();
    }
    zoomState.lastTriggerEl = null;
}
