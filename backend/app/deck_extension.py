"""Transactional extension of an existing prepared deck."""

from collections.abc import Callable
from copy import deepcopy
from pathlib import Path
from typing import Any, cast

from backend.app.deck_storage import _asset_refs, _validate_entries, restore_print_surfaces  # pyright: ignore[reportPrivateUsage]  # Enforce shared archive invariants.
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job


def merge_additions(existing: list[dict[str, Any]], additions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Append cards, merging only tokens whose underlying identity is provably equal."""
    result = deepcopy(existing)
    used = {int(entry["index"]) for entry in result}
    cursor = max(used, default=-1) + 1
    index_map: dict[int, int] = {}
    for item in additions:
        index_map[int(item["index"])] = cursor
        cursor += 1
    for item in additions:
        card = deepcopy(item)
        card["index"] = index_map[int(item["index"])]
        card["resume_key"] = f"extension:{card['index']}"
        if card.get("producers"):
            card["producers"] = [dict(p, index=index_map.get(int(p["index"]), int(p["index"])))
                                 for p in card["producers"]]
        if card.get("board") == "token":
            oracle = card.get("token_oracle_id")
            source = card.get("token_source_id")
            match = next((candidate for candidate in result if candidate.get("board") == "token" and (
                (oracle and candidate.get("token_oracle_id") == oracle) or
                (source and candidate.get("token_source_id") == source))), None)
            if match is not None:
                producers = match.setdefault("producers", [])
                for producer in card.get("producers", []):
                    if producer not in producers:
                        producers.append(producer)
                continue
        result.append(card)
    return result


class ExtensionStage(Job):
    """Stage additions separately while exposing their progress on the new job."""

    def __init__(self, target: Job, prefix: str = "Ajout") -> None:
        super().__init__(id=target.id, cancel=target.cancel)
        self.target = target
        self.prefix = prefix

    def progress(self, stage: str, completed: int, total: int | None) -> None:
        self.target.progress(self.prefix + " · " + stage, completed, total)


def prepare_extension(
    target: Job, source: str, languages: set[str], include_tokens: bool,
    cache: Path, images: ImageCache, prepare_fn: Callable[..., None],
    resume: dict[str, Any] | None = None,
) -> None:
    """Prepare additions in a private stage; checkpoint them with the immutable base."""
    if resume is not None:
        raw_state: Any = resume.get("state")
        if not isinstance(raw_state, dict):
            raise ValueError("Point de reprise de l’ajout invalide.")
        state = cast(dict[str, Any], raw_state)
        raw_entries: Any = state.get("base_entries")
        raw_problems: Any = state.get("base_problems")
        if (state.get("operation") != "extension" or not isinstance(raw_entries, list)
                or not isinstance(raw_problems, list)
                or any(not isinstance(item, dict) for item in cast(list[Any], raw_entries))
                or any(not isinstance(item, dict) for item in cast(list[Any], raw_problems))):
            raise ValueError("Deck d’origine du point de reprise invalide.")
        # A portable checkpoint is untrusted: validate the base and staged cards
        # before mutating the target, and require every referenced original.
        _validate_entries(raw_entries)
        staged: Any = resume.get("entries")
        _validate_entries(staged)
        checkpoint_assets: Any = resume.get("assets")
        if not isinstance(checkpoint_assets, dict):
            raise ValueError("Originaux du point de reprise manquants.")
        restored_assets = cast(dict[str, str], checkpoint_assets)
        if (not _asset_refs(raw_entries).issubset(restored_assets) or
                not _asset_refs(staged).issubset(restored_assets)):
            raise ValueError("Originaux du point de reprise manquants.")
        with target.lock:
            target.entries = deepcopy(cast(list[dict[str, Any]], raw_entries))
            restore_print_surfaces(target.entries)
            target.assets = dict(restored_assets)
            target.problems = deepcopy(cast(list[dict[str, str]], raw_problems))
    with target.lock:
        base_entries = deepcopy(target.entries)
        base_assets = dict(target.assets)
        base_problems = deepcopy(target.problems)
    stage = ExtensionStage(target)

    def forward(snapshot: dict[str, Any]) -> None:
        state = {**snapshot["state"], "operation": "extension",
                 "base_entries": base_entries, "base_problems": base_problems}
        point = {"state": state, "entries": snapshot["entries"],
                 "assets": {**base_assets, **snapshot["assets"]},
                 "problems": snapshot["problems"]}
        with target.lock:
            target.checkpoint = point
        if target.checkpoint_writer is not None:
            target.checkpoint_writer(point)
        if target.checkpoint_hook is not None:
            target.checkpoint_hook(deepcopy(point))

    stage.checkpoint_writer = forward
    if resume is None:
        prepare_fn(stage, source, "text", languages, include_tokens, cache, images)
    else:
        prepare_fn(stage, source, "text", languages, include_tokens, cache, images, resume=resume)
    target.check_cancelled()
    combined = merge_additions(base_entries, stage.entries)
    if len(combined) > 500:
        raise ValueError("Le deck et ses tokens dépassent 500 entrées.")
    with target.lock:
        target.check_cancelled()
        target.entries = combined
        target.assets.update(stage.assets)
        target.problems.extend(stage.problems)
