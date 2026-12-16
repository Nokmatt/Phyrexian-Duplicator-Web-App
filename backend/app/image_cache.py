"""Bounded image caching: immutable originals, independent previews and measured DPI."""

from __future__ import annotations

import hashlib
import ipaddress
import json
import math
import re
import socket
import tempfile
import threading
import time
from collections.abc import Callable, Generator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC
from email.utils import parsedate_to_datetime
from io import BytesIO
from pathlib import Path
from typing import cast
from urllib.parse import urlsplit

import requests
from PIL import Image, ImageOps, UnidentifiedImageError
from requests.adapters import HTTPAdapter
from urllib3 import HTTPSConnectionPool

from backend.app.performance import timed

MAX_BYTES = 32 * 1024 * 1024
MAX_PIXELS = 40_000_000
ALLOWED_HOSTS = frozenset({"cards.scryfall.io", "backs.scryfall.io", "gatherer-static.wizards.com"})
USER_AGENT = "PhyrexianDuplicatorWeb/0.1 (https://github.com/Nokmatt/Phyrexian-Duplicator-Web-App)"


class ImageCacheError(ValueError):
    """The image cannot be retrieved or safely decoded."""


class ImageCancelled(ImageCacheError):
    """The caller cancelled the request."""


class RetryDeferred(ImageCacheError):
    """A provider asked the caller to delay retrying."""

    def __init__(self, seconds: float) -> None:
        self.seconds = seconds
        super().__init__(f"Le fournisseur demande de réessayer dans {seconds:.0f} s.")


@dataclass(frozen=True)
class CachedImage:
    original: Path
    width: int
    height: int
    dpi: float
    format: str
    orientation: int = 1


def _cancelled(cancel: threading.Event | None) -> None:
    if cancel is not None and cancel.is_set():
        raise ImageCancelled("Téléchargement arrêté.")


def _validate_host(uri: str) -> str:
    """Allow only HTTPS image hosts, with no userinfo, alternate ports or redirects."""
    try:
        parts = urlsplit(uri)
        port = parts.port
    except ValueError as exc:
        raise ImageCacheError("Adresse d’image invalide.") from exc
    if (parts.scheme != "https" or parts.hostname not in ALLOWED_HOSTS or port not in (None, 443)
            or parts.username is not None or parts.password is not None or parts.fragment):
        raise ImageCacheError("Adresse d’image non autorisée.")
    return parts.hostname


def validate_remote_url(uri: str) -> str:
    host = _validate_host(uri)
    try:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise ImageCacheError("Serveur d’image introuvable.") from exc
    if not addresses or any(not ipaddress.ip_address(info[4][0]).is_global for info in addresses):
        raise ImageCacheError("Adresse réseau du serveur d’image interdite.")
    return next((str(info[4][0]) for info in addresses if info[0] == socket.AF_INET),
                str(addresses[0][4][0]))


class _PinnedHTTPSAdapter(HTTPAdapter):
    """Use the already verified IP while validating TLS against the original host."""

    def __init__(self, address: str, host: str) -> None:
        super().__init__()
        self.checked_at = time.monotonic()
        self.pool = HTTPSConnectionPool(
            address, 443, assert_hostname=host, server_hostname=host,
        )

    def get_connection_with_tls_context(
        self, request: requests.PreparedRequest, verify: bool | str,
        proxies: dict[str, str] | None = None, cert: str | tuple[str, str] | None = None,
    ) -> HTTPSConnectionPool:
        return self.pool

    def close(self) -> None:
        self.pool.close()
        super().close()


def displayed_size(image: Image.Image) -> tuple[int, int]:
    """Pixel dimensions after applying the image’s EXIF orientation."""
    width, height = image.size
    if image.getexif().get(274, 1) in {5, 6, 7, 8}:
        return height, width
    return width, height


@timed("inspect")
def _inspect(path: Path, *, remote: bool,
             on_verified: Callable[[Image.Image], None] | None = None) -> CachedImage:
    try:
        if path.stat().st_size > MAX_BYTES:
            raise ImageCacheError("Image trop volumineuse.")
        with Image.open(path) as image:
            fmt = image.format or ""
            if fmt not in {"PNG", "JPEG", "WEBP"}:
                raise ImageCacheError("Format d’image non pris en charge.")
            orientation = image.getexif().get(274, 1)
            width, height = displayed_size(image)
            if width <= 0 or height <= 0 or width * height > MAX_PIXELS:
                raise ImageCacheError("Dimensions d’image non prises en charge.")
            image.load()
            if remote:
                if "transparency" in image.info or image.mode in {"RGBA", "LA"}:
                    with image.convert("RGBA") as rgba:
                        rgb = Image.new("RGB", rgba.size, "white")
                        with rgba.getchannel("A") as alpha:
                            rgb.paste(rgba, mask=alpha)
                else:
                    rgb = image if image.mode == "RGB" else image.convert("RGB")
                try:
                    extrema = cast(tuple[tuple[int, int], ...], rgb.getextrema())
                    if all(low == high for low, high in extrema):
                        raise ImageCacheError("Image distante unie sans visuel.")
                finally:
                    if rgb is not image:
                        rgb.close()
                if on_verified:
                    on_verified(image)
    except (OSError, SyntaxError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise ImageCacheError("Image corrompue ou illisible.") from exc
    return CachedImage(path, width, height, min(width / 2.5, height / 3.5), fmt, orientation)


def _retry_after(header: str | None) -> float:
    if header:
        try:
            delay = float(header)
        except ValueError:
            try:
                date = parsedate_to_datetime(header)
                if date.tzinfo is None:
                    date = date.replace(tzinfo=UTC)
                delay = date.timestamp() - time.time()
            except (TypeError, ValueError, OverflowError, OSError):
                delay = 1.0
        return max(delay, 0.0) if math.isfinite(delay) else 1.0
    return 1.0


def _atomic_cache(path: Path, data: bytes) -> None:
    """Optional data: failure must not invalidate an already verified original."""
    tmp: Path | None = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
            tmp = Path(stream.name)
            stream.write(data)
        tmp.replace(path)
    except OSError:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


@timed("thumbnail.render")
def _render_preview(image: Image.Image, bounds: tuple[int, int]) -> bytes:
    # Preserve the historical RGBA/EXIF/Lanczos pipeline. Only reduce the
    # lossless PNG encoder's CPU effort, never the number of pixels.
    with ImageOps.exif_transpose(image) as oriented:
        # RGB has no alpha to premultiply. Defer the identical opaque channel
        # until after resizing. Preserve the RGBA path for colour-key transparency.
        opaque = oriented.mode == "RGB" and "transparency" not in oriented.info
        if opaque:
            oriented.thumbnail(bounds, Image.Resampling.LANCZOS)
        with oriented.convert("RGBA") as preview, BytesIO() as output:
            if not opaque:
                preview.thumbnail(bounds, Image.Resampling.LANCZOS)
            preview.save(output, format="PNG", compress_level=1)
            return output.getvalue()


class ImageCache:
    """Cache exact remote bytes, keyed by their URI, without recompressing originals."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self._workers = threading.local()
        self._blocked: dict[str, float] = {}
        self._gate = threading.Lock()
        self._locks = tuple(threading.Lock() for _ in range(64))

    def bind_worker(self, session: requests.Session) -> None:
        """The preparation pool closes this thread-private session after joining."""
        session.trust_env = False
        self._workers.session = session

    @contextmanager
    def _session(self, host: str, address: str) -> Generator[requests.Session]:
        shared: requests.Session | None = getattr(self._workers, "session", None)
        session = shared or requests.Session()
        session.trust_env = False
        prefix = f"https://{host}/"
        previous = session.adapters.get(prefix)
        if not isinstance(previous, _PinnedHTTPSAdapter) or previous.pool.host != address:
            adapter = _PinnedHTTPSAdapter(address, host)
            session.mount(prefix, adapter)
            session.mount(f"https://{host}:443/", adapter)
            if isinstance(previous, _PinnedHTTPSAdapter):
                previous.close()
        elif previous.checked_at + 60 <= time.monotonic():
            previous.checked_at = time.monotonic()
        try:
            yield session
        finally:
            if shared is None:
                session.close()

    @staticmethod
    def _remember(image: CachedImage) -> CachedImage:
        path = image.original
        stat = path.stat()
        record = [stat.st_size, stat.st_mtime_ns, hashlib.sha256(path.read_bytes()).hexdigest(),
                  image.width, image.height, image.format, image.orientation]
        _atomic_cache(path.with_suffix(".checked.json"), json.dumps(record).encode())
        return image

    def _cached(self, path: Path) -> CachedImage:
        try:
            stat = path.stat()
            record = path.with_suffix(".checked.json")
            if stat.st_size <= MAX_BYTES and record.stat().st_size <= 1024:
                size, modified, digest, w, h, fmt, orientation = json.loads(record.read_bytes())
                if (size == stat.st_size and modified == stat.st_mtime_ns and
                        type(w) is int and type(h) is int and w > 0 and h > 0 and
                        w * h <= MAX_PIXELS and type(orientation) is int and fmt in ("PNG", "JPEG", "WEBP") and
                        digest == hashlib.sha256(path.read_bytes()).hexdigest()):
                    return CachedImage(path, w, h, min(w / 2.5, h / 3.5), fmt, orientation)
        except (OSError, ValueError, TypeError):
            pass
        return self._remember(_inspect(path, remote=True))

    def get(self, uri: str, *, cancel: threading.Event | None = None) -> CachedImage:
        host = _validate_host(uri)
        key = hashlib.sha256(uri.encode("utf-8")).hexdigest()
        original = self.root / "originals" / f"{key}.img"
        lock = self._locks[int(key[:8], 16) % len(self._locks)]
        while not lock.acquire(timeout=0.1):
            _cancelled(cancel)
        try:
            _cancelled(cancel)
            original.parent.mkdir(parents=True, exist_ok=True)
            if original.exists():
                try:
                    return self._cached(original)
                except ImageCacheError:
                    original.unlink(missing_ok=True)
            worker: requests.Session | None = getattr(self._workers, "session", None)
            adapter = worker.adapters.get(f"https://{host}/") if worker else None
            if isinstance(adapter, _PinnedHTTPSAdapter) and adapter.checked_at + 60 > time.monotonic():
                address = str(adapter.pool.host)
            else:
                address = validate_remote_url(uri)
            return self._remember(self._download(uri, original, cancel, address))
        finally:
            lock.release()

    @timed("download")
    def _download(
        self, uri: str, original: Path, cancel: threading.Event | None, address: str,
    ) -> CachedImage:
        part = original.with_suffix(".part")
        metadata = original.with_suffix(".part.json")
        try:
            validator = json.loads(metadata.read_text(encoding="utf-8"))["validator"]
            if not isinstance(validator, str) or not validator or validator.startswith("W/"):
                raise ValueError("Invalid validator")
        except (OSError, ValueError, KeyError, TypeError):
            validator = ""
        if not validator:
            part.unlink(missing_ok=True)
            metadata.unlink(missing_ok=True)
        if part.exists() and part.stat().st_size > MAX_BYTES:
            part.unlink()
            metadata.unlink(missing_ok=True)
            validator = ""
        host = _validate_host(uri)
        with self._session(host, address) as session:
            session.headers.update({"User-Agent": USER_AGENT, "Accept": "image/*", "Host": host})
            render = getattr(self._workers, "session", None) is not None
            screen: bytes | None = None
            def verified(source: Image.Image) -> None:
                nonlocal screen
                try:
                    screen = _render_preview(source, (300, 420))
                except (ValueError, OSError):
                    # Preview creation is optional. The thumbnail endpoint can retry.
                    screen = None

            for attempt in range(3):
                _cancelled(cancel)
                while True:
                    with self._gate:
                        wait = self._blocked.get(host, 0) - time.monotonic()
                    if wait <= 0:
                        break
                    if cancel is None or wait > 60:
                        raise RetryDeferred(wait)
                    if cancel.wait(wait):
                        raise ImageCancelled("Téléchargement arrêté.")
                if not validator:
                    part.unlink(missing_ok=True)
                offset = part.stat().st_size if part.exists() else 0
                headers = {"Range": f"bytes={offset}-", "If-Range": validator} if offset else {}
                try:
                    response = session.get(uri, headers=headers, stream=True, timeout=(15, 30),
                                           allow_redirects=False)
                    with response:
                        if response.status_code in {429, 503}:
                            wait = _retry_after(response.headers.get("Retry-After"))
                            with self._gate:
                                self._blocked[host] = max(self._blocked.get(host, 0), time.monotonic() + wait)
                            if cancel is not None and attempt < 2 and wait <= 60:
                                continue
                            raise RetryDeferred(wait)
                        if response.status_code == 416 and offset:
                            part.unlink(missing_ok=True)
                            metadata.unlink(missing_ok=True)
                            validator = ""
                            continue
                        if response.status_code >= 500:
                            raise requests.HTTPError("Serveur d’image indisponible.")
                        if response.status_code not in {200, 206}:
                            raise ImageCacheError(f"Image indisponible (HTTP {response.status_code}).")
                        range_length = None
                        if response.status_code == 206:
                            actual = response.headers.get("Content-Range", "")
                            match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", actual)
                            if not offset or match is None or int(match[1]) != offset:
                                part.unlink(missing_ok=True)
                                metadata.unlink(missing_ok=True)
                                raise ImageCacheError("Plage de téléchargement invalide.")
                            if (int(match[2]) < offset or int(match[2]) + 1 != int(match[3])
                                    or int(match[3]) > MAX_BYTES):
                                part.unlink(missing_ok=True)
                                metadata.unlink(missing_ok=True)
                                raise ImageCacheError("Plage de téléchargement incomplète ou trop grande.")
                            range_length = int(match[2]) - offset + 1
                        else:
                            offset = 0
                            etag = response.headers.get("ETag", "")
                            validator = (etag if etag and not etag.startswith("W/") else
                                         response.headers.get("Last-Modified", ""))
                            if validator:
                                metadata.write_text(json.dumps({"validator": validator}), encoding="utf-8")
                            else:
                                metadata.unlink(missing_ok=True)
                        length = response.headers.get("Content-Length")
                        if length and (not length.isdecimal() or offset + int(length) > MAX_BYTES):
                            raise ImageCacheError("Image trop volumineuse ou taille invalide.")
                        received = 0
                        with part.open("ab" if offset else "wb") as stream:
                            for chunk in response.iter_content(64 * 1024):
                                _cancelled(cancel)
                                if chunk:
                                    received += len(chunk)
                                    if offset + received > MAX_BYTES:
                                        raise ImageCacheError("Image trop volumineuse.")
                                    stream.write(chunk)
                        if ((length and received != int(length))
                                or (range_length is not None and received != range_length)):
                            raise requests.ConnectionError("Réponse interrompue.")
                        try:
                            inspected = _inspect(part, remote=True,
                                                 on_verified=verified if render else None)
                        except ImageCacheError:
                            part.unlink(missing_ok=True)
                            metadata.unlink(missing_ok=True)
                            raise
                        _cancelled(cancel)
                        part.replace(original)
                        if screen:
                            _atomic_cache(self._preview_path(original, (300, 420)), screen)
                        metadata.unlink(missing_ok=True)
                        return CachedImage(original, inspected.width, inspected.height,
                                           inspected.dpi, inspected.format, inspected.orientation)
                except (requests.RequestException, OSError) as exc:
                    if attempt == 2:
                        raise ImageCacheError("Téléchargement de l’image impossible.") from exc
                    if cancel is not None:
                        if cancel.wait(0.25 * (2**attempt)):
                            raise ImageCancelled("Téléchargement arrêté.") from exc
                    else:
                        time.sleep(0.25 * (2**attempt))
        raise ImageCacheError("Téléchargement de l’image impossible.")

    def thumbnail(self, image: CachedImage, bounds: tuple[int, int]) -> bytes:
        return self.preview(image.original, bounds)

    def _preview_path(self, path: Path, bounds: tuple[int, int]) -> Path:
        stat = path.stat()
        identity = f"{path}:{stat.st_mtime_ns}:{stat.st_size}:{bounds}:rgba-lanczos-v1"
        return self.root / "thumbnails" / (hashlib.sha256(identity.encode()).hexdigest() + ".png")

    @timed("thumbnail")
    def preview(self, path: Path, bounds: tuple[int, int] = (300, 420)) -> bytes:
        """Cache screen pixels separately. No thumbnail can be registered as an asset."""
        if not 1 <= bounds[0] <= 2048 or not 1 <= bounds[1] <= 2048:
            raise ImageCacheError("Dimensions de miniature invalides.")
        target = self._preview_path(path, bounds)
        try:
            if target.stat().st_size <= MAX_BYTES:
                return target.read_bytes()
        except OSError:
            pass
        with Image.open(path) as source:
            raw = _render_preview(source, bounds)
        _atomic_cache(target, raw)
        return raw

    def store_custom(self, data: bytes) -> CachedImage:
        """Store a user-provided original, accepting intentional uniform images."""
        if len(data) > MAX_BYTES:
            raise ImageCacheError("Image trop volumineuse.")
        key = hashlib.sha256(data).hexdigest()
        original = self.root / "custom" / f"{key}.img"
        original.parent.mkdir(parents=True, exist_ok=True)
        with self._locks[int(key[:8], 16) % len(self._locks)]:
            if original.exists():
                try:
                    return _inspect(original, remote=False)
                except ImageCacheError:
                    original.unlink(missing_ok=True)
            tmp = original.with_suffix(".tmp")
            try:
                tmp.write_bytes(data)
                result = _inspect(tmp, remote=False)
                tmp.replace(original)
                return CachedImage(original, result.width, result.height, result.dpi, result.format)
            finally:
                tmp.unlink(missing_ok=True)
