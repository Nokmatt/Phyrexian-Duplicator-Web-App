"""Provider regressions run without network access."""

import json
import socket
from collections.abc import Callable
from pathlib import Path
from typing import cast
from unittest.mock import patch

import pytest
import requests

from backend.legacy import providers


@pytest.fixture(autouse=True)
def public_dns() -> object:
    # Every provider request is pinned; these tests never use the real DNS.
    with patch.object(socket, "getaddrinfo", return_value=[
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("1.1.1.1", 443)),
    ]):
        yield


def dynamic(obj: object, name: str) -> object:
    return getattr(obj, name)


search = cast(Callable[..., list[dict[str, object]]], dynamic(providers, "scryfall_printings_for_name"))
safe_get = cast(Callable[..., requests.Response], dynamic(providers, "_safe_get"))


class FakeResponse(requests.Response):
    def __init__(self, payload: object, status: int) -> None:
        super().__init__()
        self.status_code = status
        self._content = json.dumps(payload).encode("utf-8")
        self._content_consumed = True


def response(payload: object, *, status: int = 200, location: str = "") -> requests.Response:
    result = FakeResponse(payload, status)
    if location:
        result.headers["Location"] = location
    return result


def test_scryfall_loads_all_pages_and_reuses_cache(tmp_path: Path) -> None:
    first = {"id": "one", "name": "Alpha", "lang": "en"}
    second = {"id": "two", "name": "Alpha", "lang": "en"}
    wrong = {"id": "wrong", "name": "Alpha Other", "lang": "en"}
    with (
        requests.Session() as session,
        patch.object(providers, "_reserve_scryfall_start", return_value=0),
        patch.object(session, "get", side_effect=[
            response({"data": [first, wrong], "has_more": True,
                      "next_page": "https://api.scryfall.com/cards/search?page=2"}),
            response({"data": [second], "has_more": False}),
        ]) as get,
    ):
        assert search("Alpha", "en", tmp_path, session) == [first, second]
        assert search("Alpha", "en", tmp_path, session) == [first, second]
        assert get.call_count == 2


def test_failed_second_page_does_not_cache_partial_results(tmp_path: Path) -> None:
    with (
        requests.Session() as session,
        patch.object(providers, "_reserve_scryfall_start", return_value=0),
        patch.object(session, "get", side_effect=[
            response({"data": [], "has_more": True,
                      "next_page": "https://api.scryfall.com/cards/search?page=2"}),
            response({}, status=404),
        ]),pytest.raises(requests.RequestException)
    ):
        search("Alpha", "en", tmp_path, session)
    assert not list(tmp_path.rglob("*.json"))


def test_foreign_pagination_and_redirect_are_never_requested() -> None:
    with requests.Session() as session, patch.object(session, "get") as get:
        with pytest.raises(requests.RequestException):
            safe_get(session, "http://127.0.0.1/admin", {"api.scryfall.com"})
        get.assert_not_called()
        get.return_value = response({}, status=302, location="http://127.0.0.1/admin")
        with pytest.raises(requests.RequestException):
            safe_get(session, "https://api.scryfall.com/cards", {"api.scryfall.com"})
        assert get.call_count == 1


def test_related_token_metadata_preserves_distinct_ids(tmp_path: Path) -> None:
    catalog = providers.GathererCatalog(tmp_path)
    card = {"name": "Alpha", "oracle_text": "Create a Treasure token.", "all_parts": [
        {"id": "token-a", "name": "Treasure", "component": "token"},
        {"id": "token-b", "name": "Treasure", "component": "token"},
    ]}
    related = cast(Callable[..., dict[object, dict[str, object]]],
                   dynamic(catalog, "related_token_refs"))
    with patch.object(providers, "scryfall_printings_for_name", return_value=[]):
        refs = related(card)
    assert {ref["scryfall_id"] for ref in refs.values()} == {"token-a", "token-b"}
    catalog.session.close()


def test_gatherer_language_pages_are_complete_and_cached(tmp_path: Path) -> None:
    catalog = providers.GathererCatalog(tmp_path)
    pages = [
        '{"totalPages":2,"cards":[{"languageCode":"en","instanceName":"Alpha"}]}',
        '{"cards":[{"languageCode":"en","instanceName":"Alpha 2"}]}',
    ]
    get_language = cast(
        Callable[[str, str], tuple[list[dict[str, object]], bool]],
        dynamic(catalog, "_language_prints"),
    )
    def identity(html: str) -> str:
        return html

    with (
        patch.object(catalog, "_get", side_effect=pages) as get,
        patch.object(providers, "_rsc_text", side_effect=identity),
        patch.object(providers, "_card_objects", side_effect=[
            [{"languageCode": "en", "instanceName": "Alpha"}],
            [{"languageCode": "en", "instanceName": "Alpha 2"}],
        ]),
    ):
        first, complete = get_language("alpha", "en")
        cached, cached_complete = get_language("alpha", "en")
    assert complete and cached_complete and first == cached
    assert len(first) == 2 and get.call_count == 2
    catalog.session.close()


def test_gatherer_partial_page_emits_warning_and_is_not_cached(tmp_path: Path) -> None:
    messages: list[str] = []
    catalog = providers.GathererCatalog(tmp_path, providers.ApiLogger(callback=messages.append))
    get_language = cast(
        Callable[[str, str], tuple[list[dict[str, object]], bool]],
        dynamic(catalog, "_language_prints"),
    )

    def identity(html: str) -> str:
        return html

    with (
        patch.object(catalog, "_get", side_effect=[
            '{"totalPages":2}', requests.ConnectionError("page indisponible")
        ]),
        patch.object(providers, "_rsc_text", side_effect=identity),
        patch.object(providers, "_card_objects", return_value=[
            {"languageCode": "en", "instanceName": "Alpha"}
        ]),
    ):
        cards, complete = get_language("alpha", "en")
    assert len(cards) == 1 and not complete
    assert any("AVERTISSEMENT" in line for line in messages)
    assert not list(tmp_path.rglob("*.json"))
    catalog.session.close()


def test_metadata_connection_rejects_private_dns_and_pins_public_address() -> None:
    public = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("1.1.1.1", 443))
    private = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))
    with (requests.Session() as session,
          patch.object(socket, "getaddrinfo", side_effect=[[public], [private]]),
          patch.object(session, "get", return_value=response({})) as get):
        safe_get(session, "https://api.scryfall.com/cards", {"api.scryfall.com"})
        adapter = session.get_adapter("https://api.scryfall.com/cards")
        assert adapter.pool.host == "1.1.1.1"  # type: ignore[attr-defined]
        assert adapter.pool.assert_hostname == "api.scryfall.com"  # type: ignore[attr-defined]
        assert get.call_args.kwargs["headers"]["Host"] == "api.scryfall.com"
        with pytest.raises(requests.RequestException, match="interdite"):
            safe_get(session, "https://api.scryfall.com/cards", {"api.scryfall.com"})
        assert get.call_count == 1


def test_printing_warning_does_not_claim_one_provider_or_unsearched_languages() -> None:
    choose = cast(Callable[..., tuple[object, str]], dynamic(providers, "choose_from_printings"))
    card = {"id": "1", "lang": "en", "image_uris": {"png": "https://cards.scryfall.io/a.png"}}
    assert choose([card])[1] == "Impression non française sélectionnée."
    assert "Gatherer" not in choose([])[1]
