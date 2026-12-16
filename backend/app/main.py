"""Local development API for deck preparation."""

import gzip
import hashlib
import json
import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal, cast
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from PIL import Image
from pydantic import BaseModel, Field

from backend.app.auto_checkpoint import AutoCheckpointStore
from backend.app.auto_checkpoint_api import router as auto_checkpoint_router
from backend.app.auto_checkpoint_api import run_with_checkpoint
from backend.app.cache_cleanup import CacheGate
from backend.app.cache_cleanup import router as cleanup_router
from backend.app.contracts import PreparationRequest, Selection
from backend.app.deck_imports import deck_endpoint, import_text
from backend.app.deck_storage import DeckStorage
from backend.app.deck_view import entry_view, gallery_uri
from backend.app.deck_view import printing as display_printing
from backend.app.desktop_import_api import router as desktop_import_router
from backend.app.export_api import router as export_router
from backend.app.finished_draft_api import router as finished_draft_router
from backend.app.finished_drafts import FinishedDraftStore
from backend.app.image_cache import (
    MAX_BYTES,
    ImageCache,
    ImageCacheError,
    RetryDeferred,
    displayed_size,
)
from backend.app.jobs import Job, JobManager
from backend.app.library_api import router as library_router
from backend.app.preparation import prepare, printing_uris

cache = Path(os.environ.get("PHYREXIAN_CACHE_DIR", ".cache/phyrexian")).resolve()
images = ImageCache(cache / "images")
gallery_cache = ImageCache(cache / "images" / "gallery")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    app.state.deck_storage = DeckStorage(Path(os.environ.get("PHYREXIAN_DECK_DIR", ".data/phyrexian")).resolve())
    app.state.finished_drafts = FinishedDraftStore(app.state.deck_storage.root / "drafts")
    app.state.jobs = JobManager(draft_hook=app.state.finished_drafts.schedule,
                                finalize_draft_hook=app.state.finished_drafts.finalize)
    app.state.exports = JobManager()
    app.state.image_cache = images
    app.state.auto_checkpoints = AutoCheckpointStore(app.state.deck_storage.root / "checkpoints")
    app.state.export_directory = str(cache / "exports")
    try:
        yield
    finally:
        app.state.exports.shutdown()
        app.state.jobs.shutdown()
        app.state.auto_checkpoints.close()
        app.state.finished_drafts.close()


app = FastAPI(title="Phyrexian Duplicator Web API", version="0.2.0", lifespan=lifespan)
app.add_middleware(CacheGate)
app.include_router(cleanup_router)
app.include_router(export_router)
app.include_router(library_router)
app.include_router(desktop_import_router)
app.include_router(auto_checkpoint_router)
app.include_router(finished_draft_router)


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
    store = cast(AutoCheckpointStore, request.app.state.auto_checkpoints)
    def worker(job: Job) -> None:
        run_with_checkpoint(job, store, lambda: prepare(job, data.source, data.kind, set(data.languages),
            data.include_tokens, cache, images, previous))
    job = jobs.submit(worker, fingerprint=fingerprint)
    return {"job_id": str(job.id)}


@app.get("/api/preparations/{job_id}")
def preparation_status(job_id: UUID, request: Request, since: int | None = None) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    if since is None and (header := request.headers.get("X-Deck-Since")):
        try:
            since = int(header)
        except ValueError as exc:
            raise HTTPException(422, "Curseur invalide.") from exc
    result = job.snapshot() if since is None else job.changes(since)
    result["autosave_error"] = cast(AutoCheckpointStore, request.app.state.auto_checkpoints).error(job_id)
    return result


def _entry(job: Job, index: int, *, complete: bool = False) -> dict[str, Any]:
    with job.lock:
        if complete and job.status != "complete":
            raise HTTPException(409, "Attends la fin de la préparation.")
        entry = next((e for e in job.entries if e["index"] == index), None)
        if entry is None:
            raise HTTPException(404, "Carte introuvable.")
        return dict(entry)


def _job(request: Request, job_id: UUID) -> Job:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(404, "Préparation introuvable.")
    return job


def _index_response(data: Any, request: Request) -> Response:
    raw = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    headers = {"Vary": "Accept-Encoding", "Cache-Control": "private, no-store"}
    if "gzip" in request.headers.get("Accept-Encoding", "") and len(raw) > 2048:
        raw = gzip.compress(raw, compresslevel=1)
        headers["Content-Encoding"] = "gzip"
    return Response(raw, media_type="application/json", headers=headers)


@app.get("/api/preparations/{job_id}/index")
def deck_index(job_id: UUID, request: Request) -> Response:
    """One compact index for deck-wide filters, navigation and per-copy choices."""
    job = _job(request, job_id)
    with job.lock:
        entries = [dict(e) for e in job.entries]
    return _index_response([entry_view(e, index=True) for e in entries], request)


@app.get("/api/preparations/{job_id}/entries/{entry_index}/candidates")
def candidate_list(job_id: UUID, entry_index: int, request: Request) -> Response:
    entry = _entry(_job(request, job_id), entry_index)
    return _index_response([display_printing(c, detail=True) for c in entry["candidates"]], request)


@app.get("/api/preparations/{job_id}/entries/{entry_index}/printings/{printing_id}/thumbnail")
def gallery_thumbnail(job_id: UUID, entry_index: int, printing_id: str, request: Request) -> Response:
    entry = _entry(_job(request, job_id), entry_index)
    card = next((c for c in entry["candidates"] if c.get("id") == printing_id), None)
    uri = gallery_uri(card) if card else None
    if not uri:
        raise HTTPException(404, "Miniature indisponible.")
    try:
        # This cache is never registered in job.assets. It cannot provide a DPI or a PDF face.
        image = gallery_cache.get(uri)
    except RetryDeferred as exc:
        raise HTTPException(429, "Serveur temporairement saturé.",
                            headers={"Retry-After": str(round(exc.seconds))}) from exc
    except ImageCacheError as exc:
        raise HTTPException(422, "Miniature indisponible.") from exc
    return FileResponse(image.original, media_type="image/" + image.format.lower(),
                        headers=IMMUTABLE_IMAGE)


def _changes(job: Job, request: Request, indices: set[int]) -> dict[str, Any]:
    if request.headers.get("X-Deck-Changes") != "1":
        return job.snapshot()
    with job.lock:
        changed = [dict(e) for e in job.entries if e["index"] in indices]
    return {"job_id": str(job.id), "changed": sorted(indices),
            "entries": [entry_view(e, index=True) for e in changed]}


@app.post("/api/preparations/{job_id}/cancel", status_code=202)
def cancel_preparation(job_id: UUID, request: Request) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    job.request_cancel()
    return job.snapshot()


@app.post("/api/preparations/{job_id}/entries/{entry_index}/printings/{printing_id}/images")
def load_printing_images(
    job_id: UUID, entry_index: int, printing_id: str, request: Request,
) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    entry = _entry(job, entry_index)
    printing = next((item for item in entry["candidates"] if str(item.get("id")) == printing_id),
                    None) if entry else None
    if printing is None:
        raise HTTPException(status_code=404, detail="Édition introuvable.")
    if printing.get("custom_asset"):
        asset = str(printing["custom_asset"])
        filename = job.asset(asset)
        if not filename or not Path(filename).is_file():
            raise HTTPException(status_code=404, detail="Image personnalisée introuvable.")
        with Image.open(filename) as image:
            width, height = displayed_size(image)
            image_format = image.format
        return {"printing_id": printing_id, "images": [{"face_index": 0, "asset_id": asset,
                "width_px": width, "height_px": height,
                "dpi": min(width / 2.5, height / 3.5), "format": image_format}]}
    result: list[dict[str, Any]] = []
    try:
        uris = printing_uris(printing)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    for index, uri in enumerate(uris):
        if uri.startswith("custom-asset:"):
            asset = uri.removeprefix("custom-asset:").partition(".")[0]
            filename = job.asset(asset)
            if not filename or not Path(filename).is_file():
                raise HTTPException(status_code=404, detail="Face personnalisée introuvable.")
            with Image.open(filename) as original:
                width, height = displayed_size(original)
                result.append({"face_index": index, "asset_id": asset, "width_px": width,
                               "height_px": height, "dpi": min(width / 2.5, height / 3.5),
                               "format": original.format})
            continue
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


def _selection_images(
    job_id: UUID, entry: dict[str, Any], choices: list[Selection], request: Request,
) -> dict[str, Any]:
    """Validate per-copy choices and load the originals they print."""
    candidates = {str(card.get("id")): card for card in entry["candidates"]}
    image_sets: dict[str, Any] = {}
    for choice in choices:
        printing = candidates.get(choice.printing_id)
        if printing is None:
            raise HTTPException(status_code=422, detail="Édition indisponible pour cette carte.")
        if choice.face_mode == "face2" and (printing.get("custom_asset") or len(printing_uris(printing)) < 2):
            raise HTTPException(status_code=422, detail="Cette édition n’a pas de deuxième face.")
        if choice.printing_id not in image_sets:
            result = load_printing_images(job_id, int(entry["index"]), choice.printing_id, request)
            image_sets[choice.printing_id] = result["images"]
    return image_sets


def _store_selections(target: dict[str, Any], choices: list[Selection], image_sets: dict[str, Any]) -> None:
    """Apply validated choices; the caller holds the job lock."""
    candidates = {str(card.get("id")): card for card in target["candidates"]}
    target["copy_selections"] = [choice.model_dump() for choice in choices]
    target["copy_printing_ids"] = [choice.printing_id for choice in choices]
    target["images_by_printing"] = image_sets
    target["selected"] = candidates[choices[0].printing_id] if choices else None
    target["selected_images"] = image_sets.get(choices[0].printing_id, []) if choices else []


@app.put("/api/preparations/{job_id}/entries/{entry_index}/selections")
def update_selections(
    job_id: UUID, entry_index: int, choices: list[Selection], request: Request,
) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    entry = _entry(job, entry_index, complete=True)
    if len(choices) != entry["quantity"]:
        raise HTTPException(status_code=422, detail="Le nombre de choix ne correspond pas à la quantité.")
    image_sets = _selection_images(job_id, entry, choices, request)
    with job.lock:
        target = next((item for item in job.entries if item["index"] == entry_index), None)
        if target is None or target["quantity"] != len(choices):
            raise HTTPException(status_code=409, detail="La carte ou sa quantité a changé ; réessaie.")
        _store_selections(target, choices, image_sets)
        job.draft_dirty = True
    job.save_draft()
    return _changes(job, request, {entry_index})


class EntrySelections(BaseModel):
    index: int
    choices: list[Selection] = Field(min_length=1, max_length=500)


class SelectionBatch(BaseModel):
    entries: list[EntrySelections] = Field(min_length=1, max_length=500)


@app.post("/api/preparations/{job_id}/selections")
def update_many_selections(job_id: UUID, batch: SelectionBatch, request: Request) -> dict[str, Any]:
    """Apply several cards' choices at once, such as one extension for the whole deck.

    Each card is validated on its own: a card whose originals cannot be loaded keeps
    its previous choices and is reported, the others are applied.
    """
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    with job.lock:
        if job.status != "complete":
            raise HTTPException(409, "Attends la fin de la préparation.")
        entries = {int(e["index"]): dict(e) for e in job.entries}
    if len({item.index for item in batch.entries}) != len(batch.entries):
        raise HTTPException(status_code=422, detail="Une carte apparaît plusieurs fois.")
    failed: list[dict[str, Any]] = []
    prepared: list[tuple[EntrySelections, dict[str, Any]]] = []
    for item in batch.entries:
        entry = entries.get(item.index)
        name = str(entry["name"]) if entry else ""
        if entry is None:
            failed.append({"index": item.index, "name": name, "detail": "Carte introuvable."})
            continue
        if len(item.choices) != entry["quantity"]:
            failed.append({"index": item.index, "name": name,
                           "detail": "Le nombre de choix ne correspond pas à la quantité."})
            continue
        try:
            prepared.append((item, _selection_images(job_id, entry, item.choices, request)))
        except HTTPException as exc:
            failed.append({"index": item.index, "name": name, "detail": str(exc.detail)})
    applied = 0
    with job.lock:
        for item, image_sets in prepared:
            target = next((entry for entry in job.entries if entry["index"] == item.index), None)
            if target is None or target["quantity"] != len(item.choices):
                failed.append({"index": item.index, "name": str(target["name"]) if target else "",
                               "detail": "La carte ou sa quantité a changé ; réessaie."})
                continue
            _store_selections(target, item.choices, image_sets)
            applied += 1
        if applied:
            job.draft_dirty = True
    if applied:
        job.save_draft()
    return {"job": _changes(job, request, {item.index for item in batch.entries}), "applied": applied, "failed": failed}


# An asset id names one file for the whole job (a hash of its source or content), so the
# browser may keep it: scrolling back through the deck then redraws without new requests.
IMMUTABLE_IMAGE = {"Cache-Control": "private, max-age=31536000, immutable"}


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
    return FileResponse(filename, media_type=media, headers=IMMUTABLE_IMAGE)


@app.get("/api/preparations/{job_id}/images/{asset_id}/thumbnail")
def image_thumbnail(job_id: UUID, asset_id: str, request: Request) -> Response:
    job = manager(request).get(job_id)
    filename = job.asset(asset_id) if job else None
    if not filename or not Path(filename).is_file():
        raise HTTPException(status_code=404, detail="Image introuvable.")
    headers = {**IMMUTABLE_IMAGE, "ETag": f'"{asset_id}-300x420-v1"'}
    if request.headers.get("if-none-match") == headers["ETag"]:
        return Response(status_code=304, headers=headers)
    return Response(images.preview(Path(filename)), media_type="image/png", headers=headers)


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


class QuantityUpdate(BaseModel):
    # Zero keeps the card and its candidates, so it can be put back in the print.
    quantity: int = Field(ge=0, le=500)


@app.patch("/api/preparations/{job_id}/entries/{entry_index}")
def update_quantity(job_id: UUID, entry_index: int, data: QuantityUpdate, request: Request) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    with job.lock:
        if job.status != "complete":
            raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
        entry = next((item for item in job.entries if item["index"] == entry_index), None)
        if entry is None:
            raise HTTPException(status_code=404, detail="Carte introuvable.")
        choices = cast(list[dict[str, Any]], entry.get("copy_selections", []))[:data.quantity]
        if not choices and data.quantity:
            # Put back a removed card with its last edition, or the first one offered.
            selected = cast(dict[str, Any], entry.get("selected") or {})
            candidates = cast(list[dict[str, Any]], entry.get("candidates") or [])
            printing_id = selected.get("id") or next(
                (card.get("id") for card in candidates if card.get("id")), None)
            if printing_id:
                choices = [{"printing_id": str(printing_id), "face_mode": entry.get("face_mode", "both")}]
        if choices and len(choices) < data.quantity:
            choices.extend(dict(choices[-1]) for _ in range(data.quantity - len(choices)))
        entry["quantity"] = data.quantity
        entry["copy_selections"] = choices
        entry["copy_printing_ids"] = [choice["printing_id"] for choice in choices]
        job.draft_dirty = True
    job.save_draft()
    return _changes(job, request, {entry_index})


@app.delete("/api/preparations/{job_id}/entries/{entry_index}")
def delete_entry(job_id: UUID, entry_index: int, request: Request) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    with job.lock:
        if job.status != "complete":
            raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
        entry = next((item for item in job.entries if item["index"] == entry_index), None)
        if entry is None:
            raise HTTPException(status_code=404, detail="Carte introuvable.")
        job.entries.remove(entry)
        job.draft_dirty = True
    job.save_draft()
    return _changes(job, request, {entry_index})


@app.post("/api/preparations/{job_id}/entries/{entry_index}/custom-image", status_code=201)
async def add_custom_image(job_id: UUID, entry_index: int, request: Request) -> dict[str, Any]:
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    snapshot = job.snapshot()
    if snapshot["status"] != "complete":
        raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
    if not any(item["index"] == entry_index for item in snapshot["entries"]):
        raise HTTPException(status_code=404, detail="Carte introuvable.")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Image trop volumineuse.")
    try:
        image = images.store_custom(bytes(data))
    except ImageCacheError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    asset = image.original.stem
    printing_id = "custom:" + asset
    with job.lock:
        entry = next((item for item in job.entries if item["index"] == entry_index), None)
        if entry is None:
            raise HTTPException(status_code=404, detail="Carte introuvable.")
        job.assets[asset] = str(image.original)
        if not any(card.get("id") == printing_id for card in entry["candidates"]):
            entry["candidates"] = [*entry["candidates"], {"id": printing_id, "name": entry["name"],
                                        "lang": "custom", "source": "Personnalisé",
                                        "custom_asset": asset}]
        job.draft_dirty = True
    job.save_draft()
    return {"printing_id": printing_id, "asset_id": asset, "width_px": image.width,
            "height_px": image.height, "dpi": image.dpi, "format": image.format}

class DeckAddition(BaseModel):
    source: str = Field(min_length=1, max_length=1_000_000)
    languages: set[Literal["fr", "en"]] = Field(default_factory=lambda: {"fr", "en"}, min_length=1)
    include_tokens: bool = True


@app.post("/api/preparations/{job_id}/additions", status_code=202)
def add_entries(job_id: UUID, data: DeckAddition, request: Request) -> dict[str, str]:
    """Create a new job; the existing prepared deck remains untouched on failure."""
    from copy import deepcopy

    from backend.app.deck_extension import prepare_extension

    try:
        incoming = import_text(data.source)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    jobs = manager(request)
    original = jobs.get(job_id)
    if original is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    with original.lock:
        if original.status != "complete":
            raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
        base_entries = deepcopy(original.entries)
        base_assets = dict(original.assets)
        base_problems = deepcopy(original.problems)
    if len(base_entries) + len(incoming) > 500:
        raise HTTPException(status_code=422, detail="Le deck dépasse 500 entrées.")

    def worker(job: Job) -> None:
        with job.lock:
            job.entries = deepcopy(base_entries)
            job.assets = dict(base_assets)
            job.problems = deepcopy(base_problems)
        store = cast(AutoCheckpointStore, request.app.state.auto_checkpoints)
        run_with_checkpoint(job, store, lambda: prepare_extension(job, data.source,
            set(data.languages), data.include_tokens, cache, images, prepare))

    job = jobs.submit(worker)
    return {"job_id": str(job.id)}

CUSTOM_TYPES = {
    "Créature": "Creature", "Planeswalker": "Planeswalker", "Bataille": "Battle",
    "Éphémère": "Instant", "Rituel": "Sorcery", "Artefact": "Artifact",
    "Enchantement": "Enchantment", "Terrain": "Land", "Parenté": "Kindred",
    "Plan": "Plane", "Phénomène": "Phenomenon", "Stratagème": "Scheme",
    "Conspiration": "Conspiracy", "Donjon": "Dungeon", "Avant-garde": "Vanguard",
    "Token": "Token",
}


@app.post("/api/preparations/{job_id}/custom-entry", status_code=201)
async def add_custom_entry(job_id: UUID, request: Request, name: str, card_type: str,
                           quantity: int = 1) -> dict[str, Any]:
    """Append a custom card with validated original image in a single mutation."""
    job = manager(request).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    name = name.strip()
    if not name or len(name) > 200 or card_type not in CUSTOM_TYPES or not 1 <= quantity <= 500:
        raise HTTPException(status_code=422, detail="Nom, type ou quantité invalide.")
    if job.snapshot()["status"] != "complete":
        raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Image trop volumineuse.")
    try:
        image = images.store_custom(bytes(data))
    except ImageCacheError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    asset = image.original.stem
    printing_id = "custom:" + asset
    card = {"id": printing_id, "name": name, "lang": "custom", "source": "Personnalisé",
            "type_line": CUSTOM_TYPES[card_type], "custom_asset": asset}
    face = {"face_index": 0, "asset_id": asset, "width_px": image.width, "height_px": image.height,
            "dpi": image.dpi, "format": image.format}
    with job.lock:
        if job.status != "complete" or len(job.entries) >= 500:
            raise HTTPException(status_code=409, detail="Préparation occupée ou deck plein.")
        index = max((int(item["index"]) for item in job.entries), default=-1) + 1
        job.assets[asset] = str(image.original)
        job.entries.append({"index": index, "name": name, "quantity": quantity,
                            "board": "token" if card_type == "Token" else "mainboard",
                            "resume_key": f"custom:{index}", "candidates": [card], "selected": card,
                            "copy_selections": [{"printing_id": printing_id, "face_mode": "both"}
                                                for _ in range(quantity)],
                            "copy_printing_ids": [printing_id] * quantity, "selected_images": [face],
                            "images_by_printing": {printing_id: [face]}})
        job.draft_dirty = True
    job.save_draft()
    return job.snapshot()
