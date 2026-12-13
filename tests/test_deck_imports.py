"""Offline deck import examples, provider boundaries and malformed input."""

import json
import socket
import threading
from collections.abc import Generator, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from typing import Self
from unittest.mock import Mock, patch

import pytest
import requests

from backend.app import deck_imports as imports


@pytest.fixture(autouse=True)
def public_dns() -> object:
    # Every provider request is pinned; these tests never use the real DNS.
    with patch.object(socket, "getaddrinfo", return_value=[
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("1.1.1.1", 443)),
    ]):
        yield


class Response:
    def __init__(self, content: str, status: int = 200) -> None:
        self.content = content.encode("utf-8")
        self.status_code = status

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *_args: object) -> None:
        pass

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))

    def iter_content(self, _size: int) -> Iterator[bytes]:
        yield self.content


def arch_card(name: str, categories: list[str], *, layout: str = "normal") -> dict[str, object]:
    return {"quantity": 1, "categories": categories,
            "card": {"uid": "abc", "oracleCard": {"name": name, "layout": layout}}}


def test_text_archidekt_export_sections_and_multiple_commanders() -> None:
    rows = imports.import_text("""1x Witch-king of Angmar (hoc) 60 *F* [Creature]
1x Worn Powerstone (ltc) 293 [Artifact]
Forest
//Considering
50 Wrong Card
//Commander
1x Sauron, Lord of the Rings (ltc) 4 *F* [Commander{top}]
commander: "Partner"
//tokens
Treasure
""")
    assert [(r["input_name"], r["quantity"], r["board"]) for r in rows] == [
        ("Witch-king of Angmar", 1, "mainboard"), ("Worn Powerstone", 1, "mainboard"),
        ("Forest", 1, "mainboard"), ("Sauron, Lord of the Rings", 1, "commander"),
        ("Partner", 1, "commander"), ("Treasure", 1, "token"),
    ]


def test_rejects_multiple_cards_on_one_line() -> None:
    with pytest.raises(ValueError, match="Ligne 1"):
        imports.import_text("1 Forest 1 Island")


@pytest.mark.parametrize("url", [
    "https://archidekt.com.invalid/decks/123", "https://archidekt.com@evil.example/decks/123",
    "https://localhost/decks/123", "https://archidekt.com:443/decks/123",
    "https://edhrec.com/precons/%2e%2e", "https://moxfield.com/decks/1 https://example.com",
])
def test_untrusted_deck_urls_are_rejected_before_fetch(url: str) -> None:
    client = Mock(spec=requests.Session)
    with pytest.raises(ValueError):
        imports.import_url(url, client)
    client.get.assert_not_called()


def test_archidekt_primary_category_and_token() -> None:
    payload = {
        "categories": [{"name": "Commander", "isPremier": True},
                       {"name": "Maybe", "includedInDeck": False}],
        "cards": [arch_card("Leader", ["Commander"]), arch_card("Creature", ["Main", "Commander"]),
                  arch_card("Wrong", ["Maybe"]), arch_card("Treasure", ["Tokens"], layout="token")],
    }
    rows = imports.archidekt_rows(payload)
    assert [(r["input_name"], r["board"]) for r in rows] == [
        ("Leader", "commander"), ("Creature", "mainboard"), ("Treasure", "token")]
    assert rows[-1].get("scryfall_id") == "abc"


def test_moxfield_skips_considering_and_preserves_known_tokens() -> None:
    payload = {"boards": {
        "mainboard": {"cards": {"a": {"quantity": 2, "card": {"name": "Forest"}}}},
        "commanders": {"cards": [{"card": {"name": "Savra"}}]},
        "considering": {"cards": [{"card": {"name": "Wrong"}}]},
    }, "tokens": [{"name": "Goblin", "layout": "token", "scryfall_id": "g"},
                  {"name": "Piece", "layout": "normal", "scryfall_id": "p"}]}
    rows = imports.moxfield_rows(payload)
    assert [(r["input_name"], r["quantity"], r["board"]) for r in rows] == [
        ("Forest", 2, "mainboard"), ("Savra", 1, "commander"), ("Goblin", 1, "token")]


def test_edhrec_precon_has_a_canonical_endpoint() -> None:
    response = Response(json.dumps({"deck": {"commander": ["Giada"],
                                              "cards": {"Land": [["Plains", 32]]}}}))
    client = Mock(spec=requests.Session)
    client.get.return_value = response
    rows = imports.import_url("https://edhrec.com/precons/calling-all-angels", client)
    assert [(r["input_name"], r["quantity"]) for r in rows] == [("Giada", 1), ("Plains", 32)]
    assert client.get.call_args.args[0] == "https://json.edhrec.com/pages/precon/calling-all-angels.json"
    assert client.get.call_args.kwargs["allow_redirects"] is False


def test_edhrec_snapshot_wins_when_original_deck_changed() -> None:
    recs = [{"name": "Leader", "count": 1, "category": "type-commander"}]
    html = '<a href="https://archidekt.com/decks/123">Source</a>' + (
        '<script>self.__next_f.push([1,' + json.dumps(json.dumps({"decklist": {"recs": recs}})) + '])</script>'
    )
    upstream = {"categories": [{"name": "Commander", "isPremier": True}],
                "cards": [arch_card("Other Leader", ["Commander"])]}
    client = Mock(spec=requests.Session)
    client.get.side_effect = [Response(html), Response(json.dumps(upstream))]
    rows = imports.import_url("https://edhrec.com/deckpreview/xyz", client)
    assert [(r["input_name"], r["board"]) for r in rows] == [("Leader", "commander")]


def test_provider_redirect_is_not_followed() -> None:
    client = Mock(spec=requests.Session)
    client.get.return_value = Response("", status=302)
    with pytest.raises(ValueError, match="Redirection"):
        imports.import_url("https://archidekt.com/decks/123", client)
    client.get.assert_called_once()
    assert client.get.call_args.kwargs["allow_redirects"] is False


def test_response_size_is_limited_before_parsing() -> None:
    client = Mock(spec=requests.Session)
    client.get.return_value = Response("{\"a\": 12345}")
    with (
        patch.object(imports, "_MAX_DOWNLOAD", 8),
        pytest.raises(ValueError, match="trop volumineuse"),
    ):
        imports.import_url("https://archidekt.com/decks/123", client)


def test_provider_error_is_not_retried_or_hidden() -> None:
    client = Mock(spec=requests.Session)
    client.get.return_value = Response("", status=429)
    with pytest.raises(requests.HTTPError, match="429"):
        imports.import_url("https://archidekt.com/decks/123", client)
    client.get.assert_called_once()


def test_preview_source_lookup_is_bounded() -> None:
    links = "".join(f'<a href="https://archidekt.com/decks/{i}">x</a>' for i in range(20))
    snapshot = {"decklist": {"recs": [
        {"name": "Leader", "count": 1, "category": "type-commander"}
    ]}}
    page = links + '<script>self.__next_f.push([1,' + json.dumps(json.dumps(snapshot)) + '])</script>'
    client = Mock(spec=requests.Session)
    client.get.side_effect = [Response(page), *[Response("", 404) for _ in range(8)]]
    assert imports.import_url("https://edhrec.com/deckpreview/xyz", client)[0]["input_name"] == "Leader"
    assert client.get.call_count == 9


def test_provider_dns_private_or_mixed_answers_are_rejected_before_fetch() -> None:
    private = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))
    public = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("1.1.1.1", 443))
    for answers in ([private], [public, private]):
        with (patch.object(socket, "getaddrinfo", return_value=answers),
              requests.Session() as session,
              patch.object(session, "get") as get,
              pytest.raises(requests.RequestException, match="interdite")):
            imports.import_url("https://archidekt.com/decks/123", session)
        get.assert_not_called()


def test_provider_connection_is_pinned_before_rebinding() -> None:
    public = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("1.1.1.1", 443))
    private = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))
    payload = {"categories": [{"name": "Commander", "isPremier": True}],
               "cards": [arch_card("Leader", ["Commander"])]}
    with (patch.object(socket, "getaddrinfo", side_effect=[[public], [private]]) as dns,
          requests.Session() as session,
          patch.object(session, "get", return_value=Response(json.dumps(payload))) as get):
        imports.import_url("https://archidekt.com/decks/123", session)
        adapter = session.get_adapter("https://archidekt.com/api/decks/123/")
        assert adapter.pool.host == "1.1.1.1"  # type: ignore[attr-defined]
        assert adapter.pool.assert_hostname == "archidekt.com"  # type: ignore[attr-defined]
        assert get.call_args.kwargs["headers"]["Host"] == "archidekt.com"
        with pytest.raises(requests.RequestException, match="interdite"):
            imports.import_url("https://archidekt.com/decks/123", session)
        assert get.call_count == 1 and dns.call_count == 2


@pytest.mark.parametrize("url", ["https://archidekt.com:abc/decks/123", "https://[::1/decks/123"])
def test_malformed_url_produces_a_readable_validation_error(url: str) -> None:
    with pytest.raises(ValueError, match="URL du deck invalide"):
        imports.deck_endpoint(url)


def test_shared_session_keeps_pinned_adapter_until_stream_is_consumed() -> None:
    payload = {"categories": [{"name": "Commander", "isPremier": True}],
               "cards": [arch_card("Leader", ["Commander"])]}
    started, release = threading.Event(), threading.Event()
    second_attempt, second_entered = threading.Event(), threading.Event()
    original_lock = imports.session_lock

    @contextmanager
    def observed_lock(session: requests.Session) -> Generator[None]:
        if started.is_set():
            second_attempt.set()
            with original_lock(session):
                second_entered.set()
                yield
        else:
            with original_lock(session):
                yield

    class BlockingResponse(Response):
        def iter_content(self, _size: int) -> Iterator[bytes]:
            started.set()
            assert release.wait(5)
            yield self.content

    def second_request(session: requests.Session) -> list[imports.ImportRow]:
        return imports.import_url("https://archidekt.com/decks/123", session)

    with (patch.object(imports, "session_lock", observed_lock),
          requests.Session() as session,
          patch.object(session, "get", side_effect=[BlockingResponse(json.dumps(payload)),
                                                    Response(json.dumps(payload))]) as get,
          ThreadPoolExecutor(max_workers=2) as pool):
        first = pool.submit(imports.import_url, "https://archidekt.com/decks/123", session)
        assert started.wait(5)
        second = pool.submit(second_request, session)
        assert second_attempt.wait(5)
        try:
            assert not second.done()
            assert not second_entered.is_set()
            assert get.call_count == 1
        finally:
            release.set()
        assert first.result(timeout=5) == second.result(timeout=5)
        assert get.call_count == 2
