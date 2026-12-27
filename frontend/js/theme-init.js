(function () {
    try {
        var pref = localStorage.getItem("ambrotype.theme");
        if (pref !== "light" && pref !== "dark" && pref !== "system") {
            var raw = localStorage.getItem("ambrotype.settings.v1");
            if (raw) {
                var parsed = JSON.parse(raw);
                if (parsed && (parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system")) {
                    pref = parsed.theme;
                }
            }
        }
        var isDark =
            pref === "dark" ||
            (pref !== "light" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.classList.toggle("dark", isDark);
    } catch (e) {}
})();
