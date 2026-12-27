from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

from PIL import Image, ImageDraw, ImageFont, ImageOps

from backend.config import IMAGE_EXTENSIONS, normalize_pdf_layout
from backend.services.imaging import image_sort_key

MAX_STITCHED_WIDTH = 2400
MAX_STITCHED_HEIGHT = 4096
CONTACT_PAGE_WIDTH = 1240
CONTACT_PAGE_HEIGHT = 1754
CONTACT_MARGIN = 48
CONTACT_GAP = 28
CONTACT_LABEL_HEIGHT = 34
CONTACT_COLUMNS = 2
CONTACT_ROWS = 3
CONTACT_BG_COLOR = (248, 250, 252)
CONTACT_CARD_COLOR = (255, 255, 255)
CONTACT_BORDER_COLOR = (203, 213, 225)
CONTACT_TEXT_COLOR = (30, 41, 59)


def _to_rgb(img: Image.Image) -> Image.Image:
    if img.mode == "RGB":
        return img.copy()
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.split()[3])
        return background
    return img.convert("RGB")


def _collect_image_files(output_dir: str) -> list[Path]:
    base_dir = Path(output_dir)
    if not base_dir.is_dir():
        raise ValueError("Output directory does not exist.")
    files = [
        base_dir / name
        for name in os.listdir(base_dir)
        if name.lower().endswith(IMAGE_EXTENSIONS) and (base_dir / name).is_file()
    ]
    files.sort(key=lambda p: image_sort_key(p.name))
    return files


def _downscale_for_page(img: Image.Image) -> Image.Image:
    width, height = img.size
    if width <= MAX_STITCHED_WIDTH and height <= MAX_STITCHED_HEIGHT:
        return img
    scale = min(MAX_STITCHED_WIDTH / max(width, 1), MAX_STITCHED_HEIGHT / max(height, 1))
    new_size = (max(1, int(width * scale)), max(1, int(height * scale)))
    return img.resize(new_size, Image.Resampling.LANCZOS)


def _build_stitched_pages(files: list[Path]) -> list[Image.Image]:
    pages: list[Image.Image] = []
    for path in files:
        with Image.open(path) as raw:
            rgb = _to_rgb(raw)
        pages.append(_downscale_for_page(rgb))
    return pages


def _truncate_label(text: str, max_chars: int = 44) -> str:
    if len(text) <= max_chars:
        return text
    return text[: max_chars - 3] + "..."


def _render_contact_card(path: Path, cell_w: int, cell_h: int, font: ImageFont.ImageFont) -> Image.Image:
    card = Image.new("RGB", (cell_w, cell_h), CONTACT_CARD_COLOR)
    draw = ImageDraw.Draw(card)
    img_area_h = max(1, cell_h - CONTACT_LABEL_HEIGHT)

    with Image.open(path) as raw:
        rgb = _to_rgb(raw)
    thumb = ImageOps.fit(
        rgb,
        (cell_w - 2, img_area_h - 1),
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.0),
    )
    card.paste(thumb, (1, 1))

    draw.rectangle([0, 0, cell_w - 1, cell_h - 1], outline=CONTACT_BORDER_COLOR, width=1)
    draw.line([0, img_area_h, cell_w - 1, img_area_h], fill=CONTACT_BORDER_COLOR, width=1)

    label = _truncate_label(path.name)
    text_y = img_area_h + max(4, (CONTACT_LABEL_HEIGHT - 12) // 2)
    draw.text((10, text_y), label, fill=CONTACT_TEXT_COLOR, font=font)
    return card


def _build_contact_pages(files: list[Path], columns: int = CONTACT_COLUMNS) -> list[Image.Image]:
    cols = max(1, min(4, int(columns)))
    rows = CONTACT_ROWS
    per_page = cols * rows
    cell_w = (CONTACT_PAGE_WIDTH - 2 * CONTACT_MARGIN - (cols - 1) * CONTACT_GAP) // cols
    cell_h = (CONTACT_PAGE_HEIGHT - 2 * CONTACT_MARGIN - (rows - 1) * CONTACT_GAP) // rows
    font = ImageFont.load_default()

    pages: list[Image.Image] = []
    for start in range(0, len(files), per_page):
        sheet = Image.new("RGB", (CONTACT_PAGE_WIDTH, CONTACT_PAGE_HEIGHT), CONTACT_BG_COLOR)
        chunk = files[start : start + per_page]
        for idx, path in enumerate(chunk):
            col = idx % cols
            row = idx // cols
            x = CONTACT_MARGIN + col * (cell_w + CONTACT_GAP)
            y = CONTACT_MARGIN + row * (cell_h + CONTACT_GAP)
            card = _render_contact_card(path, cell_w, cell_h, font)
            sheet.paste(card, (x, y))
        pages.append(sheet)
    return pages


def build_pdf_export(
    output_dir: str,
    pdf_path: str,
    layout: Literal["pages", "contact"] = "pages",
    columns: int = CONTACT_COLUMNS,
) -> int:
    normalized_layout = normalize_pdf_layout(layout)
    files = _collect_image_files(output_dir)
    if not files:
        raise ValueError("No screenshots available to export as PDF.")

    pages = (
        _build_stitched_pages(files) if normalized_layout == "pages" else _build_contact_pages(files, columns)
    )
    try:
        first, rest = pages[0], pages[1:]
        first.save(
            pdf_path,
            "PDF",
            save_all=True,
            append_images=rest,
            resolution=150.0,
        )
    finally:
        for page in pages:
            page.close()
    return len(files)
