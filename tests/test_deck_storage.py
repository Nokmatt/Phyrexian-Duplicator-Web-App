"""Portable deck persistence: no image loss, path traversal or corrupt imports."""

import hashlib
import json
from io import BytesIO
from pathlib import Path
from typing import Any
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from PIL import Image

from backend.app.deck_storage import DeckStorage, DeckStorageError


def picture(color: str) -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (75, 105), color).save(buffer, format="PNG")
    return buffer.getvalue()


def test_save_import_restore_preserves_distinct_copies_and_original_bytes(tmp_path: Path) -> None:
    front, back = picture("red"), picture("blue")
    first, second = hashlib.sha256(front).hexdigest(), hashlib.sha256(back).hexdigest()
    p1, p2 = tmp_path / "front.png", tmp_path / "back.png"
    p1.write_bytes(front); p2.write_bytes(back)
    entries = [{"index": 0, "name": "Île / Forêt", "board": "commander", "quantity": 2,
                "candidates": [{"id": "one"}, {"id": "custom:" + second}],
                "copy_selections": [{"printing_id": "one", "face_mode": "face1"},
                                    {"printing_id": "custom:" + second, "face_mode": "face2"}],
                "images_by_printing": {"one": [{"asset_id": first}],
                                        "custom:" + second: [{"asset_id": second}]}}]
    store = DeckStorage(tmp_path / "library")
    saved = store.save("Deck épreuve", entries, {first: str(p1), second: str(p2)},
                       metadata={"cover": {"asset_id": first}, "back": {"asset_id": second}})
    assert store.list()[0]["name"] == "Deck épreuve"
    exported = store.export(saved["id"])
    p1.unlink(); p2.unlink()  # The archive is independent of the original cache.
    other = DeckStorage(tmp_path / "other")
    restored = other.import_archive(exported)
    manifest, assets = other.load(restored["id"])
    assert manifest["entries"] == entries
    assert manifest["metadata"]["back"]["asset_id"] == second
    assert Path(assets[first]).read_bytes() == front
    assert Path(assets[second]).read_bytes() == back
    other.delete(restored["id"])
    assert other.list() == []


def test_reject_missing_assets_and_local_paths_before_writing(tmp_path: Path) -> None:
    store = DeckStorage(tmp_path)
    ident = "a" * 64
    entry: dict[str, Any] = {"index": 0, "name": "Card", "quantity": 1, "candidates": [],
             "selected_images": [{"asset_id": ident}]}
    with pytest.raises(DeckStorageError, match="manquant"):
        store.save("Deck", [entry], {})
    entry["selected_images"] = []
    entry["selected"] = {"image": "file:///C:/Users/test/card.png"}
    with pytest.raises(DeckStorageError, match="chemin local"):
        store.save("Deck", [entry], {})
    assert store.list() == []


def test_reject_tampered_archives_without_publishing(tmp_path: Path) -> None:
    store = DeckStorage(tmp_path)
    manifest: dict[str, Any] = {"format": "phyrexian-web-deck", "version": 1, "name": "Deck", "entries": [],
                "metadata": {}, "assets": {}}
    buffer = BytesIO()
    with ZipFile(buffer, "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
        archive.writestr("../escape", "bad")
    with pytest.raises(DeckStorageError, match="inattendu"):
        store.import_archive(buffer.getvalue())
    assert store.list() == []
    with pytest.raises(DeckStorageError):
        store.import_archive(b"invalid")
    with pytest.raises(DeckStorageError):
        store.export("../escape")


def test_detect_corruption_and_missing_entry_asset(tmp_path: Path) -> None:
    digest = "a" * 64
    manifest: dict[str, Any] = {"format": "phyrexian-web-deck", "version": 1, "name": "Deck", "entries": [],
                "metadata": {}, "assets": {digest: digest}}
    buffer = BytesIO()
    with ZipFile(buffer, "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
        archive.writestr(f"assets/{digest}", picture("red"))
    with pytest.raises(DeckStorageError, match="corrompue"):
        DeckStorage(tmp_path).import_archive(buffer.getvalue())

def test_save_skips_unreferenced_gallery_images_but_keeps_custom_candidates(tmp_path: Path) -> None:
    selected, custom = picture("red"), picture("green")
    first, second = hashlib.sha256(selected).hexdigest(), hashlib.sha256(custom).hexdigest()
    p1, p2 = tmp_path / "selected.png", tmp_path / "custom.png"
    p1.write_bytes(selected); p2.write_bytes(custom)
    unused = "f" * 64
    entries = [{"index": 0, "name": "Island", "quantity": 1,
                "candidates": [{"id": "first"}, {"id": "custom:" + second, "custom_asset": second}],
                "copy_selections": [{"printing_id": "first", "face_mode": "both"}],
                "selected_images": [{"asset_id": first}]}]
    store = DeckStorage(tmp_path / "library")
    # The unreferenced cached image may have been removed: it must not block saving.
    saved = store.save("Island", entries, {first: str(p1), second: str(p2), unused: str(tmp_path / "missing")})
    manifest, assets = store.load(saved["id"])
    assert manifest["entries"] == entries
    assert set(assets) == {first, second}
    assert Path(assets[second]).read_bytes() == custom


def test_cover_validates_its_digest_without_loading_other_assets(tmp_path: Path) -> None:
    cover, second = picture("red"), picture("blue")
    first, other = hashlib.sha256(cover).hexdigest(), hashlib.sha256(second).hexdigest()
    a, b = tmp_path / "a.png", tmp_path / "b.png"
    a.write_bytes(cover); b.write_bytes(second)
    entries = [{"index": 0, "name": "Island", "quantity": 1,
                "candidates": [{"id": "custom:" + other, "custom_asset": other}],
                "selected_images": [{"asset_id": first}]}]
    store = DeckStorage(tmp_path / "library")
    saved = store.save("Deck", entries, {first: str(a), other: str(b)},
                       metadata={"cover": {"asset_id": first}})
    assert store.cover(saved["id"]) == cover
    assert not (tmp_path / "library" / "materialized").exists()

def test_save_and_import_reject_choice_for_missing_printing(tmp_path: Path) -> None:
    entry = {"index": 0, "name": "Island", "quantity": 1,
             "candidates": [{"id": "first"}],
             "copy_selections": [{"printing_id": "missing", "face_mode": "both"}]}
    store = DeckStorage(tmp_path / "library")
    with pytest.raises(DeckStorageError, match="sélectionnée"):
        store.save("Deck", [entry], {})
    manifest: dict[str, Any] = {"format": "phyrexian-web-deck", "version": 1, "name": "Deck",
                "entries": [entry], "metadata": {}, "assets": {}}
    buffer = BytesIO()
    with ZipFile(buffer, "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
    with pytest.raises(DeckStorageError, match="sélectionnée"):
        store.import_archive(buffer.getvalue())
    assert store.list() == []

def test_invalid_selected_printing_id_is_rejected_without_internal_error(tmp_path: Path) -> None:
    entry = {"index": 0, "name": "Island", "quantity": 1,
             "candidates": [{"id": "first"}], "selected": {"id": ["not-a-string"]}}
    with pytest.raises(DeckStorageError, match="affichée"):
        DeckStorage(tmp_path).save("Deck", [entry], {})


def test_large_catalogue_survives_manual_save_and_reopening(tmp_path: Path) -> None:
    # A basic land can push a legitimate checkpoint beyond the old 16 MiB ZIP limit.
    candidates = [{"id": str(i), "description": "x" * 8192} for i in range(2100)]
    entries = [{"index": 0, "name": "Island", "quantity": 1, "candidates": candidates}]
    store = DeckStorage(tmp_path)
    saved = store.save("Large", entries, {})
    assert store.list()[0]["id"] == saved["id"]
    assert store.load(saved["id"])[0]["entries"] == entries


def test_compressed_manifest_limit_checked_before_reading(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Even highly compressible input must respect the uncompressed size limit.
    monkeypatch.setattr("backend.app.deck_storage.MAX_MANIFEST", 1024)
    buffer = BytesIO()
    with ZipFile(buffer, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", " " * 2048)
    store = DeckStorage(tmp_path)
    with pytest.raises(DeckStorageError, match="Manifeste trop volumineux"):
        store.import_archive(buffer.getvalue())
    assert store.list() == []


def test_corrupt_saved_archive_is_rejected_by_load_and_export(tmp_path: Path) -> None:
    store = DeckStorage(tmp_path)
    saved = store.save("Example", [{"index": 0, "name": "Island", "quantity": 1}], {})
    ident = saved["id"]
    (tmp_path / "decks" / f"{ident}.zip").write_bytes(b"corrupt")
    with pytest.raises(DeckStorageError):
        store.load(ident)
    with pytest.raises(DeckStorageError):
        store.export(ident)
    assert not (tmp_path / "materialized").exists()
