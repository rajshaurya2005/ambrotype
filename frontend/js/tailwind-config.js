tailwind.config = {
    darkMode: "class",
    theme: {
        extend: {
            fontFamily: {
                sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
                mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
            },
            colors: {
                app: {
                    bg: "var(--app-bg)",
                    sidebar: "var(--sidebar-bg)",
                    surface: "var(--surface)",
                    border: "var(--border)",
                    ink: "var(--text-primary)",
                    muted: "var(--text-secondary)",
                    accent: "var(--accent)",
                    accentDark: "var(--accent-hover)",
                },
            },
        },
    },
};
