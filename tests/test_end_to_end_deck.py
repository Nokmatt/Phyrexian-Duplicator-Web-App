"""Synthetic end-to-end deck: preserve originals, choices, tokens and duplex layout."""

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


def test_100_cards_save_restart_restore_and_export_duplex(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "saved"))
    monkeypatch.setattr(main, "cache", tmp_path / "cache")
    sources: dict[str, str] = {}
    for number, color in enumerate(((230, 20, 20), (20, 20, 230))):
        path = tmp_path / f"face{number}.png"
        Image.new("RGB", (750, 1050), color).save(path)
        content = path.read_bytes()
        sources[hashlib.sha256(content).hexdigest()] = str(path)
    front, back = list(sources)
    def image(asset: str) -> dict[str, Any]:
        return {"face_index": 0, "asset_id": asset, "width_px": 750,
                "height_px": 1050, "dpi": 300}
    entries: list[dict[str, Any]] = []
    for number in range(100):
        asset = front if number % 2 else back
        printing = {"id": "custom:" + asset, "custom_asset": asset, "name": f"Card {number}"}
        face = image(asset)
        entries.append({"index": number, "name": f"Card {number}",
                        "board": "commander" if number == 0 else "token" if number == 99 else "mainboard",
                        "quantity": 1, "candidates": [printing], "selected": printing,
                        "selected_images": [face], "images_by_printing": {printing["id"]: [face]},
                        "copy_selections": [{"printing_id": printing["id"], "face_mode": "both"}],
                        "copy_printing_ids": [printing["id"]]})

    def fake_prepare(job: Job, *_args: Any) -> None:
        for asset, path in sources.items():
            job.register_asset(asset, path)
        for entry in entries:
            job.publish(entry)

    with patch.object(main, "prepare", side_effect=fake_prepare), TestClient(main.app) as client:
        response = client.post("/api/preparations", json={"kind": "text", "source": "100 Island"})
        job_id = response.json()["job_id"]
        assert wait_done(client, job_id)["status"] == "complete"
        saved = client.post(f"/api/preparations/{job_id}/save", json={
            "name": "Deck 100", "duplex": True, "back_mode": "custom", "back_asset_id": back,
        })
        assert saved.status_code == 201, saved.text
        deck_id = saved.json()["id"]
    for filename in sources.values():
        Path(filename).unlink()
    with TestClient(main.app) as client:
        opened = client.post(f"/api/decks/{deck_id}/open")
        assert opened.status_code == 202
        job_id = opened.json()["job_id"]
        restored = wait_done(client, job_id)
        assert [row["copy_selections"] for row in restored["entries"]] == [row["copy_selections"] for row in entries]
        assert restored["entries"][-1]["board"] == "token"
        start = client.post(f"/api/preparations/{job_id}/exports", json={
            "filename": "deck.pdf", "duplex": True, "back_mode": "custom", "back_asset_id": back,
        })
        assert start.status_code == 202, start.text
        export_id = start.json()["job_id"]
        assert wait_export(client, export_id)["status"] == "complete"
        pdf = client.get(f"/api/exports/{export_id}/download")
        assert pdf.status_code == 200
        reader = PdfReader(BytesIO(pdf.content))
        assert len(reader.pages) == 24
        for page in reader.pages:
            assert abs(float(page.mediabox.width) - 595.2756) < 0.01
            assert abs(float(page.mediabox.height) - 841.8898) < 0.01
