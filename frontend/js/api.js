export function extractApiError(errBody, status) {
    if (errBody && typeof errBody.detail === "string" && errBody.detail.trim()) {
        return errBody.detail;
    }
    if (errBody && Array.isArray(errBody.detail) && errBody.detail.length > 0) {
        return errBody.detail
            .map((item) => {
                if (typeof item === "string") return item;
                if (item && typeof item.msg === "string") {
                    const loc = Array.isArray(item.loc)
                        ? item.loc.filter((part) => part !== "body").join(".")
                        : "";
                    return loc ? `${loc}: ${item.msg}` : item.msg;
                }
                return JSON.stringify(item);
            })
            .join("; ");
    }
    return `Server returned HTTP ${status}`;
}

async function parseJsonOrThrow(response) {
    if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(extractApiError(errBody, response.status));
    }
    return response.json();
}

export async function fetchMcpInfoPayload() {
    const res = await fetch("/api/mcp/info", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

export async function startDiscoverRequest({ url, scope, executionMode, maxWorkers }) {
    const formData = new FormData();
    formData.append("url", url);
    formData.append("scope", scope);
    formData.append("execution_mode", executionMode);
    formData.append("max_workers", String(maxWorkers));

    const response = await fetch("/api/discover", {
        method: "POST",
        body: formData,
    });
    return parseJsonOrThrow(response);
}

export async function pollDiscoverRequest(jobId) {
    const response = await fetch(`/api/discover/${jobId}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

export async function startCaptureRequest({ urls, executionMode, maxWorkers, colorSchemes = ["light"] }) {
    const response = await fetch("/api/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            urls,
            execution_mode: executionMode,
            max_workers: maxWorkers,
            color_schemes: colorSchemes,
        }),
    });
    return parseJsonOrThrow(response);
}

export async function pollCaptureStatusRequest(jobId) {
    const response = await fetch(`/api/status/${jobId}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

export async function listCapturedImagesRequest(jobId) {
    const response = await fetch(`/api/images/${jobId}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

export async function fetchImageBlob(imageUrl) {
    const response = await fetch(imageUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
}
