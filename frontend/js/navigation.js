import { byId } from "./dom.js";
import { SHORT_STAGE_NAMES, STAGE_NAMES, activeSession, appState } from "./state.js";

const ACTIVE_NAV_CLASS =
    "flex-1 md:flex-none flex items-center justify-center md:justify-start gap-2 px-3 py-1.5 md:py-2 rounded-lg text-xs font-medium transition-colors bg-app-surface text-app-ink shadow-sm border border-app-border";
const IDLE_NAV_CLASS =
    "flex-1 md:flex-none flex items-center justify-center md:justify-start gap-2 px-3 py-1.5 md:py-2 rounded-lg text-xs font-medium transition-colors text-app-muted hover:text-app-ink hover:bg-white/60 dark:hover:bg-white/5 border border-transparent";

let mcpActivatedHandler = null;

export function setOnMcpViewActivated(handler) {
    mcpActivatedHandler = handler;
}

export function getCompactStageLabel(phaseNum) {
    const label = SHORT_STAGE_NAMES[phaseNum] || "Configure";
    return `Step ${phaseNum}/5 · ${label}`;
}

export function syncTopbarChrome() {
    const isStudio = appState.activeView === "studio";
    const divider = byId("topbar-title-divider");
    const stepper = byId("studio-stepper");
    const compactStep = byId("studio-step-compact");
    const topbarReset = byId("topbar-reset-btn");
    const sidebarReset = byId("sidebar-reset-btn");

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

export function switchWorkspacePhase(phaseNum) {
    activeSession.phase = phaseNum;

    for (let i = 1; i <= 5; i++) {
        const panel = byId(`phase-${i}-container`);
        if (panel) {
            panel.classList.toggle("hidden", i !== phaseNum);
        }

        const badge = byId(`step-badge-${i}`);
        if (badge) {
            if (i < phaseNum) {
                badge.className = "px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-medium";
            } else if (i === phaseNum) {
                badge.className = "px-2 py-0.5 rounded-md bg-app-accent text-white font-medium";
            } else {
                badge.className = "px-2 py-0.5 rounded-md text-app-muted";
            }
        }
    }

    const sidebarStage = byId("sidebar-stage-label");
    if (sidebarStage) sidebarStage.textContent = STAGE_NAMES[phaseNum] || "1. Configure";

    syncTopbarChrome();
}

export function switchAppView(viewName, updateHash = true) {
    const validViews = ["studio", "mcp", "settings"];
    appState.activeView = validViews.includes(viewName) ? viewName : "studio";

    const viewMeta = [
        {
            name: "studio",
            el: byId("view-studio"),
            btn: byId("nav-btn-studio"),
            icon: "fa-solid fa-layer-group",
            title: "Capture Studio",
            hash: "#studio",
        },
        {
            name: "mcp",
            el: byId("view-mcp"),
            btn: byId("nav-btn-mcp"),
            icon: "fa-solid fa-plug",
            title: "MCP Console",
            hash: "#mcp",
        },
        {
            name: "settings",
            el: byId("view-settings"),
            btn: byId("nav-btn-settings"),
            icon: "fa-solid fa-sliders",
            title: "Settings",
            hash: "#settings",
        },
    ];

    const topTitle = byId("topbar-view-title");
    let activeHash = "#studio";

    viewMeta.forEach((meta) => {
        const isActive = meta.name === appState.activeView;
        if (meta.el) meta.el.classList.toggle("hidden", !isActive);
        if (meta.btn) {
            meta.btn.className = isActive ? ACTIVE_NAV_CLASS : IDLE_NAV_CLASS;
            const iconEl = meta.btn.querySelector("i");
            if (iconEl) {
                iconEl.className = isActive
                    ? `${meta.icon} w-4 text-center text-app-accent`
                    : `${meta.icon} w-4 text-center`;
            }
            if (isActive) {
                meta.btn.setAttribute("aria-current", "page");
            } else {
                meta.btn.removeAttribute("aria-current");
            }
        }
        if (isActive) {
            if (topTitle) topTitle.textContent = meta.title;
            activeHash = meta.hash;
        }
    });

    if (appState.activeView === "mcp" && mcpActivatedHandler) {
        mcpActivatedHandler();
    }

    syncTopbarChrome();

    if (updateHash && window.location.hash !== activeHash) {
        history.replaceState(null, "", activeHash);
    }
}

export function handleHashNavigation() {
    const hash = window.location.hash;
    if (hash === "#mcp") {
        switchAppView("mcp", false);
    } else if (hash === "#settings") {
        switchAppView("settings", false);
    } else {
        switchAppView("studio", false);
    }
}
