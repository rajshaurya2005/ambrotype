from __future__ import annotations

import json
import os
import subprocess
import sys
from typing import Any

from backend.config import APP_SLUG, REPO_ROOT

MCP_HEADERS = {
    "Accept": "application/json, text/event-stream",
    "Content-Type": "application/json",
}


def _parse_mcp_response(res) -> dict[str, Any]:
    content_type = res.headers.get("content-type", "")
    if "application/json" in content_type:
        return res.json()
    for line in res.text.splitlines():
        if line.startswith("data:"):
            payload = line.removeprefix("data:").strip()
            if payload:
                return json.loads(payload)
    raise AssertionError(f"Unable to parse MCP response: {res.text}")


def test_mcp_streamable_http_lifecycle(api_client):
    init_res = api_client.post(
        "/mcp",
        headers=MCP_HEADERS,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "pytest-client", "version": "1.0.0"},
            },
        },
    )
    assert init_res.status_code == 200
    session_id = init_res.headers.get("mcp-session-id")
    assert session_id
    init_body = _parse_mcp_response(init_res)
    assert init_body["result"]["serverInfo"]["name"] == APP_SLUG

    session_headers = {**MCP_HEADERS, "Mcp-Session-Id": session_id}

    notif_res = api_client.post(
        "/mcp",
        headers=session_headers,
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
    )
    assert notif_res.status_code in (200, 202)

    tools_res = api_client.post(
        "/mcp",
        headers=session_headers,
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
    )
    assert tools_res.status_code == 200
    tools = _parse_mcp_response(tools_res)["result"]["tools"]
    by_name = {tool["name"]: tool for tool in tools}
    assert set(by_name.keys()) == {
        "discover_site_pages",
        "capture_page_screenshots",
        "list_capture_jobs",
        "get_engine_status",
    }
    for name, tool in by_name.items():
        assert tool.get("description"), f"Missing MCP description for {name}"

    status_res = api_client.post(
        "/mcp",
        headers=session_headers,
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "get_engine_status", "arguments": {}},
        },
    )
    assert status_res.status_code == 200
    status_result = _parse_mcp_response(status_res)["result"]
    assert not status_result.get("isError", False)
    text_blob = status_result["content"][0]["text"]
    status_data = json.loads(text_blob)
    assert status_data["name"] == APP_SLUG
    assert status_data["status"] == "active"

    jobs_res = api_client.post(
        "/mcp",
        headers=session_headers,
        json={
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {"name": "list_capture_jobs", "arguments": {}},
        },
    )
    assert jobs_res.status_code == 200
    jobs_result = _parse_mcp_response(jobs_res)["result"]
    assert not jobs_result.get("isError", False)
    jobs_data = json.loads(jobs_result["content"][0]["text"])
    assert "jobs" in jobs_data


def test_mcp_stdio_zero_stdout_pollution():
    env = {**os.environ, "PYTHONPATH": str(REPO_ROOT)}
    proc = subprocess.Popen(
        [sys.executable, str(REPO_ROOT / "backend" / "mcp_server.py")],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        cwd=str(REPO_ROOT),
        env=env,
    )
    try:
        assert proc.stdin is not None
        assert proc.stdout is not None
        request = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "pytest-stdio", "version": "1.0.0"},
            },
        }
        proc.stdin.write(json.dumps(request) + "\n")
        proc.stdin.flush()

        first_line = proc.stdout.readline()
        assert first_line.strip(), "Expected JSON-RPC response on stdout"
        parsed = json.loads(first_line)
        assert parsed["id"] == 1
        assert parsed["result"]["serverInfo"]["name"] == APP_SLUG
    finally:
        if proc.stdin:
            proc.stdin.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)
