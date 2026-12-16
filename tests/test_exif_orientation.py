"""EXIF orientation must agree between original, DPI, thumbnail and PDF."""

from io import BytesIO
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app import main
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job
from tests.test_preparation_api import wait_done


def photo() -> bytes:
    picture = Image.new("RGB", (1400, 1000), "white")
    picture.paste((235, 0, 0), (0, 0, 700, 500))
    exif = picture.getexif()
    exif[274] = 6
    buffer = BytesIO()
    picture.save(buffer, format="JPEG", quality=98, exif=exif)
    return buffer.getvalue()


def assert_preview(content: bytes) -> None:
    with Image.open(BytesIO(content)) as preview:
        assert preview.size == (300, 420)
        assert preview.convert("RGB").getpixel((225, 105)) == pytest.approx((235, 0, 0), abs=8)
        assert preview.convert("RGB").getpixel((75, 105)) == pytest.approx((255, 255, 255), abs=5)


def test_cache_calculates_oriented_dpi_and_preserves_original(tmp_path: Path) -> None:
    source = photo()
    cache = ImageCache(tmp_path)
    result = cache.store_custom(source)
    assert (result.width, result.height, result.dpi) == (1000, 1400, 400)
    assert_preview(cache.thumbnail(result, (300, 420)))
    assert result.original.read_bytes() == source


def test_custom_card_and_library_preview_match_pdf_orientation(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "saved"))
    source = photo()
    cache = ImageCache(tmp_path / "images")
    def empty_prepare(_job: Job, *_args: Any) -> None:
        pass

    with (patch.object(main, "prepare", side_effect=empty_prepare),
          patch.object(main, "images", cache), TestClient(main.app) as client):
        start = client.post("/api/preparations", json={"kind": "text", "source": "Island"})
        job = start.json()["job_id"]
        assert wait_done(client, job)["status"] == "complete"
        added = client.post(f"/api/preparations/{job}/custom-entry?name=Photo&card_type=Créature", content=source)
        assert added.status_code == 201
        entry = added.json()["entries"][0]
        face = entry["selected_images"][0]
        asset = face["asset_id"]
        assert (face["width_px"], face["height_px"], face["dpi"]) == (1000, 1400, 400)
        assert client.get(f"/api/preparations/{job}/images/{asset}").content == source
        assert_preview(client.get(f"/api/preparations/{job}/images/{asset}/thumbnail").content)
        selected = client.post(f"/api/preparations/{job}/entries/0/printings/custom:{asset}/images")
        assert selected.status_code == 200
        assert selected.json()["images"][0]["dpi"] == 400
        saved = client.post(f"/api/preparations/{job}/save", json={"name": "Photo", "cover_asset_id": asset})
        assert saved.status_code == 201
        assert_preview(client.get(f"/api/decks/{saved.json()['id']}/cover").content)
