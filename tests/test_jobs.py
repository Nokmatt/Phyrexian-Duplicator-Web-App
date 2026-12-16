from threading import Event
from time import monotonic, sleep
from uuid import uuid4

from backend.app.jobs import Job, JobManager


def wait_status(job: Job, desired: str) -> None:
    deadline = monotonic() + 3
    while monotonic() < deadline:
        if job.snapshot()["status"] == desired:
            return
        sleep(0.01)
    raise AssertionError(f"Job never reached {desired}: {job.snapshot()}")


def test_job_shows_progress_and_partial_entries_before_completion() -> None:
    started, release = Event(), Event()

    def worker(job: Job) -> None:
        job.progress("Cartes", 1, 2)
        job.publish({"name": "Île"})
        started.set()
        assert release.wait(2)
        job.progress("Cartes", 2, 2)

    manager = JobManager()
    try:
        job = manager.submit(worker)
        assert started.wait(2)
        snapshot = job.snapshot()
        assert snapshot["status"] == "running"
        assert snapshot["completed"] == 1 and snapshot["total"] == 2
        assert snapshot["entries"] == [{"name": "Île"}]
        snapshot["entries"].clear()
        assert job.snapshot()["entries"] == [{"name": "Île"}]
        release.set()
        wait_status(job, "complete")
    finally:
        release.set()
        manager.shutdown()


def test_cancellation_is_requested_then_confirmed_by_worker() -> None:
    started, release = Event(), Event()

    def worker(job: Job) -> None:
        started.set()
        assert release.wait(2)
        job.check_cancelled()

    manager = JobManager()
    try:
        job = manager.submit(worker)
        assert started.wait(2)
        job.cancel.set()
        assert job.snapshot()["cancellation_requested"] is True
        assert job.snapshot()["status"] == "running"
        release.set()
        wait_status(job, "cancelled")
    finally:
        release.set()
        manager.shutdown()


def test_unexpected_error_is_reported_without_exposing_secrets() -> None:
    def worker(_job: Job) -> None:
        raise RuntimeError("credential=secret")

    manager = JobManager()
    try:
        job = manager.submit(worker)
        wait_status(job, "failed")
        assert "secret" not in str(job.snapshot())
    finally:
        manager.shutdown()


def test_elapsed_time_runs_during_work_then_stops_at_the_end() -> None:
    started, release = Event(), Event()

    def worker(_job: Job) -> None:
        started.set()
        assert release.wait(2)

    manager = JobManager()
    try:
        job = manager.submit(worker)
        assert started.wait(2)
        sleep(0.15)
        running = job.snapshot()["elapsed_seconds"]
        assert running is not None and running >= 0.1
        release.set()
        wait_status(job, "complete")
        final = job.snapshot()["elapsed_seconds"]
        sleep(0.15)
        assert job.snapshot()["elapsed_seconds"] == final >= running
    finally:
        release.set()
        manager.shutdown()


def test_queued_job_has_no_elapsed_time() -> None:
    assert Job(uuid4()).snapshot()["elapsed_seconds"] is None
