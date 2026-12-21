tailwind.config = {
    theme: {
        extend: {
            fontFamily: {
                sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
                mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
            },
            colors: {
                app: {
                    bg: "#F8F9FB",
                    sidebar: "#F3F4F6",
                    surface: "#FFFFFF",
                    border: "#E4E6EB",
                    ink: "#111318",
                    muted: "#5C6370",
                    accent: "#2563EB",
                    accentDark: "#1D4ED8",
                },
            },
        },
    },
};
