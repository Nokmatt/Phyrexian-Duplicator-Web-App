"""Lossless-source A4 card layout independent of UI and networking."""

from __future__ import annotations

import os
import tempfile
from collections.abc import Callable, Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any, cast

from PIL import Image, ImageOps, UnidentifiedImageError
from reportlab import rl_config
from reportlab.lib import utils
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfdoc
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


class _WrittenOnce(pdfdoc.PDFImageXObject):
    """Canvas.save formats each stream once. Do not retain a second copy."""

    def format(self, document: Any) -> bytes:
        stream: bytes = cast(Any, super()).format(document)
        self.streamContent = ""
        return stream


def _prepare(path: Path) -> _WrittenOnce:
    """Prepare a stream off the canvas thread, with the original drawImage key."""
    _validate_image(path)
    name: str = cast(Any, utils)._digester(f"{path}auto".encode())
    try:
        with Image.open(path) as image:
            if image.getexif().get(274, 1) in range(2, 9):
                with ImageOps.exif_transpose(image) as oriented:
                    return _WrittenOnce(name, ImageReader(oriented), mask="auto")
            if image.format == "JPEG":
                # Keep the DCT stream byte-for-byte, also for .img cache files.
                return _WrittenOnce(name, str(path), mask="auto")
            # getexif may already have loaded the PNG. Reuse its decoded pixels.
            return _WrittenOnce(name, ImageReader(image), mask="auto")
    except (OSError, ValueError, SyntaxError) as exc:
        raise ValueError("Impossible de lire l’image sélectionnée.") from exc


def _register(pdf: canvas.Canvas, image: Any) -> None:
    """Mirror ReportLab drawImage registration, including transparency masks."""
    document: Any = cast(Any, pdf)._doc
    key = document.getXObjectName(image.name)
    if key in document.idToObject:
        return
    set_objects = cast(Any, pdf)._setXObjects
    set_objects(image)
    document.Reference(image, key)
    document.addForm(image.name, image)
    mask = getattr(image, "_smask", None)
    if mask:
        mask_key = document.getXObjectName(mask.name)
        if mask_key in document.idToObject:
            image.smask = pdfdoc.PDFObjectReference(mask_key)
        else:
            set_objects(mask)
            image.smask = document.Reference(mask, mask_key)
        del image._smask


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
    workers = ThreadPoolExecutor(min(8, os.cpu_count() or 1), "pdf-image")
    try:
        pdf = canvas.Canvas(str(temporary), pagesize=A4, pageCompression=1, pdfVersion=(1, 6))
        pdf.setTitle("Phyrexian Duplicator")
        pdf.setViewerPreference("PrintScaling", "None")  # pyright: ignore[reportUnknownMemberType]
        completed = 0
        registered: set[Path] = set()
        for start in range(0, len(slots), 9):
            batch = slots[start:start + 9]
            # Bound outstanding work to one sheet. Only the publisher touches
            # the canvas, in the same order as the sequential exporter.
            if cancel:
                cancel()
            pending = {path: workers.submit(_prepare, path)
                       for path in dict.fromkeys(p for pair in batch for p in pair)
                       if path is not None and path not in registered}
            def source(path: Path, tasks: dict[Path, Future[_WrittenOnce]] = pending) -> str:
                if path not in registered:
                    _register(pdf, tasks[path].result())
                    registered.add(path)
                return str(path)
            for i, (front, _) in enumerate(batch):
                if cancel:
                    cancel()
                x, y = _position(i)
                pdf.drawImage(source(front), x, y, CARD_WIDTH, CARD_HEIGHT,  # pyright: ignore[reportUnknownMemberType]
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
                    pdf.drawImage(source(back), x, y, CARD_WIDTH, CARD_HEIGHT,  # pyright: ignore[reportUnknownMemberType]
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
        workers.shutdown(wait=True, cancel_futures=True)
        temporary.unlink(missing_ok=True)
    return output
