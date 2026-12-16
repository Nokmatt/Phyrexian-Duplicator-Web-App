"""Offline desktop v1 ZIP -> local browser -> portable ZIP -> fresh server -> PDF."""
import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZipFile

import requests

from backend.app.pdf_export import CardCopy, build_pdf
from tools.browser_parity import BROWSER, REPORTS, serve
from tools.compare_release_pdf import art, raster


def fixture(root: Path, desktop: Path | None) -> Path:
    paths = [art(root, i) for i in range(6)]
    uris = [{"png": path.as_uri()} for path in paths]
    commander, first, last, token = [
        {"id": name, "name": name, "lang": "en", "image_uris": uri}
        for name, uri in zip(("Leader", "A", "B", "Treasure"), uris[:4], strict=True)
    ]
    token["card_faces"] = [{"image_uris": uri} for uri in uris[3:5]]
    token.pop("image_uris")
    cards = [{"name": "Leader", "quantity": 1, "board": "commanders",
              "candidates": [commander], "selected": commander},
             {"name": "Island", "quantity": 6, "candidates": [first, last],
              "selected": first, "copy_printing_ids": ["A"] * 5 + ["B"]}]
    tokens = [{"name": "Treasure", "quantity": 3, "candidates": [token],
               "selected": token, "face_mode": "back"}]
    rows = [{"input_name": c["name"], "quantity": c["quantity"]} for c in cards]
    doc = {"source": "", "url": "", "output": "", "pdf_name": "", "auto_pdf_name": "",
           "duplex": True, "custom_back": uris[-1]["png"],
           "deck": {"cards": cards, "rows": rows, "tokens": tokens,
                    "languages": ["en", "fr"], "include_tokens": True}}
    target = root / "deck.json"
    if desktop:
        sys.path.insert(0, str(desktop.resolve()))
        from src.app.deck_session import load_session, save_session

        save_session(target, doc)
        # Windows restores local URIs from the copied assets directory.
        relocated = json.dumps(doc["deck"])
        for path in paths:
            key = hashlib.sha256(path.read_bytes()).hexdigest() + ".png"
            relocated = relocated.replace(path.as_uri(), (root / "deck_assets" / key).as_uri())
        assert load_session(target)["deck"] == json.loads(relocated)
    else:
        text = json.dumps({"version": 1, **doc})
        (root / "deck_assets").mkdir()
        for path in paths:
            data = path.read_bytes()
            key = hashlib.sha256(data).hexdigest() + ".png"
            (root / "deck_assets" / key).write_bytes(data)
            text = text.replace(path.as_uri(), "custom-asset:" + key)
        target.write_text(text, encoding="utf-8")
    with ZipFile(root / "desktop.zip", "w") as archive:
        archive.write(target, target.name)
        for path in (root / "deck_assets").iterdir():
            archive.write(path, "deck_assets/" + path.name)
    order = [0, 1, 1, 1, 1, 1, 2, 4, 4, 4]
    return build_pdf([CardCopy("Test", (paths[i],)) for i in order],
                     root / "expected.pdf", duplex=True, card_back=paths[-1])


def stage(root: Path, phase: str, archive: Path) -> None:
    with serve(root) as (app, url), patch.object(requests.Session, "send",
                                                side_effect=AssertionError("Unexpected provider call")) as network:
        orphan = app.state.image_cache.root / "originals" / ("a" * 64 + ".img")
        orphan.parent.mkdir(parents=True, exist_ok=True)
        with orphan.open("xb") as file:
            file.write(b"disposable")
        subprocess.run(["node", str(BROWSER), url, root, archive, phase], check=True, timeout=100)
        network.assert_not_called()
        assert not orphan.exists()


def check(desktop: Path | None) -> None:
    REPORTS.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=REPORTS) as tmp:
        base = Path(tmp).resolve()
        expected = raster(fixture(base, desktop), 300)
        assert len(expected) == 4
        source = base / "desktop.zip"
        for phase in ("desktop", "portable"):
            root = base / phase
            root.mkdir()
            original = source.read_bytes()
            subprocess.run([sys.executable, "-m", "tools.browser_migration",
                            "--stage", root, phase, source], check=True, timeout=125)
            assert source.read_bytes() == original
            assert raster(root / "printed.pdf", 300) == expected
            print(f"{phase}: original ZIP intact, 10 faces and mirrored backs identical at 300 DPI")
            source = root / "handoff.zip"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--desktop", type=Path, help="Trusted, extracted v1.5.6 sources")
    parser.add_argument("--stage", nargs=3, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.stage:
        stage(Path(args.stage[0]), args.stage[1], Path(args.stage[2]))
    else:
        check(args.desktop)
