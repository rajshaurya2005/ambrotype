export const SETTINGS_STORAGE_KEY = "ambrotype.settings.v1";

export const DEFAULT_SETTINGS = {
    theme: "system",
    defaultScope: "all",
    defaultExecutionMode: "multi",
    defaultWorkers: 4,
    defaultExportFormat: "png",
    pageLoadTimeout: 30,
    pageSettleTimeout: 8,
    imageLoadTimeout: 5,
    hydrationGraceSeconds: 4,
    scrollStepPx: 800,
    maxCaptureHeight: 16384,
    ignoredExtensions:
        ".pdf, .zip, .png, .jpg, .jpeg, .webp, .gif, .svg, .ico, .mp4, .webm, .css, .js, .json, .xml, .woff, .woff2",
    inflightIdleThreshold: 2,
    staleRetentionHours: 24,
    outputDirectory: "captures",
};

export const NUMERIC_RULES = [
    { key: "defaultWorkers", id: "setting-default-workers", min: 1, max: 8, int: true, label: "Default workers" },
    { key: "pageLoadTimeout", id: "setting-page-load-timeout", min: 5, max: 120, int: true, label: "Page load timeout" },
    { key: "pageSettleTimeout", id: "setting-page-settle-timeout", min: 1, max: 60, int: false, label: "Page settle timeout" },
    { key: "imageLoadTimeout", id: "setting-image-load-timeout", min: 1, max: 30, int: false, label: "Image load timeout" },
    { key: "hydrationGraceSeconds", id: "setting-hydration-grace", min: 0, max: 30, int: false, label: "Hydration grace period" },
    { key: "scrollStepPx", id: "setting-scroll-step", min: 100, max: 4000, int: true, label: "Scroll step" },
    { key: "maxCaptureHeight", id: "setting-max-capture-height", min: 1024, max: 32768, int: true, label: "Max capture height" },
    { key: "inflightIdleThreshold", id: "setting-inflight-threshold", min: 0, max: 10, int: true, label: "Inflight idle threshold" },
    { key: "staleRetentionHours", id: "setting-stale-retention-hours", min: 1, max: 720, int: true, label: "Stale job retention" },
];

export const SELECT_FIELDS = [
    { key: "theme", id: "setting-theme", allowed: ["system", "light", "dark"] },
    { key: "defaultScope", id: "setting-default-scope", allowed: ["all", "top50", "single"] },
    { key: "defaultExecutionMode", id: "setting-default-mode", allowed: ["multi", "single"] },
    { key: "defaultExportFormat", id: "setting-default-format", allowed: ["png", "webp", "jpg"] },
];

export function sanitizeSettingsObject(raw) {
    const next = { ...DEFAULT_SETTINGS };
    if (!raw || typeof raw !== "object") return next;

    SELECT_FIELDS.forEach(({ key, allowed }) => {
        if (allowed.includes(raw[key])) {
            next[key] = raw[key];
        }
    });

    NUMERIC_RULES.forEach(({ key, min, max, int }) => {
        const val = Number(raw[key]);
        if (Number.isFinite(val) && val >= min && val <= max) {
            next[key] = int ? Math.round(val) : val;
        }
    });

    if (typeof raw.ignoredExtensions === "string") {
        next.ignoredExtensions = raw.ignoredExtensions.trim();
    }
    if (typeof raw.outputDirectory === "string" && raw.outputDirectory.trim()) {
        next.outputDirectory = raw.outputDirectory.trim();
    }
    return next;
}

export function readSettingsFromStorage() {
    try {
        const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_SETTINGS };
        return sanitizeSettingsObject(JSON.parse(raw));
    } catch {
        return { ...DEFAULT_SETTINGS };
    }
}

export function writeSettingsToStorage(settings) {
    try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
        return true;
    } catch {
        return false;
    }
}

export function clearSettingsStorage() {
    try {
        localStorage.removeItem(SETTINGS_STORAGE_KEY);
        return true;
    } catch {
        return false;
    }
}
