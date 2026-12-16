"""Checkpoint boundaries preserve imported rows, printings and token references."""

from pathlib import Path
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import pytest
from PIL import Image

from backend.app.deck_storage import DeckStorage
from backend.app.image_cache import CachedImage, ImageCache
from backend.app.jobs import Cancelled, Job
from backend.app.preparation import prepare
from tests.test_preparation_tokens import Catalog, printing


def test_interrupted_deck_resumes_without_reimport_and_keeps_tokens(tmp_path: Path) -> None:
    rows = [{"input_name": "Producer", "quantity": 1, "board": "mainboard"},
            {"input_name": "Island", "quantity": 1, "board": "mainboard"}]
    card = printing("Treasure", "token-a", "oracle-a", layout="token")
    source_image = tmp_path / "source.png"
    Image.new("RGB", (750, 1050), "blue").save(source_image)
    cached = CachedImage(source_image, 750, 1050, 300.0, "PNG")
    image_cache = ImageCache(tmp_path)
    terms: list[str] = []

    def search(name: str, language: str, *_args: Any, **kwargs: Any) -> list[dict[str, Any]]:
        terms.append(name)
        if language != "en":
            return []
        if kwargs.get("tokens_only"):
            return [card]
        return [printing(name, name)]

    def related(_catalog: Any, selected: dict[str, Any], _candidates: Any) -> dict[str, Any]:
        return {"token": {"name": "Treasure", "scryfall_id": "token-a"}} if selected["name"] == "Producer" else {}

    with (patch("backend.app.preparation.deck_imports.import_url", return_value=rows) as importer,
          patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", side_effect=search),
          patch("backend.app.preparation.providers.scryfall_card_by_id", return_value=card),
          patch("backend.app.preparation.providers.related_token_refs", side_effect=related),
          patch.object(image_cache, "get", return_value=cached)):
        interrupted = Job(uuid4())
        original = interrupted.commit_checkpoint
        def stop_after_first(state: dict[str, Any]) -> None:
            original(state)
            if state["next_index"] == 1:
                interrupted.cancel.set()
        with (patch.object(interrupted, "commit_checkpoint", side_effect=stop_after_first),
              pytest.raises(Cancelled)):
            prepare(interrupted, "url", "url", {"en"}, True, tmp_path, image_cache)
        checkpoint = interrupted.get_checkpoint()
        assert checkpoint is not None
        assert checkpoint["state"]["next_index"] == 1
        assert checkpoint["entries"][0]["name"] == "Producer"
        assert checkpoint["state"]["refs"][0]["name"] == "Treasure"
        # Store as a portable archive, then restore in a fresh job as after restart.
        store = DeckStorage(tmp_path / "saved")
        saved = store.save("Reprise", checkpoint["entries"], checkpoint["assets"],
                           metadata={"checkpoint": checkpoint["state"],
                                     "problems": checkpoint["problems"]})
        manifest, restored_assets = store.load(saved["id"])
        resumed = {"state": manifest["metadata"]["checkpoint"],
                   "entries": manifest["entries"], "assets": restored_assets,
                   "problems": manifest["metadata"]["problems"]}
        terms.clear()
        restored = Job(uuid4())
        prepare(restored, "changed-url", "url", {"en"}, True, tmp_path, image_cache,
                resume=resumed)
        assert importer.call_count == 1
        assert "Producer" not in terms
        entries = restored.snapshot()["entries"]
        assert [entry["name"] for entry in entries] == ["Producer", "Island", "Treasure"]
        assert entries[-1]["producers"] == [{"index": 0, "name": "Producer"}]
        assert entries[0]["copy_selections"] == checkpoint["entries"][0]["copy_selections"]


def test_mismatched_resume_options_are_rejected(tmp_path: Path) -> None:
    data: dict[str, Any] = {"state": {"version": 1, "rows": [], "refs": [], "next_index": 0,
                      "languages": ["fr"], "include_tokens": False},
            "entries": [], "assets": {}, "problems": []}
    with pytest.raises(ValueError, match="reprise"):
        prepare(Job(uuid4()), "", "text", {"en"}, False, tmp_path, ImageCache(tmp_path),
                resume=data)
