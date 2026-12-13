"""Local development API for deck preparation."""

import hashlib
import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
from typing import Any, cast
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from PIL import Image

from backend.app.contracts import PreparationRequest, Selection
from backend.app.deck_imports import deck_endpoint, import_text
from backend.app.image_cache import MAX_BYTES, ImageCache, ImageCacheError, RetryDeferred
from backend.app.jobs import JobManager
from backend.app.preparation import prepare, printing_uris

cache = Path(os.environ.get("PHYREXIAN_CACHE_DIR", ".cache/phyrexian")).resolve()
images = ImageCache(cache / "images")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    app.state.jobs = JobManager()
    try:
        yield
    finally:
        app.state.jobs.shutdown()


app = FastAPI(title="Phyrexian Duplicator Web API", version="0.2.0", lifespan=lifespan)


def manager(request: Request) -> JobManager:
    return cast(JobManager, request.app.state.jobs)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/preparations", status_code=202)
def start_preparation(data: PreparationRequest, request: Request) -> dict[str, str]:
    try:
        if data.kind == "url":
            deck_endpoint(data.source)
        else:
            import_text(data.source)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    jobs = manager(request)
    fingerprint = hashlib.sha256(f"{data.kind}\0{data.source}".encode()).hexdigest()
    previous: dict[str, list[dict[str, str]]] = {}
    if data.resume_from is not None:
        old = jobs.get(data.resume_from)
        if old is None:
            raise HTTPException(status_code=404, detail="Préparation précédente introuvable.")
        if old.fingerprint != fingerprint:
            raise HTTPException(status_code=409, detail="La source diffère de la préparation précédente.")
        snapshot = old.snapshot()
        if snapshot["status"] in {"queued", "running"}:
            raise HTTPException(status_code=409, detail="La préparation précédente est encore active.")
        previous = {str(entry.get("resume_key", entry["index"])): entry["copy_selections"]
                    for entry in snapshot["entries"] if entry.get("copy_selections")}
    job = jobs.submit(lambda job: prepare(job, data.source, data.kind, set(data.languages),
                                         data.include_tokens, cache, images, previous),
                      fingerprint=fingerprint)
    return {"job_id": str(job.id)}


@app.get("/api/preparations/{job_id}")
def preparation_status(job_id: UUID, request: Request) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    return job.snapshot()


@app.post("/api/preparations/{job_id}/cancel", status_code=202)
def cancel_preparation(job_id: UUID, request: Request) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    if job.snapshot()["status"] in {"queued", "running"}:
        job.cancel.set()
    return job.snapshot()


@app.post("/api/preparations/{job_id}/entries/{entry_index}/printings/{printing_id}/images")
def load_printing_images(
    job_id: UUID, entry_index: int, printing_id: str, request: Request,
) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    entry = next((item for item in job.snapshot()["entries"] if item["index"] == entry_index), None)
    printing = next((item for item in entry["candidates"] if str(item.get("id")) == printing_id),
                    None) if entry else None
    if printing is None:
        raise HTTPException(status_code=404, detail="Édition introuvable.")
    result: list[dict[str, Any]] = []
    try:
        uris = printing_uris(printing)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    for index, uri in enumerate(uris):
        try:
            image = images.get(uri)
        except RetryDeferred as exc:
            raise HTTPException(status_code=429, detail="Serveur d’image temporairement saturé.",
                                headers={"Retry-After": str(round(exc.seconds))}) from exc
        except ImageCacheError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        asset = hashlib.sha256(uri.encode("utf-8")).hexdigest()
        job.register_asset(asset, str(image.original))
        result.append({"face_index": index, "asset_id": asset, "width_px": image.width,
                       "height_px": image.height, "dpi": image.dpi, "format": image.format})
    return {"printing_id": printing_id, "images": result}


@app.put("/api/preparations/{job_id}/entries/{entry_index}/selections")
def update_selections(
    job_id: UUID, entry_index: int, choices: list[Selection], request: Request,
) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    snapshot = job.snapshot()
    if snapshot["status"] != "complete":
        raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
    entry = next((item for item in snapshot["entries"] if item["index"] == entry_index), None)
    if entry is None:
        raise HTTPException(status_code=404, detail="Carte introuvable.")
    if len(choices) != entry["quantity"]:
        raise HTTPException(status_code=422, detail="Le nombre de choix ne correspond pas à la quantité.")
    candidates = {str(card.get("id")): card for card in entry["candidates"]}
    image_sets: dict[str, Any] = {}
    for choice in choices:
        printing = candidates.get(choice.printing_id)
        if printing is None:
            raise HTTPException(status_code=422, detail="Édition indisponible pour cette carte.")
        if choice.face_mode == "face2" and len(printing_uris(printing)) < 2:
            raise HTTPException(status_code=422, detail="Cette édition n’a pas de deuxième face.")
        if choice.printing_id not in image_sets:
            result = load_printing_images(job_id, entry_index, choice.printing_id, request)
            image_sets[choice.printing_id] = result["images"]
    with job.lock:
        target = next(item for item in job.entries if item["index"] == entry_index)
        target["copy_selections"] = [choice.model_dump() for choice in choices]
        target["copy_printing_ids"] = [choice.printing_id for choice in choices]
        target["images_by_printing"] = image_sets
        target["selected"] = candidates[choices[0].printing_id] if choices else None
        target["selected_images"] = image_sets.get(choices[0].printing_id, []) if choices else []
    return job.snapshot()


@app.get("/api/preparations/{job_id}/images/{asset_id}")
def image_original(job_id: UUID, asset_id: str, request: Request) -> FileResponse:
    job = manager(request).get(job_id)
    filename = job.asset(asset_id) if job else None
    if not filename or not Path(filename).is_file():
        raise HTTPException(status_code=404, detail="Image introuvable.")
    with Image.open(filename) as image:
        media = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}.get(image.format or "")
    if media is None:
        raise HTTPException(status_code=422, detail="Format d’image non pris en charge.")
    return FileResponse(filename, media_type=media)


@app.get("/api/preparations/{job_id}/images/{asset_id}/thumbnail")
def image_thumbnail(job_id: UUID, asset_id: str, request: Request) -> Response:
    job = manager(request).get(job_id)
    filename = job.asset(asset_id) if job else None
    if not filename or not Path(filename).is_file():
        raise HTTPException(status_code=404, detail="Image introuvable.")
    with Image.open(filename) as image, image.convert("RGBA") as preview, BytesIO() as data:
        preview.thumbnail((300, 420), Image.Resampling.LANCZOS)
        preview.save(data, format="PNG")
        return Response(data.getvalue(), media_type="image/png")


@app.post("/api/images/custom", status_code=201)
async def upload_custom(request: Request) -> dict[str, Any]:
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Image trop volumineuse.")
    try:
        image = images.store_custom(bytes(data))
    except ImageCacheError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"asset_id": image.original.stem, "width_px": image.width, "height_px": image.height,
            "dpi": image.dpi, "format": image.format}
