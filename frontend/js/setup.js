import { byId, escapeHtml, updateExecutionLabels } from "./dom.js";
import { activeSession, appState } from "./state.js";

export function updateUrlClearButton() {
    const input = byId("target-url-input");
    const clearBtn = byId("btn-clear-url");
    if (!input || !clearBtn) return;
    clearBtn.classList.toggle("hidden", input.value.length === 0);
}

export function showUrlValidationError(message) {
    const input = byId("target-url-input");
    const errEl = byId("url-validation-error");
    if (errEl) {
        const textSpan = errEl.querySelector("[data-error-text]") || errEl.querySelector("span");
        if (textSpan) {
            textSpan.textContent = message;
        } else {
            errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation shrink-0"></i><span>${escapeHtml(message)}</span>`;
        }
        errEl.classList.remove("hidden");
    }
    if (input) {
        input.classList.add("input-error");
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", "url-validation-error");
        input.focus();
    }
}

export function clearUrlValidationError() {
    const input = byId("target-url-input");
    const errEl = byId("url-validation-error");
    if (errEl) {
        errEl.classList.add("hidden");
    }
    if (input) {
        input.classList.remove("input-error");
        input.removeAttribute("aria-invalid");
    }
}

export function getDiscoveryButtonLabel() {
    return activeSession.scope === "single" ? "Capture Single Page" : "Start Discovery";
}

export function onScopeChange() {
    const scopeRadio = document.querySelector('input[name="scope-selector"]:checked');
    const scope = scopeRadio ? scopeRadio.value : "all";
    activeSession.scope = scope;

    const labelEl = byId("btn-start-discovery-label");
    if (labelEl && !appState.isStartingDiscovery) {
        labelEl.textContent = getDiscoveryButtonLabel();
    }

    const singleNote = byId("single-page-mode-note");
    if (singleNote) {
        singleNote.classList.toggle("hidden", scope !== "single");
    }
}

export function onColorSchemeChange() {
    const selected = document.querySelector('input[name="color-scheme"]:checked');
    const value = selected ? selected.value : "light";
    if (value === "both") {
        activeSession.colorSchemes = ["light", "dark"];
    } else if (value === "dark") {
        activeSession.colorSchemes = ["dark"];
    } else {
        activeSession.colorSchemes = ["light"];
    }
}

export function onExecutionModeChange() {
    const selected = document.querySelector('input[name="execution-mode"]:checked');
    const mode = selected ? selected.value : "multi";
    activeSession.executionMode = mode;

    const sliderPanel = byId("worker-count-panel");
    const slider = byId("worker-count-slider");

    if (mode === "single") {
        activeSession.maxWorkers = 1;
        if (sliderPanel) sliderPanel.classList.add("hidden");
        if (slider) slider.disabled = true;
    } else {
        if (sliderPanel) sliderPanel.classList.remove("hidden");
        if (slider) {
            slider.disabled = false;
            activeSession.maxWorkers = parseInt(slider.value, 10) || 4;
        }
    }

    updateExecutionLabels();
}

export function onWorkerSliderChange(val, isUserInput = true) {
    if (isUserInput) appState.workerSliderTouched = true;
    const workers = parseInt(val, 10) || activeSession.defaultWorkers || 4;
    activeSession.maxWorkers = workers;

    const valEl = byId("worker-count-value");
    const subEl = byId("worker-count-subtitle");
    if (valEl) valEl.textContent = String(workers);
    if (subEl) {
        subEl.textContent = `Runs up to ${workers} headless Chrome instances simultaneously.`;
    }

    updateExecutionLabels();
}

export function applySystemCpuInfo(systemInfo) {
    if (!systemInfo || typeof systemInfo !== "object") return;

    const cpuCount = Number(systemInfo.cpu_count);
    const maxWorkersCap = Number(systemInfo.max_workers_cap);
    const defaultWorkers = Number(systemInfo.default_workers);

    const hasCpu = Number.isFinite(cpuCount) && cpuCount >= 1;
    const maxAllowed =
        Number.isFinite(maxWorkersCap) && maxWorkersCap >= 1
            ? maxWorkersCap
            : hasCpu
              ? Math.min(8, Math.max(2, cpuCount))
              : 8;
    const resolvedDefault =
        Number.isFinite(defaultWorkers) && defaultWorkers >= 1
            ? Math.min(maxAllowed, defaultWorkers)
            : Math.min(maxAllowed, 4);

    if (hasCpu) activeSession.cpuCount = cpuCount;
    activeSession.maxWorkersCap = maxAllowed;
    activeSession.defaultWorkers = resolvedDefault;

    const slider = byId("worker-count-slider");
    const maxLabel = byId("worker-slider-max-label");
    const cpuHint = byId("config-cpu-hint");
    const cpuValue = byId("engine-cpu-value");
    const mcpCpuEl = byId("mcp-cpu-cores");
    const mcpMaxWorkersEl = byId("mcp-max-workers");

    if (cpuValue && hasCpu) cpuValue.textContent = `${cpuCount} CPU cores`;
    if (mcpCpuEl && hasCpu) mcpCpuEl.textContent = `${cpuCount} cores`;
    if (mcpMaxWorkersEl) mcpMaxWorkersEl.textContent = `${maxAllowed} workers`;
    if (cpuHint) {
        cpuHint.textContent = hasCpu
            ? `Detected ${cpuCount} CPU cores (default ${resolvedDefault}, max ${maxAllowed} workers)`
            : `Default: ${resolvedDefault} parallel browsers (max ${maxAllowed})`;
    }
    if (maxLabel) maxLabel.textContent = String(maxAllowed);

    if (slider) {
        slider.max = String(maxAllowed);
        if (!appState.workerSliderTouched) {
            const initialVal = Math.max(parseInt(slider.min, 10) || 2, resolvedDefault);
            slider.value = String(Math.min(maxAllowed, initialVal));
            onWorkerSliderChange(slider.value, false);
        } else if (parseInt(slider.value, 10) > maxAllowed) {
            slider.value = String(maxAllowed);
            onWorkerSliderChange(maxAllowed, false);
        }
    }
}

export function setSubmitButtonState(buttonId, disabled) {
    const btn = byId(buttonId);
    if (btn) btn.disabled = Boolean(disabled);

    if (buttonId === "btn-start-discovery") {
        appState.isStartingDiscovery = Boolean(disabled);
        const labelEl = byId("btn-start-discovery-label");
        const iconEl = btn ? btn.querySelector("i") : null;
        if (labelEl) {
            labelEl.textContent = disabled ? "Starting…" : getDiscoveryButtonLabel();
        }
        if (iconEl) {
            iconEl.className = disabled
                ? "fa-solid fa-spinner fa-spin text-xs"
                : "fa-solid fa-arrow-right text-xs";
        }
    }

    if (buttonId === "btn-start-capture") {
        appState.isStartingCapture = Boolean(disabled);
    }
}

export function initSetupControls({ onEnterSubmit }) {
    const urlInput = byId("target-url-input");
    if (urlInput) {
        urlInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                if (onEnterSubmit) onEnterSubmit();
            }
        });
        urlInput.addEventListener("input", () => {
            updateUrlClearButton();
            clearUrlValidationError();
        });
        updateUrlClearButton();
    }

    const clearUrlBtn = byId("btn-clear-url");
    if (clearUrlBtn) {
        clearUrlBtn.addEventListener("click", () => {
            const input = byId("target-url-input");
            if (input) {
                input.value = "";
                input.focus();
            }
            updateUrlClearButton();
            clearUrlValidationError();
        });
    }

    document.querySelectorAll('input[name="scope-selector"]').forEach((radio) => {
        radio.addEventListener("change", onScopeChange);
    });

    document.querySelectorAll('input[name="execution-mode"]').forEach((radio) => {
        radio.addEventListener("change", onExecutionModeChange);
    });

    document.querySelectorAll('input[name="color-scheme"]').forEach((radio) => {
        radio.addEventListener("change", onColorSchemeChange);
    });

    const slider = byId("worker-count-slider");
    if (slider) {
        slider.addEventListener("input", (e) => onWorkerSliderChange(e.target.value, true));
    }

    onScopeChange();
    onExecutionModeChange();
    onColorSchemeChange();
}
