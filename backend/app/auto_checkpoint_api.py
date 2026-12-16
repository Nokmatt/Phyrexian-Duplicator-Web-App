"""Routes and coordination for interrupted-preparation automatic checkpoints."""

from collections.abc import Callable
from pathlib import Path
from typing import Any, cast
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request

from backend.app.auto_checkpoint import AutoCheckpointStore, CheckpointError
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job, JobManager
from backend.app.preparation import prepare

router = APIRouter()


def run_with_checkpoint(
    job: Job, store: AutoCheckpointStore, action: Callable[[], None],
    *, supersedes: UUID | None = None,
) -> None:
    """Keep the last durable boundary; never advertise completed jobs as resumable."""
    job.checkpoint_writer = lambda snapshot: store.schedule_frozen(job.id, snapshot)
    try:
        action()
        job.check_cancelled()
    finally:
        job.checkpoint_writer = None
        blocks = store.release(job.id)
    if job.checkpoint is None:
        return
    try:
        # A completed deck must be durable before its last recoverable boundary
        # is hidden; otherwise a crash between these operations loses the work.
        if job.finalize_draft_hook is not None:
            job.checkpoint_blocks = blocks
            try:
                job.finalize_draft_hook(job)
            finally:
                job.checkpoint_blocks = []
        # Cancellation and checkpoint retirement form one decision: once the
        # markers are durable, the API must not accept a late cancellation.
        with job.lock:
            job.check_cancelled()
            if supersedes is not None:
                store.mark_complete(supersedes)
            store.mark_complete(job.id)
            job.status, job.stage = "complete", "Terminé"
    except (CheckpointError, OSError) as exc:
        job.warn("checkpoint_write_failed", "La sauvegarde automatique a échoué.")
        raise CheckpointError("État de sauvegarde automatique indisponible.") from exc


@router.get("/api/automatic-checkpoints")
def list_automatic(request: Request) -> list[dict[str, Any]]:
    store = cast(AutoCheckpointStore, request.app.state.auto_checkpoints)
    jobs = cast(JobManager, request.app.state.jobs)
    result: list[dict[str, Any]] = []
    for item in store.available():
        job = jobs.get(UUID(str(item["job_id"])))
        if job is not None and job.snapshot()["status"] in {"queued", "running", "complete"}:
            continue
        result.append(item)
    return result


@router.post("/api/automatic-checkpoints/{checkpoint_id}/resume", status_code=202)
def resume_automatic(checkpoint_id: UUID, request: Request) -> dict[str, str]:
    store = cast(AutoCheckpointStore, request.app.state.auto_checkpoints)
    jobs = cast(JobManager, request.app.state.jobs)
    old = jobs.get(checkpoint_id)
    if old is not None and old.snapshot()["status"] in {"queued", "running", "complete"}:
        raise HTTPException(status_code=409, detail="Cette préparation est active ou terminée.")
    store.flush_job(checkpoint_id)
    try:
        previous = store.load(checkpoint_id)
    except CheckpointError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    state: Any = previous.get("state")
    if not isinstance(state, dict):
        raise HTTPException(status_code=422, detail="Point de reprise invalide.")
    state = cast(dict[str, Any], state)
    raw_languages: Any = state.get("languages")
    if (not isinstance(raw_languages, list) or not raw_languages or
            any(not isinstance(item, str) or item not in {"fr", "en"}
                for item in cast(list[Any], raw_languages)) or
            not isinstance(state.get("include_tokens"), bool)):
        raise HTTPException(status_code=422, detail="Options de reprise invalides.")
    languages = set(cast(list[str], raw_languages))
    image_cache = cast(ImageCache, request.app.state.image_cache)
    cache = Path(image_cache.root).parent

    def worker(job: Job) -> None:
        if state.get("operation") == "extension":
            from backend.app.deck_extension import prepare_extension
            run_with_checkpoint(job, store, lambda: prepare_extension(job, "", languages,
                bool(state["include_tokens"]), cache, image_cache, prepare, resume=previous),
                supersedes=checkpoint_id)
        else:
            run_with_checkpoint(job, store, lambda: prepare(job, "", "text", languages,
                bool(state["include_tokens"]), cache, image_cache, resume=previous),
                supersedes=checkpoint_id)

    job = jobs.submit(worker)
    return {"job_id": str(job.id)}
