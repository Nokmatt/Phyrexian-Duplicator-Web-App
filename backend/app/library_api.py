"""Local saved decks and portable archive endpoints."""

import re
from copy import deepcopy
from io import BytesIO
from typing import Any, Literal, cast
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field

from backend.app.deck_storage import MAX_ARCHIVE, DeckStorage, DeckStorageError
from backend.app.jobs import Job, JobManager

router = APIRouter()


class SaveDeck(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200)
    cover_asset_id: str | None = None
    back_asset_id: str | None = None
    back_mode: Literal["official", "custom"] = "official"
    duplex: bool = False


def _storage(request: Request) -> DeckStorage:
    return cast(DeckStorage, request.app.state.deck_storage)


def _printing_colors(card: dict[str, Any]) -> set[str]:
    """Gatherer fallback when none of this card's editions has explicit identity."""
    found: set[str] = set()
    for field in ("mana_cost", "oracleManaText", "instanceManaText"):
        value = card.get(field)
        if isinstance(value, str):
            found.update(re.findall("[WUBRG]", value.upper()))
            break
    rules = str(card.get("oracle_text") or card.get("oracleText") or card.get("instanceText") or "")
    for symbol in re.findall(r"\{([^{}]+)\}", re.sub(r"\([^()]*\)", "", rules).upper()):
        found.update(part for part in symbol.split("/") if len(part) == 1 and part in "WUBRG")
    line = str(card.get("oracleTypeLine") or card.get("type_line") or "").casefold()
    if "land" in line or card.get("oracleType") == "Land":
        subtype = str(card.get("oracleSubtype") or line).casefold()
        for land, color in zip(("plains", "island", "swamp", "mountain", "forest"), "WUBRG", strict=True):
            if re.search(rf"\b{land}\b", subtype):
                found.add(color)
    colors: Any = card.get("colors")
    if isinstance(colors, list):
        for value in cast(list[Any], colors):
            code: Any = cast(dict[str, Any], value).get("colorCode") if isinstance(value, dict) else value
            if isinstance(code, str) and len(code) == 1 and code in "WUBRG":
                found.add(code)
    code_text: Any = card.get("cardColor")
    if isinstance(code_text, str) and set(code_text) <= set("WUBRG"):
        found.update(code_text)
    faces: Any = card.get("card_faces")
    if isinstance(faces, list):
        for face in cast(list[Any], faces):
            if isinstance(face, dict):
                found.update(_printing_colors(cast(dict[str, Any], face)))
    return found


def _color_identity(entries: list[dict[str, Any]]) -> tuple[list[str] | None, list[str], int]:
    """Use explicit color identity metadata; missing data is never called colorless."""
    known: set[str] = set()
    unknown = 0
    cards = [entry for entry in entries if entry.get("board") != "token" and entry.get("quantity", 1) > 0]
    for entry in cards:
        raw_candidates: Any = entry.get("candidates")
        candidates = [cast(dict[str, Any], value) for value in cast(list[Any], raw_candidates)
                      if isinstance(value, dict)] if isinstance(raw_candidates, list) else []
        selected: Any = entry.get("selected")
        if isinstance(selected, dict):
            candidates = [cast(dict[str, Any], selected), *candidates]
        identity: list[str] | None = None
        for candidate in candidates:
            raw: Any = candidate.get("color_identity", candidate.get("colorIdentity"))
            if isinstance(raw, list) and all(isinstance(value, str) and value in "WUBRG" and len(value) == 1
                                             for value in cast(list[Any], raw)):
                identity = cast(list[str], raw)
                break
        if identity is None and candidates:
            inferred = _printing_colors(candidates[0])
            if inferred:
                identity = list(inferred)
        if identity is None:
            unknown += 1
        else:
            known.update(identity)
    ordered = [color for color in "WUBRG" if color in known]
    return (ordered if cards and not unknown else None), ordered, unknown


def color_metadata(entries: list[dict[str, Any]]) -> dict[str, Any]:
    identity, known, unknown = _color_identity(entries)
    return {"color_identity": identity, "known_color_identity": known,
            "color_identity_unknown_count": unknown}


@router.get("/api/decks")
def list_decks(request: Request) -> list[dict[str, Any]]:
    return _storage(request).list()


@router.post("/api/preparations/{job_id}/save", status_code=201)
def save_deck(job_id: UUID, data: SaveDeck, request: Request) -> dict[str, Any]:
    jobs = cast(JobManager, request.app.state.jobs)
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    with job.lock:
        if job.status != "complete":
            raise HTTPException(status_code=409, detail="Attends la fin de la préparation.")
        entries, assets = deepcopy(job.entries), dict(job.assets)
    cover = data.cover_asset_id
    if cover is None:
        commander = next((e for e in entries if e.get("board") == "commander" and e.get("quantity", 1) > 0), None)
        default_images = cast(list[dict[str, Any]], (commander or {}).get("selected_images") or [])
        cover = str(default_images[0].get("asset_id") or "") if default_images else ""
    for asset in (cover, data.back_asset_id):
        if asset and asset not in assets:
            raise HTTPException(status_code=422, detail="Image de couverture ou de dos introuvable.")
    if data.duplex and data.back_mode == "custom" and not data.back_asset_id:
        raise HTTPException(status_code=422, detail="Dos personnalisé introuvable.")
    metadata: dict[str, Any] = {"duplex": data.duplex, "back_mode": data.back_mode,
                                **color_metadata(entries)}
    if cover:
        metadata["cover"] = {"asset_id": cover}
    if data.back_asset_id:
        metadata["back"] = {"asset_id": data.back_asset_id}
    try:
        return _storage(request).save(data.name, entries, assets, metadata=metadata)
    except DeckStorageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/api/preparations/{job_id}/save-checkpoint", status_code=201)
def save_checkpoint(job_id: UUID, data: SaveDeck, request: Request) -> dict[str, Any]:
    """Store the last complete card boundary after explicit cancellation or failure."""
    job = cast(JobManager, request.app.state.jobs).get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Préparation introuvable.")
    if job.snapshot()["status"] not in {"cancelled", "failed"}:
        raise HTTPException(status_code=409, detail="Arrête la préparation avant de l’enregistrer.")
    checkpoint = job.get_checkpoint()
    if not checkpoint:
        raise HTTPException(status_code=422, detail="Aucun point de reprise cohérent disponible.")
    try:
        return _storage(request).save(data.name, checkpoint["entries"], checkpoint["assets"],
            metadata={"checkpoint": checkpoint["state"], "checkpoint_problems": checkpoint["problems"]})
    except DeckStorageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/api/decks/{deck_id}/resume", status_code=202)
def resume_checkpoint(deck_id: str, request: Request) -> dict[str, Any]:
    from backend.app.image_cache import ImageCache
    from backend.app.preparation import prepare

    try:
        manifest, assets = _storage(request).load(deck_id)
    except DeckStorageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    metadata = cast(dict[str, Any], manifest.get("metadata") or {})
    raw_state: Any = metadata.get("checkpoint")
    if not isinstance(raw_state, dict):
        raise HTTPException(status_code=422, detail="Ce deck ne contient pas de point de reprise.")
    state = cast(dict[str, Any], raw_state)
    if state.get("version") != 1:
        raise HTTPException(status_code=422, detail="Ce deck ne contient pas de point de reprise.")
    languages: Any = state.get("languages")
    if (not isinstance(languages, list) or not languages or
            any(not isinstance(language, str) or language not in {"fr", "en"}
                for language in cast(list[Any], languages)) or
            not isinstance(state.get("include_tokens"), bool)):
        raise HTTPException(status_code=422, detail="Options de reprise invalides.")
    selected_languages = cast(list[str], languages)
    previous: dict[str, Any] = {"state": state, "entries": manifest["entries"], "assets": assets,
                "problems": metadata.get("checkpoint_problems") or []}
    image_cache = cast(ImageCache, request.app.state.image_cache)
    cache = image_cache.root.parent
    jobs = cast(JobManager, request.app.state.jobs)
    from backend.app.auto_checkpoint import AutoCheckpointStore
    from backend.app.auto_checkpoint_api import run_with_checkpoint

    automatic = cast(AutoCheckpointStore, request.app.state.auto_checkpoints)
    def worker(job: Job) -> None:
        if state.get("operation") == "desktop":
            from backend.app.desktop_import import resume_desktop
            run_with_checkpoint(job, automatic, lambda: resume_desktop(
                job, state, manifest["entries"], assets, image_cache, prepare))
        elif state.get("operation") == "extension":
            from backend.app.deck_extension import prepare_extension
            run_with_checkpoint(job, automatic, lambda: prepare_extension(job, "",
                set(selected_languages), bool(state["include_tokens"]), cache,
                image_cache, prepare, resume=previous))
        else:
            run_with_checkpoint(job, automatic, lambda: prepare(job, "", "text",
                set(selected_languages), bool(state["include_tokens"]), cache,
                image_cache, resume=previous))

    job = jobs.submit(worker)
    return {"job_id": str(job.id), "name": manifest["name"], "metadata": metadata}


@router.post("/api/decks/import", status_code=201)
async def import_deck(request: Request) -> dict[str, Any]:
    payload = bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload) > MAX_ARCHIVE:
            raise HTTPException(status_code=413, detail="Sauvegarde trop volumineuse.")
    try:
        return _storage(request).import_archive(bytes(payload))
    except DeckStorageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/api/decks/{deck_id}/download")
def download_deck(deck_id: str, request: Request) -> Response:
    try:
        data = _storage(request).export(deck_id)
    except DeckStorageError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return Response(data, media_type="application/zip", headers={
        "Content-Disposition": f'attachment; filename="deck-{deck_id}.zip"'})


@router.get("/api/decks/{deck_id}/cover")
def cover(deck_id: str, request: Request) -> Response:
    try:
        data = _storage(request).cover(deck_id)
    except DeckStorageError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if data is None:
        raise HTTPException(status_code=404, detail="Couverture indisponible.")
    with (Image.open(BytesIO(data)) as image, ImageOps.exif_transpose(image) as oriented,
          oriented.convert("RGBA") as preview, BytesIO() as output):
        preview.thumbnail((300, 420), Image.Resampling.LANCZOS)
        preview.save(output, format="PNG")
        return Response(content=output.getvalue(), media_type="image/png")


@router.post("/api/decks/{deck_id}/open", status_code=202)
def open_deck(deck_id: str, request: Request) -> dict[str, Any]:
    # Fully validate the archive before changing the current preparation.
    try:
        manifest, assets = _storage(request).load(deck_id)
    except DeckStorageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    metadata = cast(dict[str, Any], manifest.get("metadata") or {})
    if metadata.get("checkpoint"):
        raise HTTPException(status_code=409, detail="Cette préparation doit être reprise, pas ouverte comme deck terminé.")
    jobs = cast(JobManager, request.app.state.jobs)

    def restore(job: Job) -> None:
        job.check_cancelled()
        with job.lock:
            job.entries = manifest["entries"]
            job.assets = assets
            job.draft_metadata = metadata

    job = jobs.submit(restore)
    return {"job_id": str(job.id), "name": manifest["name"], "metadata": manifest.get("metadata", {})}


@router.delete("/api/decks/{deck_id}", status_code=204)
def delete_deck(deck_id: str, request: Request) -> Response:
    try:
        _storage(request).delete(deck_id)
    except DeckStorageError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return Response(status_code=204)
