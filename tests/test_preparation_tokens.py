"""Tokens preserve source links, distinct identities and choices on resume."""

from pathlib import Path
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import requests

from backend.app.image_cache import CachedImage, ImageCache
from backend.app.jobs import Job
from backend.app.preparation import prepare


def printing(name: str, card_id: str, oracle: str = "", *, layout: str = "normal") -> dict[str, Any]:
    return {"id": card_id, "name": name, "oracle_id": oracle, "layout": layout,
            "lang": "en", "image_uris": {"png": "https://cards.scryfall.io/" + card_id},
            "released_at": "2025-01-01"}


class Catalog:
    def __init__(self, _cache: Path, _logger: Any) -> None:
        self.session = requests.Session()

    def printings_for_language(self, _name: str, _language: str) -> list[dict[str, Any]]:
        return []


def test_distinct_homonymous_tokens_explicit_dedup_and_resume(tmp_path: Path) -> None:
    cards = {
        "token-a": printing("Treasure", "token-a", "oracle-a", layout="token"),
        "token-a2": printing("Treasure", "token-a2", "oracle-a", layout="token"),
        "token-b": printing("Treasure", "token-b", "oracle-b", layout="token"),
    }
    rows = [{"input_name": "Producer", "quantity": 1, "board": "mainboard"},
            {"input_name": "Treasure", "quantity": 1, "board": "token", "scryfall_id": "token-a"}]
    refs = {key: {"name": "Treasure", "scryfall_id": key} for key in cards}
    image = CachedImage(tmp_path / "dummy", 750, 1050, 300.0, "PNG")
    image_cache = ImageCache(tmp_path)

    def search(name: str, language: str, *_args: Any, **kwargs: Any) -> list[dict[str, Any]]:
        if language != "en":
            return []
        if name == "Producer":
            return [printing(name, "producer")]
        if kwargs.get("oracle_id"):
            return [card for card in cards.values() if card["oracle_id"] == kwargs["oracle_id"]]
        return list(cards.values())

    def by_id(card_id: str, *_args: Any) -> dict[str, Any] | None:
        return cards.get(card_id)

    with (patch("backend.app.preparation.deck_imports.import_url", return_value=rows),
          patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", side_effect=search),
          patch("backend.app.preparation.providers.scryfall_card_by_id", side_effect=by_id),
          patch("backend.app.preparation.providers.related_token_refs", return_value=refs),
          patch.object(image_cache, "get", return_value=image)):
        first = Job(uuid4())
        prepare(first, "source", "url", {"en"}, True, tmp_path, image_cache)
        result = first.snapshot()["entries"]
        tokens = [entry for entry in result if entry["board"] == "token"]
        assert len(tokens) == 2
        assert {entry["token_oracle_id"] for entry in tokens} == {"oracle-a", "oracle-b"}
        assert all(entry["producers"] == [{"index": 0, "name": "Producer"}] for entry in tokens)
        for entry in tokens:
            assert all(candidate["oracle_id"] == entry["token_oracle_id"]
                       for candidate in entry["candidates"])
        explicit = next(entry for entry in tokens if entry["token_oracle_id"] == "oracle-a")
        saved = {explicit["resume_key"]: [{"printing_id": "token-a2", "face_mode": "both"}]}
        resumed = Job(uuid4())
        prepare(resumed, "source", "url", {"en"}, True, tmp_path, image_cache, saved)
        restored = next(entry for entry in resumed.snapshot()["entries"]
                        if entry.get("token_oracle_id") == "oracle-a")
        assert restored["copy_printing_ids"] == ["token-a2"]


def test_unavailable_token_metadata_does_not_abort_cards(tmp_path: Path) -> None:
    rows = [{"input_name": "Treasure", "quantity": 1, "board": "token", "scryfall_id": "missing"}]
    image_cache = ImageCache(tmp_path)
    with (patch("backend.app.preparation.deck_imports.import_url", return_value=rows),
          patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_card_by_id", side_effect=requests.ConnectionError),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", return_value=[])):
        job = Job(uuid4())
        prepare(job, "source", "url", {"en"}, True, tmp_path, image_cache)
    result = job.snapshot()
    assert len(result["entries"]) == 1
    assert any(problem["code"] == "source_printing_unavailable" for problem in result["problems"])


def test_api_resume_forwards_token_choices() -> None:
    from fastapi.testclient import TestClient

    from backend.app.main import app
    from tests.test_preparation_api import wait_done

    history: list[dict[str, list[dict[str, str]]] | None] = []
    choice = {"printing_id": "token-a", "face_mode": "face1"}

    def fake_prepare(job: Job, _source: str, _kind: str, _languages: set[str], _include: bool,
                     _cache: Path, _images: ImageCache,
                     previous: dict[str, list[dict[str, str]]] | None = None) -> None:
        history.append(previous)
        job.publish({"index": 8, "resume_key": "token:treasure:oracle-a", "board": "token",
                     "copy_selections": [choice]})

    with patch("backend.app.main.prepare", side_effect=fake_prepare), TestClient(app) as client:
        payload = {"kind": "text", "source": "Island"}
        started = client.post("/api/preparations", json=payload).json()["job_id"]
        assert wait_done(client, started)["status"] == "complete"
        resumed = client.post("/api/preparations", json={**payload, "resume_from": started})
        assert wait_done(client, resumed.json()["job_id"])["status"] == "complete"
    assert history[1] == {"token:treasure:oracle-a": [choice]}
