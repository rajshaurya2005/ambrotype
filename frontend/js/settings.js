import { byId } from "./dom.js";
import {
    DEFAULT_SETTINGS,
    NUMERIC_RULES,
    SELECT_FIELDS,
    clearSettingsStorage,
    readSettingsFromStorage,
    sanitizeSettingsObject,
    writeSettingsToStorage,
} from "./settings_schema.js";
import { onExecutionModeChange, onScopeChange, onWorkerSliderChange } from "./setup.js";
import { activeSession, appState } from "./state.js";
import { getThemePreference, setThemePreference } from "./theme.js";
import { showToast } from "./toast.js";

let savedSettings = { ...DEFAULT_SETTINGS };

function setFieldError(id, message) {
    const input = byId(id);
    const errEl = byId(`err-${id}`);
    if (input) {
        input.classList.toggle("input-error", Boolean(message));
        if (message) {
            input.setAttribute("aria-invalid", "true");
        } else {
            input.removeAttribute("aria-invalid");
        }
    }
    if (errEl) {
        errEl.textContent = message || "";
        errEl.classList.toggle("hidden", !message);
    }
}

function setStatusBadge(kind, text) {
    const badge = byId("settings-status-badge");
    const dot = byId("settings-status-dot");
    const label = byId("settings-status-text");
    if (!badge || !dot || !label) return;

    const styles = {
        saved: {
            badge: "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-mono font-medium",
            dot: "w-1.5 h-1.5 rounded-full bg-emerald-500",
        },
        dirty: {
            badge: "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 text-[11px] font-mono font-medium",
            dot: "w-1.5 h-1.5 rounded-full bg-amber-500",
        },
        error: {
            badge: "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 text-[11px] font-mono font-medium",
            dot: "w-1.5 h-1.5 rounded-full bg-rose-500",
        },
    };
    const theme = styles[kind] || styles.saved;
    badge.className = theme.badge;
    dot.className = theme.dot;
    label.textContent = text;
}

function populateForm(settings) {
    SELECT_FIELDS.forEach(({ key, id }) => {
        const el = byId(id);
        if (el) el.value = settings[key];
    });
    NUMERIC_RULES.forEach(({ key, id }) => {
        const el = byId(id);
        if (el) el.value = String(settings[key]);
        setFieldError(id, "");
    });
    const extEl = byId("setting-ignored-extensions");
    if (extEl) extEl.value = settings.ignoredExtensions;
    setFieldError("setting-ignored-extensions", "");

    const dirEl = byId("setting-output-dir");
    if (dirEl) dirEl.value = settings.outputDirectory;
    setFieldError("setting-output-dir", "");
}

function readAndValidateForm() {
    const candidate = { ...savedSettings };
    let errorCount = 0;

    SELECT_FIELDS.forEach(({ key, id, allowed }) => {
        const el = byId(id);
        if (el && allowed.includes(el.value)) {
            candidate[key] = el.value;
        }
    });

    NUMERIC_RULES.forEach(({ key, id, min, max, int, label }) => {
        const el = byId(id);
        if (!el) return;
        const val = Number(el.value);
        if (el.value.trim() === "" || !Number.isFinite(val)) {
            setFieldError(id, `${label} must be a valid number.`);
            errorCount += 1;
        } else if (int && !Number.isInteger(val)) {
            setFieldError(id, `${label} must be a whole number.`);
            errorCount += 1;
        } else if (val < min || val > max) {
            setFieldError(id, `Enter a value between ${min} and ${max}.`);
            errorCount += 1;
        } else {
            setFieldError(id, "");
            candidate[key] = val;
        }
    });

    const extEl = byId("setting-ignored-extensions");
    if (extEl) {
        const raw = extEl.value.trim();
        const tokens = raw ? raw.split(",").map((t) => t.trim()).filter(Boolean) : [];
        const bad = tokens.find((t) => !/^\.[a-z0-9]+$/i.test(t));
        if (bad) {
            setFieldError("setting-ignored-extensions", `Invalid extension "${bad}". Prefix with a dot (e.g. .pdf).`);
            errorCount += 1;
        } else {
            setFieldError("setting-ignored-extensions", "");
            candidate.ignoredExtensions = tokens.join(", ");
        }
    }

    const dirEl = byId("setting-output-dir");
    if (dirEl) {
        const raw = dirEl.value.trim();
        if (!raw) {
            setFieldError("setting-output-dir", "Output directory cannot be empty.");
            errorCount += 1;
        } else if (raw.includes("..")) {
            setFieldError("setting-output-dir", "Relative parent paths (..) are not allowed.");
            errorCount += 1;
        } else {
            setFieldError("setting-output-dir", "");
            candidate.outputDirectory = raw;
        }
    }

    const saveBtn = byId("btn-save-settings");
    if (saveBtn) saveBtn.disabled = errorCount > 0;
    return { candidate, errorCount };
}

export function applySettingsToStudio(settings, { syncTheme = true } = {}) {
    if (syncTheme && settings.theme) {
        setThemePreference(settings.theme, { persist: true });
    }

    const scopeRadio = document.querySelector(`input[name="scope-selector"][value="${settings.defaultScope}"]`);
    if (scopeRadio) {
        scopeRadio.checked = true;
        onScopeChange();
    }

    const modeRadio = document.querySelector(`input[name="execution-mode"][value="${settings.defaultExecutionMode}"]`);
    if (modeRadio) {
        modeRadio.checked = true;
        onExecutionModeChange();
    }

    const slider = byId("worker-count-slider");
    if (slider && settings.defaultExecutionMode === "multi") {
        const min = parseInt(slider.min, 10) || 2;
        const max = parseInt(slider.max, 10) || activeSession.maxWorkersCap || 8;
        const clamped = Math.max(min, Math.min(max, settings.defaultWorkers));
        slider.value = String(clamped);
        appState.workerSliderTouched = true;
        onWorkerSliderChange(clamped, true);
    }

    const formatSelect = byId("export-format-selector");
    if (formatSelect && ["png", "webp", "jpg"].includes(settings.defaultExportFormat)) {
        formatSelect.value = settings.defaultExportFormat;
    }
}

export function saveSettings() {
    const { candidate, errorCount } = readAndValidateForm();
    if (errorCount > 0) {
        setStatusBadge("error", `${errorCount} validation error${errorCount === 1 ? "" : "s"}`);
        showToast("Fix highlighted settings before saving.", "error");
        return;
    }
    savedSettings = candidate;
    const ok = writeSettingsToStorage(savedSettings);
    applySettingsToStudio(savedSettings);
    setStatusBadge("saved", ok ? "Saved locally" : "Applied (session)");
    showToast(ok ? "Settings saved and applied to Capture Studio." : "Settings applied for this session.", "success");
}

export function resetSettingsToDefaults() {
    savedSettings = { ...DEFAULT_SETTINGS };
    populateForm(savedSettings);
    writeSettingsToStorage(savedSettings);
    applySettingsToStudio(savedSettings);
    readAndValidateForm();
    setStatusBadge("saved", "Defaults restored");
    showToast("Settings reset to defaults.", "success");
}

export function exportSettingsJson() {
    const { candidate, errorCount } = readAndValidateForm();
    const payload = errorCount === 0 ? candidate : savedSettings;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ambrotype-settings.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Exported ambrotype-settings.json.", "success");
}

export function triggerSettingsImport() {
    const input = byId("settings-import-input");
    if (input) {
        input.value = "";
        input.click();
    }
}

export function purgeLocalSettingsCache() {
    if (!clearSettingsStorage()) {
        showToast("Browser storage could not be cleared.", "error");
        return;
    }
    savedSettings = { ...DEFAULT_SETTINGS };
    populateForm(savedSettings);
    applySettingsToStudio(savedSettings);
    readAndValidateForm();
    setStatusBadge("saved", "Cache cleared");
    showToast("Local settings cache purged.", "success");
}

function handleImportFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const parsed = JSON.parse(String(reader.result || "{}"));
            savedSettings = sanitizeSettingsObject(parsed);
            populateForm(savedSettings);
            writeSettingsToStorage(savedSettings);
            applySettingsToStudio(savedSettings);
            readAndValidateForm();
            setStatusBadge("saved", "Imported JSON");
            showToast("Settings imported and applied.", "success");
        } catch {
            setStatusBadge("error", "Import failed");
            showToast("Invalid JSON settings file.", "error");
        }
    };
    reader.readAsText(file);
}

export function initSettingsControls() {
    savedSettings = readSettingsFromStorage();
    savedSettings.theme = getThemePreference();
    populateForm(savedSettings);
    applySettingsToStudio(savedSettings, { syncTheme: false });

    const view = byId("view-settings");
    if (view) {
        const onFieldChange = () => {
            const { errorCount } = readAndValidateForm();
            setStatusBadge(
                errorCount > 0 ? "error" : "dirty",
                errorCount > 0 ? `${errorCount} error${errorCount === 1 ? "" : "s"}` : "Unsaved changes"
            );
        };
        view.querySelectorAll("input, select, textarea").forEach((el) => {
            if (el.id === "settings-import-input") return;
            el.addEventListener("input", onFieldChange);
            el.addEventListener("change", onFieldChange);
        });
    }

    const importInput = byId("settings-import-input");
    if (importInput) {
        importInput.addEventListener("change", handleImportFile);
    }

    setStatusBadge("saved", "Saved locally");
}
