import { byId } from "./dom.js";
import { zoomState } from "./state.js";
import {
    closeZoomModal,
    isPanActive,
    resetView,
    setZoomMode,
    setZoomShortcutsOpen,
    switchZoomImage,
    updatePanCursorUI,
    zoomIn,
    zoomOut,
} from "./zoom.js";

export function handleZoomKeyboardShortcuts(e) {
    const modal = byId("modal-zoom-container");
    if (!modal || modal.classList.contains("hidden")) return;

    if (e.key === "Escape") {
        const popover = byId("zoom-shortcuts-popover");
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
        setZoomMode(zoomState.mode === "full" ? "fit" : "full");
        e.preventDefault();
    } else if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        if (!zoomState.isSpacePanHeld) {
            zoomState.isSpacePanHeld = true;
            updatePanCursorUI();
        }
    } else if (e.key === "ArrowRight") {
        switchZoomImage(zoomState.activeImgIndex + 1);
        e.preventDefault();
    } else if (e.key === "ArrowLeft") {
        switchZoomImage(zoomState.activeImgIndex - 1);
        e.preventDefault();
    }
}

export function handleZoomKeyUp(e) {
    if (e.key === " " || e.code === "Space") {
        if (zoomState.isSpacePanHeld) {
            zoomState.isSpacePanHeld = false;
            updatePanCursorUI();
        }
    }
}

export function setupZoomCanvasListeners() {
    const canvasWrapper = byId("zoom-canvas-wrapper");
    const modalImg = byId("zoom-modal-image");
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
        zoomState.isDragging = true;
        zoomState.dragStartX = e.clientX;
        zoomState.dragStartY = e.clientY;
        zoomState.dragScrollLeft = canvasWrapper.scrollLeft;
        zoomState.dragScrollTop = canvasWrapper.scrollTop;
        updatePanCursorUI();
        e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
        if (!zoomState.isDragging) return;
        canvasWrapper.scrollLeft = zoomState.dragScrollLeft - (e.clientX - zoomState.dragStartX);
        canvasWrapper.scrollTop = zoomState.dragScrollTop - (e.clientY - zoomState.dragStartY);
    });

    window.addEventListener("mouseup", () => {
        if (!zoomState.isDragging) return;
        zoomState.isDragging = false;
        updatePanCursorUI();
    });

    canvasWrapper.addEventListener("dblclick", () => resetView());
    window.addEventListener("keydown", handleZoomKeyboardShortcuts);
    window.addEventListener("keyup", handleZoomKeyUp);
    window.addEventListener("blur", () => {
        if (zoomState.isSpacePanHeld || zoomState.isDragging) {
            zoomState.isSpacePanHeld = false;
            zoomState.isDragging = false;
            updatePanCursorUI();
        }
    });
}
