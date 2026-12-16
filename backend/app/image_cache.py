"""Bounded image caching: immutable originals, independent previews and measured DPI."""

from __future__ import annotations

import hashlib
import ipaddress
import json
import math
import re
import socket
import threading
import time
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
    return str(addresses[0][4][0])


class _PinnedHTTPSAdapter(HTTPAdapter):
    """Use the already verified IP while validating TLS against the original host."""

    def __init__(self, address: str, host: str) -> None:
        super().__init__()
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


def _inspect(path: Path, *, remote: bool) -> CachedImage:
    try:
        if path.stat().st_size > MAX_BYTES:
            raise ImageCacheError("Image trop volumineuse.")
        with Image.open(path) as image:
            fmt = image.format or ""
            if fmt not in {"PNG", "JPEG", "WEBP"}:
                raise ImageCacheError("Format d’image non pris en charge.")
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
                    rgb = image.convert("RGB")
                try:
                    extrema = cast(tuple[tuple[int, int], ...], rgb.getextrema())
                    if all(low == high for low, high in extrema):
                        raise ImageCacheError("Image distante unie sans visuel.")
                finally:
                    rgb.close()
    except (OSError, SyntaxError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise ImageCacheError("Image corrompue ou illisible.") from exc
    return CachedImage(path, width, height, min(width / 2.5, height / 3.5), fmt)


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


class ImageCache:
    """Cache exact remote bytes, keyed by their URI, without recompressing originals."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self._locks = tuple(threading.Lock() for _ in range(64))

    def get(self, uri: str, *, cancel: threading.Event | None = None) -> CachedImage:
        _validate_host(uri)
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
                    return _inspect(original, remote=True)
                except ImageCacheError:
                    original.unlink(missing_ok=True)
            address = validate_remote_url(uri)
            return self._download(uri, original, cancel, address)
        finally:
            lock.release()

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
        with requests.Session() as session:
            session.trust_env = False
            host = urlsplit(uri).hostname
            assert host is not None  # validate_remote_url already required an allowed host.
            session.mount("https://", _PinnedHTTPSAdapter(address, host))
            session.headers.update({"User-Agent": USER_AGENT, "Accept": "image/*", "Host": host})
            for attempt in range(3):
                _cancelled(cancel)
                if not validator:
                    part.unlink(missing_ok=True)
                offset = part.stat().st_size if part.exists() else 0
                headers = {"Range": f"bytes={offset}-", "If-Range": validator} if offset else {}
                try:
                    response = session.get(uri, headers=headers, stream=True, timeout=(15, 30),
                                           allow_redirects=False)
                    with response:
                        if response.status_code in {429, 503}:
                            raise RetryDeferred(_retry_after(response.headers.get("Retry-After")))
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
                            inspected = _inspect(part, remote=True)
                        except ImageCacheError:
                            part.unlink(missing_ok=True)
                            metadata.unlink(missing_ok=True)
                            raise
                        part.replace(original)
                        metadata.unlink(missing_ok=True)
                        return CachedImage(original, inspected.width, inspected.height,
                                           inspected.dpi, inspected.format)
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
        """Make an in-memory preview; the original file is never rewritten."""
        if not 1 <= bounds[0] <= 2048 or not 1 <= bounds[1] <= 2048:
            raise ImageCacheError("Dimensions de miniature invalides.")
        with (Image.open(image.original) as source, ImageOps.exif_transpose(source) as oriented,
              oriented.convert("RGBA") as preview):
            preview.thumbnail(bounds, Image.Resampling.LANCZOS)
            with BytesIO() as output:
                preview.save(output, format="PNG")
                return output.getvalue()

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
