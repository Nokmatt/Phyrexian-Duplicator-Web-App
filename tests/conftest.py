"""Keep automated tests away from the user’s actual saved decks and checkpoints."""

from pathlib import Path

import pytest


@pytest.fixture(autouse=True)
def isolated_deck_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path / "test-library"))
