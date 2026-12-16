"""Network and data fidelity regressions, with no external requests."""
from __future__ import annotations

import hashlib
import json
import socket
from io import BytesIO
from pathlib import Path
from threading import Event
from typing import Any, cast
from unittest.mock import patch
from uuid import uuid4

import pytest
import requests
from fastapi.testclient import TestClient
from PIL import Image

from backend.app import main, network
from backend.app.image_cache import CachedImage, ImageCache, ImageCacheError
from backend.app.jobs import Cancelled, Job
from backend.app.preparation import prepare, printing_uris
from backend.legacy import providers
from tests.test_preparation_tokens import Catalog, printing

# The legacy catalog is dynamically typed. Keep doubles at the provider boundary.
legacy = cast(Any, providers)
URL = "https://cards.scryfall.io:443/png/front/a.png"


def answer(ip: str) -> list[Any]:
    return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443))]


def reply(status: int = 200) -> requests.Response:
    response = requests.Response()
    response.status_code = status
    content = BytesIO()
    with Image.new("RGB", (75, 105), "white") as image:
        image.putpixel((0, 0), (12, 123, 32))
        image.save(content, "PNG")
    content.seek(0)
    response.raw = content
    return response


def test_pin_rotation_explicit_port_and_dns_rebinding() -> None:
    host = "api.scryfall.com"
    with (requests.Session() as session,
          patch.object(socket, "getaddrinfo", side_effect=[
              answer("1.1.1.1"), answer("1.1.1.1"), answer("8.8.8.8"),
              answer("1.1.1.1") + answer("127.0.0.1")]) as dns):
        cast(Any, session).reuse_pin = True
        network.pin_public_host(session, host)
        first = cast(Any, session.get_adapter(f"https://{host}/a"))
        assert first is session.get_adapter(f"https://{host}:443/a")
        network.pin_public_host(session, host)
        assert dns.call_count == 1
        first.checked_at -= 61
        network.pin_public_host(session, host)
        assert first is session.get_adapter(f"https://{host}/a")
        first.checked_at -= 61
        network.pin_public_host(session, host)
        second = cast(Any, session.get_adapter(f"https://{host}/a"))
        assert second is not first and second.pool.host == "8.8.8.8"
        assert second.pool.assert_hostname == host and not session.trust_env
        second.checked_at -= 61
        with pytest.raises(requests.RequestException, match="interdite"):
            network.pin_public_host(session, host)


def test_redirect_reserves_each_start_after_pinning() -> None:
    redirect = reply(302)
    redirect.headers["Location"] = "/another"
    events: list[str] = []
    replies = iter([redirect, reply()])

    def touch(*args: Any) -> None:
        events.append("pin")

    def send(*args: Any, **kwargs: Any) -> requests.Response:
        events.append("send")
        return next(replies)

    with (requests.Session() as session,
          patch.object(providers, "pin_public_host", side_effect=touch),
          patch.object(session, "get", side_effect=send)):
        result = legacy._safe_get(session, "https://api.scryfall.com:443/a", {"api.scryfall.com"},
                                  reserve=lambda: events.append("slot"))
        result.close()
    assert events == ["pin", "slot", "send"] * 2


def test_image_worker_handles_retry_and_cache_without_decoding(tmp_path: Path) -> None:
    cache = ImageCache(tmp_path)
    slow = reply(429)
    slow.headers["Retry-After"] = "0.01"
    with (requests.Session() as session,
          patch.object(socket, "getaddrinfo", return_value=answer("8.8.8.8")) as dns,
          patch.object(session, "get", side_effect=[slow, reply(), reply()]) as get):
        cache.bind_worker(session)
        image = cache.get(URL, cancel=Event())
        assert cast(Any, session.get_adapter(URL)).pool.host == "8.8.8.8"
        thumb = cache.preview(image.original)
        cache.get(URL.replace("a.png", "b.png"), cancel=Event())
        assert dns.call_count == 1 and get.call_count == 3
        with patch.object(Image, "open", side_effect=AssertionError("unexpected decoding")):
            assert cache.get(URL) == image and cache.preview(image.original) == thumb
        image.original.write_bytes(b"corrupt")
        with patch.object(session, "get", return_value=reply()) as repair:
            assert cache.get(URL).width == 75
            assert repair.call_count == 1


def test_legacy_gatherer_small_never_becomes_a_printable_face() -> None:
    raw = {"resourceId": "id", "imageUrls": {"default": "full", "medium": "medium", "small": "tile"},
           "card_faces": [{"image_uris": {"png": "front", "normal": "tile"}},
                          {"image_uris": {"png": "back", "normal": "tile"}}]}
    normalized = legacy._normalise_card(raw)
    assert printing_uris(normalized) == ["front", "back"]
    assert all("tile" not in legacy.image_formats(f).values() for f in legacy.image_candidates(raw))
    raw.pop("card_faces")
    assert printing_uris(legacy._normalise_card(raw)) == ["full"]
    assert not legacy.has_printable_image(legacy._normalise_card({"imageUrls": {"small": "tile"}}))


def test_failed_original_offers_best_measured_format_and_restores_choice(tmp_path: Path) -> None:
    card = printing("Card", "id")
    card["image_uris"] = {"png": "lost", "large": "first", "normal": "best", "small": "never"}
    cache = ImageCache(tmp_path)
    requested: list[str] = []

    def get(uri: str, **kwargs: Any) -> CachedImage:
        requested.append(uri)
        if uri == "lost":
            raise ImageCacheError("missing")
        return CachedImage(tmp_path / uri, 700, 1000, 280 if uri == "best" else 220, "JPEG")

    with (patch.object(providers, "GathererCatalog", Catalog),
          patch.object(providers, "scryfall_printings_for_name", return_value=[card]),
          patch.object(cache, "get", side_effect=get)):
        job = Job(uuid4())
        prepare(job, "Card", "text", {"en"}, False, tmp_path, cache)
        entry = job.entries[0]
        assert requested == ["lost", "first", "best"]
        assert entry["selected"] == card and not entry["selected_images"]
        alt = entry["candidates"][1]
        assert alt["fallback_dpi"] == 280 and printing_uris(alt) == ["best"]
        choice = {"printing_id": alt["id"], "face_mode": "both"}
        restored = Job(uuid4())
        prepare(restored, "Card", "text", {"en"}, False, tmp_path, cache, {"0": [choice]})
        assert restored.entries[0]["selected_images"][0]["dpi"] == 280
        assert restored.entries[0]["copy_selections"] == [choice]
        assert not restored.problems


def test_ordered_publication_and_shared_lookup(tmp_path: Path) -> None:
    # Force the second image to finish first. A boundary must not include
    # later entries, warnings or assets, even if they are already available.
    fast_ready = Event()
    cache = ImageCache(tmp_path)
    rows = [{"input_name": name, "quantity": 1, "board": "mainboard"}
            for name in ("Slow", "Fast", "Slow")]
    job = Job(uuid4())
    points: list[dict[str, Any]] = []
    job.checkpoint_hook = points.append
    calls: list[str] = []

    def search(name: str, *args: Any, **kwargs: Any) -> list[dict[str, Any]]:
        calls.append(name)
        return [printing(name, name)]

    def get(uri: str, **kwargs: Any) -> CachedImage:
        if uri.endswith("Slow"):
            assert fast_ready.wait(3)
        else:
            fast_ready.set()
        return CachedImage(tmp_path / "fake", 750, 1050, 300, "PNG")

    with (patch("backend.app.deck_imports.import_url", return_value=rows),
          patch.object(providers, "GathererCatalog", Catalog),
          patch.object(providers, "scryfall_printings_for_name", side_effect=search),
          patch.object(cache, "get", side_effect=get)):
        prepare(job, "", "url", {"en"}, False, tmp_path, cache)
    assert sorted(calls) == ["Fast", "Slow"]
    assert [len(p["assets"]) for p in points] == [0, 1, 2, 2]
    assert [row["name"] for row in job.entries] == ["Slow", "Fast", "Slow"]
    assert [row["name"] for row in job.changes(1)["entries"]] == ["Fast", "Slow"]
    assert len(json.dumps(job.changes(2))) < 100_000


def test_no_request_after_cancellation(tmp_path: Path) -> None:
    job = Job(uuid4())
    with patch.object(requests.Session, "get") as get:
        job.checkpoint_hook = lambda _: job.cancel.set()
        with pytest.raises(Cancelled):
            prepare(job, "A\nB", "text", {"en"}, False, tmp_path, ImageCache(tmp_path))
        assert not get.called
        catalog = legacy.GathererCatalog(tmp_path)
        catalog.cancel = job.cancel
        with pytest.raises(requests.RequestException):
            catalog.reserve_request_slot()
        catalog.close()


def test_gallery_never_registers_a_preview_as_an_original(tmp_path: Path, monkeypatch: Any) -> None:
    monkeypatch.setenv("PHYREXIAN_DECK_DIR", str(tmp_path))
    small = "https://cards.scryfall.io/small/front/a.jpg"
    card = {**printing("Card", "id"), "image_uris": {"png": URL, "small": small}}
    with (TestClient(main.app) as client, patch.object(main, "images", ImageCache(tmp_path / "images")),
          patch.object(main, "gallery_cache", ImageCache(tmp_path / "gallery")),
          patch.object(socket, "getaddrinfo", return_value=answer("8.8.8.8")),
          patch.object(requests.Session, "get", side_effect=[reply(), reply()]) as remote):
        def build(j: Job) -> None:
            j.publish({
                "index": 0, "name": "Card", "board": "mainboard", "quantity": 1,
                "selected": card, "candidates": [card], "selected_images": []})
        job: Job = main.app.state.jobs.submit(build)
        base = f"/api/preparations/{job.id}"
        assert client.get(base + "?since=1").json()["entries"] == []
        assert client.get(base + "/index").json()[0]["has_catalogue"]
        route = base + "/entries/0"
        assert client.get(route + "/candidates").json()[0]["gallery_image"]
        tile = route + "/printings/id"
        assert client.get(tile + "/thumbnail").status_code == 200
        assert not job.assets
        assert remote.call_args.args[0] == small
        result = client.post(tile + "/images").json()["images"][0]
        assert remote.call_args.args[0] == URL
        key = hashlib.sha256(URL.encode()).hexdigest()
        assert result["asset_id"] == key and list(job.assets) == [key]
        response = client.get(base + "/images/" + key + "/thumbnail")
        assert "31536000" in response.headers["cache-control"]
        assert client.get(base + "/images/" + key + "/thumbnail",
                          headers={"If-None-Match": response.headers["etag"]}).status_code == 304


def test_detail_reuses_only_verified_complete_language_pages(tmp_path: Path) -> None:
    """Gatherer can return all of EN but only the first ten FR prints on a detail page."""
    catalog = legacy.GathererCatalog(tmp_path)
    en = {"resourceId": "1", "languageCode": "en", "nameKebab": "name",
          "imageUrls": {"default": "original-one"}}
    fr = {**en, "languageCode": "fr", "resourceId": "2"}
    page = {"kind": "CardData", "pageIndex": 1, "totalPages": 1,
            "totalItems": 1, "currentItemCount": 1, "items": [en]}

    def detail(french: dict[str, Any]) -> str:
        inner = {"initialPrintsByLang": {"fr-fr": french, "en-us": page}}
        return "self.__next_f.push([1," + json.dumps(json.dumps(inner)) + "])"

    try:
        # Even a plausible count must not hide a missing ID, card, or original.
        for change in ({"totalPages": 2}, {"totalItems": 2}, {"items": ["$ref"]},
                       {"items": [{**fr, "nameKebab": "other"}]},
                       {"items": [fr, fr], "currentItemCount": 2, "totalItems": 2},
                       {"items": [{**fr, "imageUrls": {"small": "preview"}}]}):
            catalog._index_detail_prints(detail({**page, "items": [fr], **change}), "name")
            assert not list(tmp_path.rglob("prints-v2-fr*"))

        with patch.object(catalog, "_paged_cards", return_value=([fr], True)) as fetch:
            assert catalog._language_prints("name", "en") == ([en], True)
            assert catalog._language_prints("name", "fr") == ([fr], True)
            fetch.assert_called_once_with("https://gatherer.wizards.com/prints/name/fr-fr")
    finally:
        catalog.close()


def test_gatherer_language_miss_expires_and_does_not_cache_outage(tmp_path: Path) -> None:
    """A network failure is retried immediately. A real 404 still raises a warning on a hit."""
    import time

    now = time.time()
    missing = requests.HTTPError(response=reply(404))
    catalog = legacy.GathererCatalog(tmp_path)
    try:
        with patch.object(catalog, "_paged_cards", side_effect=[requests.Timeout(), missing]) as fetch:
            for _ in range(3):
                with pytest.raises(requests.RequestException):
                    catalog._language_prints("foo", "fr")
            assert fetch.call_count == 2
    finally:
        catalog.close()
    # A new preparation can discover a recently added translation.
    fresh = legacy.GathererCatalog(tmp_path)
    try:
        with (patch("time.time", return_value=now + 320),
              patch.object(fresh, "_paged_cards", return_value=([{"languageCode": "fr"}], True))):
            assert fresh._language_prints("foo", "fr") == ([{"languageCode": "fr"}], True)
    finally:
        fresh.close()


def test_batch_lookup_requires_final_page_and_confirms_absent_language(tmp_path: Path) -> None:
    """No missing language or failed page in a speculative union can hide an edition."""
    from tests.test_providers import response

    first = {"name": "Alpha", "lang": "fr", "id": "A1"}
    last = {"name": "Alpha", "lang": "fr", "id": "A2"}
    en = {"name": "Alpha", "lang": "en", "id": "EN"}
    beta = {"name": "Beta", "lang": "fr", "id": "B"}
    more = response({"data": [first], "has_more": True,
                     "next_page": "https://api.scryfall.com/cards/search?page=2"})
    with requests.Session() as session, patch.object(providers, "_scryfall_api_get", side_effect=[
        more, response({}, status=503), more, response({"data": [last, beta]}), response({"data": [en]})
    ]) as get:
        legacy.prefetch_scryfall_printings(["Alpha", "Beta"], tmp_path, session, languages={"en", "fr"})
        assert not list(tmp_path.rglob("*.json"))
        legacy.prefetch_scryfall_printings(["Alpha", "Beta"], tmp_path, session, languages={"en", "fr"})
        assert legacy.scryfall_printings_for_name("Alpha", "fr", tmp_path, session) == [first, last]
        assert legacy.scryfall_printings_for_name("Beta", "fr", tmp_path, session) == [beta]
        assert get.call_count == 4
        assert legacy.scryfall_printings_for_name("Alpha", "en", tmp_path, session) == [en]
        assert get.call_count == 5


@pytest.mark.parametrize("mode", ["opaque", "transparency", "alpha"])
def test_thumbnail_pixels_match_the_full_rgba_pipeline(tmp_path: Path, mode: str) -> None:
    """An opaque channel can be added later. A colour key or alpha must survive resampling."""
    from random import Random

    path = tmp_path / "source.png"
    with Image.frombytes("RGB", (421, 633), Random(776).randbytes(421 * 633 * 3)) as src:
        src.paste((50, 80, 120), (99, 99, 289, 466))
        if mode == "alpha":
            src.putalpha(123)
        elif mode == "transparency":
            src.info["transparency"] = (50, 80, 120)
        src.save(path)
    with Image.open(path) as original, original.convert("RGBA") as expected:
        expected.thumbnail((100, 140), Image.Resampling.LANCZOS)
        raw = ImageCache(tmp_path).preview(path, (100, 140))
        with Image.open(BytesIO(raw)) as actual:
            assert actual.size == expected.size and actual.tobytes() == expected.tobytes()


def test_collection_joins_by_id_and_falls_back_on_partial_result(tmp_path: Path) -> None:
    """A missing, invalid or unrelated ID never creates a negative token record."""
    from tests.test_providers import response

    ids = [str(uuid4()) for _ in range(3)]
    known = {"id": ids[1], "name": "Token", "layout": "token", "lang": "en", "object": "card"}
    missing = {**known, "id": ids[0]}
    with (requests.Session() as session,
          patch.object(providers, "_scryfall_api_get", side_effect=[
            response({"data": [{**known, "id": ids[2]}, known, {"id": ids[0]}]}), response(missing)
          ]) as request):
        legacy.prefetch_token_ids([ids[0], ids[1], ids[1]], tmp_path, session)
        assert request.call_args.kwargs["identifiers"] == ids[:2]
        assert len(list(tmp_path.rglob("*.json"))) == 1
        assert legacy.scryfall_card_by_id(ids[1], tmp_path, session) == known
        assert request.call_count == 1
        assert legacy.scryfall_card_by_id(ids[0], tmp_path, session) == missing
        assert request.call_count == 2


def test_collection_never_exceeds_limit_or_follows_redirect(tmp_path: Path) -> None:
    from tests.test_providers import response

    ids = [str(uuid4()) for _ in range(77)]
    with (requests.Session() as session,
          patch.object(socket, "getaddrinfo", return_value=answer("8.8.8.8")),
          patch.object(providers, "_reserve_scryfall_start"),
          patch.object(providers, "SCRYFALL_BLOCKED_UNTIL", 0.0),
          patch.object(session, "post", side_effect=[
              response({"data": []}), response({}, status=307, location="https://example.net")
          ]) as post):
        legacy.prefetch_token_ids(ids, tmp_path, session)
        assert [len(call.kwargs["json"]["identifiers"]) for call in post.call_args_list] == [75, 2]
        assert all(not call.kwargs["allow_redirects"] for call in post.call_args_list)
        assert not list(tmp_path.rglob("*.json"))


def test_scryfall_cooldown_without_retry_header() -> None:
    from tests.test_providers import response

    # Check the real shared deadline without waiting 30 s in the suite.
    with (requests.Session() as session,
          patch.object(providers, "SCRYFALL_BLOCKED_UNTIL", 0.0),
          patch.object(providers, "SCRYFALL_MAX_ATTEMPTS", 1),
          patch.object(providers, "_safe_get", return_value=response({}, status=429)),
          patch("time.monotonic", return_value=100.0)):
        assert legacy._scryfall_api_get(session, "https://api.scryfall.com/cards/search").status_code == 429
        assert legacy.SCRYFALL_BLOCKED_UNTIL >= 130.0
