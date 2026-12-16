"""Asynchronous PDF exports from immutable preparation snapshots."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Literal, cast
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field

from backend.app.image_cache import MAX_BYTES, ImageCache, ImageCacheError, ImageCancelled
from backend.app.jobs import Cancelled, Job, JobManager
from backend.app.pdf_export import CardCopy, build_pdf
from backend.app.preparation import printing_uris

router = APIRouter()
OFFICIAL_BACK = "https://backs.scryfall.io/png/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.png"


class PdfRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filename: str = Field(default="Deck.pdf", max_length=200)
    duplex: bool = False
    back_mode: Literal["official", "custom"] = "official"
    back_asset_id: str | None = None


def clean_filename(raw: str) -> str:
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "-", raw).strip(" .")
    if name.lower().endswith(".pdf"):
        name = name[:-4].strip(" .")
    if name.split(".", 1)[0].upper() in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)),
                        *(f"LPT{i}" for i in range(1, 10))}:
        name = "_" + name
    return (name or "Deck") + ".pdf"


def _get_job(request: Request, job_id: UUID, *, export: bool = False) -> Job:
    jobs = cast(JobManager, request.app.state.exports if export else request.app.state.jobs)
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Opération introuvable.")
    return job


def _copies_locked(entries: list[dict[str, Any]], assets: dict[str, str]) -> list[CardCopy]:
    copies: list[CardCopy] = []
    for entry in entries:
        name = str(entry.get("name") or "Carte")
        quantity = entry.get("quantity")
        choices: list[dict[str, Any]] = entry.get("copy_selections") or []
        if type(quantity) is int and quantity == 0:
            # Removed cards remain in imported desktop saves but are not printable.
            continue
        if type(quantity) is not int or quantity < 1 or len(choices) != quantity:
            raise HTTPException(status_code=422, detail=f"Sélections incomplètes : {name}.")
        candidates: dict[str, dict[str, Any]] = {str(item.get("id")): item for item in entry.get("candidates", [])}
        image_sets: dict[str, list[dict[str, Any]]] = entry.get("images_by_printing") or {}
        for choice in choices:
            printing_id = str(choice.get("printing_id") or "")
            selected = candidates.get(printing_id)
            if selected is None:
                raise HTTPException(status_code=422, detail=f"Édition indisponible : {name}.")
            images: list[dict[str, Any]] = image_sets.get(printing_id) or []
            if selected.get("custom_asset"):
                expected = 1
            else:
                # Face metadata is positional: dropping a missing face would shift the
                # indexes and could print a reverse as the front without warning.
                faces = cast(list[Any], selected.get("card_faces") or [])
                if (len(faces) > 1 and not selected.get("image_uris") and any(
                        not isinstance(face, dict) or not cast(dict[str, Any], face).get("image_uris") for face in faces)):
                    raise HTTPException(status_code=422, detail=f"Image de face absente : {name}.")
                try:
                    expected = len(printing_uris(selected))
                except ValueError as exc:
                    raise HTTPException(status_code=422, detail=f"Image absente : {name}.") from exc
            mode = choice.get("face_mode", "both")
            indices = list(range(expected)) if mode == "both" else [0 if mode == "face1" else 1]
            if not indices or mode not in {"both", "face1", "face2"} or max(indices) >= expected:
                raise HTTPException(status_code=422, detail=f"Faces invalides : {name}.")
            by_index: dict[Any, dict[str, Any]] = {img.get("face_index"): img for img in images}
            paths: list[Path] = []
            for index in indices:
                image = by_index.get(index) or {}
                path = assets.get(str(image.get("asset_id") or ""))
                if not path or not Path(path).is_file():
                    raise HTTPException(status_code=422, detail=f"Image originale absente : {name}.")
                paths.append(Path(path))
            copies.append(CardCopy(name=name, faces=tuple(paths)))
    if not copies:
        raise HTTPException(status_code=422, detail="Aucune carte à imprimer.")
    return copies


@router.post("/api/preparations/{job_id}/back-image", status_code=201)
async def upload_back(job_id: UUID, request: Request) -> dict[str, Any]:
    job = _get_job(request, job_id)
    if job.snapshot()["status"] != "complete":
        raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Image trop volumineuse.")
    try:
        image = cast(ImageCache, request.app.state.image_cache).store_custom(bytes(data))
    except ImageCacheError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    asset = image.original.stem
    job.register_asset(asset, str(image.original))
    return {"asset_id": asset, "width_px": image.width, "height_px": image.height,
            "dpi": image.dpi, "format": image.format}


@router.post("/api/preparations/{job_id}/exports", status_code=202)
def start_export(job_id: UUID, data: PdfRequest, request: Request) -> dict[str, str]:
    prepared = _get_job(request, job_id)
    with prepared.lock:
        if prepared.status != "complete":
            raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
        copies = _copies_locked(prepared.entries, prepared.assets)
        needs_back = data.duplex and any(len(copy.faces) == 1 for copy in copies)
        back_path = prepared.assets.get(data.back_asset_id or "") if data.back_mode == "custom" else None
        if needs_back and data.back_mode == "custom" and (not back_path or not Path(back_path).is_file()):
            raise HTTPException(status_code=422, detail="Dos personnalisé introuvable.")
    exports = cast(JobManager, request.app.state.exports)
    cache = cast(ImageCache, request.app.state.image_cache)
    output_dir = Path(cast(str, request.app.state.export_directory))
    filename = clean_filename(data.filename)

    def worker(job: Job) -> None:
        back = Path(back_path) if back_path else None
        if needs_back and data.back_mode == "official":
            job.progress("Récupération du dos officiel", 0, None)
            try:
                back = cache.get(OFFICIAL_BACK, cancel=job.cancel).original
            except ImageCancelled as exc:
                raise Cancelled from exc
            except ImageCacheError:
                job.warn("back_unavailable", "Dos officiel indisponible ; vérifie ta connexion.")
                raise
        job.check_cancelled()
        output_dir.mkdir(parents=True, exist_ok=True)
        target = output_dir / f"{job.id}.pdf"
        try:
            build_pdf(copies, target, duplex=data.duplex, card_back=back,
                      progress=lambda completed, total: job.progress("Génération du PDF", completed, total),
                      cancel=job.check_cancelled)
            # Publish the completed PDF and terminal state together. A concurrent
            # cancel must either win before publication or observe completion.
            with job.lock:
                if job.cancel.is_set():
                    raise Cancelled
                job.assets["pdf"] = str(target)
                job.status, job.stage = "complete", "Terminé"
        except BaseException:
            target.unlink(missing_ok=True)
            raise

    job = exports.submit(worker, fingerprint=filename)
    return {"job_id": str(job.id)}


@router.get("/api/exports/{job_id}")
def export_status(job_id: UUID, request: Request) -> dict[str, Any]:
    job = _get_job(request, job_id, export=True)
    return {**job.snapshot(), "filename": job.fingerprint}


@router.post("/api/exports/{job_id}/cancel", status_code=202)
def cancel_export(job_id: UUID, request: Request) -> dict[str, Any]:
    job = _get_job(request, job_id, export=True)
    with job.lock:
        if job.status in {"queued", "running"}:
            job.cancel.set()
    return job.snapshot()


@router.get("/api/exports/{job_id}/download")
def download_export(job_id: UUID, request: Request) -> FileResponse:
    job = _get_job(request, job_id, export=True)
    if job.snapshot()["status"] != "complete":
        raise HTTPException(status_code=409, detail="Le PDF n’est pas terminé.")
    path = job.asset("pdf")
    if not path or not Path(path).is_file():
        raise HTTPException(status_code=404, detail="PDF introuvable.")
    return FileResponse(path, media_type="application/pdf", filename=job.fingerprint)
