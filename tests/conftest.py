from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app import api
from backend.state import job_store


@pytest.fixture(autouse=True)
def clean_job_store():
    job_store.clear()
    yield
    job_store.clear()


@pytest.fixture(scope="session")
def api_client():
    with TestClient(api, base_url="http://127.0.0.1:8000") as client:
        yield client


def make_sample_png(
    path: Path,
    size: tuple[int, int] = (32, 24),
    color: tuple[int, ...] = (37, 99, 235, 255),
    mode: str = "RGBA",
) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new(mode, size, color)
    img.save(path, format="PNG")
    return path
