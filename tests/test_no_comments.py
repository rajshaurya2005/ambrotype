from __future__ import annotations

import io
import tokenize
from pathlib import Path

from backend.config import ASSETS_DIR, BACKEND_DIR, FRONTEND_DIR, REPO_ROOT
from backend.crawler import scripts as crawler_scripts
from tests.comment_scanner import MarkupCommentFinder, scan_css_comments, scan_js_comments


def _iter_python_files() -> list[Path]:
    files = [REPO_ROOT / "run.py"]
    files.extend(sorted(BACKEND_DIR.rglob("*.py")))
    files.extend(sorted((REPO_ROOT / "tests").rglob("*.py")))
    return [p for p in files if p.is_file() and "__pycache__" not in p.parts]


def test_python_files_have_no_comments():
    offenders: list[str] = []
    for path in _iter_python_files():
        source = path.read_text(encoding="utf-8")
        for token in tokenize.generate_tokens(io.StringIO(source).readline):
            if token.type == tokenize.COMMENT:
                rel = path.relative_to(REPO_ROOT)
                offenders.append(f"{rel}:{token.start[0]}: {token.string}")
    assert not offenders, "Comments found in Python files:\n" + "\n".join(offenders)


def test_javascript_files_have_no_comments():
    offenders: list[str] = []
    for path in sorted(FRONTEND_DIR.rglob("*.js")):
        source = path.read_text(encoding="utf-8")
        for line_no in scan_js_comments(source):
            rel = path.relative_to(REPO_ROOT)
            offenders.append(f"{rel}:{line_no}")
    assert not offenders, "Comments found in JavaScript files:\n" + "\n".join(offenders)


def test_embedded_crawler_js_has_no_comments():
    offenders: list[str] = []
    for attr in dir(crawler_scripts):
        if not attr.endswith("_JS"):
            continue
        value = getattr(crawler_scripts, attr)
        if not isinstance(value, str):
            continue
        for line_no in scan_js_comments(value):
            offenders.append(f"backend/crawler/scripts.py:{attr}:line {line_no}")
    assert not offenders, "Comments found in embedded crawler JS:\n" + "\n".join(offenders)


def test_css_files_have_no_comments():
    offenders: list[str] = []
    for path in sorted(FRONTEND_DIR.rglob("*.css")):
        source = path.read_text(encoding="utf-8")
        for line_no in scan_css_comments(source):
            rel = path.relative_to(REPO_ROOT)
            offenders.append(f"{rel}:{line_no}")
    assert not offenders, "Comments found in CSS files:\n" + "\n".join(offenders)


def test_html_and_svg_files_have_no_comments():
    offenders: list[str] = []
    markup_files = list(sorted(FRONTEND_DIR.rglob("*.html"))) + list(sorted(ASSETS_DIR.rglob("*.svg")))
    for path in markup_files:
        parser = MarkupCommentFinder()
        parser.feed(path.read_text(encoding="utf-8"))
        for line_no in parser.comment_lines:
            rel = path.relative_to(REPO_ROOT)
            offenders.append(f"{rel}:{line_no}")
    assert not offenders, "Comments found in HTML/SVG files:\n" + "\n".join(offenders)
