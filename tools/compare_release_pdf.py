"""Opt-in comparison of v1.5.6 and web exports without any provider calls."""

import argparse
import hashlib
import json
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import pypdfium2 as pdfium
from PIL import Image, ImageDraw

from backend.app.pdf_export import CardCopy, build_pdf

# GitHub release v1.5.6 / Phyrexian-Duplicator-v1.5.6-windows.exe
RELEASE_SHA256 = "5bcca527f149dc923a33ca00a973d4c8909ce758786f6f4012ff0f7c703a84f8"


def art(root: Path, index: int) -> Path:
    path = root / f"card-{index}.png"
    with Image.new("RGB", (750, 1050), (12, 21, 33 + index * 9)) as image:
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, 0, 47, 130), fill="red")
        draw.text((132, 79), f"Card #{index}", fill="white", font_size=54)
        image.save(path)
    return path


def raster(path: Path, dpi: int) -> list[str]:
    digests = []
    pdf = pdfium.PdfDocument(path)
    try:
        for i in range(len(pdf)):
            page = pdf[i]
            bitmap = page.render(scale=dpi / 72)
            try:
                digests.append(hashlib.sha256(bitmap.buffer).hexdigest())
            finally:
                bitmap.close()
                page.close()
    finally:
        pdf.close()
    return digests


def compare(exe: Path, root: Path, n: int, duplex: bool) -> None:
    paths = [art(root, i) for i in range(n)]
    back = art(root, 20)
    rows = [{"input_name": "Test", "board": "mainboard", "quantity": n}]
    printings = {str(i): {"name": "Test", "id": str(i), "lang": "fr",
                 "image_uris": {"png": p.as_uri()}} for i, p in enumerate(paths)}
    selections = {"card_copies": {"0": list(printings)}, "printings": printings}
    windows = root / f"windows-{n}-{duplex}.pdf"
    (root / "deck.json").write_text(json.dumps(rows), encoding="utf-8")
    (root / "editions.json").write_text(json.dumps(selections), encoding="utf-8")
    command = [exe, "--generate-pdf", "--prepared-deck", root / "deck.json", "--out", root,
               "--selections", root / "editions.json", "--pdf-path", windows]
    if duplex:
        command.extend(["--duplex", "--custom-card-back", back])
    result = subprocess.run(command, cwd=root, env=dict(os.environ, PHYREXIAN_DATA_DIR=str(root)),
                            capture_output=True, check=False, timeout=90, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode or not windows.is_file():
        raise RuntimeError((result.stderr or result.stdout)[-700:].decode("utf-8", "replace"))
    web = build_pdf([CardCopy("Test", (p,)) for p in paths], root / f"web-{n}-{duplex}.pdf",
                    duplex=duplex, card_back=back if duplex else None)
    for dpi in (72, 300):
        reference = raster(windows, dpi)
        assert len(reference) == (n + 8) // 9 * (2 if duplex else 1)
        assert reference == raster(web, dpi), (n, duplex, dpi)
    print(f"{n} cards duplex={duplex}: {len(reference)} identical pages, 72 and 300 DPI", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("executable", type=Path)
    exe = parser.parse_args().executable.resolve(strict=True)
    if hashlib.sha256(exe.read_bytes()).hexdigest() != RELEASE_SHA256:
        parser.error("Expected the published Windows v1.5.6 executable.")
    with TemporaryDirectory() as work:
        for n in (1, 8, 9, 10, 19):
            for duplex in (False, True):
                compare(exe, Path(work), n, duplex)
