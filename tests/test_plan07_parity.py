"""Cross-version regressions for card and token identities and printed faces."""

import hashlib
import json
from pathlib import Path
from typing import Any, cast
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi import HTTPException

from backend.app import preparation
from backend.app.auto_checkpoint import AutoCheckpointStore
from backend.app.deck_storage import DeckStorage
from backend.app.deck_view import entry_view
from backend.app.desktop_import import convert_desktop
from backend.app.export_api import _copies_locked  # pyright: ignore[reportPrivateUsage]  # Verify the same locked snapshot as export.
from backend.app.image_cache import CachedImage, ImageCache
from backend.app.jobs import Job
from backend.legacy import providers
from tests.test_desktop_import import picture
from tests.test_preparation_tokens import Catalog, printing


@pytest.mark.parametrize("source", ["Moxfield", "Archidekt"])
def test_one_token_per_oracle_preserves_first_source_print_and_max_quantity(
    tmp_path: Path, source: str,
) -> None:
    # Two printings of one token plus a different token with exactly the same name.
    cards = {key: printing("Treasure", key, oracle, layout="token")
             for key, oracle in (("one", "a"), ("two", "a"), ("other", "b"))}
    cards["two"]["released_at"] = "2026-04-01"
    cards["tied"] = printing("Treasure", "tied", "a", layout="token")
    rows = [{"input_name": "Treasure", "board": "token", "scryfall_id": key,
             "quantity": 3 if key == "two" else 1, "source": source} for key in cards if key != "tied"]

    def by_oracle(name: str, language: str, *args: Any, **kwargs: Any) -> list[dict[str, Any]]:
        return [v for v in reversed(cards.values()) if v["oracle_id"] == kwargs["oracle_id"]
                and v["lang"] == language]

    def exact(key: str, *args: Any) -> dict[str, Any]:
        return cards[key]

    cache = ImageCache(tmp_path)
    image = CachedImage(tmp_path / "fake", 750, 1050, 300, "PNG")
    with (patch.object(preparation.deck_imports, "import_url", return_value=rows),
          patch.object(providers, "GathererCatalog", Catalog),
          patch.object(providers, "scryfall_printings_for_name", side_effect=by_oracle),
          patch.object(providers, "scryfall_card_by_id", side_effect=exact),
          patch.object(cache, "get", return_value=image)):
        job = Job(uuid4())
        preparation.prepare(job, "sample", "url", {"fr", "en"}, True, tmp_path, cache)
    assert [(e["token_oracle_id"], e["quantity"], e["selected"]["id"])
            for e in job.entries] == [("a", 3, "one"), ("b", 1, "other")]
    assert [p["id"] for p in job.entries[0]["candidates"]] == ["two", "one", "tied"]


@pytest.mark.parametrize(("layout", "expected"), [
    ("Adventure", 1), ("Split", 1), ("Room", 1), ("Aftermath", 1), ("Flip", 1),
    ("Transform", 2), ("Doublefaced", 2),
])
def test_composite_rules_are_based_on_print_layout(layout: str, expected: int) -> None:
    # Gatherer also provides a composite record for spells sharing a single surface.
    card: dict[str, Any] = cast(Any, providers)._normalise_card({
        "resourceId": "test", "imageUrls": {"default": "front"},
        "compositeCard": {"compositeType": layout, "imageUrls": {"default": "other"}},
    })
    assert len(preparation.printing_uris(card)) == expected


def test_desktop_custom_two_faces_can_print_back_only(tmp_path: Path) -> None:
    front = picture()
    from io import BytesIO

    from PIL import Image

    data = BytesIO()
    Image.new("RGB", (501, 701), "red").save(data, format="PNG")
    back = data.getvalue()
    assets = {hashlib.sha256(blob).hexdigest()+".png": blob for blob in (front, back)}
    both = {"id": "mine", "card_faces": [
        {"image_uris": {"png": "custom-asset:" + key}} for key in assets]}
    item: dict[str, Any] = {"name": "Custom", "quantity": 1, "candidates": [both],
            "selected": both, "face_mode": "back"}
    raw: dict[str, Any] = {"version": 1, "deck": {"cards": [item], "rows": [{}], "tokens": []}}
    entries, files, _ = convert_desktop(json.dumps(raw).encode(), assets, ImageCache(tmp_path))
    images = entries[0]["images_by_printing"]["mine"]
    assert len(images) == 2
    images.reverse()
    assert _copies_locked(entries, files)[0].faces[0].read_bytes() == back
    images.pop()
    assert _copies_locked(entries, files)[0].faces[0].read_bytes() == back
    images.clear()
    with pytest.raises(HTTPException):
        _copies_locked(entries, files)

@pytest.mark.parametrize("append", [False, True])
def test_interrupted_desktop_restores_choices_without_repeating_a_deck(
    tmp_path: Path, append: bool,
) -> None:
    from backend.app.desktop_import import resume_desktop

    data = picture()
    key = hashlib.sha256(data).hexdigest()+".png"
    mine = {"id": "my-choice", "image_uris": {"png": "custom-asset:"+key}}
    saved: dict[str, Any] = {"index": 0, "name": "Forest", "quantity": 2, "candidates": [mine],
             "selected": mine, "copy_printing_ids": ["my-choice", "my-choice"]}
    deck = {"rows": [{"input_name": "Forest"}], "cards": [saved], "tokens": []}
    doc: dict[str, Any] = {"version": 1, "pending": {"source": "1 Island" if append else "1 Forest",
           "is_url": False, "languages": ["en"], "append": append, "include_tokens": True},
           "deck": deck if append else None, "partial_cards": [saved], "partial_tokens": []}
    cache = ImageCache(tmp_path)
    entries, files, metadata = convert_desktop(json.dumps(doc).encode(), {key: data}, cache)
    store = DeckStorage(tmp_path / "decks")
    info = store.save("Interrupted", entries, files, metadata=metadata)
    manifest, assets = store.load(info["id"])

    def finish(stage: Job, source: str, *args: Any) -> None:
        stage.publish({"index": 0, "quantity": 1, "board": "mainboard", "name": source[2:],
                       "candidates": [{"id": "new"}], "images_by_printing": {}})

    job = Job(uuid4())
    resume_desktop(job, manifest["metadata"]["checkpoint"], manifest["entries"], assets, cache, finish)
    assert [r["name"] for r in job.entries] == (["Forest", "Island"] if append else ["Forest"])
    assert job.entries[0]["copy_printing_ids"] == ["my-choice", "my-choice"]
    assert _copies_locked(job.entries[:1], job.assets)[1].faces[0].read_bytes() == data
    if not append:
        assert {c["id"] for c in job.entries[0]["candidates"]} == {"new", "my-choice"}


def test_cleanup_only_deletes_unused_generated_files(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi.testclient import TestClient

    from backend.app.main import app

    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "decks"))
    cache = ImageCache(tmp_path / "images")
    with TestClient(app) as client:
        app.state.image_cache = cache
        files = [cache.root / d / (ch * 64 + suffix) for d, ch, suffix in [
            ("originals", "a", ".img"), ("originals", "b", ".checked.json"),
            ("thumbnails", "c", ".png"), ("gallery/originals", "d", ".img"),
            ("custom", "e", ".img"), ("originals", "f", ".part"),
            ("originals", "g", ".img"), ("originals", "0", ".img")]]
        for path in files:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b"test")
        def register(j: Job) -> None:
            j.register_asset("0"*64, str(files[-1]))

        job = app.state.jobs.submit(register)
        from tests.test_preparation_api import wait_done
        assert wait_done(client, str(job.id))["status"] == "complete"
        url = "/api/cache/images"
        assert client.get(url).json()["files"] == 4
        assert client.delete(url).status_code == 400
        assert all(path.exists() for path in files)
        assert client.delete(url, headers={"X-Confirm-Cleanup": "images"}).json()["bytes"] == 16
        assert all(not path.exists() for path in files[:4])
        assert all(path.exists() for path in files[4:])


def test_provenance_follows_oracle_and_never_uses_anonymous_identity() -> None:
    card = printing("Treasure", "print", "oracle", layout="token")
    refs = [{"name": "Treasure", "id": "gatherer", "oracle_id": "treasure"},
            {"name": "Treasure", "scryfall_id": "print"}, {"name": "Treasure"},
            {"name": "Food"}, {"name": "Clue"}, {"name": "Food"}]
    tokens = providers.resolve_token_refs(
        [dict(ref, producer_index=i, producer_name=str(i)) for i, ref in enumerate(refs)],
        lambda _: card,
    )
    assert {t["name"]: {p["index"] for p in t["producers"]} for t in tokens} == {
        "Treasure": {0, 1, 2}, "Food": {3, 5}, "Clue": {4},
    }


@pytest.mark.parametrize("selected", [True, False])
def test_desktop_rejects_lone_back_even_when_not_selected(tmp_path: Path, selected: bool) -> None:
    from backend.app.desktop_import import DesktopImportError

    data = picture()
    key = hashlib.sha256(data).hexdigest()+".png"
    one = {"id": "one", "image_uris": {"png": "custom-asset:"+key}}
    broken: dict[str, Any] = {"id": "broken", "card_faces": [{}, one]}
    item: dict[str, Any] = {"name": "Front", "quantity": 1, "candidates": [one, broken],
            "selected": broken if selected else one}
    raw: dict[str, Any] = {"version": 1, "deck": {"cards": [item], "rows": [{}], "tokens": []}}
    with pytest.raises(DesktopImportError, match="incomplètes"):
        convert_desktop(json.dumps(raw).encode(), {key: data}, ImageCache(tmp_path))


@pytest.mark.parametrize(("layout", "mode"), [("Adventure", "both"), ("Split", "face2")])
def test_imported_shared_side_occupies_one_pdf_slot(tmp_path: Path, layout: str, mode: str) -> None:
    data = picture()
    key = hashlib.sha256(data).hexdigest()+".png"
    face = {"image_uris": {"png": "custom-asset:"+key}}
    old = {"id": "old", **face, "compositeCard": {"compositeType": layout},
           "card_faces": [face, face]}
    item: dict[str, Any] = {"name": "Left // Right", "quantity": 1, "candidates": [old], "selected": old, "face_mode": mode}
    raw: dict[str, Any] = {"version": 1, "deck": {"cards": [item], "rows": [{}], "tokens": []}}
    entries, files, _ = convert_desktop(json.dumps(raw).encode(), {key: data}, ImageCache(tmp_path))
    assert entries[0]["copy_selections"][0]["face_mode"] == "both"
    assert not any(face.get("image_uris") for face in entries[0]["selected"]["card_faces"])
    assert len(_copies_locked(entries, files)[0].faces) == 1


@pytest.mark.parametrize("auto", [False, True])
def test_old_split_save_repairs_images_before_picker_and_export(tmp_path: Path, auto: bool) -> None:
    # Old versions treated the second panel as a back. Keep real reverses in the same deck.
    front, back = "a" * 64, "b" * 64
    path = tmp_path / "front.png"
    path.write_bytes(picture())
    files = {front: str(path), back: str(path)}
    images = [{"asset_id": back, "face_index": 1}, {"asset_id": front, "face_index": 0}]
    panels = [{"name": name, "image_uris": {"png": name}} for name in ("left", "right")]
    split = {"id": "shared", "layout": "split", "image_uris": {"png": "front"}, "card_faces": panels}
    double = {"id": "real", "layout": "transform", "card_faces": panels}
    entry: dict[str, Any] = {
        "index": 0, "name": "Left // Right", "quantity": 2, "candidates": [split, double],
        "selected": split, "selected_images": images, "face_mode": "face2",
        "images_by_printing": {"shared": images, "real": images},
        "copy_selections": [{"printing_id": key, "face_mode": "face2"} for key in ("shared", "real")],
    }
    if auto:
        store = AutoCheckpointStore(tmp_path / "auto")
        job_id = uuid4()
        try:
            store.schedule(job_id, {"entries": [entry], "assets": files, "state": {"version": 1}})
            store.flush()
            manifest = store.load(job_id)
            assets = manifest["assets"]
        finally:
            store.close()
    else:
        library = DeckStorage(tmp_path / "library")
        manifest, assets = library.load(library.save("test", [entry], files)["id"])
    row = manifest["entries"][0]
    view = entry_view(row, index=True)
    assert view["selected_images"] == view["images_by_printing"]["shared"] == [images[1]]
    assert view["face_mode"] == "both"
    assert [choice["face_mode"] for choice in row["copy_selections"]] == ["both", "face2"]
    assert [sum(f["image_uris"] for f in p["card_faces"]) for p in view["candidates"]] == [0, 2]
    assert [copy.faces for copy in _copies_locked([row], assets)] == [(Path(assets[front]),), (Path(assets[back]),)]


def test_replay_preserves_quantities_and_anonymous_token_search_name(tmp_path: Path) -> None:
    from backend.app.desktop_import import DesktopImportError, resume_desktop

    saved: dict[str, Any] = {"index": 0, "name": "Forest", "quantity": 3, "candidates": []}
    token: dict[str, Any] = {"name": "Trésor", "search_name": "Treasure", "quantity": 2, "candidates": []}
    pending = {"source": "1 Forest", "is_url": False, "languages": ["en"],
               "append": False, "include_tokens": True}
    doc: dict[str, Any] = {"version": 1, "pending": pending, "partial_cards": [saved], "partial_tokens": [token]}
    cache = ImageCache(tmp_path)
    entries, files, _ = convert_desktop(json.dumps(doc).encode(), {}, cache)
    names = ["Forest", "Treasure"]

    def finish(stage: Job, *args: Any) -> None:
        for i, name in enumerate(names):
            stage.publish({"index": i, "quantity": 1, "board": "token" if i else "mainboard",
                           "name": name, "candidates": [{"id": name}], "selected": {"id": name},
                           "images_by_printing": {}})

    job = Job(uuid4())
    resume_desktop(job, pending, entries, files, cache, finish)
    assert [r["copy_printing_ids"] for r in job.entries] == [["Forest"] * 3, ["Treasure"] * 2]
    names.append("Treasure")
    with pytest.raises(DesktopImportError, match="ambigu"):
        resume_desktop(job, pending, entries, files, cache, finish)


@pytest.mark.parametrize("role", ["commanders", "tokens"])
def test_desktop_moxfield_board_names_are_plural(tmp_path: Path, role: str) -> None:
    data = picture()
    key = hashlib.sha256(data).hexdigest()+".png"
    mine = {"id": "test", "image_uris": {"png": "custom-asset:"+key}}
    saved = {"name": "Example", "quantity": 1, "selected": mine, "candidates": [mine]}
    deck = {"rows": [{"input_name": "Example", "board": role}], "cards": [saved], "tokens": []}
    doc = {"version": 1, "deck": deck}
    entries, _, metadata = convert_desktop(json.dumps(doc).encode(), {key: data}, ImageCache(tmp_path))
    assert entries[0]["board"] == role.removesuffix("s")
    assert ("cover" in metadata) == (role == "commanders")
