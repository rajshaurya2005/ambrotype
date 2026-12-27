import { byId } from "./dom.js";

const THEME_STORAGE_KEY = "ambrotype.theme";
const VALID_THEMES = ["light", "dark", "system"];

let currentPreference = "system";
let mediaQuery = null;

function isValidTheme(value) {
    return VALID_THEMES.includes(value);
}

function readStoredTheme() {
    try {
        const direct = localStorage.getItem(THEME_STORAGE_KEY);
        if (isValidTheme(direct)) return direct;
    } catch {}
    return "system";
}

function writeStoredTheme(pref) {
    try {
        localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {}
}

export function resolveEffectiveTheme(pref = currentPreference) {
    if (pref === "dark" || pref === "light") return pref;
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
        return "dark";
    }
    return "light";
}

export function getThemePreference() {
    return currentPreference;
}

function syncThemeToggleButtons(effective) {
    const isDark = effective === "dark";
    const nextLabel = isDark ? "Switch to light mode" : "Switch to dark mode";
    const iconClass = isDark ? "fa-solid fa-sun text-xs text-amber-400" : "fa-solid fa-moon text-xs";

    document.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => {
        btn.setAttribute("aria-label", nextLabel);
        btn.setAttribute("title", nextLabel);
        btn.setAttribute("aria-pressed", String(isDark));
        const icon = btn.querySelector("i");
        if (icon) icon.className = iconClass;
    });
}

export function applyTheme(pref = currentPreference) {
    const safePref = isValidTheme(pref) ? pref : "system";
    currentPreference = safePref;
    const effective = resolveEffectiveTheme(safePref);
    document.documentElement.classList.toggle("dark", effective === "dark");
    syncThemeToggleButtons(effective);
    return effective;
}

export function setThemePreference(pref, { persist = true } = {}) {
    const safePref = isValidTheme(pref) ? pref : "system";
    if (persist) writeStoredTheme(safePref);
    const effective = applyTheme(safePref);
    const selectEl = byId("setting-theme");
    if (selectEl && selectEl.value !== safePref) {
        selectEl.value = safePref;
    }
    return effective;
}

export function toggleTheme() {
    const next = resolveEffectiveTheme(currentPreference) === "dark" ? "light" : "dark";
    return setThemePreference(next, { persist: true });
}

export function initThemeControls() {
    const initial = readStoredTheme();
    applyTheme(initial);

    if (window.matchMedia) {
        mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
        const handleSystemChange = () => {
            if (currentPreference === "system") {
                applyTheme("system");
            }
        };
        if (typeof mediaQuery.addEventListener === "function") {
            mediaQuery.addEventListener("change", handleSystemChange);
        } else if (typeof mediaQuery.addListener === "function") {
            mediaQuery.addListener(handleSystemChange);
        }
    }
}
