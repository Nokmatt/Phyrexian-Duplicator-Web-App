from io import BytesIO
from pathlib import Path
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from backend.app import main
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job
from tests.test_preparation_api import wait_done


def fake_prepare(job: Job, *_args: Any) -> None:
    job.publish({"index": 0, "name": "Île", "quantity": 2, "board": "mainboard",
                 "candidates": [{"id": "first"}, {"id": "second"}],
                 "copy_selections": [{"printing_id": "first", "face_mode": "both"},
                                     {"printing_id": "second", "face_mode": "both"}],
                 "copy_printing_ids": ["first", "second"], "selected_images": []})


def test_quantity_delete_and_custom_image(tmp_path: Path) -> None:
    with (patch.object(main, "prepare", side_effect=fake_prepare),
          patch.object(main, "images", ImageCache(tmp_path)), TestClient(main.app) as client):
        start = client.post("/api/preparations", json={"kind": "text", "source": "2 Island"})
        job = start.json()["job_id"]
        assert wait_done(client, job)["status"] == "complete"
        base = f"/api/preparations/{job}/entries/0"
        resized = client.patch(base, json={"quantity": 3})
        assert resized.status_code == 200
        assert resized.json()["entries"][0]["copy_printing_ids"] == ["first", "second", "second"]
        assert client.patch(base, json={"quantity": 501}).status_code == 422
        image = BytesIO()
        Image.new("RGB", (750, 1050), "blue").save(image, format="PNG")
        result = client.post(base + "/custom-image", content=image.getvalue())
        assert result.status_code == 201
        custom = result.json()
        assert custom["dpi"] == 300
        response = client.get(f"/api/preparations/{job}/images/{custom['asset_id']}")
        assert response.content == image.getvalue()
        selections = [{"printing_id": custom["printing_id"], "face_mode": "both"}] * 3
        response = client.put(base + "/selections", json=selections)
        assert response.status_code == 200
        assert response.json()["entries"][0]["copy_printing_ids"] == [custom["printing_id"]] * 3
        assert client.post(base + "/custom-image", content=b"bad").status_code == 422
        assert client.delete(base).json()["entries"] == []
        assert client.delete(base).status_code == 404


def test_removed_card_stays_available_for_print(tmp_path: Path) -> None:
    with (patch.object(main, "prepare", side_effect=fake_prepare),
          patch.object(main, "images", ImageCache(tmp_path)), TestClient(main.app) as client):
        job = client.post("/api/preparations", json={"kind": "text", "source": "2 Island"}).json()["job_id"]
        assert wait_done(client, job)["status"] == "complete"
        base = f"/api/preparations/{job}/entries/0"
        removed = client.patch(base, json={"quantity": 0})
        assert removed.status_code == 200
        entry = removed.json()["entries"][0]
        assert (entry["quantity"], entry["copy_selections"], entry["copy_printing_ids"]) == (0, [], [])
        restored = client.patch(base, json={"quantity": 2}).json()["entries"][0]
        assert restored["copy_printing_ids"] == ["first", "first"]


def test_batch_selections_apply_valid_cards_and_report_the_others(tmp_path: Path) -> None:
    with (patch.object(main, "prepare", side_effect=fake_prepare),
          patch.object(main, "images", ImageCache(tmp_path)), TestClient(main.app) as client):
        job = client.post("/api/preparations", json={"kind": "text", "source": "2 Island"}).json()["job_id"]
        assert wait_done(client, job)["status"] == "complete"
        image = BytesIO()
        Image.new("RGB", (750, 1050), "red").save(image, format="PNG")
        custom = client.post(f"/api/preparations/{job}/entries/0/custom-image",
                             content=image.getvalue()).json()
        choice = {"printing_id": custom["printing_id"], "face_mode": "both"}
        response = client.post(f"/api/preparations/{job}/selections", json={"entries": [
            {"index": 0, "choices": [choice, choice]},
            {"index": 9, "choices": [choice]},
        ]})
        assert response.status_code == 200
        result = response.json()
        assert result["applied"] == 1
        assert [(item["index"], item["detail"]) for item in result["failed"]] == [(9, "Carte introuvable.")]
        entry = result["job"]["entries"][0]
        assert entry["copy_printing_ids"] == [custom["printing_id"]] * 2
        assert entry["images_by_printing"][custom["printing_id"]][0]["dpi"] == 300
        invalid = client.post(f"/api/preparations/{job}/selections", json={"entries": [
            {"index": 0, "choices": [{"printing_id": "absent", "face_mode": "both"}] * 2},
        ]}).json()
        assert invalid["applied"] == 0
        assert invalid["failed"][0]["detail"] == "Édition indisponible pour cette carte."
        assert invalid["job"]["entries"][0]["copy_printing_ids"] == [custom["printing_id"]] * 2
        duplicate = client.post(f"/api/preparations/{job}/selections", json={"entries": [
            {"index": 0, "choices": [choice, choice]}, {"index": 0, "choices": [choice, choice]},
        ]})
        assert duplicate.status_code == 422
