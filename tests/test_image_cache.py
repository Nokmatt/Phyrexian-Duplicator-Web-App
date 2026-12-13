from __future__ import annotations

import hashlib
import io
import json
import socket
import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Self
from unittest.mock import patch

import pytest
import requests
from PIL import Image

from backend.app.image_cache import (
    MAX_BYTES,
    ImageCache,
    ImageCacheError,
    ImageCancelled,
    RetryDeferred,
    validate_remote_url,
)

URI = "https://cards.scryfall.io/png/front/example.png"


def picture(color: str = "red") -> bytes:
    data = io.BytesIO()
    with Image.new("RGB", (750, 1050), color) as image:
        image.putpixel((0, 0), (1, 2, 3))
        image.save(data, format="PNG")
    return data.getvalue()


class FakeResponse:
    def __init__(self, body: bytes, status: int, headers: dict[str, str]) -> None:
        self.body = body
        self.status_code = status
        self.headers = headers

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *args: object) -> None:
        pass

    def iter_content(self, chunk_size: int) -> Iterator[bytes]:
        for start in range(0, len(self.body), chunk_size):
            yield self.body[start : start + chunk_size]


def response(body: bytes, status: int = 200, **headers: str) -> FakeResponse:
    return FakeResponse(body, status, headers)


@pytest.fixture(autouse=True)
def public_dns() -> object:
    with patch.object(socket, "getaddrinfo", return_value=[
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("1.1.1.1", 443)),
    ]):
        yield


def test_original_cached_exactly_and_thumbnail_does_not_change_it(tmp_path: Path) -> None:
    content = picture()
    cache = ImageCache(tmp_path)
    with patch.object(requests.Session, "get", return_value=response(content)) as get:
        image = cache.get(URI)
        preview = cache.thumbnail(image, (200, 280))
        second = cache.get(URI)
    assert get.call_count == 1
    assert image.original.read_bytes() == content
    assert second == image and image.dpi == 300
    with Image.open(io.BytesIO(preview)) as thumbnail:
        assert thumbnail.size == (200, 280)


def test_interrupted_download_resumes_with_if_range(tmp_path: Path) -> None:
    content = picture()
    root = tmp_path / "originals"
    root.mkdir()
    key = hashlib.sha256(URI.encode()).hexdigest()
    split = len(content) // 2
    (root / f"{key}.part").write_bytes(content[:split])
    (root / f"{key}.part.json").write_text(json.dumps({"validator": '"etag-1"'}))
    reply = response(content[split:], 206, **{
        "Content-Range": f"bytes {split}-{len(content)-1}/{len(content)}",
        "Content-Length": str(len(content)-split),
    })
    with patch.object(requests.Session, "get", return_value=reply) as get:
        result = ImageCache(tmp_path).get(URI)
    assert result.original.read_bytes() == content
    assert get.call_args.kwargs["headers"] == {
        "Range": f"bytes={split}-", "If-Range": '"etag-1"',
    }


def test_same_url_is_downloaded_once_for_concurrent_calls(tmp_path: Path) -> None:
    cache = ImageCache(tmp_path)
    content = picture()
    with (patch.object(requests.Session, "get", return_value=response(content)) as get,
          ThreadPoolExecutor(max_workers=4) as pool):
        results = list(pool.map(cache.get, [URI] * 4))
    assert get.call_count == 1
    assert all(item.original.read_bytes() == content for item in results)


def test_retry_after_is_reported_without_hammering(tmp_path: Path) -> None:
    cache = ImageCache(tmp_path)
    with patch.object(requests.Session, "get", return_value=response(b"", 429, **{
        "Retry-After": "120",
    })) as get, pytest.raises(RetryDeferred) as caught:
        cache.get(URI)
    assert caught.value.seconds == 120
    assert get.call_count == 1


def test_rejects_bad_images_and_preserves_uniform_custom_image(tmp_path: Path) -> None:
    data = io.BytesIO()
    with Image.new("RGB", (10, 14), "blue") as image:
        image.save(data, format="PNG")
    cache = ImageCache(tmp_path)
    with (patch.object(requests.Session, "get", return_value=response(data.getvalue())),
          pytest.raises(ImageCacheError, match="unie")):
        cache.get(URI)
    custom = cache.store_custom(data.getvalue())
    assert custom.original.read_bytes() == data.getvalue()
    with pytest.raises(ImageCacheError):
        cache.store_custom(b"x" * (MAX_BYTES + 1))


def test_rejects_redirects_forbidden_urls_and_private_dns(tmp_path: Path) -> None:
    cache = ImageCache(tmp_path)
    for url in ("http://cards.scryfall.io/x", "https://127.0.0.1/x",
                "https://cards.scryfall.io.evil.test/x", "https://u@cards.scryfall.io/x"):
        with pytest.raises(ImageCacheError):
            validate_remote_url(url)
    with patch.object(socket, "getaddrinfo", return_value=[
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443)),
    ]), pytest.raises(ImageCacheError):
        validate_remote_url(URI)
    with (patch.object(requests.Session, "get", return_value=response(b"", 302)) as get,
          pytest.raises(ImageCacheError)):
        cache.get(URI)
    assert get.call_args.kwargs["allow_redirects"] is False


def test_cancelled_download_is_not_started(tmp_path: Path) -> None:
    cancelled = threading.Event()
    cancelled.set()
    with patch.object(requests.Session, "get") as get, pytest.raises(ImageCancelled):
        ImageCache(tmp_path).get(URI, cancel=cancelled)
    get.assert_not_called()


def test_valid_cache_can_be_used_offline(tmp_path: Path) -> None:
    cache = ImageCache(tmp_path)
    content = picture()
    with patch.object(requests.Session, "get", return_value=response(content)):
        first = cache.get(URI)
    with patch.object(socket, "getaddrinfo", side_effect=OSError("offline")):
        assert cache.get(URI) == first


def test_transport_pins_validated_ip_but_verifies_original_hostname() -> None:
    from backend.app.image_cache import _PinnedHTTPSAdapter  # pyright: ignore[reportPrivateUsage]  # Verify TLS pinning.

    adapter = _PinnedHTTPSAdapter("1.1.1.1", "cards.scryfall.io")
    try:
        pool = adapter.get_connection_with_tls_context(requests.PreparedRequest(), True)
        assert pool.host == "1.1.1.1"
        assert pool.assert_hostname == "cards.scryfall.io"
        assert pool.conn_kw["server_hostname"] == "cards.scryfall.io"
    finally:
        adapter.close()
