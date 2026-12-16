"""Library API persists originals, choices and cover independently of cache."""

import hashlib
from io import BytesIO
from pathlib import Path
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

from backend.app import main
from backend.app.jobs import Job
from tests.test_export_api import wait_export
from tests.test_preparation_api import wait_done


def test_save_restart_open_and_export_with_originals(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "saved"))
    monkeypatch.setattr(main, "cache", tmp_path / "cache")
    file = tmp_path / "image.png"
    Image.new("RGB", (750, 1050), "blue").save(file)
    original = file.read_bytes()
    asset = hashlib.sha256(original).hexdigest()
    printing: dict[str, Any] = {"id": "custom:" + asset, "custom_asset": asset, "name": "Île", "color_identity": ["U"]}
    image = {"face_index": 0, "asset_id": asset, "dpi": 300, "width_px": 750, "height_px": 1050}
    choices = [{"printing_id": printing["id"], "face_mode": "both"}] * 2

    def fake_prepare(job: Job, *_args: Any) -> None:
        job.register_asset(asset, str(file))
        job.publish({"index": 0, "name": "Île", "board": "commander", "quantity": 2,
                     "candidates": [printing], "selected": printing, "selected_images": [image],
                     "copy_selections": choices, "copy_printing_ids": [printing["id"]] * 2,
                     "images_by_printing": {printing["id"]: [image]}})

    with patch.object(main, "prepare", side_effect=fake_prepare), TestClient(main.app) as client:
        job = client.post("/api/preparations", json={"kind": "text", "source": "2 Island"}).json()["job_id"]
        assert wait_done(client, job)["status"] == "complete"
        saved = client.post(f"/api/preparations/{job}/save", json={"name": "Deck Île", "duplex": True, "back_mode": "custom", "back_asset_id": asset})
        assert saved.status_code == 201
        ident = saved.json()["id"]
        assert saved.json()["metadata"]["cover"]["asset_id"] == asset
        assert saved.json()["metadata"]["back"]["asset_id"] == asset
        assert saved.json()["metadata"]["duplex"] is True
        assert saved.json()["metadata"]["back_mode"] == "custom"
        assert saved.json()["metadata"]["color_identity"] == ["U"]
        cover = client.get(f"/api/decks/{ident}/cover")
        assert cover.headers["content-type"] == "image/png"
        with Image.open(BytesIO(cover.content)) as preview:
            assert preview.width <= 300 and preview.height <= 420
        archive = client.get(f"/api/decks/{ident}/download").content
    file.unlink()
    with TestClient(main.app) as client:
        assert client.get("/api/decks").json()[0]["name"] == "Deck Île"
        opened = client.post(f"/api/decks/{ident}/open")
        assert opened.status_code == 202
        assert opened.json()["metadata"]["cover"]["asset_id"] == asset
        assert opened.json()["metadata"]["back"]["asset_id"] == asset
        assert opened.json()["metadata"]["duplex"] is True
        restored = opened.json()["job_id"]
        snapshot = wait_done(client, restored)
        assert snapshot["entries"][0]["copy_selections"] == choices
        assert client.get(f"/api/preparations/{restored}/images/{asset}").content == original
        export = client.post(f"/api/preparations/{restored}/exports", json={"filename": "Test.pdf"})
        assert export.status_code == 202
        export_id = export.json()["job_id"]
        assert wait_export(client, export_id)["status"] == "complete"
        assert len(PdfReader(BytesIO(client.get(f"/api/exports/{export_id}/download").content)).pages) == 1
        assert client.post("/api/decks/import", content=archive).status_code == 201
        assert client.post("/api/decks/import", content=b"not an archive").status_code == 422
        assert client.delete(f"/api/decks/{ident}").status_code == 204
        assert client.post(f"/api/decks/{ident}/open").status_code == 422


def test_reject_foreign_cover_and_incomplete_job(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path))
    def fake_prepare(job: Job, *_args: Any) -> None:
        job.publish({"index": 0, "name": "Island", "quantity": 1, "candidates": []})
    with patch.object(main, "prepare", side_effect=fake_prepare), TestClient(main.app) as client:
        ident = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
        wait_done(client, ident)
        assert client.post(f"/api/preparations/{ident}/save", json={"name": "Test", "cover_asset_id": "bad"}).status_code == 422
        saved = client.post(f"/api/preparations/{ident}/save", json={"name": "Test"})
        assert saved.json()["metadata"]["color_identity"] is None
        assert saved.json()["metadata"]["color_identity_unknown_count"] == 1

def test_library_color_identity_is_complete_or_explicitly_unknown() -> None:
    from backend.app.library_api import _color_identity  # pyright: ignore[reportPrivateUsage]

    entries: list[dict[str, Any]] = [
        {"board": "commander", "selected": {"color_identity": ["B", "U"]}},
        {"board": "mainboard", "selected": {}, "candidates": [{"colorIdentity": ["R"]}]},
        {"board": "token", "selected": {"color_identity": ["G"]}},
    ]
    assert _color_identity(entries) == (["U", "B", "R"], ["U", "B", "R"], 0)
    entries.append({"board": "mainboard", "selected": {}})
    assert _color_identity(entries) == (None, ["U", "B", "R"], 1)
    assert _color_identity([{"board": "mainboard", "selected": {"color_identity": []}}]) == ([], [], 0)

def test_removed_cards_do_not_affect_deck_color_identity() -> None:
    from backend.app.library_api import _color_identity  # pyright: ignore[reportPrivateUsage]

    entries: list[dict[str, Any]] = [
        {"board": "commander", "quantity": 0, "selected": {"color_identity": ["R"]}},
        {"board": "mainboard", "quantity": 1, "selected": {"color_identity": ["U"]}},
    ]
    assert _color_identity(entries) == (["U"], ["U"], 0)


def test_gatherer_color_fallback_combines_both_faces_and_ignores_reminders() -> None:
    from backend.app.library_api import color_metadata

    card = {"oracleTypeLine": "Land — Island", "oracleText": "{B/R}: Tap. ({G})",
            "card_faces": [{"oracleManaText": "{1}{W}"}]}
    assert color_metadata([{"selected": card}])["color_identity"] == ["W", "U", "B", "R"]
    assert color_metadata([{"selected": card, "candidates": [{"color_identity": ["G"]}]}])["color_identity"] == ["G"]
