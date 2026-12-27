from __future__ import annotations

from pathlib import Path

from backend.crawler import capture as capture_mod
from tests.conftest import make_sample_png


def test_crawl_and_capture_default_light_keeps_filenames(tmp_path: Path, monkeypatch):
    scheme_calls: list[str] = []

    monkeypatch.setattr(capture_mod, "get_chromedriver_path", lambda: "fake-driver")
    monkeypatch.setattr(
        capture_mod,
        "setup_driver",
        lambda path, color_scheme="light": scheme_calls.append(f"setup:{color_scheme}") or object(),
    )
    monkeypatch.setattr(capture_mod, "safe_quit", lambda driver: None)
    monkeypatch.setattr(
        capture_mod,
        "set_emulated_color_scheme",
        lambda driver, scheme: scheme_calls.append(f"switch:{scheme}"),
    )
    monkeypatch.setattr(capture_mod, "navigate_and_wait_ready", lambda driver, url, timeout=30: None)
    monkeypatch.setattr(
        capture_mod,
        "save_fullpage_screenshot",
        lambda driver, path: make_sample_png(Path(path)),
    )

    saved = capture_mod.crawl_and_capture(
        ["https://example.com"],
        output_dir=str(tmp_path),
        max_workers=1,
    )
    assert [Path(p).name for p in saved] == ["01_index.png"]
    assert scheme_calls == ["setup:light"]


def test_crawl_and_capture_color_scheme_matrix(tmp_path: Path, monkeypatch):
    scheme_calls: list[str] = []

    monkeypatch.setattr(capture_mod, "get_chromedriver_path", lambda: "fake-driver")
    monkeypatch.setattr(
        capture_mod,
        "setup_driver",
        lambda path, color_scheme="light": scheme_calls.append(f"setup:{color_scheme}") or object(),
    )
    monkeypatch.setattr(capture_mod, "safe_quit", lambda driver: None)
    monkeypatch.setattr(
        capture_mod,
        "set_emulated_color_scheme",
        lambda driver, scheme: scheme_calls.append(f"switch:{scheme}"),
    )
    monkeypatch.setattr(capture_mod, "navigate_and_wait_ready", lambda driver, url, timeout=30: None)
    monkeypatch.setattr(
        capture_mod,
        "save_fullpage_screenshot",
        lambda driver, path: make_sample_png(Path(path)),
    )

    saved = capture_mod.crawl_and_capture(
        ["https://example.com", "https://example.com/about"],
        output_dir=str(tmp_path),
        max_workers=1,
        color_schemes=["light", "dark"],
    )
    assert [Path(p).name for p in saved] == [
        "01_index_light.png",
        "01_index_dark.png",
        "02_about_light.png",
        "02_about_dark.png",
    ]
    assert scheme_calls == [
        "setup:light",
        "switch:dark",
        "switch:light",
        "switch:dark",
    ]
