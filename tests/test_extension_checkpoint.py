"""An interrupted addition restores its base and staging transaction together."""

from pathlib import Path
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.app import main
from backend.app.jobs import Job
from tests.test_preparation_api import wait_done


def test_interrupted_addition_resumes_without_losing_base_or_duplicate_tokens(
    tmp_path: Path, monkeypatch: Any,
) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "saved"))
    existing = {"index": 0, "name": "Commander", "board": "commander", "quantity": 1,
                "candidates": [{"id": "base"}], "selected": {"id": "base"},
                "copy_selections": [{"printing_id": "base", "face_mode": "face1"}]}
    token = {"index": 1, "name": "Treasure", "board": "token", "quantity": 1,
             "token_oracle_id": "oracle", "producers": [{"index": 0, "name": "Commander"}],
             "candidates": [{"id": "token"}], "copy_selections": [{"printing_id": "token", "face_mode": "both"}]}
    addition = {"index": 0, "name": "Producer", "board": "mainboard", "quantity": 1,
                "candidates": [{"id": "new"}], "selected": {"id": "new"},
                "copy_selections": [{"printing_id": "new", "face_mode": "both"}]}
    state = {"version": 1, "rows": [{"input_name": "Producer"}, {"input_name": "Forest"}],
             "languages": ["en"], "include_tokens": True, "next_index": 1,
             "refs": [{"name": "Treasure", "producer_index": 0, "producer_name": "Producer"}]}

    def start(job: Job, source: str, *_args: Any, **_kwargs: Any) -> None:
        if source == "1 Commander":
            job.publish(existing)
            job.publish(token)
        else:
            job.publish(addition)
            job.commit_checkpoint(state)
            job.cancel.set()
            job.check_cancelled()

    with patch.object(main, "prepare", side_effect=start), TestClient(main.app) as client:
        base = client.post("/api/preparations", json={"kind":"text", "source":"1 Commander"}).json()["job_id"]
        assert wait_done(client, base)["status"] == "complete"
        response = client.post(f"/api/preparations/{base}/additions", json={"source":"Producer\nForest", "languages":["en"]})
        assert response.status_code == 202
        interrupted = response.json()["job_id"]
        assert wait_done(client, interrupted)["status"] == "cancelled"
        assert client.get(f"/api/preparations/{base}").json()["entries"] == [existing, token]

    def finish(job: Job, _source: str, *_args: Any, **kwargs: Any) -> None:
        snapshot: dict[str, Any] = kwargs["resume"]
        assert snapshot["state"]["operation"] == "extension"
        assert snapshot["state"]["base_entries"] == [existing, token]
        for item in snapshot["entries"]:
            job.publish(item)
        job.publish({"index": 1, "name": "Forest", "board": "mainboard", "quantity": 1,
                     "candidates": [{"id": "forest"}], "copy_selections": [{"printing_id": "forest", "face_mode": "both"}]})
        job.commit_checkpoint({**state, "next_index": 2})
        job.publish({"index": 2, "name": "Treasure", "board": "token", "quantity": 1,
                     "token_oracle_id": "oracle", "producers": [{"index": 0, "name": "Producer"}],
                     "candidates": [{"id": "token"}], "copy_selections": [{"printing_id": "token", "face_mode": "both"}]})

    with patch("backend.app.auto_checkpoint_api.prepare", side_effect=finish), TestClient(main.app) as client:
        available = client.get("/api/automatic-checkpoints").json()
        assert any(row["job_id"] == interrupted for row in available)
        response = client.post(f"/api/automatic-checkpoints/{interrupted}/resume")
        assert response.status_code == 202, response.text
        result = wait_done(client, response.json()["job_id"])
        assert result["status"] == "complete", result
        cards = result["entries"]
        assert [card["name"] for card in cards] == ["Commander", "Treasure", "Producer", "Forest"]
        assert cards[0]["copy_selections"] == existing["copy_selections"]
        assert cards[1]["producers"] == [{"index": 0, "name": "Commander"}, {"index": 2, "name": "Producer"}]
        assert client.get("/api/automatic-checkpoints").json() == []


def test_extension_rejects_malformed_base_before_mutating_current_deck(tmp_path: Path) -> None:
    from uuid import uuid4

    import pytest

    from backend.app.deck_extension import prepare_extension
    from backend.app.image_cache import ImageCache

    original = {"index": 0, "name": "Original", "board": "mainboard", "quantity": 1,
                "candidates": [{"id": "ok"}],
                "copy_selections": [{"printing_id": "ok", "face_mode": "both"}]}
    target = Job(uuid4())
    target.entries = [original]
    corrupted = {"index": 0, "name": "Bad", "board": "mainboard", "quantity": 1,
                 "candidates": [{"id": "one"}, {"id": "one"}],
                 "copy_selections": [{"printing_id": "one", "face_mode": "both"}]}
    checkpoint: dict[str, Any] = {"state": {"operation": "extension", "base_entries": [corrupted],
                            "base_problems": []}, "entries": [], "assets": {}}
    with pytest.raises(ValueError, match="dupliqués"):
        prepare_extension(target, "", {"en"}, False, tmp_path, ImageCache(tmp_path),
                          lambda *_args, **_kwargs: None, resume=checkpoint)
    assert target.entries == [original]


def test_extension_rejects_missing_originals_before_mutation(tmp_path: Path) -> None:
    from uuid import uuid4

    import pytest

    from backend.app.deck_extension import prepare_extension
    from backend.app.image_cache import ImageCache

    target = Job(uuid4())
    image_id = "a" * 64
    base = {"index": 0, "name": "Island", "board": "mainboard", "quantity": 1,
            "candidates": [{"id": "one"}], "selected_images": [{"asset_id": image_id}],
            "copy_selections": [{"printing_id": "one", "face_mode": "both"}]}
    checkpoint: dict[str, Any] = {"state": {"operation": "extension", "base_entries": [base],
                            "base_problems": []}, "entries": [], "assets": {}}
    with pytest.raises(ValueError, match="manquants"):
        prepare_extension(target, "", {"en"}, False, tmp_path, ImageCache(tmp_path),
                          lambda *_args, **_kwargs: None, resume=checkpoint)
    assert target.entries == []


def test_real_extension_resume_keeps_base_images_and_token_links(tmp_path: Path) -> None:
    import hashlib
    from uuid import uuid4

    import pytest
    from PIL import Image

    from backend.app.deck_extension import prepare_extension
    from backend.app.deck_storage import DeckStorage
    from backend.app.image_cache import CachedImage, ImageCache
    from backend.app.jobs import Cancelled
    from backend.app.preparation import prepare
    from tests.test_preparation_tokens import Catalog, printing

    paths: list[Path] = []
    assets: dict[str, str] = {}
    candidates: list[dict[str, Any]] = []
    images: dict[str, list[dict[str, Any]]] = {}
    for number, color in enumerate(("red", "green")):
        path = tmp_path / f"base-{number}.png"
        Image.new("RGB", (75, 105), color).save(path)
        asset = hashlib.sha256(path.read_bytes()).hexdigest()
        printing_id = "custom:" + asset
        paths.append(path)
        assets[asset] = str(path)
        candidates.append({"id": printing_id, "custom_asset": asset})
        images[printing_id] = [{"asset_id": asset, "face_index": 0}]
    choices = [{"printing_id": item["id"], "face_mode": "both"} for item in candidates]
    commander = {"index": 0, "name": "Commander", "board": "commander", "quantity": 2,
                 "candidates": candidates, "selected": candidates[0],
                 "copy_selections": choices, "images_by_printing": images,
                 "selected_images": images[candidates[0]["id"]]}
    token = {"index": 1, "name": "Treasure", "board": "token", "quantity": 1,
             "token_oracle_id": "oracle-a", "producers": [{"index": 0, "name": "Commander"}],
             "candidates": [{"id": "token-a"}],
             "copy_selections": [{"printing_id": "token-a", "face_mode": "both"}]}
    token_printing = printing("Treasure", "token-a", "oracle-a", layout="token")
    stage_image = tmp_path / "stage.png"
    Image.new("RGB", (750, 1050), "blue").save(stage_image)
    cached = CachedImage(stage_image, 750, 1050, 300.0, "PNG")
    cache = ImageCache(tmp_path)
    searches: list[str] = []

    def search(name: str, language: str, *_args: Any, **kwargs: Any) -> list[dict[str, Any]]:
        searches.append(name)
        if language != "en":
            return []
        return [token_printing] if kwargs.get("tokens_only") else [printing(name, name)]

    def related(_catalog: Any, selected: dict[str, Any], _candidates: Any) -> dict[str, Any]:
        return {"token": {"name": "Treasure", "scryfall_id": "token-a"}} if selected["name"] == "Producer" else {}

    with (patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", side_effect=search),
          patch("backend.app.preparation.providers.scryfall_card_by_id", return_value=token_printing),
          patch("backend.app.preparation.providers.related_token_refs", side_effect=related),
          patch.object(cache, "get", return_value=cached)):
        interrupted = Job(uuid4())
        interrupted.entries = [commander, token]
        interrupted.assets = assets
        interrupted.checkpoint_hook = lambda snapshot: interrupted.cancel.set() if snapshot["state"]["next_index"] == 1 else None
        with pytest.raises(Cancelled):
            prepare_extension(interrupted, "Producer\nForest", {"en"}, True, tmp_path, cache, prepare)
        point = interrupted.get_checkpoint()
        assert point is not None
        assert point["state"]["operation"] == "extension"
        store = DeckStorage(tmp_path / "saved")
        saved = store.save("Interrupted", point["entries"], point["assets"],
                           metadata={"checkpoint": point["state"], "problems": point["problems"]})
        manifest, restored_assets = store.load(saved["id"])
        for path in paths:
            path.unlink()
        restored_point = {"state": manifest["metadata"]["checkpoint"],
                          "entries": manifest["entries"], "assets": restored_assets,
                          "problems": manifest["metadata"]["problems"]}
        searches.clear()
        resumed = Job(uuid4())
        prepare_extension(resumed, "", {"en"}, True, tmp_path, cache, prepare,
                          resume=restored_point)
        result = resumed.snapshot()["entries"]
        assert "Producer" not in searches
        assert [item["name"] for item in result] == ["Commander", "Treasure", "Producer", "Forest"]
        assert result[0]["copy_selections"] == choices
        assert result[1]["producers"] == [{"index": 0, "name": "Commander"},
                                          {"index": 2, "name": "Producer"}]
        assert all(Path(resumed.assets[asset]).is_file() for asset in assets)


def test_extension_resumes_token_phase_without_losing_homonymous_tokens(tmp_path: Path) -> None:
    from uuid import uuid4

    import pytest
    from PIL import Image

    from backend.app.deck_extension import prepare_extension
    from backend.app.image_cache import CachedImage, ImageCache
    from backend.app.jobs import Cancelled
    from backend.app.preparation import prepare
    from tests.test_preparation_tokens import Catalog, printing

    image_path = tmp_path / "card.png"
    Image.new("RGB", (750, 1050), "blue").save(image_path)
    cached = CachedImage(image_path, 750, 1050, 300.0, "PNG")
    cache = ImageCache(tmp_path)
    base = {"index": 0, "name": "Commander", "board": "commander", "quantity": 1,
            "candidates": [{"id": "base"}],
            "copy_selections": [{"printing_id": "base", "face_mode": "both"}]}
    token_a = printing("Treasure", "token-a", "oracle-a", layout="token")
    token_b = printing("Treasure", "token-b", "oracle-b", layout="token")
    tokens = {"token-a": token_a, "token-b": token_b}

    def search(name: str, language: str, *_args: Any, **kwargs: Any) -> list[dict[str, Any]]:
        if language != "en":
            return []
        if kwargs.get("tokens_only"):
            return [item for item in tokens.values() if item["oracle_id"] == kwargs.get("oracle_id")]
        return [printing(name, name)]

    def related(_catalog: Any, _selected: Any, _candidates: Any) -> dict[str, Any]:
        return {key: {"name": "Treasure", "scryfall_id": key} for key in tokens}

    interrupted = Job(uuid4())
    interrupted.entries = [base]
    def interrupted_lookup(_id: str, *_args: Any) -> None:
        interrupted.cancel.set()
        raise Cancelled

    with (patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", side_effect=search),
          patch("backend.app.preparation.providers.related_token_refs", side_effect=related),
          patch.object(cache, "get", return_value=cached),
          patch("backend.app.preparation.providers.scryfall_card_by_id", side_effect=interrupted_lookup),
          pytest.raises(Cancelled)):
        prepare_extension(interrupted, "Producer", {"en"}, True, tmp_path, cache, prepare)
    checkpoint = interrupted.get_checkpoint()
    assert checkpoint is not None
    assert checkpoint["state"]["next_index"] == 1
    assert len(checkpoint["state"]["refs"]) == 2

    def fetch(card_id: str, *_args: Any) -> dict[str, Any] | None:
        return tokens.get(card_id)

    with (patch("backend.app.preparation.providers.GathererCatalog", Catalog),
          patch("backend.app.preparation.providers.scryfall_printings_for_name", side_effect=search),
          patch("backend.app.preparation.providers.related_token_refs", side_effect=related),
          patch.object(cache, "get", return_value=cached),
          patch("backend.app.preparation.providers.scryfall_card_by_id", side_effect=fetch)):
        resumed = Job(uuid4())
        prepare_extension(resumed, "", {"en"}, True, tmp_path, cache, prepare, resume=checkpoint)
    entries = resumed.snapshot()["entries"]
    assert [entry["name"] for entry in entries] == ["Commander", "Producer", "Treasure", "Treasure"]
    assert {entry["token_oracle_id"] for entry in entries if entry["board"] == "token"} == {"oracle-a", "oracle-b"}
    assert entries[0]["copy_selections"] == base["copy_selections"]
