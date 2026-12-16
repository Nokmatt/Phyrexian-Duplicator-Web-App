"""Bounded in-process preparation jobs with cooperative cancellation."""

import logging
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from dataclasses import dataclass, field
from threading import Event, Lock
from typing import Any
from uuid import UUID, uuid4


class Cancelled(Exception):
    """The worker observed a cancellation request."""


@dataclass
class Job:
    id: UUID
    fingerprint: str = ""
    cancel: Event = field(default_factory=Event)
    lock: Lock = field(default_factory=Lock)
    status: str = "queued"
    stage: str = "En attente"
    completed: int = 0
    total: int | None = None
    entries: list[dict[str, Any]] = field(default_factory=list[dict[str, Any]])
    problems: list[dict[str, str]] = field(default_factory=list[dict[str, str]])
    assets: dict[str, str] = field(default_factory=dict[str, str])
    checkpoint: dict[str, Any] | None = None
    checkpoint_hook: Callable[[dict[str, Any]], None] | None = None
    draft_hook: Callable[["Job"], None] | None = None
    finalize_draft_hook: Callable[["Job"], None] | None = None
    draft_metadata: dict[str, Any] = field(default_factory=dict[str, Any])
    draft_error: str | None = None
    draft_dirty: bool = True
    started_at: float | None = None
    finished_at: float | None = None

    def commit_checkpoint(self, state: dict[str, Any]) -> None:
        """Record a consistent card boundary; never persist an in-flight row."""
        with self.lock:
            self.checkpoint = {"state": deepcopy(state), "entries": list(self.entries),
                               "assets": dict(self.assets), "problems": list(self.problems)}
        # Never perform persistence or invoke application code while holding the UI lock.
        if self.checkpoint_hook is not None:
            snapshot = self.get_checkpoint()
            if snapshot is not None:
                self.checkpoint_hook(snapshot)

    def get_checkpoint(self) -> dict[str, Any] | None:
        with self.lock:
            return deepcopy(self.checkpoint)

    def request_cancel(self) -> bool:
        """Request cancellation only while the operation can still observe it."""
        with self.lock:
            if self.status not in {"queued", "running"}:
                return False
            self.cancel.set()
            return True

    def save_draft(self) -> None:
        """Schedule an independent snapshot after a successful change."""
        if self.draft_hook is not None:
            try:
                self.draft_hook(self)
            except Exception:
                logging.getLogger(__name__).exception("Draft autosave scheduling failed")
                with self.lock:
                    self.draft_error = "La sauvegarde automatique du deck a échoué."

    def finish(self) -> None:
        """Publish a normal worker's result unless recovery already committed it."""
        with self.lock:
            if self.status == "complete" and not self.draft_dirty:
                return
            self.finished_at = time.monotonic()
            if self.cancel.is_set():
                self.status, self.stage = "cancelled", "Arrêté"
                return
            self.status, self.stage = "complete", "Terminé"
            self.draft_dirty = True
        self.save_draft()

    def check_cancelled(self) -> None:
        if self.cancel.is_set():
            raise Cancelled

    def progress(self, stage: str, completed: int, total: int | None) -> None:
        self.check_cancelled()
        with self.lock:
            self.stage, self.completed, self.total = stage, completed, total

    def publish(self, entry: dict[str, Any]) -> None:
        self.check_cancelled()
        with self.lock:
            self.entries.append(entry)

    def register_asset(self, key: str, path: str) -> None:
        self.check_cancelled()
        with self.lock:
            self.assets[key] = path

    def asset(self, key: str) -> str | None:
        with self.lock:
            return self.assets.get(key)

    def warn(self, code: str, message: str, entry_name: str = "") -> None:
        with self.lock:
            self.problems.append({"code": code, "message": message, "entry_name": entry_name})

    def elapsed(self) -> float | None:
        """Seconds of work so far, on this server's clock; the caller holds the lock."""
        if self.started_at is None:
            return None
        end = self.finished_at if self.finished_at is not None else time.monotonic()
        return round(end - self.started_at, 1)

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            return deepcopy({"job_id": str(self.id), "status": self.status, "stage": self.stage,
                             "completed": self.completed, "total": self.total,
                             "entries": self.entries, "problems": self.problems,
                             "cancellation_requested": self.cancel.is_set(),
                             "elapsed_seconds": self.elapsed()})


class JobManager:
    def __init__(self, draft_hook: Callable[[Job], None] | None = None,
                 finalize_draft_hook: Callable[[Job], None] | None = None) -> None:
        self._draft_hook = draft_hook
        self._finalize_draft_hook = finalize_draft_hook
        self._jobs: dict[UUID, Job] = {}
        self._lock = Lock()
        self._executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="preparation")

    def submit(self, worker: Callable[[Job], None], fingerprint: str = "") -> Job:
        job = Job(uuid4(), fingerprint=fingerprint, draft_hook=self._draft_hook,
                  finalize_draft_hook=self._finalize_draft_hook)
        with self._lock:
            self._jobs[job.id] = job
        self._executor.submit(self._run, job, worker)
        return job

    def get(self, job_id: UUID) -> Job | None:
        with self._lock:
            return self._jobs.get(job_id)

    @staticmethod
    def _run(job: Job, worker: Callable[[Job], None]) -> None:
        try:
            job.check_cancelled()
            with job.lock:
                job.status = "running"
                job.started_at = time.monotonic()
            worker(job)
            job.check_cancelled()
        except Cancelled:
            with job.lock:
                job.status, job.stage = "cancelled", "Arrêté"
                job.finished_at = time.monotonic()
        except Exception:
            logging.getLogger(__name__).exception("Preparation failed")
            job.warn("preparation_failed", "La préparation a échoué. Vérifie la source et réessaie.")
            with job.lock:
                job.status, job.stage = "failed", "Échec"
                job.finished_at = time.monotonic()
        else:
            job.finish()
        finally:
            # A worker may publish its own final status, as a recovered draft does.
            with job.lock:
                if job.finished_at is None:
                    job.finished_at = time.monotonic()

    def shutdown(self) -> None:
        with self._lock:
            jobs = list(self._jobs.values())
        for job in jobs:
            job.request_cancel()
        self._executor.shutdown(wait=True, cancel_futures=True)
