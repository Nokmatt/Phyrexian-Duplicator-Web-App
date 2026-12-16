from __future__ import annotations

from io import BytesIO
from pathlib import Path
from time import monotonic, sleep
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from backend.app import main
from backend.app.image_cache import CachedImage


class FakeCatalog:
    def __init__(self, _cache: Path, _logger: Any) -> None:
        import requests
        self.session = requests.Session()

    def printings_for_language(self, name: str, language: str) -> list[dict[str, Any]]:
        if language != "fr":
            return []
        return [
            {"id": "fr-1", "name": name, "lang": "fr", "released_at": "2025-01-01",
             "image_uris": {"png": "https://cards.scryfall.io/fr.png"}, "all_parts": []},
            {"id": "fr-2", "name": name, "lang": "fr", "released_at": "2024-01-01",
             "card_faces": [
                 {"image_uris": {"png": "https://cards.scryfall.io/front.png"}},
                 {"image_uris": {"png": "https://cards.scryfall.io/back.png"}},
             ]},
        ]

    def related_token_refs(self, _card: Any, _candidates: Any) -> dict[str, Any]:
        return {}


def wait_done(client: TestClient, job_id: str) -> dict[str, Any]:
    deadline = monotonic() + 5
    while monotonic() < deadline:
        result: dict[str, Any] = client.get(f"/api/preparations/{job_id}").json()
        if result["status"] in {"complete", "failed", "cancelled"}:
            return result
        sleep(0.01)
    raise AssertionError("Préparation non terminée")


def test_prepare_cache_preview_resume_and_custom_image(tmp_path: Path) -> None:
    image = tmp_path / "card.png"
    with Image.new("RGB", (750, 1050), "blue") as card:
        card.putpixel((0, 0), (0, 0, 0))
        card.save(image)
    cached = CachedImage(image, 750, 1050, 300.0, "PNG")
    payload = {"kind": "text", "source": "2 Island", "languages": ["fr", "en"],
               "include_tokens": False}
    with (patch("backend.app.preparation.providers.GathererCatalog", FakeCatalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", return_value=[]),
          patch.object(main.images, "get", return_value=cached),
          patch.object(main, "cache", tmp_path / "cache"),
          TestClient(main.app) as client):
        response = client.post("/api/preparations", json=payload)
        assert response.status_code == 202
        job_id = response.json()["job_id"]
        result = wait_done(client, job_id)
        assert result["status"] == "complete"
        entry = result["entries"][0]
        assert entry["copy_printing_ids"] == ["fr-1", "fr-1"]
        assert entry["selected_images"][0]["dpi"] == 300
        asset = entry["selected_images"][0]["asset_id"]
        original = client.get(f"/api/preparations/{job_id}/images/{asset}")
        assert original.content == image.read_bytes()
        thumb = client.get(f"/api/preparations/{job_id}/images/{asset}/thumbnail")
        with Image.open(BytesIO(thumb.content)) as preview:
            assert preview.width <= 300 and preview.height <= 420
        # An asset id always names the same file: the browser keeps it while scrolling.
        for response in (original, thumb):
            assert "immutable" in response.headers["cache-control"]
        selection_url = f"/api/preparations/{job_id}/entries/0/selections"
        choices = [{"printing_id": "fr-1", "face_mode": "both"},
                   {"printing_id": "fr-2", "face_mode": "face2"}]
        updated = client.put(selection_url, json=choices)
        assert updated.status_code == 200
        assert updated.json()["entries"][0]["copy_selections"] == choices
        assert len(updated.json()["entries"][0]["images_by_printing"]["fr-2"]) == 2
        assert client.put(selection_url, json=[{"printing_id": "fr-1", "face_mode": "face2"},
                                               choices[1]]).status_code == 422
        assert client.get(f"/api/preparations/{job_id}").json()["entries"][0]["copy_selections"] == choices
        resumed = client.post("/api/preparations", json={**payload, "resume_from": job_id})
        saved = wait_done(client, resumed.json()["job_id"])["entries"][0]
        assert saved["copy_printing_ids"] == ["fr-1", "fr-2"]
        assert saved["copy_selections"] == choices
        assert len(saved["images_by_printing"]["fr-2"]) == 2
        different = client.post("/api/preparations", json={**payload, "source": "1 Sol Ring", "resume_from": job_id})
        assert different.status_code == 409
        assert client.get(f"/api/preparations/{job_id}/images/not-owned").status_code == 404
        assert client.post("/api/images/custom", content=b"not an image").status_code == 422


def test_api_rejects_bad_sources_and_missing_jobs() -> None:
    with TestClient(main.app) as client:
        response = client.post("/api/preparations", json={"kind": "url", "source": "http://127.0.0.1/"})
        assert response.status_code == 422
        assert client.get("/api/preparations/00000000-0000-0000-0000-000000000000").status_code == 404
