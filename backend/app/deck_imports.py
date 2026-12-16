"""Import public deck formats without trusting client-supplied network addresses."""

from __future__ import annotations

import json
import re
from collections import Counter
from collections.abc import Iterator
from itertools import islice
from typing import Literal, NotRequired, TypedDict, cast
from urllib.parse import urlsplit

import requests

from backend.app.network import pin_public_host, session_lock
from backend.app.performance import timed

Board = Literal["mainboard", "commander", "token"]


class ImportRow(TypedDict):
    input_name: str
    quantity: int
    board: Board
    line: int
    scryfall_id: NotRequired[str]
    source: NotRequired[str]


# Extra boards are deliberately ignored, including Moxfield Considering.
_SECTION_NAMES = {
    "deck": "mainboard", "mainboard": "mainboard", "commander": "commander",
    "commanders": "commander", "token": "token", "tokens": "token",
    "sideboard": "excluded", "maybeboard": "excluded", "considering": "excluded",
    "companion": "excluded", "companions": "excluded",
}
_TOKEN_LAYOUTS = {"token", "double_faced_token", "emblem", "dungeon"}
_MAX_DOWNLOAD = 16 * 1024 * 1024


def _normal(value: str) -> str:
    return " ".join(re.sub(r"[^\w]+", " ", value.casefold()).split())


def _strip_printing_suffix(name: str) -> str:
    name = re.sub(r"(?:\s+\^[^^\r\n]+\^)+\s*$", "", name)
    name = re.sub(r"\s+\[[^\]\r\n]*\]\s*$", "", name)
    name = re.sub(r"\s+(?:\*[A-Za-z]+\*|\+FOIL|[FE])\s*$", "", name, flags=re.IGNORECASE)
    return re.sub(r"\s+\([A-Za-z0-9]+\)(?:\s+\S+)?\s*$", "", name).strip()


def _row(name: object, quantity: object, board: Board, line: int = 0) -> ImportRow:
    if not isinstance(name, str) or not name.strip():
        raise ValueError(f"Ligne {line} : nom de carte manquant.")
    if type(quantity) is not int or quantity < 1:
        raise ValueError(f"Ligne {line} : quantité invalide pour {name}.")
    return {"input_name": name.strip(), "quantity": quantity, "board": board, "line": line}


@timed("import.text")
def import_text(text: str) -> list[ImportRow]:
    """Parse one card per line, treating unnumbered names as one copy."""
    result: list[ImportRow] = []
    section = "mainboard"
    for number, raw in enumerate(text.lstrip("\ufeff").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        marker = line[2:].strip() if line.startswith("//") else line
        key = _normal(marker[:-1].strip() if marker.endswith(":") else marker)
        if key in _SECTION_NAMES:
            section = _SECTION_NAMES[key]
            continue
        if line.startswith("//"):
            continue
        commander = re.match(r"^commander\s*:\s*(.+?)\s*$", line, re.IGNORECASE)
        if commander:
            name = commander.group(1).strip()
            if len(name) >= 2 and name[0] == name[-1] and name[0] in {"\"", "'"}:
                name = name[1:-1].strip()
            quantity, board = 1, "commander"
        else:
            match = re.match(r"^(\d+)\s*[xX]?\s+(.+?)\s*$", line)
            if match:
                quantity, name = int(match.group(1)), match.group(2)
            else:
                quantity, name = 1, line
            board = section
        name = _strip_printing_suffix(name)
        if re.search(r"\S\s+(?:[;,]\s*)?\d+\s*[xX]?\s+[A-ZÀ-ÖØ-Þ]", name):
            raise ValueError(f"Ligne {number} : plusieurs cartes semblent présentes sur la même ligne.")
        if board == "excluded" or quantity == 0:
            continue
        if board not in {"commander", "mainboard", "token"}:
            raise ValueError("Section de deck invalide.")
        result.append(_row(name, quantity, cast(Board, board), number))
    if not result:
        raise ValueError("Aucune carte lisible dans la liste.")
    return result


def deck_endpoint(url: str) -> tuple[str, str]:
    """Turn an accepted public deck URL into a canonical fixed-host endpoint."""
    if any(char.isspace() or ord(char) < 32 for char in url):
        raise ValueError("Colle une seule URL complète, sans texte supplémentaire.")
    if len(re.findall(r"https?://", url, re.IGNORECASE)) != 1:
        raise ValueError("Colle une seule URL complète, sans texte supplémentaire.")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as exc:
        raise ValueError("URL du deck invalide.") from exc
    if parts.scheme not in {"http", "https"} or parts.username or parts.password or port:
        raise ValueError("URL du deck invalide.")
    host = (parts.hostname or "").removeprefix("www.")
    path = parts.path.rstrip("/")
    match = re.fullmatch(r"/decks/([A-Za-z0-9_-]+)(?:/[^/]*)?", path)
    if host == "moxfield.com" and match:
        return "Moxfield", f"https://api2.moxfield.com/v3/decks/all/{match.group(1)}"
    match = re.fullmatch(r"/decks/([0-9]+)(?:/[^/]*)?", path)
    if host == "archidekt.com" and match:
        return "Archidekt", f"https://archidekt.com/api/decks/{match.group(1)}/"
    if host == "edhrec.com":
        if re.fullmatch(r"/average-decks/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*", path):
            return "EDHREC", f"https://json.edhrec.com/pages{path}.json"
        if re.fullmatch(r"/precons/[A-Za-z0-9_-]+", path):
            return "EDHREC", f"https://json.edhrec.com/pages/precon/{path.rsplit('/', 1)[1]}.json"
        if re.fullmatch(r"/deckpreview/[A-Za-z0-9_-]+", path):
            return "EDHREC", f"https://edhrec.com{path}"
    raise ValueError("Colle un lien de deck public Moxfield, Archidekt ou EDHREC.")


def _mapping(value: object) -> dict[str, object]:
    if not isinstance(value, dict):
        raise ValueError("Format des données du deck inattendu.")  # noqa: TRY004
    return cast(dict[str, object], value)


def _entries(value: object) -> list[object]:
    if not isinstance(value, list):
        raise ValueError("Liste de cartes ou de catégories illisible.")  # noqa: TRY004
    return cast(list[object], value)


def _is_token(card: dict[str, object]) -> bool:
    layout = str(card.get("layout", "")).lower()
    return layout in _TOKEN_LAYOUTS or (layout == "normal" and card.get("set_type") == "token")


def moxfield_rows(payload: object) -> list[ImportRow]:
    data = _mapping(payload)
    boards = _mapping(data.get("boards") or {})
    rows: list[ImportRow] = []
    known: set[str] = set()
    for board_name, value in boards.items():
        key = _normal(board_name)
        if key not in {"mainboard", "commander", "commanders", "token", "tokens"}:
            continue
        board: Board = "token" if key in {"token", "tokens"} else (
            "commander" if key in {"commander", "commanders"} else "mainboard"
        )
        cards: object = _mapping(value or {}).get("cards") or {}
        values = list(cast(dict[str, object], cards).values()) if isinstance(cards, dict) else _entries(cards)
        for entry_value in values:
            entry = _mapping(entry_value)
            card = _mapping(entry.get("card", entry))
            if board == "token" and card.get("layout") and not _is_token(card):
                continue
            name = card.get("name") or card.get("displayName")
            record = _row(name, entry.get("quantity") or card.get("quantity") or 1, board)
            if board == "token" and isinstance(card.get("scryfall_id"), str):
                record["scryfall_id"] = cast(str, card["scryfall_id"])
                record["source"] = "Moxfield"
                known.add(record["scryfall_id"])
            rows.append(record)
    mappings = _mapping(data.get("tokenMappings") or {})
    for value in [*_entries(data.get("tokens") or []), *mappings.values()]:
        if not isinstance(value, dict):
            continue
        card = cast(dict[str, object], value)
        ident = card.get("scryfall_id")
        if _is_token(card) and isinstance(ident, str) and ident not in known and card.get("name"):
            token = _row(card["name"], 1, "token")
            token.update(scryfall_id=ident, source="Moxfield")
            rows.append(token)
            known.add(ident)
    return rows


def archidekt_rows(payload: object) -> list[ImportRow]:
    data = _mapping(payload)
    categories = [_mapping(item) for item in _entries(data.get("categories"))]
    excluded = {str(c["name"]) for c in categories if c.get("includedInDeck") is False}
    excluded.update({"Sideboard", "Maybeboard"})
    commanders = {str(c["name"]) for c in categories if c.get("isPremier")}
    rows: list[ImportRow] = []
    for item in _entries(data.get("cards")):
        entry = _mapping(item)
        tags = _entries(entry.get("categories"))
        primary = str(tags[0]) if tags else ""
        if primary in excluded:
            continue
        card = _mapping(entry.get("card"))
        oracle = _mapping(card.get("oracleCard"))
        board: Board = "token" if _is_token(oracle) else (
            "commander" if primary in commanders else "mainboard"
        )
        record = _row(oracle.get("name"), entry.get("quantity"), board)
        if board == "token" and isinstance(uid := card.get("uid"), str):
            record.update(scryfall_id=uid, source="Archidekt")
        rows.append(record)
    return rows


def average_rows(payload: object) -> list[ImportRow]:
    deck = _mapping(_mapping(payload).get("deck"))
    rows = [_row(name, 1, "commander") for name in _entries(deck.get("commander"))]
    for group in _mapping(deck.get("cards")).values():
        for item in _entries(group):
            values = _entries(item)
            if len(values) < 2:
                raise ValueError("Carte EDHREC sans nom ou quantité.")
            rows.append(_row(values[0], values[1], "mainboard"))
    return rows


def _preview_rows(html: str) -> list[ImportRow]:
    fragments: list[str] = []
    pattern = re.compile(r'self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)', re.DOTALL)
    for match in pattern.finditer(html):
        try:
            fragments.append(json.loads(match.group(1)))
        except json.JSONDecodeError:
            continue
    text = "".join(fragments)
    match = re.search(r'"decklist"\s*:\s*(?=\{)', text)
    if not match:
        raise ValueError("EDHREC ne fournit pas de liste exploitable pour ce deck.")
    data, _ = json.JSONDecoder().raw_decode(text, match.end())
    rows: list[ImportRow] = []
    for item in _entries(_mapping(data).get("recs")):
        card = _mapping(item)
        board: Board = "commander" if card.get("category") == "type-commander" else "mainboard"
        rows.append(_row(card.get("name"), card.get("count"), board))
    return rows


def _preview_links(html: str) -> Iterator[str]:
    pattern = r'href="(https://(?:www\.)?(?:moxfield|archidekt)\.com/decks/[A-Za-z0-9_-]+)'
    yield from dict.fromkeys(re.findall(pattern, html))


def _deck_counts(rows: list[ImportRow]) -> Counter[tuple[str, str]]:
    counts: Counter[tuple[str, str]] = Counter()
    for entry in rows:
        if entry["board"] != "token":
            counts[(entry["board"], entry["input_name"].casefold())] += entry["quantity"]
    return counts


def _fetch(endpoint: str, session: requests.Session, headers: dict[str, str]) -> str:
    # Endpoints are created internally from allowlisted domains. No redirects,
    # proxy environment or arbitrary fetch URL are accepted from users.
    host = urlsplit(endpoint).hostname
    if host not in {"api2.moxfield.com", "archidekt.com", "json.edhrec.com", "edhrec.com"}:
        raise ValueError("Serveur du deck non autorisé.")
    with session_lock(session):
        pin_public_host(session, host)
        headers = {**headers, "Host": host}
        with session.get(endpoint, headers=headers, timeout=(10, 30), stream=True,
                         allow_redirects=False) as response:
            if 300 <= response.status_code < 400:
                raise ValueError("Redirection du fournisseur non autorisée.")
            response.raise_for_status()
            content = bytearray()
            for chunk in response.iter_content(64 * 1024):
                content.extend(chunk)
                if len(content) > _MAX_DOWNLOAD:
                    raise ValueError("Réponse du fournisseur trop volumineuse.")
    return content.decode("utf-8-sig")


@timed("import.url")
def import_url(url: str, client: requests.Session | None = None) -> list[ImportRow]:
    """Fetch only canonical provider endpoints and preserve explicit deck sections."""
    provider, endpoint = deck_endpoint(url)
    own_session = client is None
    session = client or requests.Session()
    if own_session:
        session.trust_env = False
    try:
        return _import_provider(provider, endpoint, session)
    finally:
        if own_session:
            session.close()


def _import_provider(provider: str, endpoint: str, session: requests.Session) -> list[ImportRow]:
    headers = {"User-Agent": "PhyrexianDuplicatorWeb/0.1", "Accept": "application/json,text/html"}
    if provider == "Moxfield":
        headers["x-moxfield-version"] = "2026.03.10.1"
    body = _fetch(endpoint, session, headers)
    if provider == "Moxfield":
        rows = moxfield_rows(json.loads(body))
    elif provider == "Archidekt":
        rows = archidekt_rows(json.loads(body))
    elif endpoint.endswith(".json"):
        rows = average_rows(json.loads(body))
    else:
        try:
            snapshot = _preview_rows(body)
        except ValueError:
            snapshot = []
        rows = snapshot
        # Only Moxfield/Archidekt links are accepted here. They cannot recurse
        # back into an EDHREC preview, and upstream attempts remain bounded.
        for original in islice(_preview_links(body), 8):
            try:
                source_provider, source_endpoint = deck_endpoint(original)
                source_rows = _import_provider(source_provider, source_endpoint, session)
                if not snapshot or _deck_counts(source_rows) == _deck_counts(snapshot):
                    rows = source_rows
                    break
            except (ValueError, requests.RequestException, UnicodeError):
                continue
    if not rows:
        raise ValueError(f"Aucune carte dans le deck {provider}.")
    return rows
