from __future__ import annotations

from html.parser import HTMLParser
from pathlib import Path

from backend.config import ASSETS_DIR, BACKEND_DIR, FRONTEND_DIR, REPO_ROOT

MAX_MODULE_LINES = 300


class _HtmlAuditParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.inline_handlers: list[tuple[int, str, str]] = []
        self.local_refs: list[str] = []
        self.module_scripts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = dict(attrs)
        line = self.getpos()[0]
        for key, _ in attrs:
            if key.lower().startswith("on"):
                self.inline_handlers.append((line, tag, key))
        if tag == "script" and attr_map.get("src"):
            src = attr_map["src"] or ""
            if attr_map.get("type") == "module":
                self.module_scripts.append(src)
            if not src.startswith(("http://", "https://", "data:")):
                self.local_refs.append(src)
        if tag in ("link", "img"):
            ref = attr_map.get("href") or attr_map.get("src") or ""
            if ref and not ref.startswith(("http://", "https://", "data:", "#")):
                self.local_refs.append(ref)


def _iter_code_modules() -> list[Path]:
    paths: list[Path] = [REPO_ROOT / "run.py"]
    paths.extend(sorted(BACKEND_DIR.rglob("*.py")))
    paths.extend(sorted((REPO_ROOT / "tests").rglob("*.py")))
    paths.extend(sorted(FRONTEND_DIR.rglob("*.js")))
    return [p for p in paths if p.is_file() and "__pycache__" not in p.parts]


def test_all_python_and_js_modules_under_line_budget():
    oversized: list[str] = []
    for path in _iter_code_modules():
        line_count = len(path.read_text(encoding="utf-8").splitlines())
        if line_count > MAX_MODULE_LINES:
            rel = path.relative_to(REPO_ROOT)
            oversized.append(f"{rel}: {line_count} lines (limit {MAX_MODULE_LINES})")
    assert not oversized, "Files exceed 300-line ceiling:\n" + "\n".join(oversized)


def test_index_html_has_no_inline_handlers_and_valid_local_assets():
    index_path = FRONTEND_DIR / "index.html"
    parser = _HtmlAuditParser()
    parser.feed(index_path.read_text(encoding="utf-8"))

    assert not parser.inline_handlers, f"Inline event handlers found: {parser.inline_handlers}"
    assert "js/main.js" in parser.module_scripts

    missing: list[str] = []
    for ref in parser.local_refs:
        if ref.startswith("/assets/"):
            target = ASSETS_DIR / ref.removeprefix("/assets/")
        elif ref.startswith("/"):
            target = FRONTEND_DIR / ref.lstrip("/")
        else:
            target = FRONTEND_DIR / ref
        if not target.is_file():
            missing.append(f"{ref} -> {target}")
    assert not missing, "Missing local frontend assets:\n" + "\n".join(missing)


def test_no_legacy_branding_remains():
    legacy_terms = ("screenshot pro", "screenshot-pro")
    offenders: list[str] = []
    candidates: list[Path] = [
        REPO_ROOT / "run.py",
        REPO_ROOT / "pyproject.toml",
        REPO_ROOT / "README.md",
        REPO_ROOT / "AGENTS.md",
        FRONTEND_DIR / "index.html",
        FRONTEND_DIR / "styles.css",
    ]
    candidates.extend(sorted(BACKEND_DIR.rglob("*.py")))
    candidates.extend(sorted(FRONTEND_DIR.rglob("*.js")))
    for path in candidates:
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8").lower()
        for term in legacy_terms:
            if term in text:
                offenders.append(f"{path.relative_to(REPO_ROOT)} contains '{term}'")
    assert not offenders, "Legacy branding found:\n" + "\n".join(offenders)
