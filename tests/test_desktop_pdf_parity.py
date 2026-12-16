"""Portable web/desktop PDF parity using offline, synthetic artwork."""

from importlib import import_module
from pathlib import Path
from typing import Any, cast

import pytest
from PIL import Image, ImageChops
from pypdf import PdfReader

from backend.app.pdf_export import CardCopy, build_pdf
from tools.generate_desktop_pdf_reference import make_images

REFERENCE = Path(__file__).parent / "fixtures" / "desktop_pdf"


def test_duplex_matches_desktop_reference_across_two_sheets(tmp_path: Path) -> None:
    """Keep physical slots, selected faces, custom back, tokens and crop marks aligned."""
    images = make_images(tmp_path / "images")
    copies = [
        CardCopy("Double face", (images["front"], images["alternate"])),
        CardCopy("Autre édition", (images["alternate"],)),
        CardCopy("Jeton", (images["token"],)),
        *[CardCopy(str(index), (images["front"],)) for index in range(8)],
    ]
    output = build_pdf(copies, tmp_path / "web.pdf", duplex=True, card_back=images["back"])
    pages = PdfReader(output).pages
    assert len(pages) == 4
    expected_slots = (9, 9, 2, 2)
    expected_faces = (
        ["front", "alternate", "token", *["front"] * 6],
        ["alternate", *["back"] * 8],
        ["front", "front"],
        ["back", "back"],
    )
    pdfium = cast(Any, import_module("pypdfium2"))
    document = pdfium.PdfDocument(output)
    try:
        for index, (page, count, names) in enumerate(zip(pages, expected_slots,
                                                          expected_faces, strict=True)):
            assert float(page.mediabox.width) == pytest.approx(595.2756, abs=0.001)
            assert float(page.mediabox.height) == pytest.approx(841.8898, abs=0.001)
            resources = cast(Any, page)["/Resources"]["/XObject"]
            images_drawn = [resources[operands[0]].get_object()
                            for operands, operation in cast(Any, page).get_contents().operations
                            if operation == b"Do"]
            assert len(images_drawn) == count
            for image, name in zip(images_drawn, names, strict=True):
                assert (image["/Width"], image["/Height"]) == (75, 105)
                with Image.open(images[name]) as original:
                    assert image.get_data() == original.convert("RGB").tobytes()

            raster_page = document[index]
            try:
                bitmap = raster_page.render(scale=1)
                try:
                    actual = cast(Image.Image, bitmap.to_pil()).convert("RGB")
                finally:
                    bitmap.close()
            finally:
                raster_page.close()
            with actual, Image.open(REFERENCE / f"page-{index + 1}.png") as reference:
                assert actual.size == reference.size
                # Allow small platform rasterizer variation at edges, but not shifted
                # images, missing crop marks, wrong faces or changed broad areas.
                delta = ImageChops.difference(actual, reference.convert("RGB"))
                with delta, delta.convert("L") as gray:
                    histogram = gray.histogram()
                    differences = sum(histogram[4:])
                    assert differences <= actual.width * actual.height * 0.001
    finally:
        document.close()


def test_simplex_matches_desktop_reference_and_preserves_each_face(tmp_path: Path) -> None:
    """Recto seul : chaque face retenue occupe une case, dans son ordre d’origine."""
    images = make_images(tmp_path / "images")
    copies = [CardCopy("Double face", (images["front"], images["alternate"])),
              CardCopy("Autre édition", (images["alternate"],)),
              CardCopy("Jeton", (images["token"],)),
              *[CardCopy(str(index), (images["front"],)) for index in range(8)]]
    output = build_pdf(copies, tmp_path / "web-simplex.pdf")
    pages = PdfReader(output).pages
    assert len(pages) == 2
    expected_faces = (["front", "alternate", "alternate", "token", *["front"] * 5],
                      ["front", "front", "front"])
    pdfium = cast(Any, import_module("pypdfium2"))
    document = pdfium.PdfDocument(output)
    try:
        for index, (page, names) in enumerate(zip(pages, expected_faces, strict=True)):
            assert float(page.mediabox.width) == pytest.approx(595.2756, abs=0.001)
            assert float(page.mediabox.height) == pytest.approx(841.8898, abs=0.001)
            resources = cast(Any, page)["/Resources"]["/XObject"]
            images_drawn = [resources[operands[0]].get_object()
                            for operands, operation in cast(Any, page).get_contents().operations
                            if operation == b"Do"]
            assert len(images_drawn) == len(names)
            for image, name in zip(images_drawn, names, strict=True):
                assert (image["/Width"], image["/Height"]) == (75, 105)
                with Image.open(images[name]) as original:
                    assert image.get_data() == original.convert("RGB").tobytes()
            raster_page = document[index]
            try:
                bitmap = raster_page.render(scale=1)
                try:
                    actual = cast(Image.Image, bitmap.to_pil()).convert("RGB")
                finally:
                    bitmap.close()
            finally:
                raster_page.close()
            with actual, Image.open(REFERENCE / f"simplex-page-{index + 1}.png") as reference:
                assert actual.size == reference.size
                delta = ImageChops.difference(actual, reference.convert("RGB"))
                with delta, delta.convert("L") as gray:
                    assert sum(gray.histogram()[4:]) <= actual.width * actual.height * 0.001
    finally:
        document.close()
