export const MAX_CONSECUTIVE_POLL_ERRORS = 3;
export const MAX_VISIBLE_TOASTS = 3;

export const STAGE_NAMES = {
    1: "1. Configure",
    2: "2. Discover",
    3: "3. Select Pages",
    4: "4. Capture",
    5: "5. Export",
};

export const SHORT_STAGE_NAMES = {
    1: "Configure",
    2: "Discover",
    3: "Select",
    4: "Capture",
    5: "Export",
};

export const appState = {
    activeView: "studio",
    activeMcpConfigTab: "claude",
    mcpInfo: null,
    discoverPollTimer: null,
    capturePollTimer: null,
    discoverElapsedTimer: null,
    captureElapsedTimer: null,
    discoverStartedAt: 0,
    captureStartedAt: 0,
    workerSliderTouched: false,
    isStartingDiscovery: false,
    isStartingCapture: false,
};

export const activeSession = {
    phase: 1,
    targetUrl: "",
    cleanDomain: "",
    scope: "all",
    executionMode: "multi",
    maxWorkers: 4,
    colorSchemes: ["light"],
    cpuCount: null,
    maxWorkersCap: 8,
    defaultWorkers: 4,
    jobId: null,
    discoveredUrls: [],
    selectedUrls: [],
    capturedImages: [],
    failedCount: 0,
    failedPages: [],
};

export const zoomState = {
    activeImgIndex: 0,
    mode: "fit",
    scale: 1.0,
    isPanMode: false,
    isSpacePanHeld: false,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragScrollLeft: 0,
    dragScrollTop: 0,
    lastTriggerEl: null,
};

export function resetSessionState() {
    activeSession.targetUrl = "";
    activeSession.cleanDomain = "";
    activeSession.colorSchemes = ["light"];
    activeSession.jobId = null;
    activeSession.discoveredUrls = [];
    activeSession.selectedUrls = [];
    activeSession.capturedImages = [];
    activeSession.failedCount = 0;
    activeSession.failedPages = [];
}
