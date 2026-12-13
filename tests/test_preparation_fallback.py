"""Verify French priority and alternate-name fallback without network access."""

from pathlib import Path
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import requests

from backend.app.image_cache import CachedImage, ImageCache
from backend.app.jobs import Job
from backend.app.preparation import prepare


class Catalog:
    def __init__(self, _cache: Path, _logger: Any) -> None:
        self.session = requests.Session()

    def printings_for_language(self, _name: str, _language: str) -> list[dict[str, Any]]:
        return []


def printing(name: str, language: str, ident: str) -> dict[str, Any]:
    return {"id": ident, "name": name, "lang": language, "released_at": "2020-01-01",
            "image_uris": {"png": "https://cards.scryfall.io/card.png"}}


def test_english_fallback_and_french_priority(tmp_path: Path) -> None:
    cached = CachedImage(tmp_path / "original.png", 750, 1050, 300.0, "PNG")
    def search(name: str, language: str, *_args: Any, **_kwargs: Any) -> list[dict[str, Any]]:
        if language == "en":
            return [printing(name, language, "english")]
        if name == "Both":
            return [printing(name, language, "french")]
        return []
    job = Job(uuid4())
    with (patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", side_effect=search),
          patch.object(ImageCache, "get", return_value=cached)):
        prepare(job, "Both\nOnly English", "text", {"fr"}, False, tmp_path, ImageCache(tmp_path))
    snapshot = job.snapshot()
    assert snapshot["entries"][0]["selected"]["id"] == "french"
    assert snapshot["entries"][1]["selected"]["id"] == "english"
    assert any(problem["code"] == "language_fallback" for problem in snapshot["problems"])


def test_alternate_name_search_finds_original_card(tmp_path: Path) -> None:
    cached = CachedImage(tmp_path / "original.png", 750, 1050, 300.0, "PNG")
    def search(name: str, language: str, *_args: Any, **_kwargs: Any) -> list[dict[str, Any]]:
        return [printing(name, language, "original")] if name == "Original" and language == "en" else []
    job = Job(uuid4())
    with (patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", side_effect=search),
          patch("backend.app.preparation.providers.scryfall_alternate_name", return_value="Original"),
          patch.object(ImageCache, "get", return_value=cached)):
        prepare(job, "Alternate", "text", {"fr", "en"}, False, tmp_path, ImageCache(tmp_path))
    assert job.snapshot()["entries"][0]["selected"]["id"] == "original"
