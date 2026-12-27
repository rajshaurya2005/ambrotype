import { executeCapturePipeline } from "./capture.js";
import { buildChecklistUI, initChecklistControls, toggleChecklistAll } from "./checklist.js";
import { startScraperPhase } from "./discovery.js";
import { byId } from "./dom.js";
import {
    downloadAllZip,
    downloadPdf,
    renderResultsGallery,
    resetWorkspaceSession,
    updateFormatTagDisplay,
} from "./gallery.js";
import { copyActiveMcpSnippet, fetchMcpInfo, switchMcpConfigTab } from "./mcp.js";
import {
    handleHashNavigation,
    setOnMcpViewActivated,
    switchAppView,
    switchWorkspacePhase,
} from "./navigation.js";
import {
    exportSettingsJson,
    initSettingsControls,
    purgeLocalSettingsCache,
    resetSettingsToDefaults,
    saveSettings,
    triggerSettingsImport,
} from "./settings.js";
import { initSetupControls } from "./setup.js";
import { zoomState } from "./state.js";
import { initThemeControls, toggleTheme } from "./theme.js";
import { copyTextFromEl } from "./toast.js";
import {
    applyZoomStyles,
    closeZoomModal,
    launchZoomModal,
    resetView,
    setZoomMode,
    setZoomShortcutsOpen,
    togglePanMode,
    toggleZoomShortcuts,
    updateZoomModalUI,
    updateZoomPercentDisplay,
    zoomIn,
    zoomOut,
} from "./zoom.js";
import { setupZoomCanvasListeners } from "./zoom_controls.js";

function openZoomAt(index, triggerEl) {
    launchZoomModal(index, triggerEl, setupZoomCanvasListeners);
}

function triggerDiscovery() {
    startScraperPhase({ onDiscoveryComplete: buildChecklistUI });
}

function triggerCapture() {
    executeCapturePipeline({
        onCaptureComplete: () => renderResultsGallery({ onOpenZoom: openZoomAt }),
    });
}

function handleActionClick(event) {
    const actionEl = event.target.closest("[data-action]");
    if (!actionEl) {
        const popover = byId("zoom-shortcuts-popover");
        if (popover && !popover.classList.contains("hidden") && !popover.contains(event.target)) {
            setZoomShortcutsOpen(false);
        }
        return;
    }

    const action = actionEl.dataset.action;
    switch (action) {
        case "switch-view":
            switchAppView(actionEl.dataset.view || "studio");
            break;
        case "reset-session":
            resetWorkspaceSession();
            break;
        case "refresh-mcp":
            fetchMcpInfo(true);
            break;
        case "start-discovery":
            triggerDiscovery();
            break;
        case "copy-el":
            copyTextFromEl(actionEl.dataset.copyTarget, actionEl.dataset.copyLabel || "Text", actionEl);
            break;
        case "switch-phase":
            switchWorkspacePhase(Number(actionEl.dataset.phase) || 1);
            break;
        case "checklist-select-all":
            toggleChecklistAll(true);
            break;
        case "checklist-clear-all":
            toggleChecklistAll(false);
            break;
        case "start-capture":
            triggerCapture();
            break;
        case "download-zip":
            downloadAllZip();
            break;
        case "download-pdf":
            downloadPdf(actionEl.dataset.layout || "pages");
            break;
        case "mcp-tab":
            switchMcpConfigTab(actionEl.dataset.tab || "claude");
            break;
        case "copy-mcp-snippet":
            copyActiveMcpSnippet(actionEl);
            break;
        case "zoom-close":
            closeZoomModal();
            break;
        case "zoom-mode":
            setZoomMode(actionEl.dataset.zoomMode || "fit");
            break;
        case "zoom-out":
            zoomOut();
            break;
        case "zoom-in":
            zoomIn();
            break;
        case "zoom-pan":
            togglePanMode();
            break;
        case "zoom-reset":
            resetView();
            break;
        case "zoom-shortcuts":
            toggleZoomShortcuts(event);
            break;
        case "settings-save":
            saveSettings();
            break;
        case "settings-reset":
            resetSettingsToDefaults();
            break;
        case "settings-export":
            exportSettingsJson();
            break;
        case "settings-import":
            triggerSettingsImport();
            break;
        case "settings-purge-cache":
            purgeLocalSettingsCache();
            break;
        case "toggle-theme":
            toggleTheme();
            break;
        default:
            break;
    }
}

function bootstrap() {
    setOnMcpViewActivated(() => fetchMcpInfo(false));

    document.addEventListener("click", handleActionClick);

    const exportFormatSelector = byId("export-format-selector");
    if (exportFormatSelector) {
        exportFormatSelector.addEventListener("change", () => {
            updateFormatTagDisplay({ onZoomRefresh: updateZoomModalUI });
        });
    }

    const zoomModal = byId("modal-zoom-container");
    if (zoomModal) {
        zoomModal.addEventListener("click", (event) => {
            if (event.target === zoomModal) {
                closeZoomModal();
            }
        });
    }

    const modalImg = byId("zoom-modal-image");
    if (modalImg) {
        modalImg.addEventListener("load", () => {
            if (zoomState.mode === "fit" || zoomState.mode === "custom") {
                applyZoomStyles();
            } else {
                updateZoomPercentDisplay();
            }
        });
    }

    window.addEventListener("resize", () => {
        const modal = byId("modal-zoom-container");
        if (modal && !modal.classList.contains("hidden") && zoomState.mode === "fit") {
            updateZoomPercentDisplay();
        }
    });

    initThemeControls();
    initSetupControls({ onEnterSubmit: triggerDiscovery });
    initChecklistControls();
    initSettingsControls();

    handleHashNavigation();
    window.addEventListener("hashchange", handleHashNavigation);

    fetchMcpInfo(false);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
} else {
    bootstrap();
}
