"""Durable, coalesced snapshots of prepared decks without changing originals."""

from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path
from typing import Any, cast
from uuid import UUID

from backend.app.auto_checkpoint import AutoCheckpointStore, CheckpointError
from backend.app.deck_storage import _asset_refs, _validate_entries  # pyright: ignore[reportPrivateUsage]  # Same archive invariants.
from backend.app.jobs import Job
from backend.app.performance import timed
from backend.app.storage_limits import MAX_MANIFEST


class FinishedDraftStore:
    """Store completed deck snapshots, including choices and referenced originals.

    This is recovery, not an external backup. An abrupt exit can lose changes
    submitted after the last successfully published snapshot.
    """

    def __init__(self, root: Path) -> None:
        self.store = AutoCheckpointStore(root)

    def schedule(self, job: Job, *, finalizing: bool = False) -> None:
        with job.lock:
            if job.status != "complete" and not (finalizing and job.status == "running"):
                return
            # Application edits replace fields (including the custom-printing
            # list). Snapshot row shells; provider descriptions stay immutable.
            # The preparation worker still has exclusive ownership until finalize returns.
            sealed = finalizing and job.status == "running" and bool(job.checkpoint_blocks)
            entries = list(job.entries) if sealed else [dict(entry) for entry in job.entries]
            metadata = deepcopy(job.draft_metadata)
            needed = _asset_refs(entries) | _asset_refs(metadata)
            assets = {key: value for key, value in job.assets.items() if key in needed}
            if needed - assets.keys():
                job.draft_error = "Sauvegarde automatique impossible : original manquant."
                return
            # Keep snapshots ordered with respect to mutations guarded by job.lock.
            self.store.schedule_frozen(job.id, {"state": {"version": 1, "kind": "finished-deck", "metadata": metadata},
                                         "entries": entries, "assets": assets, "problems": [],
                                         "_blocks": job.checkpoint_blocks if sealed else []})
            job.draft_error = None
            job.draft_dirty = False

    @timed("draft")
    def finalize(self, job: Job) -> None:
        """Publish the completed deck before retiring any resumable checkpoint."""
        self.schedule(job, finalizing=True)
        with job.lock:
            error = job.draft_error
        if error:
            raise CheckpointError(error)
        self.store.flush_job(job.id)
        if self.store.error(job.id):
            raise CheckpointError("La sauvegarde automatique du deck a échoué.")
        # Recovery must verify that the successor can actually be reopened
        # before retiring its predecessor. Keep the independent read-back here.
        self.load(job.id)

    def available(self) -> list[dict[str, Any]]:
        root = self.store.root
        if not root.is_dir():
            return []
        result: list[dict[str, Any]] = []
        for path in root.iterdir():
            try:
                job_id = UUID(path.name)
                if job_id.hex != path.name or not path.is_dir() or (path / "complete").exists():
                    continue
                manifest = path / "checkpoint.json"
                if manifest.stat().st_size > MAX_MANIFEST:
                    continue
                data: Any = json.loads(manifest.read_text(encoding="utf-8"))
                if not isinstance(data, dict):
                    continue
                data = cast(dict[str, Any], data)
                state = cast(dict[str, Any], data["state"])
                if state.get("kind") != "finished-deck" or state.get("version") != 1:
                    continue
                entries = cast(list[dict[str, Any]], data["entries"])
                _validate_entries(entries)
                commander = next((e for e in entries if e.get("board") == "commander" and e.get("quantity", 0) > 0), None)
                result.append({"draft_id": str(job_id), "name": (commander or {}).get("name") or "Deck préparé",
                               "count": sum(e["quantity"] for e in entries),
                               "saved_at": (path / "checkpoint.json").stat().st_mtime})
            except (OSError, ValueError, TypeError, KeyError, AttributeError, CheckpointError):
                continue
        return sorted(result, key=lambda item: item["saved_at"], reverse=True)

    def load(self, draft_id: UUID) -> dict[str, Any]:
        self.store.flush_job(draft_id)
        snapshot = self.store.load(draft_id)
        state = cast(dict[str, Any], snapshot["state"])
        if state.get("version") != 1 or state.get("kind") != "finished-deck":
            raise CheckpointError("Brouillon invalide.")
        _validate_entries(snapshot["entries"])
        needed = _asset_refs(snapshot["entries"]) | _asset_refs(state.get("metadata", {}))
        if not needed.issubset(snapshot["assets"]):
            raise CheckpointError("Un original du brouillon est manquant.")
        return snapshot

    def close(self) -> None:
        self.store.close()
