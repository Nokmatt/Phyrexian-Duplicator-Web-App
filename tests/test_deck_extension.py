"""Adding entries preserves the previous deck even if preparation stops."""
from threading import Event
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.app import main
from backend.app.deck_extension import merge_additions
from backend.app.jobs import Job
from tests.test_preparation_api import wait_done


def test_merge_keeps_choices_and_links_known_tokens() -> None:
    old = [{"index": 1, "name": "Island", "board": "mainboard", "copy_selections": [{"printing_id": "custom:x"}]},
           {"index": 2, "name": "Treasure", "board": "token", "token_oracle_id": "a", "producers": [{"index": 1}]}]
    new = [{"index": 0, "name": "Sol Ring", "board": "mainboard"},
           {"index": 1, "name": "Treasure", "board": "token", "token_oracle_id": "a", "producers": [{"index": 0}]},
           {"index": 2, "name": "Treasure", "board": "token", "token_oracle_id": "b", "producers": [{"index": 0}]}]
    result = merge_additions(old, new)
    assert len(result) == 4
    assert result[0]["copy_selections"][0]["printing_id"] == "custom:x"
    assert result[1]["producers"] == [{"index": 1}, {"index": 3}]
    assert result[-1]["token_oracle_id"] == "b"
    assert old[1]["producers"] == [{"index": 1}]


def test_additions_are_separate_and_cancel_preserves_original() -> None:
    entered, release = Event(), Event()
    def prepare(job: Job, source: str, *_args: Any) -> None:
        if source == "New":
            entered.set()
            assert release.wait(5)
            job.check_cancelled()
        job.publish({"index": 0, "name": source, "board": "mainboard", "quantity": 1,
                     "copy_selections": [{"printing_id": "custom:x", "face_mode": "both"}]})
    with patch.object(main, "prepare", side_effect=prepare), TestClient(main.app) as client:
        original = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
        assert wait_done(client, original)["status"] == "complete"
        addition = client.post(f"/api/preparations/{original}/additions", json={"source": "New"})
        assert addition.status_code == 202
        new = addition.json()["job_id"]
        assert entered.wait(5)
        client.post(f"/api/preparations/{new}/cancel")
        release.set()
        assert wait_done(client, new)["status"] == "cancelled"
        assert client.get(f"/api/preparations/{original}").json()["entries"][0]["copy_selections"][0]["printing_id"] == "custom:x"
        assert client.get(f"/api/preparations/{new}").json()["entries"][0]["name"] == "Island"
        done = client.post(f"/api/preparations/{original}/additions", json={"source": "New"}).json()["job_id"]
        assert [x["name"] for x in wait_done(client, done)["entries"]] == ["Island", "New"]


def test_custom_entry_requires_valid_fields_and_keeps_original_image(tmp_path: Any) -> None:
    from io import BytesIO

    from PIL import Image

    from backend.app.image_cache import ImageCache

    def prepare(job: Job, *_args: Any) -> None:
        job.publish({"index": 4, "name": "Existing", "board": "mainboard", "quantity": 1})

    image = BytesIO()
    Image.new("RGB", (750, 1050), "blue").save(image, format="PNG")
    with (patch.object(main, "prepare", side_effect=prepare),
          patch.object(main, "images", ImageCache(tmp_path)), TestClient(main.app) as client):
        job = client.post("/api/preparations", json={"kind": "text", "source": "Island"}).json()["job_id"]
        wait_done(client, job)
        path = f"/api/preparations/{job}/custom-entry"
        assert client.post(path, params={"name": "Example", "card_type": "arbitrary"}, content=image.getvalue()).status_code == 422
        assert client.post(path, params={"name": "Example", "card_type": "Créature"}, content=b"bad").status_code == 422
        assert len(client.get(f"/api/preparations/{job}").json()["entries"]) == 1
        result = client.post(path, params={"name": "Example", "card_type": "Créature", "quantity": 2}, content=image.getvalue())
        assert result.status_code == 201
        entry = result.json()["entries"][-1]
        assert entry["index"] == 5 and entry["quantity"] == 2
        assert len(entry["copy_selections"]) == 2 and entry["selected"]["type_line"] == "Creature"
        asset = entry["selected_images"][0]["asset_id"]
        assert client.get(f"/api/preparations/{job}/images/{asset}").content == image.getvalue()
