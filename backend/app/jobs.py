"""Bounded in-process preparation jobs with cooperative cancellation."""

import logging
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

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            return deepcopy({"job_id": str(self.id), "status": self.status, "stage": self.stage,
                             "completed": self.completed, "total": self.total,
                             "entries": self.entries, "problems": self.problems,
                             "cancellation_requested": self.cancel.is_set()})


class JobManager:
    def __init__(self) -> None:
        self._jobs: dict[UUID, Job] = {}
        self._lock = Lock()
        self._executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="preparation")

    def submit(self, worker: Callable[[Job], None], fingerprint: str = "") -> Job:
        job = Job(uuid4(), fingerprint=fingerprint)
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
            worker(job)
            job.check_cancelled()
        except Cancelled:
            with job.lock:
                job.status, job.stage = "cancelled", "Arrêté"
        except Exception:
            logging.getLogger(__name__).exception("Preparation failed")
            job.warn("preparation_failed", "La préparation a échoué. Vérifie la source et réessaie.")
            with job.lock:
                job.status, job.stage = "failed", "Échec"
        else:
            with job.lock:
                job.status, job.stage = "complete", "Terminé"

    def shutdown(self) -> None:
        with self._lock:
            jobs = list(self._jobs.values())
        for job in jobs:
            job.cancel.set()
        self._executor.shutdown(wait=True, cancel_futures=True)
