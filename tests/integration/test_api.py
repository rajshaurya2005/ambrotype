from __future__ import annotations

import io
import zipfile
from pathlib import Path

from PIL import Image

from backend import crawler as crawler_app
from backend.state import job_store
from tests.conftest import make_sample_png


def test_root_ui_and_logo_assets_served(api_client):
    res = api_client.get("/")
    assert res.status_code == 200
    assert "Ambrotype" in res.text
    assert 'src="js/main.js"' in res.text

    svg_res = api_client.get("/assets/logo.svg")
    assert svg_res.status_code == 200
    assert "<svg" in svg_res.text

    png_res = api_client.get("/assets/logo.png")
    assert png_res.status_code == 200


def test_mcp_info_endpoint(api_client):
    res = api_client.get("/api/mcp/info")
    assert res.status_code == 200
    payload = res.json()
    assert payload["name"] == "ambrotype"
    assert payload["title"] == "Ambrotype"
    assert payload["status"] == "active"
    assert "ambrotype" in payload["clients"]["claude_desktop"]["mcpServers"]
    assert "ambrotype" in payload["clients"]["cursor"]["mcpServers"]
    tool_names = {tool["name"] for tool in payload["tools"]}
    assert tool_names == {
        "discover_site_pages",
        "capture_page_screenshots",
        "list_capture_jobs",
        "get_engine_status",
    }
    assert payload["system"]["max_workers_cap"] == 8


def test_discover_endpoint_validation_and_execution(api_client, monkeypatch):
    bad = api_client.post("/api/discover", data={"url": "not-a-url", "scope": "single"})
    assert bad.status_code == 400

    def fake_discover(start_url, max_pages=50, progress_callback=None, max_workers=4):
        urls = [start_url, f"{start_url.rstrip('/')}/docs"]
        if progress_callback:
            for idx, item in enumerate(urls, start=1):
                progress_callback(idx, max_pages, item, "found")
            progress_callback(len(urls), max_pages, "", "done")
        return urls

    monkeypatch.setattr(crawler_app, "discover_pages", fake_discover)

    start = api_client.post(
        "/api/discover",
        data={
            "url": "https://example.com",
            "scope": "top50",
            "execution_mode": "single",
            "max_workers": "6",
        },
    )
    assert start.status_code == 200
    body = start.json()
    assert body["execution_mode"] == "single"
    assert body["max_workers"] == 1

    status = api_client.get(f"/api/discover/{body['job_id']}")
    assert status.status_code == 200
    job = status.json()
    assert job["status"] == "done"
    assert job["urls"] == ["https://example.com", "https://example.com/docs"]

    missing = api_client.get("/api/discover/nonexistent-id")
    assert missing.status_code == 404


def test_capture_and_media_endpoints(api_client, monkeypatch, tmp_path: Path):
    empty = api_client.post("/api/capture", json={"urls": []})
    assert empty.status_code == 422

    bad_url = api_client.post("/api/capture", json={"urls": ["ftp://example.com"]})
    assert bad_url.status_code == 400

    def fake_capture(urls, output_dir, progress_callback=None, max_workers=4, failed_pages=None):
        out = Path(output_dir)
        saved = []
        for idx, url in enumerate(urls, start=1):
            fp = make_sample_png(out / f"{idx:02d}_page_{idx}.png")
            saved.append(str(fp))
            if progress_callback:
                progress_callback(idx, len(urls), url, "captured")
        return saved

    monkeypatch.setattr(crawler_app, "crawl_and_capture", fake_capture)

    start = api_client.post(
        "/api/capture",
        json={
            "urls": ["https://example.com", "https://example.com/about"],
            "execution_mode": "multi",
            "max_workers": 2,
        },
    )
    assert start.status_code == 200
    job_id = start.json()["job_id"]

    status = api_client.get(f"/api/status/{job_id}")
    assert status.status_code == 200
    assert status.json()["status"] == "done"
    assert status.json()["captured_count"] == 2

    listing = api_client.get(f"/api/images/{job_id}")
    assert listing.status_code == 200
    images = listing.json()["images"]
    assert images == ["01_page_1.png", "02_page_2.png"]

    png_res = api_client.get(f"/api/image/{job_id}/01_page_1.png?format=png")
    assert png_res.status_code == 200
    assert png_res.headers["content-type"].startswith("image/png")

    jpg_res = api_client.get(f"/api/image/{job_id}/01_page_1.png?format=jpg")
    assert jpg_res.status_code == 200
    with Image.open(io.BytesIO(jpg_res.content)) as img:
        assert img.format == "JPEG"

    webp_res = api_client.get(f"/api/image/{job_id}/01_page_1.png?format=webp")
    assert webp_res.status_code == 200
    with Image.open(io.BytesIO(webp_res.content)) as img:
        assert img.format == "WEBP"

    bad_fmt = api_client.get(f"/api/image/{job_id}/01_page_1.png?format=gif")
    assert bad_fmt.status_code == 400

    traversal = api_client.get(f"/api/image/{job_id}/..%5Csecret.png")
    assert traversal.status_code == 400

    missing_img = api_client.get(f"/api/image/{job_id}/99_missing.png")
    assert missing_img.status_code == 404

    zip_res = api_client.get(f"/api/download_all/{job_id}?format=webp")
    assert zip_res.status_code == 200
    with zipfile.ZipFile(io.BytesIO(zip_res.content), "r") as zf:
        assert sorted(zf.namelist()) == ["01_page_1.webp", "02_page_2.webp"]

    out_dir = job_store.get_capture_output_dir(job_id)
    if out_dir and Path(out_dir).exists():
        for child in Path(out_dir).iterdir():
            child.unlink(missing_ok=True)
        Path(out_dir).rmdir()


def test_capture_color_schemes_and_pdf_export_endpoints(api_client, monkeypatch):
    bad_scheme = api_client.post(
        "/api/capture",
        json={"urls": ["https://example.com"], "color_schemes": ["neon"]},
    )
    assert bad_scheme.status_code == 400

    captured_kwargs: dict = {}

    def fake_capture(
        urls,
        output_dir,
        progress_callback=None,
        max_workers=4,
        failed_pages=None,
        color_schemes=None,
    ):
        captured_kwargs["color_schemes"] = color_schemes
        out = Path(output_dir)
        saved = []
        schemes = color_schemes or ["light"]
        for idx, _url in enumerate(urls, start=1):
            for scheme in schemes:
                fp = make_sample_png(out / f"{idx:02d}_page_{scheme}.png")
                saved.append(str(fp))
        return saved

    monkeypatch.setattr(crawler_app, "crawl_and_capture", fake_capture)

    start = api_client.post(
        "/api/capture",
        json={
            "urls": ["https://example.com"],
            "execution_mode": "single",
            "max_workers": 1,
            "color_schemes": ["light", "dark"],
        },
    )
    assert start.status_code == 200
    body = start.json()
    assert body["color_schemes"] == ["light", "dark"]
    assert captured_kwargs["color_schemes"] == ["light", "dark"]

    job_id = body["job_id"]
    pdf_pages = api_client.get(f"/api/download_pdf/{job_id}?layout=pages")
    assert pdf_pages.status_code == 200
    assert pdf_pages.headers["content-type"].startswith("application/pdf")
    assert pdf_pages.content.startswith(b"%PDF-")

    pdf_contact = api_client.get(f"/api/download_pdf/{job_id}?layout=contact")
    assert pdf_contact.status_code == 200
    assert pdf_contact.headers["content-type"].startswith("application/pdf")
    assert pdf_contact.content.startswith(b"%PDF-")

    bad_layout = api_client.get(f"/api/download_pdf/{job_id}?layout=invalid")
    assert bad_layout.status_code == 400

    missing_job = api_client.get("/api/download_pdf/nonexistent-id?layout=pages")
    assert missing_job.status_code == 404

    out_dir = job_store.get_capture_output_dir(job_id)
    if out_dir and Path(out_dir).exists():
        for child in Path(out_dir).iterdir():
            child.unlink(missing_ok=True)
        Path(out_dir).rmdir()
