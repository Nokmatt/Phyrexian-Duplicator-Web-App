"""Lossless-source A4 card layout independent of UI and networking."""

from __future__ import annotations

import os
import tempfile
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError
from reportlab import rl_config
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

# Les JPEG sont intégrés tels quels, sans recompression. Le filtre ASCII85 appliqué par défaut
# par reportlab gonfle ces flux de 25 % et ralentit l'export de 4 à 100 fois, sans aucun effet
# sur le rendu : les flux binaires sont la norme pour un PDF.
rl_config.useA85 = 0

CARD_WIDTH = 180.0  # 63.5 mm at 72 points/inch
CARD_HEIGHT = 252.0  # 88.9 mm at 72 points/inch
CARD_GAP = 1.44  # 0.508 mm


@dataclass(frozen=True)
class CardCopy:
    """One physical copy with its explicitly selected printable face(s), in order."""
    name: str
    faces: tuple[Path, ...]


def _position(index: int, *, mirrored: bool = False) -> tuple[float, float]:
    page_width, page_height = A4
    x0 = (page_width - (3 * CARD_WIDTH + 2 * CARD_GAP)) / 2
    y0 = (page_height - (3 * CARD_HEIGHT + 2 * CARD_GAP)) / 2
    col, row = index % 3, index // 3
    x = x0 + col * (CARD_WIDTH + CARD_GAP)
    y = page_height - y0 - CARD_HEIGHT - row * (CARD_HEIGHT + CARD_GAP)
    if mirrored:
        x = page_width - x - CARD_WIDTH
    return x, y


def _validate_image(path: Path) -> None:
    try:
        with Image.open(path) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("Format d’image non pris en charge.")
            if image.width < 1 or image.height < 1 or image.width * image.height > 40_000_000:
                raise ValueError("Dimensions d’image invalides.")
            image.verify()
    except (OSError, UnidentifiedImageError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValueError("Une image sélectionnée est absente ou illisible.") from exc


def _image_source(path: Path) -> str | ImageReader:
    """Honor camera orientation without scaling or rewriting original pixels.

    Keep ordinary files on ReportLab's direct path, preserving JPEG embedding.
    Only EXIF-oriented files are losslessly rotated/flipped after decoding.
    """
    try:
        with Image.open(path) as image:
            if image.getexif().get(274, 1) not in range(2, 9):
                return str(path)
            oriented = ImageOps.exif_transpose(image)
            oriented.load()
            return ImageReader(oriented)  # pyright: ignore[reportUnknownArgumentType]
    except (OSError, ValueError, SyntaxError) as exc:
        raise ValueError("Impossible de lire l’orientation d’une image sélectionnée.") from exc


def _marks(pdf: canvas.Canvas, index: int, page_count: int, x: float, y: float) -> None:
    col, row = index % 3, index // 3
    pdf.setStrokeGray(.25)
    pdf.setLineWidth(.35)
    mark = 5
    if col == 0:
        pdf.line(x - mark, y, x - 1, y)
        pdf.line(x - mark, y + CARD_HEIGHT, x - 1, y + CARD_HEIGHT)
    if col == 2 or index == page_count - 1:
        pdf.line(x + CARD_WIDTH + 1, y, x + CARD_WIDTH + mark, y)
        pdf.line(x + CARD_WIDTH + 1, y + CARD_HEIGHT, x + CARD_WIDTH + mark, y + CARD_HEIGHT)
    if row == 0:
        pdf.line(x, y + CARD_HEIGHT + 1, x, y + CARD_HEIGHT + mark)
        pdf.line(x + CARD_WIDTH, y + CARD_HEIGHT + 1, x + CARD_WIDTH, y + CARD_HEIGHT + mark)
    if index + 3 >= page_count:
        pdf.line(x, y - mark, x, y - 1)
        pdf.line(x + CARD_WIDTH, y - mark, x + CARD_WIDTH, y - 1)


def build_pdf(
    copies: Sequence[CardCopy], output: Path, *, duplex: bool = False,
    card_back: Path | None = None, progress: Callable[[int, int], None] | None = None,
    cancel: Callable[[], None] | None = None,
) -> Path:
    """Build from validated original files, atomically publishing only a complete PDF.

    Simplex prints each selected face independently. Duplex pairs two selected
    faces, or uses the supplied common card back for a single selected face.
    `cancel` raises when cancellation is requested; the temporary file is removed.
    """
    if not copies:
        raise ValueError("Aucune carte à imprimer.")
    for copy in copies:
        if not copy.faces or len(copy.faces) > 2:
            raise ValueError(f"Faces absentes ou invalides pour {copy.name}.")
        if duplex and len(copy.faces) == 1 and card_back is None:
            raise ValueError("Un dos de carte est requis pour le recto verso.")

    originals = {path for copy in copies for path in copy.faces}
    if duplex and any(len(copy.faces) == 1 for copy in copies):
        assert card_back is not None
        originals.add(card_back)
    for path in originals:
        if cancel:
            cancel()
        _validate_image(path)

    # Resolve orientation once per original; the originals themselves remain unchanged.
    image_sources = {path: _image_source(path) for path in originals}

    # Normalize to physical slots only after validation; do not mutate selections.
    slots: list[tuple[Path, Path | None]] = []
    for copy in copies:
        if duplex:
            slots.append((copy.faces[0], copy.faces[1] if len(copy.faces) == 2 else card_back))
        else:
            slots.extend((face, None) for face in copy.faces)
    sheets = (len(slots) + 8) // 9
    pages = sheets * (2 if duplex else 1)
    output.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=".pdf-export-", suffix=".tmp", dir=output.parent)
    os.close(fd)
    temporary = Path(temp_name)
    try:
        pdf = canvas.Canvas(str(temporary), pagesize=A4, pageCompression=1, pdfVersion=(1, 6))
        pdf.setTitle("Phyrexian Duplicator")
        pdf.setViewerPreference("PrintScaling", "None")  # pyright: ignore[reportUnknownMemberType]
        completed = 0
        for start in range(0, len(slots), 9):
            batch = slots[start:start + 9]
            for i, (front, _) in enumerate(batch):
                if cancel:
                    cancel()
                x, y = _position(i)
                pdf.drawImage(image_sources[front], x, y, CARD_WIDTH, CARD_HEIGHT,  # pyright: ignore[reportUnknownMemberType]
                              preserveAspectRatio=False, mask="auto")
                _marks(pdf, i, len(batch), x, y)
            pdf.showPage()
            completed += 1
            if progress:
                progress(completed, pages)
            if duplex:
                for i, (_, back) in enumerate(batch):
                    if cancel:
                        cancel()
                    assert back is not None
                    x, y = _position(i, mirrored=True)
                    pdf.drawImage(image_sources[back], x, y, CARD_WIDTH, CARD_HEIGHT,  # pyright: ignore[reportUnknownMemberType]
                                  preserveAspectRatio=False, mask="auto")
                pdf.showPage()
                completed += 1
                if progress:
                    progress(completed, pages)
        if cancel:
            cancel()
        pdf.save()
        if cancel:
            cancel()
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    return output
