"""Recovery of automatically saved completed decks."""

from typing import Any, Literal, cast
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from backend.app.auto_checkpoint import CheckpointError
from backend.app.finished_drafts import FinishedDraftStore
from backend.app.jobs import Job, JobManager

router = APIRouter()


class DraftSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    duplex: bool = False
    back_mode: Literal["official", "custom"] = "official"
    back_asset_id: str | None = None


@router.get("/api/finished-drafts")
def list_drafts(request: Request) -> list[dict[str, Any]]:
    store = cast(FinishedDraftStore, request.app.state.finished_drafts)
    jobs = cast(JobManager, request.app.state.jobs)
    # Do not offer a stale snapshot while its owner is active in this server.
    return [draft for draft in store.available() if jobs.get(UUID(str(draft["draft_id"]))) is None]


@router.post("/api/finished-drafts/{draft_id}/open", status_code=202)
def open_draft(draft_id: UUID, request: Request) -> dict[str, Any]:
    store = cast(FinishedDraftStore, request.app.state.finished_drafts)
    jobs = cast(JobManager, request.app.state.jobs)
    if jobs.get(draft_id) is not None:
        raise HTTPException(status_code=409, detail="Ce deck est déjà actif.")
    try:
        snapshot = store.load(draft_id)
    except (CheckpointError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    state = cast(dict[str, Any], snapshot["state"])
    raw_metadata: Any = state.get("metadata") or {}
    if not isinstance(raw_metadata, dict):
        raise HTTPException(status_code=422, detail="Métadonnées de brouillon invalides.")
    metadata = cast(dict[str, Any], raw_metadata)

    def restore(job: Job) -> None:
        job.check_cancelled()
        with job.lock:
            job.entries = snapshot["entries"]
            job.assets = snapshot["assets"]
            job.draft_metadata = metadata
        # Keep the deck read-only until its independent copy has been verified.
        store.finalize(job)
        with job.lock:
            # Commit retirement and completion together with respect to cancellation.
            if job.cancel.is_set():
                store.store.mark_complete(job.id)
                job.check_cancelled()
            store.store.mark_complete(draft_id)
            job.status, job.stage = "complete", "Terminé"

    job = jobs.submit(restore)
    return {"job_id": str(job.id), "metadata": metadata}


@router.put("/api/preparations/{job_id}/draft-settings")
def update_draft_settings(job_id: UUID, data: DraftSettings, request: Request) -> dict[str, bool]:
    jobs = cast(JobManager, request.app.state.jobs)
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    with job.lock:
        if job.status != "complete":
            raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
        if data.back_asset_id and data.back_asset_id not in job.assets:
            raise HTTPException(status_code=422, detail="Dos personnalisé introuvable.")
        if data.duplex and data.back_mode == "custom" and not data.back_asset_id:
            raise HTTPException(status_code=422, detail="Dos personnalisé introuvable.")
        job.draft_metadata = {"duplex": data.duplex, "back_mode": data.back_mode,
                              **({"back": {"asset_id": data.back_asset_id}} if data.back_asset_id else {})}
        job.draft_dirty = True
    job.save_draft()
    return {"ok": True}


@router.get("/api/preparations/{job_id}/draft-status")
def draft_status(job_id: UUID, request: Request) -> dict[str, Any]:
    jobs = cast(JobManager, request.app.state.jobs)
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    store = cast(FinishedDraftStore, request.app.state.finished_drafts).store
    with job.lock:
        local_error = job.draft_error
        dirty = job.draft_dirty
        pending = store.pending(job_id)
        error = local_error or store.error(job_id)
        waiting = job.status in {"queued", "running"} or (
            job.status == "complete" and (dirty or pending)
        )
        saved = (job.status == "complete" and not waiting and not error
                 and (store.root / job_id.hex / "checkpoint.json").is_file())
    return {"pending": waiting and not error, "error": error, "saved": saved}
