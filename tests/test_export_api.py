"""Export API preserves copies and refuses incomplete originals."""

from io import BytesIO
from pathlib import Path
from time import monotonic, sleep
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

from backend.app import main
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job
from tests.test_preparation_api import wait_done


def wait_export(client: TestClient, ident: str) -> dict[str, Any]:
    until = monotonic() + 5
    while monotonic() < until:
        result: dict[str, Any] = client.get(f"/api/exports/{ident}").json()
        if result["status"] in {"complete", "failed", "cancelled"}:
            return result
        sleep(.01)
    raise AssertionError("Export not finished")


def test_export_from_selected_originals_and_custom_back(tmp_path: Path) -> None:
    original = tmp_path / "card.png"
    Image.new("RGB", (750, 1050), "blue").save(original)

    def fake_prepare(job: Job, *_args: Any) -> None:
        job.register_asset("card", str(original))
        card = {"id": "one", "image_uris": {"png": "https://cards.scryfall.io/a.png"}}
        job.publish({"index": 0, "name": "Île", "quantity": 2, "candidates": [card],
                     "copy_selections": [{"printing_id": "one", "face_mode": "both"}] * 2,
                     "images_by_printing": {"one": [{"face_index": 0, "asset_id": "card"}]}})

    with (patch.object(main, "prepare", side_effect=fake_prepare),
          patch.object(main, "cache", tmp_path),
          patch.object(main, "images", ImageCache(tmp_path / "images")), TestClient(main.app) as client):
        prep = client.post("/api/preparations", json={"kind": "text", "source": "2 Island"}).json()["job_id"]
        assert wait_done(client, prep)["status"] == "complete"
        back_data = BytesIO()
        Image.new("RGB", (750, 1050), "red").save(back_data, format="PNG")
        back = client.post(f"/api/preparations/{prep}/back-image", content=back_data.getvalue())
        assert back.status_code == 201
        assert client.post(f"/api/preparations/{prep}/back-image", content=b"bad").status_code == 422
        response = client.post(f"/api/preparations/{prep}/exports", json={
            "duplex": True, "back_mode": "custom", "back_asset_id": back.json()["asset_id"],
            "filename": "../Mon:Deck.pdf"})
        assert response.status_code == 202
        export = response.json()["job_id"]
        status = wait_export(client, export)
        assert status["status"] == "complete"
        pdf = client.get(f"/api/exports/{export}/download")
        assert pdf.status_code == 200 and len(PdfReader(BytesIO(pdf.content)).pages) == 2
        assert ".." not in pdf.headers["content-disposition"]
        assert client.post(f"/api/preparations/{prep}/exports", json={
            "duplex": True, "back_mode": "custom", "back_asset_id": "unknown"}).status_code == 422
        original.unlink()
        assert client.post(f"/api/preparations/{prep}/exports", json={}).status_code == 422


def test_duplex_two_selected_faces_needs_no_common_back(tmp_path: Path) -> None:
    front, back = tmp_path / "front.png", tmp_path / "reverse.png"
    Image.new("RGB", (40, 56), "blue").save(front)
    Image.new("RGB", (40, 56), "red").save(back)

    def fake_prepare(job: Job, *_args: Any) -> None:
        job.register_asset("front", str(front))
        job.register_asset("reverse", str(back))
        card = {"id": "double", "card_faces": [
            {"image_uris": {"png": "https://cards.scryfall.io/front.png"}},
            {"image_uris": {"png": "https://cards.scryfall.io/reverse.png"}},
        ]}
        job.publish({"index": 0, "name": "Transform", "quantity": 1, "candidates": [card],
                     "copy_selections": [{"printing_id": "double", "face_mode": "both"}],
                     "images_by_printing": {"double": [
                         {"face_index": 0, "asset_id": "front"},
                         {"face_index": 1, "asset_id": "reverse"}]}})

    with (patch.object(main, "prepare", side_effect=fake_prepare),
          patch.object(main, "cache", tmp_path),
          patch.object(main, "images", ImageCache(tmp_path / "images")),
          patch.object(ImageCache, "get", side_effect=AssertionError("offline")) as network,
          TestClient(main.app) as client):
        prep = client.post("/api/preparations", json={"kind": "text", "source": "Transform"}).json()["job_id"]
        assert wait_done(client, prep)["status"] == "complete"
        for mode in ("official", "custom"):
            request = client.post(f"/api/preparations/{prep}/exports", json={"duplex": True, "back_mode": mode})
            assert request.status_code == 202
            export = request.json()["job_id"]
            assert wait_export(client, export)["status"] == "complete"
            pdf = client.get(f"/api/exports/{export}/download")
            assert len(PdfReader(BytesIO(pdf.content)).pages) == 2
        network.assert_not_called()


def test_windows_reserved_filename_with_extra_extension() -> None:
    from backend.app.export_api import clean_filename

    assert clean_filename("CON.foo.pdf") == "_CON.foo.pdf"


def test_cancelled_export_is_not_downloadable_or_left_on_disk(tmp_path: Path) -> None:
    from threading import Event

    started, release = Event(), Event()
    original = tmp_path / "card.png"
    Image.new("RGB", (40, 56), "blue").save(original)

    def fake_prepare(job: Job, *_args: Any) -> None:
        job.register_asset("card", str(original))
        card = {"id": "one", "image_uris": {"png": "https://cards.scryfall.io/a.png"}}
        job.publish({"index": 0, "name": "Island", "quantity": 1, "candidates": [card],
                     "copy_selections": [{"printing_id": "one", "face_mode": "both"}],
                     "images_by_printing": {"one": [{"face_index": 0, "asset_id": "card"}]}})

    def blocked_build(_copies: Any, output: Path, **options: Any) -> Path:
        output.write_bytes(b"not a complete pdf")
        started.set()
        assert release.wait(5)
        options["cancel"]()
        return output

    try:
        with (patch.object(main, "prepare", side_effect=fake_prepare),
              patch.object(main, "cache", tmp_path),
              patch.object(main, "images", ImageCache(tmp_path / "images")),
              patch("backend.app.export_api.build_pdf", side_effect=blocked_build),
              TestClient(main.app) as client):
            prep = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
            assert wait_done(client, prep)["status"] == "complete"
            export = client.post(f"/api/preparations/{prep}/exports", json={}).json()["job_id"]
            assert started.wait(5)
            assert client.get(f"/api/exports/{export}/download").status_code == 409
            client.post(f"/api/exports/{export}/cancel")
            release.set()
            assert wait_export(client, export)["status"] == "cancelled"
            assert client.get(f"/api/exports/{export}/download").status_code == 409
            assert not list((tmp_path / "exports").glob("*.pdf"))
    finally:
        release.set()


def test_missing_double_faced_art_is_never_silently_printed_as_one_face(tmp_path: Path) -> None:
    original = tmp_path / "card.png"
    Image.new("RGB", (40, 56), "blue").save(original)

    def fake_prepare(job: Job, *_args: Any) -> None:
        job.register_asset("card", str(original))
        card = {"id": "double", "layout": "transform", "card_faces": [
            {"image_uris": {"png": "https://cards.scryfall.io/front.png"}},
            {"name": "Missing reverse"},
        ]}
        job.publish({"index": 0, "name": "Transform", "quantity": 1, "candidates": [card],
                     "copy_selections": [{"printing_id": "double", "face_mode": "both"}],
                     "images_by_printing": {"double": [{"face_index": 0, "asset_id": "card"}]}})

    with (patch.object(main, "prepare", side_effect=fake_prepare), TestClient(main.app) as client):
        prep = client.post("/api/preparations", json={"kind": "text", "source": "Transform"}).json()["job_id"]
        assert wait_done(client, prep)["status"] == "complete"
        response = client.post(f"/api/preparations/{prep}/exports", json={})
        assert response.status_code == 422
        assert "face absente" in response.json()["detail"]


def test_export_skips_removed_cards_but_rejects_negative_quantity(tmp_path: Path) -> None:
    import pytest
    from fastapi import HTTPException

    from backend.app.export_api import _copies_locked  # pyright: ignore[reportPrivateUsage]

    image = tmp_path / "card.png"
    Image.new("RGB", (40, 56), "blue").save(image)
    card = {"id": "one", "image_uris": {"png": "https://cards.scryfall.io/a.png"}}
    active = {"name": "Island", "quantity": 1, "candidates": [card],
              "copy_selections": [{"printing_id": "one", "face_mode": "both"}],
              "images_by_printing": {"one": [{"face_index": 0, "asset_id": "card"}]}}
    removed: dict[str, Any] = {"name": "Removed", "quantity": 0, "candidates": [], "copy_selections": []}
    copies = _copies_locked([removed, active], {"card": str(image)})
    assert len(copies) == 1 and copies[0].name == "Island"
    with pytest.raises(HTTPException):
        _copies_locked([{**removed, "quantity": -1}, active], {"card": str(image)})
    with pytest.raises(HTTPException):
        _copies_locked([removed], {"card": str(image)})


def test_cancel_after_pdf_publication_cannot_cancel_a_finished_export(tmp_path: Path) -> None:
    from threading import Event

    published, release = Event(), Event()
    image = tmp_path / "card.png"
    Image.new("RGB", (40, 56), "blue").save(image)
    original_check = Job.check_cancelled

    def fake_prepare(job: Job, *_args: Any) -> None:
        job.register_asset("card", str(image))
        card = {"id": "one", "image_uris": {"png": "https://cards.scryfall.io/a.png"}}
        job.publish({"index": 0, "name": "Island", "quantity": 1, "candidates": [card],
                     "copy_selections": [{"printing_id": "one", "face_mode": "both"}],
                     "images_by_printing": {"one": [{"face_index": 0, "asset_id": "card"}]}})

    def pause_after_publication(job: Job) -> None:
        if job.fingerprint == "late.pdf" and job.status == "complete":
            published.set()
            assert release.wait(5)
        original_check(job)

    try:
        with (patch.object(main, "prepare", side_effect=fake_prepare),
              patch.object(main, "cache", tmp_path),
              patch.object(Job, "check_cancelled", pause_after_publication), TestClient(main.app) as client):
            prep = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
            assert wait_done(client, prep)["status"] == "complete"
            response = client.post(f"/api/preparations/{prep}/exports", json={"filename": "late.pdf"})
            export = response.json()["job_id"]
            assert published.wait(5)
            result = client.post(f"/api/exports/{export}/cancel").json()
            assert result["status"] == "complete" and not result["cancellation_requested"]
            assert client.get(f"/api/exports/{export}/download").status_code == 200
            release.set()
    finally:
        release.set()
