"""Automatic checkpoint durability, isolation and failure behaviour."""

import hashlib
from pathlib import Path
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import pytest
from PIL import Image

from backend.app.auto_checkpoint import AutoCheckpointStore, CheckpointError
from backend.app.jobs import Job


def test_hook_observes_consistent_snapshot_outside_job_lock() -> None:
    seen: list[dict[str, Any]] = []
    job = Job(uuid4())
    def hook(snapshot: dict[str, Any]) -> None:
        assert job.snapshot()["entries"] == [{"name": "first"}]
        snapshot["entries"][0]["name"] = "changed"
        seen.append(snapshot)
    job.checkpoint_hook = hook
    job.publish({"name": "first"})
    job.commit_checkpoint({"version": 1})
    assert seen and job.get_checkpoint()["entries"][0]["name"] == "first"  # type: ignore[index]  # Commit above makes it non-null.


def test_atomic_restore_survives_original_deletion_and_failed_update(tmp_path: Path) -> None:
    original = tmp_path / "front.png"
    Image.new("RGB", (40, 56), "blue").save(original)
    content = original.read_bytes()
    asset = hashlib.sha256(b"uri").hexdigest()
    job_id = uuid4()
    snapshot: dict[str, Any] = {"state": {"version": 1, "next_index": 1},
                                "entries": [{"name": "First"}], "problems": [],
                                "assets": {asset: str(original)}}
    store = AutoCheckpointStore(tmp_path / "autosaves")
    try:
        store.schedule(job_id, snapshot)
        store.flush()
        assert store.error(job_id) is None
        snapshot["entries"][0]["name"] = "mutated"
        saved = store.load(job_id)
        assert saved["entries"][0]["name"] == "First"
        assert Path(saved["assets"][asset]).read_bytes() == content
        original.unlink()
        store.schedule(job_id, {**snapshot, "state": {"version": 1, "next_index": 2}})
        store.flush()
        assert store.error(job_id)
        assert store.load(job_id)["state"]["next_index"] == 1
    finally:
        store.close()


def test_corrupt_checkpoint_image_is_rejected(tmp_path: Path) -> None:
    original = tmp_path / "front.png"
    Image.new("RGB", (20, 28), "red").save(original)
    asset = hashlib.sha256(b"uri").hexdigest()
    job_id = uuid4()
    store = AutoCheckpointStore(tmp_path / "autosaves")
    try:
        store.schedule(job_id, {"state": {"version": 1}, "assets": {asset: str(original)},
                                "entries": [], "problems": []})
        store.flush()
        saved = store.load(job_id)
        Path(saved["assets"][asset]).write_bytes(b"corrupt")
        with pytest.raises(CheckpointError):
            store.load(job_id)
    finally:
        store.close()


def test_automatic_checkpoint_restart_resume_and_hide_completed(tmp_path: Path, monkeypatch: Any) -> None:
    from fastapi.testclient import TestClient

    from backend.app import main
    from tests.test_preparation_api import wait_done

    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "saved"))
    original = tmp_path / "image.png"
    Image.new("RGB", (40, 56), "blue").save(original)
    asset = hashlib.sha256(original.read_bytes()).hexdigest()
    printing = {"id": "custom:" + asset, "custom_asset": asset, "name": "Island"}
    image = {"face_index": 0, "asset_id": asset, "dpi": 16, "width_px": 40, "height_px": 56}
    entry = {"index": 0, "name": "Island", "board": "mainboard", "quantity": 1,
             "candidates": [printing], "selected": printing, "selected_images": [image],
             "copy_selections": [{"printing_id": printing["id"], "face_mode": "both"}],
             "images_by_printing": {printing["id"]: [image]}}
    state = {"version": 1, "rows": [{"input_name": "Island"}, {"input_name": "Forest"}],
             "languages": ["en"], "include_tokens": False, "next_index": 1, "refs": []}

    def interrupted(job: Job, *_args: Any) -> None:
        job.register_asset(asset, str(original))
        job.publish(entry)
        job.commit_checkpoint(state)
        job.cancel.set()

    with patch.object(main, "prepare", side_effect=interrupted), TestClient(main.app) as client:
        job = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
        assert wait_done(client, job)["status"] == "cancelled"
    original.unlink()
    seen: list[dict[str, Any]] = []

    def resumed(job: Job, *_args: Any, **kwargs: Any) -> None:
        snapshot: dict[str, Any] = kwargs["resume"]
        seen.append(snapshot)
        assert Path(snapshot["assets"][asset]).is_file()
        # The real resume restores owned originals before publishing entries.
        for key, path in snapshot["assets"].items():
            job.register_asset(key, path)
        for item in snapshot["entries"]:
            job.publish(item)
        job.commit_checkpoint(snapshot["state"])

    with patch("backend.app.auto_checkpoint_api.prepare", side_effect=resumed), TestClient(main.app) as client:
        available = client.get("/api/automatic-checkpoints").json()
        assert [row["job_id"] for row in available] == [job]
        response = client.post(f"/api/automatic-checkpoints/{job}/resume")
        assert response.status_code == 202, response.text
        result = wait_done(client, response.json()["job_id"])
        assert result["status"] == "complete"
        assert seen[0]["state"] == state
        assert result["entries"][0]["copy_selections"] == entry["copy_selections"]
        assert client.get("/api/automatic-checkpoints").json() == []
        assert client.post(f"/api/automatic-checkpoints/{job}/resume").status_code == 422


def test_cancel_during_autosave_retains_last_checkpoint(tmp_path: Path) -> None:
    from threading import Event

    from backend.app.auto_checkpoint_api import run_with_checkpoint
    from backend.app.jobs import JobManager
    from tests.test_jobs import wait_status

    store = AutoCheckpointStore(tmp_path / "automatic")
    manager = JobManager()
    flush_started, release = Event(), Event()
    real_flush = store.flush_job

    def paused_flush(job_id: Any) -> None:
        real_flush(job_id)
        flush_started.set()
        assert release.wait(5)

    def worker(job: Job) -> None:
        def action() -> None:
            job.commit_checkpoint({"version": 1, "rows": [], "next_index": 0})
        run_with_checkpoint(job, store, action)

    try:
        with patch.object(store, "flush_job", side_effect=paused_flush):
            job = manager.submit(worker)
            assert flush_started.wait(5)
            assert job.request_cancel()
            release.set()
            wait_status(job, "cancelled")
        assert store.load(job.id)["state"]["next_index"] == 0
        assert store.available()[0]["job_id"] == str(job.id)
    finally:
        release.set()
        manager.shutdown()
        store.close()


def test_failed_automatic_write_is_explicit_and_never_advertised_as_success(tmp_path: Path) -> None:
    from backend.app.auto_checkpoint_api import run_with_checkpoint
    from backend.app.jobs import JobManager
    from tests.test_jobs import wait_status

    store = AutoCheckpointStore(tmp_path / "automatic")
    manager = JobManager()
    def worker(job: Job) -> None:
        run_with_checkpoint(job, store, lambda: job.commit_checkpoint({"version": 1}))
    try:
        with patch.object(store, "_save", side_effect=OSError("disk failed")):  # pyright: ignore[reportPrivateUsage]  # Inject disk failure.
            job = manager.submit(worker)
            wait_status(job, "failed")
            assert store.error(job.id)
            assert any(problem["code"] == "checkpoint_write_failed" for problem in job.snapshot()["problems"])
    finally:
        manager.shutdown()
        store.close()


def test_published_checkpoint_survives_abrupt_process_exit(tmp_path: Path) -> None:
    import subprocess
    import sys

    original = tmp_path / "front.png"
    Image.new("RGB", (40, 56), "blue").save(original)
    asset = hashlib.sha256(b"uri").hexdigest()
    root = tmp_path / "automatic"
    job_id = uuid4()
    # Simulate a process killed after a checkpoint was fully published: os._exit
    # deliberately skips cleanup and normal application shutdown hooks.
    script = """
import os, sys
from pathlib import Path
from uuid import UUID
from backend.app.auto_checkpoint import AutoCheckpointStore
store = AutoCheckpointStore(Path(sys.argv[1]))
store.schedule(UUID(sys.argv[2]), {"state": {"version": 1, "rows": [], "next_index": 0},
    "entries": [], "problems": [], "assets": {sys.argv[3]: sys.argv[4]}})
store.flush()
if store.error(UUID(sys.argv[2])):
    os._exit(1)
os._exit(0)
"""
    result = subprocess.run([sys.executable, "-c", script, str(root), str(job_id), asset,
                             str(original)], check=False, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr.decode(errors="replace")
    original.unlink()
    store = AutoCheckpointStore(root)
    try:
        restored = store.load(job_id)
        assert restored["state"]["next_index"] == 0
        assert Path(restored["assets"][asset]).is_file()
    finally:
        store.close()


def test_corrupt_cached_copy_is_repaired_before_next_checkpoint(tmp_path: Path) -> None:
    original = tmp_path / "front.png"
    Image.new("RGB", (40, 56), "blue").save(original)
    asset = hashlib.sha256(b"uri").hexdigest()
    job_id = uuid4()
    snapshot: dict[str, Any] = {"state": {"version": 1}, "assets": {asset: str(original)},
                                "entries": [], "problems": []}
    store = AutoCheckpointStore(tmp_path / "automatic")
    try:
        store.schedule(job_id, snapshot)
        store.flush()
        saved = store.load(job_id)
        Path(saved["assets"][asset]).write_bytes(b"corrupt")
        store.schedule(job_id, snapshot)
        store.flush()
        assert store.error(job_id) is None
        assert Path(store.load(job_id)["assets"][asset]).read_bytes() == original.read_bytes()
    finally:
        store.close()
