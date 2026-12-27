import { byId, escapeHtml } from "./dom.js";
import { MAX_VISIBLE_TOASTS } from "./state.js";

export function clearToasts(typeFilter = null) {
    const container = byId("toast-container");
    if (!container) return;
    Array.from(container.children).forEach((toast) => {
        if (!typeFilter || toast.dataset.toastType === typeFilter) {
            toast.remove();
        }
    });
}

export function showToast(message, type = "info") {
    const container = byId("toast-container");
    if (!container) return;

    while (container.children.length >= MAX_VISIBLE_TOASTS) {
        container.firstElementChild.remove();
    }

    const toast = document.createElement("div");
    toast.dataset.toastType = type;

    let accent = "border-l-app-accent";
    let icon = "fa-circle-info text-app-accent";
    if (type === "success") {
        accent = "border-l-emerald-500";
        icon = "fa-circle-check text-emerald-600 dark:text-emerald-400";
    } else if (type === "warning") {
        accent = "border-l-amber-500";
        icon = "fa-triangle-exclamation text-amber-600 dark:text-amber-400";
    } else if (type === "error") {
        accent = "border-l-rose-500";
        icon = "fa-circle-exclamation text-rose-600 dark:text-rose-400";
    }

    toast.className = `pointer-events-auto p-3.5 rounded-lg bg-app-surface border border-app-border border-l-4 ${accent} shadow-lg transition-all duration-200 transform translate-y-2 opacity-0 flex items-start gap-2.5 text-xs`;
    toast.innerHTML = `
        <i class="fa-solid ${icon} mt-0.5 shrink-0"></i>
        <div class="flex-1 text-app-ink leading-snug">${escapeHtml(message)}</div>
        <button type="button" aria-label="Dismiss notification" class="toast-dismiss-btn text-zinc-400 dark:text-zinc-500 hover:text-app-ink transition-colors">
            <i class="fa-solid fa-xmark"></i>
        </button>
    `;

    const dismissBtn = toast.querySelector(".toast-dismiss-btn");
    if (dismissBtn) {
        dismissBtn.addEventListener("click", () => toast.remove());
    }

    container.appendChild(toast);
    requestAnimationFrame(() => {
        toast.classList.remove("opacity-0", "translate-y-2");
    });

    setTimeout(() => {
        if (!toast.parentElement) return;
        toast.classList.add("opacity-0", "translate-y-2");
        setTimeout(() => toast.remove(), 220);
    }, 4000);
}

export function flashCopyButton(triggerBtn) {
    if (!triggerBtn) return;
    if (!triggerBtn.dataset.origHtml) {
        triggerBtn.dataset.origHtml = triggerBtn.innerHTML;
    }
    if (triggerBtn._copyResetTimer) {
        clearTimeout(triggerBtn._copyResetTimer);
    }

    const isDarkBtn =
        triggerBtn.className.includes("text-zinc-200") || triggerBtn.className.includes("bg-zinc-800");
    const checkColor = isDarkBtn ? "text-emerald-400" : "text-emerald-500";
    triggerBtn.innerHTML = `<i class="fa-solid fa-check ${checkColor} text-[10px]"></i><span>Copied</span>`;

    triggerBtn._copyResetTimer = setTimeout(() => {
        triggerBtn.innerHTML = triggerBtn.dataset.origHtml;
        triggerBtn._copyResetTimer = null;
    }, 1600);
}

export async function copyText(text, label = "Text", triggerBtn = null) {
    let copied = false;
    try {
        await navigator.clipboard.writeText(text);
        copied = true;
    } catch {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        try {
            copied = document.execCommand("copy");
        } catch {
            copied = false;
        }
        document.body.removeChild(textarea);
    }

    if (copied) {
        if (triggerBtn) flashCopyButton(triggerBtn);
        showToast(`${label} copied to clipboard.`, "success");
    } else {
        showToast(`Could not copy ${label}.`, "error");
    }
}

export function copyTextFromEl(elId, label, triggerBtn = null) {
    const el = byId(elId);
    if (!el) return;
    copyText(el.textContent.trim(), label, triggerBtn);
}
