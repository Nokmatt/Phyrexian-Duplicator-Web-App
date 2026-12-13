from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.app.contracts import Deck, DeckEntry, ImageRef, JobProgress, Printing
from backend.app.main import app


def test_contract_round_trip_keeps_each_copy_and_face() -> None:
    data = {
        "entries": [{"name": "Île", "quantity": 2, "selections": [
            {"printing_id": "fr-1", "face_mode": "face1"},
            {"printing_id": "en-2", "face_mode": "both"},
        ]}, {"name": "Treasure", "quantity": 1, "board": "token"}],
    }
    deck = Deck.model_validate(data)
    restored = Deck.model_validate_json(deck.model_dump_json())
    assert restored == deck
    assert [choice.printing_id for choice in restored.entries[0].selections] == ["fr-1", "en-2"]
    assert restored.entries[0].selections[0].face_mode == "face1"
    assert restored.entries[1].board == "token"


def test_original_and_preview_have_independent_uris() -> None:
    printing = Printing.model_validate({
        "id": "1", "source": "Scryfall", "language": "fr", "faces": [
            {"name": "Recto", "image": {"original_uri": "original", "preview_uri": "small"}},
            {"name": "Verso", "image": {"original_uri": "back"}},
        ],
    })
    assert printing.faces[0].image == ImageRef(original_uri="original", preview_uri="small")
    assert printing.faces[1].image is not None
    assert printing.faces[1].image.original_uri == "back"


def test_inconsistent_selection_and_progress_are_rejected() -> None:
    with pytest.raises(ValidationError):
        DeckEntry.model_validate({"name": "Île", "quantity": 2, "selections": [{"printing_id": "one"}]} )
    with pytest.raises(ValidationError):
        JobProgress.model_validate({"job_id": uuid4(), "status": "running", "stage": "search", "completed": 3, "total": 2})
    with pytest.raises(ValidationError):
        Printing.model_validate({"id": "1", "source": "source", "language": "de", "faces": [{"name": "face"}]})


def test_health_endpoint() -> None:
    with TestClient(app) as client:
        response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
