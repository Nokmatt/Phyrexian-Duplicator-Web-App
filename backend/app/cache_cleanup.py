"""Selective cleanup of regenerable images in the single-process local app."""

import hashlib
import re
from collections.abc import Iterator
from pathlib import Path
from typing import cast

from fastapi import APIRouter, HTTPException, Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from backend.app.export_api import OFFICIAL_BACK
from backend.app.image_cache import ImageCache
from backend.app.jobs import JobManager

router = APIRouter()
_BACK = hashlib.sha256(OFFICIAL_BACK.encode()).hexdigest()
_NAME = re.compile(r"([0-9a-f]{64})\.(img|checked\.json|png)")
_PATH = "/api/cache/images"


class CacheGate:
    """Hold off cleanup during HTTP reads/writes. Background tasks are checked separately."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.active = 0
        self.cleaning = False

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        purge = scope["path"].rstrip("/") == _PATH and scope["method"] == "DELETE"
        # This small critical section runs without an await on the ASGI event loop.
        if self.cleaning or (purge and self.active):
            await JSONResponse({"detail": "Cache occupé. Réessaie dans un instant."}, 409)(scope, receive, send)
            return
        self.active += 1
        self.cleaning = purge
        try:
            await self.app(scope, receive, send)
        finally:
            self.active -= 1
            if purge:
                self.cleaning = False


def disposable(root: Path, protected: set[str]) -> Iterator[Path]:
    """Never traverse arbitrary paths, links, personal assets or the saved library."""
    for directory in (root, root / "gallery"):
        for name in ("originals", "thumbnails"):
            folder = directory / name
            if not folder.is_dir() or folder.resolve() != folder:
                continue
            for path in folder.iterdir():
                match = _NAME.fullmatch(path.name)
                if not match or path.is_symlink() or not path.is_file():
                    continue
                key, suffix = match.groups()
                if name == "thumbnails":
                    if suffix == "png":
                        yield path
                elif suffix != "png" and key != _BACK and key not in protected:
                    yield path


@router.get(_PATH)
@router.delete(_PATH)
def image_cache_usage(request: Request) -> dict[str, int]:
    remove = request.method == "DELETE"
    if remove and request.headers.get("X-Confirm-Cleanup") != "images":
        raise HTTPException(400, "Confirmation du nettoyage requise.")
    protected: set[str] = set()
    for manager in (request.app.state.jobs, request.app.state.exports):
        active = cast(JobManager, manager).idle_assets()
        if active is None:
            raise HTTPException(409, "Attends la fin du traitement avant de nettoyer les images.")
        protected.update(active)
    root = cast(ImageCache, request.app.state.image_cache).root.resolve()
    count = size = failed = 0
    try:
        for path in disposable(root, protected):
            try:
                length = path.stat().st_size
                if remove:
                    path.unlink()
                count += 1
                size += length
            except OSError:
                failed += 1
    except OSError as exc:
        raise HTTPException(503, "Lecture du cache impossible.") from exc
    return {"files": count, "bytes": size, "failed": failed}
