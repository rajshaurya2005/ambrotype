from __future__ import annotations

from pathlib import Path

import pytest

from backend.services.pdf_export import build_pdf_export
from tests.conftest import make_sample_png


def test_build_pdf_export_pages_and_rgba(tmp_path: Path):
    out_dir = tmp_path / "job_pages"
    make_sample_png(out_dir / "01_home_light.png", size=(120, 80), mode="RGBA")
    make_sample_png(out_dir / "01_home_dark.png", size=(120, 80), mode="RGB")

    pdf_path = tmp_path / "pages.pdf"
    count = build_pdf_export(str(out_dir), str(pdf_path), layout="pages")
    assert count == 2
    data = pdf_path.read_bytes()
    assert data.startswith(b"%PDF-")
    assert len(data) > 500


def test_build_pdf_export_contact_paginates(tmp_path: Path):
    out_dir = tmp_path / "job_contact"
    for idx in range(1, 8):
        make_sample_png(out_dir / f"{idx:02d}_page_{idx}.png", size=(160, 240))

    pdf_path = tmp_path / "contact.pdf"
    count = build_pdf_export(str(out_dir), str(pdf_path), layout="contact", columns=2)
    assert count == 7
    data = pdf_path.read_bytes()
    assert data.startswith(b"%PDF-")
    assert data.count(b"/Type /Page\n") >= 2 or data.count(b"/Type/Page") >= 2


def test_build_pdf_export_errors(tmp_path: Path):
    empty_dir = tmp_path / "empty"
    empty_dir.mkdir()
    pdf_path = tmp_path / "out.pdf"

    with pytest.raises(ValueError, match="No screenshots"):
        build_pdf_export(str(empty_dir), str(pdf_path), layout="pages")

    with pytest.raises(ValueError, match="does not exist"):
        build_pdf_export(str(tmp_path / "missing"), str(pdf_path), layout="pages")

    with pytest.raises(ValueError, match="Unsupported PDF layout"):
        build_pdf_export(str(empty_dir), str(pdf_path), layout="poster")
