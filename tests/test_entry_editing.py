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
        assert client.patch(base, json={"quantity": 0}).status_code == 422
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
