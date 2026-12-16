"""Desktop migration preserves per-copy choices and rejects untrusted assets."""

import hashlib
import json
from io import BytesIO
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from PIL import Image

from backend.app.deck_storage import DeckStorage
from backend.app.desktop_import import DesktopImportError, convert_desktop
from backend.app.image_cache import ImageCache


def picture() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (750, 1050), "blue").save(buffer, format="PNG")
    return buffer.getvalue()


def payload(asset: str) -> bytes:
    first = {"id": "first", "image_uris": {"png": "https://cards.scryfall.io/test.png"}}
    second = {"id": "second", "image_uris": {"png": "custom-asset:" + asset}}
    card = {"name": "Île", "quantity": 2, "selected": first, "candidates": [first, second],
            "copy_printing_ids": ["first", "second"], "face_mode": "both"}
    return json.dumps({"version": 1, "deck": {"rows": [{"input_name": "Island", "board": "commander"}],
                       "cards": [card], "tokens": [], "include_tokens": True,
                       "languages": ["en", "fr"]}, "custom_back": "custom-asset:" + asset}).encode()


def test_desktop_v1_roundtrip_preserves_custom_and_copies(tmp_path: Path) -> None:
    data = picture()
    name = hashlib.sha256(data).hexdigest() + ".png"
    cache = ImageCache(tmp_path / "cache")
    uploaded = cache.store_custom(data)
    with patch.object(cache, "get", return_value=uploaded):
        entries, assets, metadata = convert_desktop(payload(name), {name: data}, cache)
    assert entries[0]["board"] == "commander"
    assert [c["printing_id"] for c in entries[0]["copy_selections"]] == ["first", "second"]
    assert entries[0]["candidates"][1]["custom_asset"] == uploaded.original.stem
    assert metadata["back"]["asset_id"] == uploaded.original.stem
    store = DeckStorage(tmp_path / "decks")
    saved = store.save("Mon deck", entries, assets, metadata=metadata)
    restored, paths = store.load(saved["id"])
    assert restored["entries"] == entries
    assert Path(paths[uploaded.original.stem]).read_bytes() == data


def test_desktop_rejects_missing_or_tampered_custom_image(tmp_path: Path) -> None:
    data = picture()
    name = hashlib.sha256(data).hexdigest() + ".png"
    cache = ImageCache(tmp_path)
    with pytest.raises(DesktopImportError, match="manquante"):
        convert_desktop(payload(name), {}, cache)
    with pytest.raises(DesktopImportError, match="empreinte"):
        convert_desktop(payload(name), {name: b"tampered"}, cache)


def test_desktop_rejects_local_paths_and_wrong_count(tmp_path: Path) -> None:
    data = picture()
    name = hashlib.sha256(data).hexdigest() + ".png"
    original: dict[str, Any] = json.loads(payload(name))
    original["deck"]["cards"][0]["candidates"][0]["image_uris"]["png"] = "file:///C:/secret.png"
    with pytest.raises(DesktopImportError, match="local"):
        convert_desktop(json.dumps(original).encode(), {name: data}, ImageCache(tmp_path))
    original["deck"]["cards"][0]["candidates"][0]["image_uris"]["png"] = "https://cards.scryfall.io/test.png"
    original["deck"]["cards"][0]["copy_printing_ids"] = ["first"]
    with pytest.raises(DesktopImportError, match="exemplaire"):
        convert_desktop(json.dumps(original).encode(), {name: data}, ImageCache(tmp_path))

def test_desktop_two_faces_and_tokens_survive_migration(tmp_path: Path) -> None:
    data = picture()
    name = hashlib.sha256(data).hexdigest() + ".png"
    document: dict[str, Any] = json.loads(payload(name))
    first = document["deck"]["cards"][0]["candidates"][0]
    first.pop("image_uris")
    first["card_faces"] = [
        {"image_uris": {"png": "https://cards.scryfall.io/front.png"}},
        {"image_uris": {"png": "https://cards.scryfall.io/back.png"}},
    ]
    item = document["deck"]["cards"][0]
    item["quantity"] = 1
    item["copy_printing_ids"] = ["first"]
    item["face_mode"] = "face2"
    document["deck"]["tokens"] = [{"name": "Treasure", "quantity": 1,
                                    "candidates": [{"id": "token", "image_uris": {"png": "https://cards.scryfall.io/token.png"}}],
                                    "selected": {"id": "token"}}]
    cache = ImageCache(tmp_path)
    cached = cache.store_custom(data)
    with patch.object(cache, "get", return_value=cached):
        entries, _, _ = convert_desktop(json.dumps(document).encode(), {name: data}, cache)
    assert entries[0]["copy_selections"] == [{"printing_id": "first", "face_mode": "face2"}]
    assert len(entries[0]["images_by_printing"]["first"]) == 2
    assert entries[1]["board"] == "token"

def test_desktop_zip_is_bounded_and_does_not_extract_paths(tmp_path: Path) -> None:
    from zipfile import ZipFile

    from backend.app.desktop_import import convert_desktop_zip

    data = picture()
    name = hashlib.sha256(data).hexdigest() + ".png"
    cache = ImageCache(tmp_path / "cache")
    existing = cache.store_custom(data)
    content = BytesIO()
    with ZipFile(content, "w") as archive:
        archive.writestr("deck.json", payload(name))
        archive.writestr("deck_assets/" + name, data)
    with patch.object(cache, "get", return_value=existing):
        entries, _, _, stem = convert_desktop_zip(content.getvalue(), cache)
    assert stem == "deck" and entries[0]["quantity"] == 2
    malicious = BytesIO()
    with ZipFile(malicious, "w") as archive:
        archive.writestr("deck.json", payload(name))
        archive.writestr("../secret", data)
    with pytest.raises(DesktopImportError, match="inattendu"):
        convert_desktop_zip(malicious.getvalue(), cache)
    assert not (tmp_path / "secret").exists()

def test_desktop_archive_api_stores_complete_migrated_deck(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from zipfile import ZipFile

    from fastapi.testclient import TestClient

    from backend.app import main

    data = picture()
    name = hashlib.sha256(data).hexdigest() + ".png"
    archive_data = BytesIO()
    with ZipFile(archive_data, "w") as archive:
        archive.writestr("deck.json", payload(name))
        archive.writestr("deck_assets/", b"")
        archive.writestr("deck_assets/" + name, data)
    cache = ImageCache(tmp_path / "cache")
    cached = cache.store_custom(data)
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "library"))
    with patch.object(main, "images", cache), patch.object(cache, "get", return_value=cached), TestClient(main.app) as client:
        response = client.post("/api/decks/import-desktop", content=archive_data.getvalue())
        assert response.status_code == 201
        deck_id = response.json()["id"]
        assert client.get("/api/decks").json()[0]["id"] == deck_id
        opened = client.post(f"/api/decks/{deck_id}/open")
        assert opened.status_code == 202
        assert opened.json()["metadata"]["back_mode"] == "custom"
        assert client.post("/api/decks/import-desktop", content=b"bad").status_code == 422

def test_desktop_removed_card_preserves_selected_art_and_can_be_restored(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient

    from backend.app import main
    from tests.test_preparation_api import wait_done

    data = picture()
    name = hashlib.sha256(data).hexdigest() + ".png"
    document: dict[str, Any] = json.loads(payload(name))
    card = document["deck"]["cards"][0]
    card["quantity"] = 0
    card["copy_printing_ids"] = []
    cache = ImageCache(tmp_path / "cache")
    cached = cache.store_custom(data)
    store = DeckStorage(tmp_path / "library")
    with patch.object(cache, "get", return_value=cached):
        entries, assets, metadata = convert_desktop(json.dumps(document).encode(), {name: data}, cache)
    removed = entries[0]
    assert removed["quantity"] == 0
    assert removed["selected"]["id"] == "first"
    assert removed["copy_selections"] == []
    assert removed["selected_images"]
    saved = store.save("Ancien deck", entries, assets, metadata=metadata)
    with (patch.dict("os.environ", {"PHYREXIAN_DECK_DIR": str(tmp_path / "library")}),
          TestClient(main.app) as client):
        job = client.post(f"/api/decks/{saved['id']}/open").json()["job_id"]
        assert wait_done(client, job)["entries"][0]["quantity"] == 0
        response = client.patch(f"/api/preparations/{job}/entries/0", json={"quantity": 2})
        assert response.status_code == 200
        restored = response.json()["entries"][0]
        assert restored["copy_selections"] == [
            {"printing_id": "first", "face_mode": "both"},
            {"printing_id": "first", "face_mode": "both"},
        ]
        exported = client.post(f"/api/preparations/{job}/exports", json={"filename": "deck.pdf"})
        assert exported.status_code == 202
