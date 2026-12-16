"""Malformed JSON from an untrusted archive must yield a validation error."""

import json
from io import BytesIO
from pathlib import Path
from typing import Any
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient

from backend.app import main
from backend.app.deck_storage import DeckStorage, DeckStorageError
from backend.app.desktop_import import DesktopImportError, convert_desktop
from backend.app.image_cache import ImageCache


def test_unhashable_face_mode_is_rejected_without_internal_error(tmp_path: Path) -> None:
    entry: dict[str, Any] = {"index": 0, "name": "Island", "quantity": 1,
                             "candidates": [{"id": "one"}],
                             "copy_selections": [{"printing_id": "one", "face_mode": []}]}
    manifest: dict[str, Any] = {"format": "phyrexian-web-deck", "version": 1, "name": "Deck",
                                "entries": [entry], "metadata": {}, "assets": {}}
    buffer = BytesIO()
    with ZipFile(buffer, "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
    with pytest.raises(DeckStorageError, match="face"):
        DeckStorage(tmp_path).import_archive(buffer.getvalue())
    with TestClient(main.app) as client:
        response = client.post("/api/decks/import", content=buffer.getvalue())
    assert response.status_code == 422


def test_unhashable_desktop_selected_id_is_rejected(tmp_path: Path) -> None:
    card: dict[str, Any] = {"name": "Island", "quantity": 1, "candidates": [{"id": "one"}],
                            "selected": {"id": []}}
    document = {"version": 1, "deck": {"rows": [{"input_name": "Island"}],
                                       "cards": [card], "tokens": []}}
    with pytest.raises(DesktopImportError, match="identité|Identité"):
        convert_desktop(json.dumps(document).encode(), {}, ImageCache(tmp_path))


@pytest.mark.parametrize("field,value", [
    ("board", ["mainboard"]),
    ("images_by_printing", [1]),
    ("images_by_printing", {"one": ["not-an-image"]}),
    ("images_by_printing", {"one": [{"asset_id": "a" * 64, "face_index": 0},
                                      {"asset_id": "a" * 64, "face_index": 0}]}),
    ("selected_images", [{"asset_id": ["not-a-string"]}]),
])
def test_invalid_card_structures_cannot_enter_library(
    tmp_path: Path, field: str, value: object,
) -> None:
    entry: dict[str, Any] = {"index": 0, "name": "Island", "quantity": 1,
                             "candidates": [{"id": "one"}],
                             "copy_selections": [{"printing_id": "one", "face_mode": "both"}]}
    entry[field] = value
    store = DeckStorage(tmp_path)
    with pytest.raises(DeckStorageError):
        store.save("Deck", [entry], {})
    manifest: dict[str, Any] = {"format": "phyrexian-web-deck", "version": 1,
                                 "name": "Deck", "entries": [entry], "metadata": {}, "assets": {}}
    buffer = BytesIO()
    with ZipFile(buffer, "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
    with TestClient(main.app) as client:
        response = client.post("/api/decks/import", content=buffer.getvalue())
    assert response.status_code == 422
    assert store.list() == []


def test_conflicting_duplicate_edition_ids_are_not_silently_selected(tmp_path: Path) -> None:
    candidates = [{"id": "same", "set": "first"}, {"id": "same", "set": "second"}]
    entry: dict[str, Any] = {"index": 0, "name": "Island", "quantity": 1,
                             "candidates": candidates,
                             "copy_selections": [{"printing_id": "same", "face_mode": "both"}]}
    store = DeckStorage(tmp_path / "saved")
    with pytest.raises(DeckStorageError, match="dupliqués"):
        store.save("Deck", [entry], {})
    card = {"name": "Island", "quantity": 1, "candidates": candidates,
            "selected": {"id": "same"}}
    document = {"version": 1, "deck": {"rows": [{"input_name": "Island"}],
                                       "cards": [card], "tokens": []}}
    with pytest.raises(DesktopImportError, match="dupliqués"):
        convert_desktop(json.dumps(document).encode(), {}, ImageCache(tmp_path / "cache"))
