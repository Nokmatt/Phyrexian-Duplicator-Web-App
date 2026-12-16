"""Frozen main (8431188) reference, including actual PDF pixels and orientation."""
import json
from hashlib import sha256
from importlib import import_module
from io import BytesIO
from pathlib import Path
from typing import Any, cast
from unittest.mock import patch
from uuid import uuid4

import requests
from PIL import Image
from pypdf import PdfReader

from backend.app import preparation
from backend.app.export_api import _copies_locked  # pyright: ignore[reportPrivateUsage]
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job
from backend.app.pdf_export import build_pdf

REFERENCE = Path(__file__).parent / "fixtures" / "preparation_8431188.json"


def pixels(image: Image.Image) -> str:
    return sha256(image.convert("RGB").tobytes()).hexdigest()


def reference(root: Path) -> dict[str, Any]:
    cache = ImageCache(root)
    job = Job(uuid4())
    data: dict[str, bytes] = {}
    for i, face in enumerate(("front", "reverse", "jpeg", "token")):
        with Image.new("RGB", (105, 75) if face == "jpeg" else (75, 105), (i * 43, 13, 61)) as im:
            im.paste("white", (7, 5, 37, 45))
            buf = BytesIO()
            if face == "jpeg":
                exif = im.getexif()
                exif[274] = 6
                im.save(buf, "JPEG", exif=exif)
            else:
                im.save(buf, "PNG")
            data["https://cards.scryfall.io/" + face] = buf.getvalue()

    def serve(url: str, **kwargs: Any) -> requests.Response:
        resp = requests.Response()
        resp.status_code = 200
        resp.raw = BytesIO(data[url])
        return resp

    calls: set[tuple[str, str, str]] = set()

    class Catalog:
        def __init__(self, *_: Any) -> None:
            self.session = requests.Session()

        def print_by_id(self, card_id: str) -> None:
            # The fixture has a relation but no Gatherer token page. Scryfall supplies it.
            assert card_id == "T"

        def printings_for_language(self, name: str, language: str) -> list[dict[str, Any]]:
            calls.add(("G", name, language))
            if name == "JPEG" and language == "fr":
                return [{"name": name, "id": "G", "lang": language,
                         "image_uris": {"png": "https://cards.scryfall.io/jpeg"}}]
            return []

    def prints(name: str, lang: str, *_: Any, **kwargs: Any) -> list[dict[str, Any]]:
        calls.add(("S", name, lang))
        if lang == "fr" or name == "Absent":
            return []
        card: dict[str, Any] = {"id": name, "name": name, "lang": lang}
        if name == "Double":
            card["card_faces"] = [{"image_uris": {"png": "https://cards.scryfall.io/" + key,
                                                  "large": "https://cards.scryfall.io/wrong"}}
                                  for key in ("front", "reverse")]
        else:
            card["image_uris"] = {"png": "https://cards.scryfall.io/token"}
        return [card]

    def refs(_catalog: Any, selected: dict[str, Any], *_: Any) -> dict[str, Any]:
        return {"T": {"name": "Token", "id": "T"}} if selected["name"] == "Double" else {}

    with (patch.object(preparation.providers, "GathererCatalog", Catalog),
          patch.object(preparation.providers, "scryfall_printings_for_name", side_effect=prints),
          patch.object(preparation.providers, "scryfall_alternate_name", return_value=None),
          patch.object(preparation.providers, "related_token_refs", side_effect=refs),
          patch("backend.app.image_cache.validate_remote_url", return_value="192.0.2.1"),
          patch.object(requests.Session, "get", side_effect=serve)):
        preparation.prepare(job, "2 Double\n1 JPEG\n1 Absent", "text", {"fr", "en"}, True, root, cache)
        assert calls == {(s, n, lang) for s in ("S", "G") for lang in ("fr", "en")
                         for n in ("Double", "JPEG", "Absent", "Token")}
        images = [cache.get(url) for url in data]
        assert all(img.original.read_bytes() == raw for img, raw in zip(images, data.values(), strict=True))
        thumbs = [pixels(Image.open(BytesIO(cache.thumbnail(img, (50, 70))))) for img in images]
    entries = [e for e in job.entries if e["selected"]]
    path = build_pdf(_copies_locked(entries, job.assets), root / "test.pdf",
                     duplex=True, card_back=images[-1].original)
    pdfium = cast(Any, import_module("pypdfium2"))
    document = pdfium.PdfDocument(path)
    pages: list[Any] = []
    try:
        for i, page in enumerate(PdfReader(path).pages):
            raster = document[i]
            bitmap = raster.render(scale=300 / 72)
            try:
                pages.append([list(map(float, page.mediabox)), pixels(bitmap.to_pil()),
                              sorted(pixels(pic.image) for pic in cast(Any, page).images)])
            finally:
                bitmap.close()
                raster.close()
    finally:
        document.close()
    return {"preparation": sha256(json.dumps([job.entries, job.problems], sort_keys=True).encode()).hexdigest(),
            "originals": [sha256(raw).hexdigest() for raw in data.values()],
            "thumbnails": thumbs, "pages": pages}


def test_parallel_matches_sequential(tmp_path: Path) -> None:
    assert reference(tmp_path) == json.loads(REFERENCE.read_bytes())
