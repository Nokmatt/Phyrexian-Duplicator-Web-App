"""Persist and restore a stopped preparation without exposing local paths."""

import hashlib
from pathlib import Path
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from backend.app import main
from backend.app.jobs import Job
from tests.test_preparation_api import wait_done


def test_save_stopped_checkpoint_restart_and_resume(tmp_path: Path, monkeypatch: Any) -> None:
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
        saved = client.post(f"/api/preparations/{job}/save-checkpoint", json={"name": "En cours"})
        assert saved.status_code == 201, saved.text
        deck = saved.json()["id"]
        assert client.post(f"/api/decks/{deck}/open").status_code == 409
    original.unlink()
    seen: list[dict[str, Any]] = []

    def resume(job: Job, *_args: Any, **kwargs: Any) -> None:
        checkpoint: dict[str, Any] = kwargs["resume"]
        seen.append(checkpoint)
        assert Path(checkpoint["assets"][asset]).is_file()
        for restored in checkpoint["entries"]:
            job.publish(restored)

    with patch("backend.app.preparation.prepare", side_effect=resume), TestClient(main.app) as client:
        response = client.post(f"/api/decks/{deck}/resume")
        assert response.status_code == 202, response.text
        result = wait_done(client, response.json()["job_id"])
        assert result["status"] == "complete"
        assert result["entries"][0]["copy_selections"] == entry["copy_selections"]
        assert seen[0]["state"] == state
