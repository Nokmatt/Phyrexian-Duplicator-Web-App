"""Regenerate desktop PDF render fixtures from an explicitly provided checkout.

Example: uv run python tools/generate_desktop_pdf_reference.py --desktop ../Phyrexian-Duplicator
Use the source revision recorded in tests/fixtures/desktop_pdf/README.md. Never use
real card art or user data. The command modifies the tracked reference images.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

import pypdfium2
from PIL import Image, ImageDraw

EXPECTED_DESKTOP_REVISION = "faa00fee06eacee7ddc82bedbb01c5ed51842dfc"

COLORS = {
    "front": (211, 10, 20),
    "alternate": (20, 210, 35),
    "back": (30, 45, 210),
    "token": (230, 200, 20),
}
DESKTOP_SCRIPT = """
import sys
from pathlib import Path
import gatherer
root = Path(sys.argv[1])
images = root / 'images'
copies = [['front.png', 'alternate.png'], ['alternate.png'], ['token.png']]
copies += [['front.png']] * 8
rows = [{'input_name': 'Carte', 'quantity': len(copies), 'image_files': copies[0],
         'copy_image_files': copies}]
mode = sys.argv[2]
output, message = gatherer.build_pdf(rows, images, root / f'{mode}.pdf', duplex=mode == 'duplex',
                                     card_back=images / 'back.png')
if output is None:
    raise RuntimeError(message)
"""


def make_images(directory: Path) -> dict[str, Path]:
    directory.mkdir(parents=True, exist_ok=True)
    files = {}
    for name, color in COLORS.items():
        path = directory / (name + ".png")
        with Image.new("RGB", (75, 105), color) as image:
            ImageDraw.Draw(image).rectangle((0, 0, 15, 20), fill="white")
            image.save(path)
        files[name] = path
    return files


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--desktop", required=True, type=Path)
    args = parser.parse_args()
    desktop = args.desktop.resolve(strict=True)
    if not (desktop / "gatherer.py").is_file():
        raise ValueError("Le dépôt desktop ne contient pas gatherer.py.")
    revision = subprocess.run(["git", "rev-parse", "HEAD"], cwd=desktop,
                              check=True, capture_output=True, text=True).stdout.strip()
    modified = subprocess.run(["git", "status", "--porcelain", "--", "gatherer.py"],
                              cwd=desktop, check=True, capture_output=True, text=True).stdout
    if revision != EXPECTED_DESKTOP_REVISION or modified.strip():
        raise ValueError("La référence exige le commit desktop documenté et gatherer.py inchangé.")
    target = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "desktop_pdf"
    target.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="phyrexian-desktop-reference-") as temp:
        root = Path(temp)
        make_images(root / "images")
        for mode, count, prefix in (("duplex", 4, "page"), ("simplex", 2, "simplex-page")):
            subprocess.run([sys.executable, "-c", DESKTOP_SCRIPT, str(root), mode],
                           cwd=desktop, check=True)
            document = pypdfium2.PdfDocument(root / f"{mode}.pdf")
            try:
                if len(document) != count:
                    raise ValueError("Nombre de pages desktop inattendu.")
                for index in range(len(document)):
                    page = document[index]
                    try:
                        bitmap = page.render(scale=1)
                        try:
                            bitmap.to_pil().convert("RGB").save(target / f"{prefix}-{index + 1}.png")
                        finally:
                            bitmap.close()
                    finally:
                        page.close()
            finally:
                document.close()
    print(f"Références enregistrées dans {target}")


if __name__ == "__main__":
    main()
