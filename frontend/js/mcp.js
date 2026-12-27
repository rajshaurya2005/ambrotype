import { fetchMcpInfoPayload } from "./api.js";
import { byId, escapeHtml } from "./dom.js";
import { applySystemCpuInfo } from "./setup.js";
import { appState } from "./state.js";
import { copyText, showToast } from "./toast.js";

function setRefreshIconsSpinning(spinning) {
    ["sidebar-refresh-icon", "mcp-refresh-icon"].forEach((id) => {
        const icon = byId(id);
        if (icon) icon.classList.toggle("fa-spin", Boolean(spinning));
    });
}

export function getResolvedMcpDetails(data) {
    const defaultOrigin =
        window.location.origin && window.location.origin.startsWith("http")
            ? window.location.origin
            : "http://127.0.0.1:8000";

    const appUrl = data?.system?.app_url || defaultOrigin;
    const httpUrl = data?.transport?.streamable_http?.url || `${appUrl}/mcp`;
    const stdioCmd = data?.transport?.stdio?.command || "python";
    const stdioArgs = Array.isArray(data?.transport?.stdio?.args)
        ? data.transport.stdio.args
        : ["backend/mcp_server.py"];
    const launchCmd = data?.launch_command || "python run.py --open";
    const tools = Array.isArray(data?.tools) ? data.tools : [];
    const serverName = data?.name || "ambrotype";

    return {
        serverName,
        appUrl,
        httpUrl,
        stdioCmd,
        stdioArgs,
        launchCmd,
        tools,
        clients: data?.clients || null,
    };
}

export function buildMcpConfigSnippet(tab, details) {
    const serverName = details.serverName || "ambrotype";

    if (details.clients) {
        if (tab === "claude" && details.clients.claude_desktop) {
            return JSON.stringify(details.clients.claude_desktop, null, 2);
        }
        if (tab === "cursor" && details.clients.cursor) {
            return JSON.stringify(details.clients.cursor, null, 2);
        }
        if (tab === "http" && details.clients.generic_http) {
            return JSON.stringify(details.clients.generic_http, null, 2);
        }
    }

    if (tab === "claude") {
        return JSON.stringify(
            {
                mcpServers: {
                    [serverName]: {
                        command: details.stdioCmd,
                        args: details.stdioArgs,
                    },
                },
            },
            null,
            2
        );
    }

    if (tab === "cursor") {
        return JSON.stringify(
            {
                mcpServers: {
                    [serverName]: {
                        url: details.httpUrl,
                    },
                },
            },
            null,
            2
        );
    }

    return JSON.stringify(
        {
            url: details.httpUrl,
            transport: "streamable-http",
        },
        null,
        2
    );
}

function formatToolDescriptionHtml(desc) {
    const escaped = escapeHtml(desc);
    return escaped
        .replace(
            /`([^`]+)`/g,
            '<code class="px-1 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-700/70 font-mono text-[10px] text-app-ink">$1</code>'
        )
        .replace(/\r?\n\r?\n/g, "<br><br>")
        .replace(/\r?\n/g, "<br>");
}

export function renderMcpConsole(data) {
    const details = getResolvedMcpDetails(data);

    const httpEl = byId("mcp-http-endpoint");
    const stdioEl = byId("mcp-stdio-command");
    const launchEl = byId("mcp-launch-command");
    const webUiUrlEl = byId("mcp-web-ui-url");
    const toolsListEl = byId("mcp-tools-list");
    const toolsCountEl = byId("mcp-tools-count");

    if (httpEl) httpEl.textContent = details.httpUrl;
    if (stdioEl) stdioEl.textContent = [details.stdioCmd, ...details.stdioArgs].join(" ");
    if (launchEl) launchEl.textContent = details.launchCmd;
    if (webUiUrlEl) webUiUrlEl.textContent = details.appUrl;

    const snippetEl = byId("mcp-config-snippet");
    if (snippetEl) {
        snippetEl.textContent = buildMcpConfigSnippet(appState.activeMcpConfigTab, details);
    }

    if (toolsListEl && toolsCountEl) {
        if (!data) {
            toolsCountEl.textContent = "Offline";
            toolsListEl.innerHTML =
                '<div class="text-xs text-app-muted font-mono">Connect to the local server to inspect live MCP tools.</div>';
        } else if (details.tools.length === 0) {
            toolsCountEl.textContent = "0 tools";
            toolsListEl.innerHTML =
                '<div class="text-xs text-app-muted font-mono">No tools reported by /api/mcp/info.</div>';
        } else {
            toolsCountEl.textContent = `${details.tools.length} tool${details.tools.length === 1 ? "" : "s"}`;
            toolsListEl.innerHTML = "";
            details.tools.forEach((tool) => {
                const name = typeof tool === "string" ? tool : tool.name || "unnamed_tool";
                const desc = typeof tool === "string" ? "" : tool.description || "";
                const item = document.createElement("div");
                item.className = "p-3 rounded-lg bg-app-bg border border-app-border";
                item.innerHTML = `
                    <div class="flex items-center gap-2">
                        <span class="w-1.5 h-1.5 rounded-full bg-app-accent shrink-0"></span>
                        <code class="text-xs font-mono font-semibold text-app-ink">${escapeHtml(name)}</code>
                    </div>
                    ${desc ? `<p class="text-[11px] text-app-muted mt-1 leading-relaxed">${formatToolDescriptionHtml(desc)}</p>` : ""}
                `;
                toolsListEl.appendChild(item);
            });
        }
    }
}

export function switchMcpConfigTab(tab) {
    appState.activeMcpConfigTab = tab;
    const tabs = ["claude", "cursor", "http"];
    tabs.forEach((t) => {
        const btn = byId(`mcp-tab-${t}`);
        if (!btn) return;
        const isActive = t === tab;
        btn.setAttribute("aria-selected", String(isActive));
        if (isActive) {
            btn.className = "px-3 py-1 rounded-md text-xs font-medium bg-app-surface text-app-ink shadow-sm transition-colors";
        } else {
            btn.className = "px-3 py-1 rounded-md text-xs font-medium text-app-muted hover:text-app-ink transition-colors";
        }
    });

    const details = getResolvedMcpDetails(appState.mcpInfo);
    const snippetEl = byId("mcp-config-snippet");
    if (snippetEl) {
        snippetEl.textContent = buildMcpConfigSnippet(tab, details);
    }
}

export function copyActiveMcpSnippet(triggerBtn = null) {
    const el = byId("mcp-config-snippet");
    if (!el) return;
    const labels = {
        claude: "Claude Desktop config",
        cursor: "Cursor config",
        http: "Generic HTTP config",
    };
    copyText(el.textContent.trim(), labels[appState.activeMcpConfigTab] || "MCP config", triggerBtn);
}

export async function fetchMcpInfo(showFeedback = false) {
    const dot = byId("engine-status-dot");
    const title = byId("engine-status-title");
    const hostEl = byId("engine-status-host");
    const topDot = byId("topbar-status-dot");
    const topText = byId("topbar-status-text");
    const offlineBanner = byId("mcp-offline-banner");

    const currentHost = window.location.host || "127.0.0.1:8000";
    setRefreshIconsSpinning(true);

    try {
        const data = await fetchMcpInfoPayload();
        appState.mcpInfo = data;

        if (dot) dot.className = "w-2 h-2 rounded-full bg-emerald-500 shrink-0";
        if (title) title.textContent = "Local Engine Online";
        if (hostEl) hostEl.textContent = currentHost;
        if (topDot) topDot.className = "w-1.5 h-1.5 rounded-full bg-emerald-500";
        if (topText) topText.textContent = `Online · ${currentHost}`;
        if (offlineBanner) offlineBanner.classList.add("hidden");

        if (data?.system) {
            applySystemCpuInfo(data.system);
            if (data.system.app_url && hostEl) {
                try {
                    hostEl.textContent = new URL(data.system.app_url).host;
                } catch {
                    hostEl.textContent = currentHost;
                }
            }
        }

        renderMcpConsole(data);

        if (showFeedback) {
            showToast("Local engine status refreshed.", "success");
        }
    } catch {
        appState.mcpInfo = null;
        if (dot) dot.className = "w-2 h-2 rounded-full bg-rose-500 shrink-0";
        if (title) title.textContent = "Engine Offline";
        if (hostEl) hostEl.textContent = "127.0.0.1:8000";
        if (topDot) topDot.className = "w-1.5 h-1.5 rounded-full bg-rose-500";
        if (topText) topText.textContent = "Offline · 127.0.0.1:8000";
        if (offlineBanner) offlineBanner.classList.remove("hidden");

        renderMcpConsole(null);

        if (showFeedback) {
            showToast("Could not reach /api/mcp/info on localhost.", "error");
        }
    } finally {
        setRefreshIconsSpinning(false);
    }
}
