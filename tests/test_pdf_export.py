"""Physical layout and image fidelity regressions, entirely offline."""

from pathlib import Path
from typing import Any, cast

import pytest
from PIL import Image
from pypdf import PdfReader
from reportlab.lib.pagesizes import A4

from backend.app.pdf_export import CARD_GAP, CARD_HEIGHT, CARD_WIDTH, CardCopy, build_pdf


def original(path: Path, color: tuple[int, int, int]) -> Path:
    # Distinct colours let us detect wrong editions and front/back swaps.
    Image.new("RGB", (40, 56), color).save(path, format="PNG")
    return path


def transforms(page: Any) -> list[tuple[float, ...]]:
    """Find image transforms; clip and crop-mark operations are not image draws."""
    result: list[tuple[float, ...]] = []
    matrix: tuple[float, ...] | None = None
    for operands, operator in page.get_contents().operations:
        if operator == b"cm":
            matrix = tuple(float(value) for value in operands)
        elif operator == b"Do" and matrix is not None:
            result.append(matrix)
    return result


def image_colors(page: Any) -> list[tuple[int, int, int]]:
    """Resolve each painted XObject, including duplicates, in paint order."""
    result: list[tuple[int, int, int]] = []
    resources = page["/Resources"]["/XObject"]
    for operands, operator in page.get_contents().operations:
        if operator == b"Do":
            obj = resources[operands[0]].get_object()
            raw = obj.get_data()
            result.append(tuple(raw[:3]))
    return result


def test_a4_full_size_copies_and_selected_faces(tmp_path: Path) -> None:
    red = original(tmp_path / "red.img", (255, 0, 0))
    blue = original(tmp_path / "blue.img", (0, 0, 255))
    green = original(tmp_path / "green.img", (0, 255, 0))
    copies = [CardCopy("a", (red, blue)), CardCopy("b", (green,))] + [CardCopy("a", (red,))] * 8
    progress: list[tuple[int, int]] = []
    output = build_pdf(copies, tmp_path / "deck.pdf", progress=lambda a, b: progress.append((a, b)))
    reader = PdfReader(output)
    assert len(reader.pages) == 2 and progress == [(1, 2), (2, 2)]
    assert float(reader.pages[0].mediabox.width) == pytest.approx(A4[0], abs=0.01)
    assert float(reader.pages[0].mediabox.height) == pytest.approx(A4[1], abs=0.01)
    assert cast(Any, reader.trailer["/Root"])["/ViewerPreferences"]["/PrintScaling"] == "/None"
    matrix = transforms(reader.pages[0])
    assert len(matrix) == 9
    assert matrix[0][:4] == pytest.approx((CARD_WIDTH, 0, 0, CARD_HEIGHT))
    assert matrix[1][4] - matrix[0][4] == pytest.approx(CARD_WIDTH + CARD_GAP)
    assert matrix[0][5] - matrix[3][5] == pytest.approx(CARD_HEIGHT + CARD_GAP)
    assert image_colors(reader.pages[0])[:3] == [(255, 0, 0), (0, 0, 255), (0, 255, 0)]
    for obj_ref in cast(Any, reader.pages[0])["/Resources"]["/XObject"].values():
        obj = obj_ref.get_object()
        assert (obj["/Width"], obj["/Height"]) == (40, 56)
    assert len(transforms(reader.pages[1])) == 2


def test_duplex_mirrors_columns_and_uses_selected_reverse_face(tmp_path: Path) -> None:
    front = original(tmp_path / "front.png", (250, 0, 0))
    alternate = original(tmp_path / "alternate.png", (0, 250, 0))
    back = original(tmp_path / "back.png", (0, 0, 250))
    copies = [CardCopy("double", (front, alternate)), CardCopy("simple", (front,))]
    output = build_pdf(copies, tmp_path / "duplex.pdf", duplex=True, card_back=back)
    reader = PdfReader(output)
    assert len(reader.pages) == 2
    fronts, backs = transforms(reader.pages[0]), transforms(reader.pages[1])
    assert len(fronts) == len(backs) == 2
    for first, second in zip(fronts, backs, strict=True):
        assert first[4] + second[4] + CARD_WIDTH == pytest.approx(A4[0], abs=0.001)
        assert first[5] == pytest.approx(second[5])
    assert image_colors(reader.pages[1]) == [(0, 250, 0), (0, 0, 250)]


def test_missing_or_corrupted_image_never_creates_incomplete_pdf(tmp_path: Path) -> None:
    good = original(tmp_path / "good.png", (0, 0, 0))
    target = tmp_path / "keep.pdf"
    target.write_bytes(b"existing")
    with pytest.raises(ValueError):
        build_pdf([CardCopy("missing", (good, tmp_path / "absent"))], target)
    assert target.read_bytes() == b"existing"
    with pytest.raises(ValueError, match="dos"):
        build_pdf([CardCopy("simple", (good,))], target, duplex=True)
    assert not list(tmp_path.glob(".pdf-export-*.tmp"))


def test_cancellation_leaves_no_pdf_or_temporary_file(tmp_path: Path) -> None:
    good = original(tmp_path / "good.png", (0, 0, 0))
    target = tmp_path / "result.pdf"
    calls = 0
    def cancel() -> None:
        nonlocal calls
        calls += 1
        if calls > 2:
            raise RuntimeError("cancelled")
    with pytest.raises(RuntimeError, match="cancelled"):
        build_pdf([CardCopy("simple", (good,))] * 5, target, cancel=cancel)
    assert not target.exists()
    assert not list(tmp_path.glob(".pdf-export-*.tmp"))


def test_jpeg_original_bytes_are_embedded_without_lossy_recompression(tmp_path: Path) -> None:
    source = tmp_path / "photo.jpg"
    Image.new("RGB", (90, 126), (128, 25, 17)).save(source, quality=95)
    pdf = build_pdf([CardCopy("JPEG", (source,))], tmp_path / "deck.pdf")
    embedded = PdfReader(pdf).pages[0].images[0]
    assert embedded.data == source.read_bytes()
    assert cast(Any, embedded).image.size == (90, 126)

def test_commander_sized_deck_preserves_each_face_and_duplex_slot(tmp_path: Path) -> None:
    # Exercise multiple physical sheets, including an incomplete final sheet.
    front = original(tmp_path / "front.png", (240, 0, 0))
    alternate = original(tmp_path / "alternate.png", (0, 240, 0))
    back = original(tmp_path / "back.png", (0, 0, 240))
    copies = [CardCopy(str(index), (front, alternate) if index % 10 == 0 else (front,))
              for index in range(100)]
    reader = PdfReader(build_pdf(copies, tmp_path / "hundred.pdf", duplex=True, card_back=back))
    assert len(reader.pages) == 24
    seen = 0
    for number in range(0, len(reader.pages), 2):
        fronts, backs = transforms(reader.pages[number]), transforms(reader.pages[number + 1])
        assert len(fronts) == len(backs)
        seen += len(fronts)
        for recto, verso in zip(fronts, backs, strict=True):
            assert recto[4] + verso[4] + CARD_WIDTH == pytest.approx(A4[0], abs=0.001)
            assert recto[5] == pytest.approx(verso[5])
    assert seen == 100


def test_duplex_raster_preserves_pixels_and_mirrored_alignment(tmp_path: Path) -> None:
    """Render a patterned front and back to verify placement and orientation."""
    from importlib import import_module

    pdfium = cast(Any, import_module("pypdfium2"))

    front = tmp_path / "front.png"
    back = tmp_path / "back.png"
    for path, colors in ((front, ((230, 10, 20), (10, 220, 30))),
                         (back, ((30, 40, 220), (220, 210, 10)))):
        image = Image.new("RGB", (250, 350), colors[0])
        image.paste(colors[1], (125, 0, 250, 350))
        image.save(path)
    result = build_pdf([CardCopy("pattern", (front,))], tmp_path / "deck.pdf",
                       duplex=True, card_back=back)
    document = pdfium.PdfDocument(result)
    try:
        # Render two pixels per PDF point; sample far from edges and cut marks.
        first = cast(Image.Image, document[0].render(scale=2).to_pil()).convert("RGB")
        second = cast(Image.Image, document[1].render(scale=2).to_pil()).convert("RGB")
        page_width, page_height = A4
        x = (page_width - (3 * CARD_WIDTH + 2 * CARD_GAP)) / 2
        y = (page_height - (3 * CARD_HEIGHT + 2 * CARD_GAP)) / 2
        for bitmap, slot_x, colors in ((first, x, ((230, 10, 20), (10, 220, 30))),
                                       (second, page_width - x - CARD_WIDTH,
                                        ((30, 40, 220), (220, 210, 10)))):
            y_px = round((y + CARD_HEIGHT / 2) * 2)
            for fraction, color in zip((.25, .75), colors, strict=True):
                x_px = round((slot_x + CARD_WIDTH * fraction) * 2)
                actual = bitmap.getpixel((x_px, y_px))
                assert actual == pytest.approx(color, abs=2)
    finally:
        document.close()

def test_exif_orientation_is_honored_without_modifying_original(tmp_path: Path) -> None:
    """The printed image must match how browsers display EXIF-oriented photos."""
    from importlib import import_module

    pdfium = cast(Any, import_module("pypdfium2"))
    source = tmp_path / "camera.jpg"
    picture = Image.new("RGB", (140, 100), "white")
    picture.paste((235, 0, 0), (0, 0, 70, 50))
    exif = picture.getexif()
    exif[274] = 6  # Landscape pixels displayed as portrait after clockwise rotation.
    picture.save(source, quality=98, exif=exif)
    unchanged = source.read_bytes()
    pdf = build_pdf([CardCopy("Photo", (source,))], tmp_path / "card.pdf")
    assert source.read_bytes() == unchanged
    document = pdfium.PdfDocument(pdf)
    try:
        bitmap = cast(Image.Image, document[0].render(scale=2).to_pil()).convert("RGB")
        x = (A4[0] - (3 * CARD_WIDTH + 2 * CARD_GAP)) / 2
        y = (A4[1] - (3 * CARD_HEIGHT + 2 * CARD_GAP)) / 2
        top_left = bitmap.getpixel((round((x + CARD_WIDTH * .25) * 2),
                                    round((y + CARD_HEIGHT * .25) * 2)))
        top_right = bitmap.getpixel((round((x + CARD_WIDTH * .75) * 2),
                                     round((y + CARD_HEIGHT * .25) * 2)))
        assert top_left == pytest.approx((255, 255, 255), abs=5)
        assert top_right == pytest.approx((235, 0, 0), abs=8)
    finally:
        document.close()
