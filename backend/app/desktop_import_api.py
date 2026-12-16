"""Import desktop archives using explicit uploads, never server-side paths."""

from typing import Any, cast

from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from backend.app.deck_storage import MAX_ARCHIVE, DeckStorage, DeckStorageError
from backend.app.desktop_import import DesktopImportError, convert_desktop_zip
from backend.app.image_cache import ImageCache
from backend.app.library_api import color_metadata

router = APIRouter()


@router.post("/api/decks/import-desktop", status_code=201)
async def import_desktop_zip(request: Request) -> dict[str, Any]:
    """Accept raw ZIP: one root JSON and its sibling <stem>_assets directory."""
    payload = bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload) > MAX_ARCHIVE:
            raise HTTPException(status_code=413, detail="Archive desktop trop volumineuse.")
    cache = cast(ImageCache, request.app.state.image_cache)
    store = cast(DeckStorage, request.app.state.deck_storage)
    try:
        entries, assets, metadata, name = await run_in_threadpool(convert_desktop_zip, bytes(payload), cache)
        metadata.update(await run_in_threadpool(color_metadata, entries))
        return await run_in_threadpool(store.save, name, entries, assets, metadata=metadata)
    except (DesktopImportError, DeckStorageError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
