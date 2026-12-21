import { byId } from "./dom.js";
import { SHORT_STAGE_NAMES, STAGE_NAMES, activeSession, appState } from "./state.js";

const ACTIVE_NAV_CLASS =
    "flex-1 md:flex-none flex items-center justify-center md:justify-start gap-2 px-3 py-1.5 md:py-2 rounded-lg text-xs font-medium transition-colors bg-white text-app-ink shadow-sm border border-app-border";
const IDLE_NAV_CLASS =
    "flex-1 md:flex-none flex items-center justify-center md:justify-start gap-2 px-3 py-1.5 md:py-2 rounded-lg text-xs font-medium transition-colors text-app-muted hover:text-app-ink hover:bg-white/60 border border-transparent";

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
                badge.className = "px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium";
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
    appState.activeView = viewName === "mcp" ? "mcp" : "studio";

    const studioEl = byId("view-studio");
    const mcpEl = byId("view-mcp");
    const navStudio = byId("nav-btn-studio");
    const navMcp = byId("nav-btn-mcp");
    const topTitle = byId("topbar-view-title");

    if (appState.activeView === "studio") {
        studioEl.classList.remove("hidden");
        mcpEl.classList.add("hidden");
        topTitle.textContent = "Capture Studio";

        navStudio.className = ACTIVE_NAV_CLASS;
        navStudio.querySelector("i").className = "fa-solid fa-layer-group w-4 text-center text-app-accent";
        navStudio.setAttribute("aria-current", "page");

        navMcp.className = IDLE_NAV_CLASS;
        navMcp.querySelector("i").className = "fa-solid fa-plug w-4 text-center";
        navMcp.removeAttribute("aria-current");
    } else {
        studioEl.classList.add("hidden");
        mcpEl.classList.remove("hidden");
        topTitle.textContent = "MCP Console";

        navMcp.className = ACTIVE_NAV_CLASS;
        navMcp.querySelector("i").className = "fa-solid fa-plug w-4 text-center text-app-accent";
        navMcp.setAttribute("aria-current", "page");

        navStudio.className = IDLE_NAV_CLASS;
        navStudio.querySelector("i").className = "fa-solid fa-layer-group w-4 text-center";
        navStudio.removeAttribute("aria-current");

        if (mcpActivatedHandler) {
            mcpActivatedHandler();
        }
    }

    syncTopbarChrome();

    if (updateHash) {
        const targetHash = appState.activeView === "mcp" ? "#mcp" : "#studio";
        if (window.location.hash !== targetHash) {
            history.replaceState(null, "", targetHash);
        }
    }
}

export function handleHashNavigation() {
    const hash = window.location.hash;
    if (hash === "#mcp") {
        switchAppView("mcp", false);
    } else {
        switchAppView("studio", false);
    }
}
