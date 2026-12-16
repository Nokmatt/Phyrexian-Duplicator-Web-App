"""Autosaved completed decks survive restart, edits and failed writes."""

import hashlib
import time
from io import BytesIO
from pathlib import Path
from threading import Event
from typing import Any
from unittest.mock import patch
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from PIL import Image

from backend.app import main
from backend.app.auto_checkpoint import AutoCheckpointStore
from backend.app.finished_drafts import FinishedDraftStore
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job
from tests.test_preparation_api import wait_done


def wait_saved(client: TestClient, job_id: str) -> dict[str, Any]:
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        result: dict[str, Any] = client.get(f"/api/preparations/{job_id}/draft-status").json()
        if result["saved"] or result["error"]:
            return result
        time.sleep(0.01)
    raise AssertionError("La sauvegarde automatique n’a pas abouti.")


def test_mutations_and_back_settings_survive_restart(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "saved"))
    monkeypatch.setattr(main, "images", ImageCache(tmp_path / "cache"))
    source = tmp_path / "original.png"
    Image.new("RGB", (40, 56), "blue").save(source)
    original = source.read_bytes()
    asset = hashlib.sha256(original).hexdigest()
    printing = {"id": "custom:" + asset, "custom_asset": asset, "name": "Île"}
    image = {"face_index": 0, "asset_id": asset, "dpi": 16, "width_px": 40, "height_px": 56}

    def fake_prepare(job: Job, *_args: Any) -> None:
        job.register_asset(asset, str(source))
        job.publish({"index": 0, "name": "Île", "board": "commander", "quantity": 1,
                     "candidates": [printing], "selected": printing, "selected_images": [image],
                     "copy_selections": [{"printing_id": printing["id"], "face_mode": "both"}],
                     "copy_printing_ids": [printing["id"]],
                     "images_by_printing": {printing["id"]: [image]}})

    with patch.object(main, "prepare", side_effect=fake_prepare), TestClient(main.app) as client:
        job = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
        assert wait_done(client, job)["status"] == "complete"
        assert wait_saved(client, job)["saved"]
        assert client.get("/api/finished-drafts").json() == []
        assert client.patch(f"/api/preparations/{job}/entries/0", json={"quantity": 2}).status_code == 200
        data = BytesIO()
        Image.new("RGB", (40, 56), "red").save(data, format="PNG")
        custom = client.post(f"/api/preparations/{job}/entries/0/custom-image", content=data.getvalue())
        assert custom.status_code == 201
        custom_id = custom.json()["printing_id"]
        choices = [{"printing_id": printing["id"], "face_mode": "both"},
                   {"printing_id": custom_id, "face_mode": "both"}]
        assert client.put(f"/api/preparations/{job}/entries/0/selections", json=choices).status_code == 200
        settings = {"duplex": True, "back_mode": "custom", "back_asset_id": asset}
        assert client.put(f"/api/preparations/{job}/draft-settings", json=settings).status_code == 200
        assert wait_saved(client, job)["saved"]
    source.unlink()
    with TestClient(main.app) as client:
        drafts = client.get("/api/finished-drafts").json()
        assert len(drafts) == 1
        opened = client.post(f"/api/finished-drafts/{drafts[0]['draft_id']}/open")
        assert opened.status_code == 202
        assert opened.json()["metadata"]["back"]["asset_id"] == asset
        assert opened.json()["metadata"]["duplex"] is True
        restored = opened.json()["job_id"]
        snapshot = wait_done(client, restored)
        assert snapshot["status"] == "complete"
        assert snapshot["entries"][0]["copy_selections"] == choices
        assert client.get(f"/api/preparations/{restored}/images/{asset}").content == original
        assert wait_saved(client, restored)["saved"]
        assert client.get("/api/finished-drafts").json() == []


def test_initial_status_is_pending_until_snapshot_is_queued(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path))
    entered, release = Event(), Event()
    original = FinishedDraftStore.schedule
    def paused(store: FinishedDraftStore, job: Job, *, finalizing: bool = False) -> None:
        entered.set()
        assert release.wait(5)
        original(store, job, finalizing=finalizing)
    try:
        with (patch.object(main, "prepare", return_value=None),
              patch.object(FinishedDraftStore, "schedule", new=paused), TestClient(main.app) as client):
            job = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
            assert entered.wait(5)
            status = client.get(f"/api/preparations/{job}/draft-status").json()
            assert status == {"pending": True, "error": None, "saved": False}
            release.set()
            assert wait_saved(client, job)["saved"]
    finally:
        release.set()


def test_failed_write_is_reported_without_claiming_success(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path))
    with (patch.object(main, "prepare", return_value=None),
          patch.object(AutoCheckpointStore, "_save", side_effect=OSError("disk full")),
          TestClient(main.app) as client):
        job = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
        status = wait_saved(client, job)
        assert not status["saved"] and status["error"]


def test_failed_final_draft_keeps_previous_checkpoint(tmp_path: Path) -> None:
    import pytest

    from backend.app.auto_checkpoint import CheckpointError
    from backend.app.auto_checkpoint_api import run_with_checkpoint

    store = AutoCheckpointStore(tmp_path / "checkpoints")
    previous_id = uuid4()
    snapshot: dict[str, Any] = {"state": {"version": 1, "rows": [], "next_index": 0},
                                "entries": [], "assets": {}, "problems": []}
    store.schedule(previous_id, snapshot)
    store.flush()
    job = Job(uuid4())
    def fail(_job: Job) -> None:
        raise CheckpointError("disk full")
    job.finalize_draft_hook = fail
    try:
        with pytest.raises(CheckpointError):
            run_with_checkpoint(job, store, lambda: job.commit_checkpoint(snapshot["state"]),
                                supersedes=previous_id)
        assert store.load(previous_id)["state"] == snapshot["state"]
    finally:
        store.close()

def test_restoration_waits_for_verified_successor(tmp_path: Path, monkeypatch: Any) -> None:
    """Pause the new snapshot verification to expose premature completion deterministically."""
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path))
    entered, release = Event(), Event()
    previous = Job(uuid4(), status="complete")
    with TestClient(main.app) as client:
        store: FinishedDraftStore = main.app.state.finished_drafts
        store.finalize(previous)
        load = store.load

        def verify(key: UUID) -> dict[str, Any]:
            data = load(key)
            if key != previous.id:
                entered.set()
                assert release.wait(5)
            return data

        with patch.object(store, "load", side_effect=verify):
            opened = client.post(f"/api/finished-drafts/{previous.id}/open")
            job_id = opened.json()["job_id"]
            try:
                assert entered.wait(5)
                progress = client.get(f"/api/preparations/{job_id}").json()
                assert progress["status"] == "running"
                status = client.get(f"/api/preparations/{job_id}/draft-status").json()
                assert status == {"pending": True, "error": None, "saved": False}
                assert client.put(f"/api/preparations/{job_id}/draft-settings", json={}).status_code == 409
            finally:
                release.set()
            assert wait_done(client, job_id)["status"] == "complete"
            assert client.get("/api/finished-drafts").json() == []
            assert wait_saved(client, job_id)["saved"]


def test_failed_restore_preserves_previous_draft(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path))
    previous = Job(uuid4(), status="complete")
    with TestClient(main.app) as client:
        store: FinishedDraftStore = main.app.state.finished_drafts
        store.finalize(previous)
        with patch.object(store.store, "_save", side_effect=OSError("disk full")):
            opened = client.post(f"/api/finished-drafts/{previous.id}/open")
            job_id = opened.json()["job_id"]
            assert wait_done(client, job_id)["status"] == "failed"
            assert not client.get(f"/api/preparations/{job_id}/draft-status").json()["saved"]
        drafts = client.get("/api/finished-drafts").json()
        assert [item["draft_id"] for item in drafts] == [str(previous.id)]

def test_cancel_restoration_does_not_duplicate_draft(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path))
    previous = Job(uuid4(), status="complete")
    entered, release = Event(), Event()
    with TestClient(main.app) as client:
        store: FinishedDraftStore = main.app.state.finished_drafts
        store.finalize(previous)
        finalize = store.finalize

        def pause(job: Job) -> None:
            finalize(job)
            entered.set()
            assert release.wait(5)

        with patch.object(store, "finalize", side_effect=pause):
            opened = client.post(f"/api/finished-drafts/{previous.id}/open")
            job_id = opened.json()["job_id"]
            try:
                assert entered.wait(5)
                response = client.post(f"/api/preparations/{job_id}/cancel")
                assert response.json()["cancellation_requested"]
            finally:
                release.set()
            assert wait_done(client, job_id)["status"] == "cancelled"
    # A restart must not offer a second, abandoned copy.
    with TestClient(main.app) as client:
        drafts = client.get("/api/finished-drafts").json()
        assert [item["draft_id"] for item in drafts] == [str(previous.id)]
