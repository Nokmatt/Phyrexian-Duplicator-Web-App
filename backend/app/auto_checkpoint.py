"""Coalesced, atomic checkpoints with immutable copies of printable originals."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import tempfile
import threading
import time
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from typing import Any, cast
from uuid import UUID

from PIL import Image, UnidentifiedImageError

from backend.app.deck_storage import restore_print_surfaces
from backend.app.performance import timed
from backend.app.storage_limits import MAX_MANIFEST

MAX_IMAGE = 32 * 1024 * 1024
ASSET_ID = re.compile(r"[0-9a-f]{64}\Z")


class CheckpointError(ValueError):
    """The last durable checkpoint is unavailable or invalid."""


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False) as handle:
            temp = Path(handle.name)
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        temp.replace(path)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def _validated_image(path: Path) -> bytes:
    try:
        if path.stat().st_size > MAX_IMAGE:
            raise CheckpointError("Image trop volumineuse.")
        data = path.read_bytes()
        if len(data) > MAX_IMAGE:
            raise CheckpointError("Image trop volumineuse.")
        # Verify exactly the bytes to be persisted, not a second file read.
        with Image.open(BytesIO(data)) as image:
            if image.format not in {"PNG", "JPEG", "WEBP"} or image.width * image.height > 40_000_000:
                raise CheckpointError("Image invalide.")
            image.verify()
        return data
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise CheckpointError("Original de carte inaccessible ou invalide.") from exc


class AutoCheckpointStore:
    """One writer coalesces updates; the previous published checkpoint stays intact.

    Call ``close`` on normal shutdown to flush pending work. A crash may lose work
    newer than the last published checkpoint. ``error`` exposes failed persistence.
    """
    def __init__(self, root: Path) -> None:
        self.root = root
        self._condition = threading.Condition()
        self._pending: dict[str, dict[str, Any]] = {}
        self._errors: dict[str, str] = {}
        self._writing: set[str] = set()
        self._closing = False
        self._due: dict[str, float] = {}
        self._forced: set[str] = set()
        # One bounded reusable encoding per active job. No old rows are
        # retained for a completed draft or cancelled job.
        self._encoded: dict[str, list[tuple[Any, bytes]]] = {}
        # Used only by the single writer: avoid rereading each original for every card.
        self._source_cache: dict[tuple[str, str, int, int], str] = {}
        self._target_cache: dict[tuple[str, str], tuple[int, int]] = {}
        self._worker = threading.Thread(target=self._run, name="checkpoint-writer", daemon=True)
        self._worker.start()

    def schedule(self, job_id: UUID, snapshot: dict[str, Any]) -> None:
        """Queue an isolated snapshot; replace older pending work for this job."""
        self.schedule_frozen(job_id, deepcopy(snapshot))

    def schedule_frozen(self, job_id: UUID, snapshot: dict[str, Any]) -> None:
        """Caller owns the boundary and will never mutate its contents."""
        key = job_id.hex
        with self._condition:
            if self._closing:
                raise CheckpointError("Le service de sauvegarde est arrêté.")
            self._pending[key] = snapshot
            self._condition.notify_all()

    def release(self, job_id: UUID) -> list[tuple[Any, bytes]]:
        """Release in-memory encodings without deleting a recovery point."""
        self.flush_job(job_id)
        with self._condition:
            self._due.pop(job_id.hex, None)
            return self._encoded.pop(job_id.hex, [])

    def error(self, job_id: UUID) -> str | None:
        with self._condition:
            return self._errors.get(job_id.hex)

    def pending(self, job_id: UUID) -> bool:
        """Report whether a snapshot is queued or being written."""
        with self._condition:
            return job_id.hex in self._pending or job_id.hex in self._writing

    def flush(self) -> None:
        with self._condition:
            self._forced.update(self._pending)
            self._condition.notify_all()
            while self._pending or self._writing:
                self._condition.wait()

    def flush_job(self, job_id: UUID) -> None:
        key = job_id.hex
        with self._condition:
            if key in self._pending:
                self._forced.add(key)
                self._condition.notify_all()
            while key in self._pending or key in self._writing:
                self._condition.wait()

    def mark_complete(self, job_id: UUID) -> None:
        """Hide a finished job: subsequent deck edits are not part of this snapshot."""
        self.flush_job(job_id)
        if self.error(job_id):
            raise CheckpointError("La sauvegarde automatique a échoué.")
        self.release(job_id)
        _atomic_write(self.root / job_id.hex / "complete", b"complete")

    def available(self) -> list[dict[str, Any]]:
        if not self.root.is_dir():
            return []
        result: list[dict[str, Any]] = []
        for directory in self.root.iterdir():
            try:
                key = UUID(directory.name)
                if key.hex != directory.name or not directory.is_dir() or (directory / "complete").exists():
                    continue
                path = directory / "checkpoint.json"
                if path.stat().st_size > MAX_MANIFEST:
                    continue
                item: Any = json.loads(path.read_text(encoding="utf-8"))
                if not isinstance(item, dict):
                    continue
                record = cast(dict[str, Any], item)
                raw_state: Any = record.get("state")
                if not isinstance(raw_state, dict):
                    continue
                state = cast(dict[str, Any], raw_state)
                rows: Any = state.get("rows")
                next_index: Any = state.get("next_index")
                if not isinstance(rows, list) or type(next_index) is not int or not 0 <= next_index <= len(cast(list[Any], rows)):
                    continue
                result.append({"job_id": str(key), "completed": next_index, "total": len(cast(list[Any], rows)), "saved_at": path.stat().st_mtime})
            except (OSError, ValueError, TypeError):
                continue
        return result

    def close(self) -> None:
        with self._condition:
            self._closing = True
            self._condition.notify_all()
        self._worker.join()

    def _run(self) -> None:
        while True:
            with self._condition:
                while not self._pending and not self._closing:
                    self._condition.wait()
                if not self._pending and self._closing:
                    return
                now = time.monotonic()
                def deadline(k: str) -> float:
                    return 0 if self._closing or k in self._forced else self._due.get(k, 0)
                key = min(self._pending, key=deadline)
                delay = deadline(key) - now
                if delay > 0:
                    self._condition.wait(delay)
                    continue
                self._forced.discard(key)
                self._due[key] = now + 1
                snapshot = self._pending.pop(key)
                self._writing.add(key)
            try:
                self._save(key, snapshot)
            except Exception:
                logging.getLogger(__name__).exception("Automatic checkpoint failed")
                with self._condition:
                    self._errors[key] = "La sauvegarde automatique a échoué."
            else:
                with self._condition:
                    self._errors.pop(key, None)
            finally:
                with self._condition:
                    self._writing.remove(key)
                    self._condition.notify_all()

    @timed("checkpoint.write")
    def _save(self, key: str, snapshot: dict[str, Any]) -> None:
        assets: Any = snapshot.get("assets")
        if not isinstance(assets, dict) or not isinstance(snapshot.get("state"), dict):
            raise CheckpointError("Point de reprise invalide.")
        directory = self.root / key
        hashes: dict[str, str] = {}
        for asset, path in cast(dict[Any, Any], assets).items():
            if not isinstance(asset, str) or not ASSET_ID.fullmatch(asset) or not isinstance(path, str):
                raise CheckpointError("Identité d’image invalide.")
            try:
                stat = Path(path).stat()
            except OSError as exc:
                raise CheckpointError("Original de carte inaccessible.") from exc
            cache_key = (key, path, stat.st_size, stat.st_mtime_ns)
            digest = self._source_cache.get(cache_key)
            if digest is not None:
                try:
                    stored = (directory / "assets" / digest).stat()
                except OSError:
                    pass
                else:
                    if self._target_cache.get((key, digest)) == (stored.st_size, stored.st_mtime_ns):
                        hashes[asset] = digest
                        continue
            data = _validated_image(Path(path))
            digest = hashlib.sha256(data).hexdigest()
            target = directory / "assets" / digest
            if (not target.is_file() or target.stat().st_size > MAX_IMAGE or
                    hashlib.sha256(target.read_bytes()).hexdigest() != digest):
                source = Path(path)
                # Only the app's atomic, immutable remote cache is safe to link.
                if (source.parent.name == "originals" and source.suffix == ".img"
                        and ASSET_ID.fullmatch(source.stem) and not source.is_symlink()
                        and not target.exists()):
                    target.parent.mkdir(parents=True, exist_ok=True)
                    try:
                        target.hardlink_to(source)
                    except OSError:
                        _atomic_write(target, data)
                    else:
                        if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
                            _atomic_write(target, data)
                else:
                    _atomic_write(target, data)
            stored = target.stat()
            self._target_cache[(key, digest)] = (stored.st_size, stored.st_mtime_ns)
            self._source_cache[cache_key] = digest
            hashes[asset] = digest
        manifest = {"version": 1, "state": snapshot["state"], "entries": snapshot.get("entries", []),
                    "problems": snapshot.get("problems", []), "assets": hashes}
        try:
            def encode(value: Any) -> bytes:
                return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
            # Preserve the JSON schema. Encode each immutable row once per preparation.
            rows = cast(list[Any], manifest.pop("entries"))
            # A completed draft can reuse the last checkpoint's encodings.
            # Identity, not the index alone, must still match (e.g. token producers).
            inherited = cast(list[tuple[Any, bytes]], snapshot.get("_blocks", []))
            previous = self._encoded.get(key, inherited)
            blocks = [(row, previous[i][1] if i < len(previous) and previous[i][0] is row
                       else encode(row)) for i, row in enumerate(rows)]
            if "next_index" in snapshot["state"]:
                self._encoded[key] = blocks
            data = b"".join((encode(manifest)[:-1], b',"entries":[',
                             b",".join(block for _, block in blocks), b"]}"))
        except (ValueError, TypeError) as exc:
            raise CheckpointError("Données de reprise invalides.") from exc
        if len(data) > MAX_MANIFEST:
            raise CheckpointError("Point de reprise trop volumineux.")
        _atomic_write(directory / "checkpoint.json", data)

    @timed("checkpoint.read")
    def load(self, job_id: UUID) -> dict[str, Any]:
        directory = self.root / job_id.hex
        try:
            if (directory / "complete").exists():
                raise CheckpointError("Cette préparation est terminée ; ce point peut être périmé.")
            source = directory / "checkpoint.json"
            if source.stat().st_size > MAX_MANIFEST:
                raise CheckpointError("Point de reprise trop volumineux.")
            manifest: Any = json.loads(source.read_text(encoding="utf-8"))
            if not isinstance(manifest, dict):
                raise CheckpointError("Point de reprise invalide.")
            manifest = cast(dict[str, Any], manifest)
            if manifest.get("version") != 1:
                raise CheckpointError("Point de reprise invalide.")
            assets: Any = manifest.get("assets")
            if not isinstance(assets, dict):
                raise CheckpointError("Images de reprise invalides.")
            restored: dict[str, str] = {}
            for key, digest in cast(dict[Any, Any], assets).items():
                if (not isinstance(key, str) or not ASSET_ID.fullmatch(key) or
                        not isinstance(digest, str) or not ASSET_ID.fullmatch(digest)):
                    raise CheckpointError("Identité d’image invalide.")
                path = directory / "assets" / digest
                data = _validated_image(path)
                if hashlib.sha256(data).hexdigest() != digest:
                    raise CheckpointError("Original de reprise corrompu.")
                restored[key] = str(path)
            restore_print_surfaces(manifest["entries"])
            return {"state": manifest["state"], "entries": manifest["entries"],
                    "problems": manifest.get("problems", []), "assets": restored}
        except (OSError, KeyError, ValueError, TypeError) as exc:
            if isinstance(exc, CheckpointError):
                raise
            raise CheckpointError("Point de reprise indisponible ou corrompu.") from exc
