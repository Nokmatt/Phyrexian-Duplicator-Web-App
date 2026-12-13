"""Card provider implementation ported from Phyrexian Duplicator v1.5.6.

Searches and cache behavior are preserved from the desktop application.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import sys
import tempfile
import threading
import time
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import quote, urlencode, urljoin, urlparse

from backend.app.network import pin_public_host, session_lock

import requests
from PIL import Image

BASE = "https://gatherer.wizards.com"

HEADERS = {"User-Agent": "MTGDeckPrint/1.0 (local deck PDF generator)", "Accept": "text/html,application/json"}

TIMEOUT = (15, 90)

REQUEST_DELAY = 0.25

GATHERER_LOOKUP_WORKERS = 5

MAX_REQUEST_ATTEMPTS = 5

RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}

MAX_IMAGE_RETRY_WAIT = 60

CACHE_DAYS = 30

TOKEN_LAYOUTS = {"token", "double_faced_token", "emblem", "dungeon"}

SCRYFALL_API = "https://api.scryfall.com"

SCRYFALL_HEADERS = {
    "User-Agent": "MTGDeckPrint/1.0 (local deck PDF generator)",
    "Accept": "application/json;q=0.9,*/*;q=0.8",
}

SCRYFALL_REQUEST_LOCK = threading.Lock()

SCRYFALL_LAST_REQUEST = 0.0

SCRYFALL_BLOCKED_UNTIL = 0.0

SCRYFALL_MIN_INTERVAL = 0.5

SCRYFALL_IN_FLIGHT = threading.BoundedSemaphore(4)

METADATA_CACHE_LOCKS = tuple(threading.Lock() for _ in range(128))

SCRYFALL_MAX_ATTEMPTS = 5

def _safe_get(session: requests.Session, url: str, hosts: set[str], **kwargs):
    """Follow only HTTPS redirects on the expected provider host."""
    for _ in range(6):
        parts = urlparse(url)
        try:
            valid = (parts.scheme == "https" and parts.hostname in hosts
                     and parts.port in (None, 443) and parts.username is None
                     and parts.password is None)
        except ValueError:
            valid = False
        if not valid:
            raise requests.RequestException("Adresse fournisseur non autorisée.")
        with session_lock(session):
            pin_public_host(session, parts.hostname)
            headers = dict(kwargs.get("headers") or {})
            headers["Host"] = parts.hostname
            # Read the complete metadata body before another thread remounts this session.
            response = session.get(url, allow_redirects=False,
                                   **{**kwargs, "headers": headers, "stream": False})
        if response.status_code not in (301, 302, 303, 307, 308):
            return response
        location = response.headers.get("Location")
        response.close()
        if not location:
            raise requests.RequestException("Redirection fournisseur sans destination.")
        url = urljoin(url, location)
    raise requests.RequestException("Trop de redirections fournisseur.")


def _reserve_scryfall_start() -> float:
    global SCRYFALL_LAST_REQUEST
    while True:
        with SCRYFALL_REQUEST_LOCK:
            now = time.monotonic()
            delay = max(SCRYFALL_LAST_REQUEST + SCRYFALL_MIN_INTERVAL,
                        SCRYFALL_BLOCKED_UNTIL) - now
            if delay <= 0:
                SCRYFALL_LAST_REQUEST = now
                return now
            if delay > MAX_IMAGE_RETRY_WAIT:
                raise requests.RequestException("Scryfall a demandé un délai de reprise prolongé.")
        time.sleep(delay)

def _scryfall_api_get(session: requests.Session, url: str, logger: ApiLogger | None = None):
    """Limit starts and in-flight HTTP separately, sharing retry deadlines."""
    global SCRYFALL_BLOCKED_UNTIL
    for attempt in range(1, SCRYFALL_MAX_ATTEMPTS + 1):
        with SCRYFALL_IN_FLIGHT:
            started = _reserve_scryfall_start()
            response = _safe_get(session, url, {"api.scryfall.com"},
                                 headers=SCRYFALL_HEADERS, timeout=TIMEOUT)
            if response.status_code not in RETRYABLE_STATUS_CODES:
                return response
            wait = image_retry_delay(response.headers.get("Retry-After"), attempt - 1)
            with SCRYFALL_REQUEST_LOCK:
                SCRYFALL_BLOCKED_UNTIL = max(SCRYFALL_BLOCKED_UNTIL, time.monotonic() + wait)
            if attempt == SCRYFALL_MAX_ATTEMPTS or wait > MAX_IMAGE_RETRY_WAIT:
                return response
        if logger:
            logger.request("Scryfall API", "GET", url, response.status_code,
                           time.monotonic() - started, len(response.content),
                           detail=f"tentative {attempt}/{SCRYFALL_MAX_ATTEMPTS}; nouvelle tentative dans {wait:g}s")
        response.close()
    raise RuntimeError("La recherche Scryfall a dépassé le nombre maximal de tentatives.")

def _metadata_lock(path: Path) -> threading.Lock:
    index = hash(os.path.normcase(str(path.absolute()))) % len(METADATA_CACHE_LOCKS)
    return METADATA_CACHE_LOCKS[index]

def _write_metadata_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", dir=path.parent, suffix=".part", delete=False
        ) as stream:
            temporary = Path(stream.name)
            stream.write(json.dumps(payload, ensure_ascii=False))
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)

class ApiLogger:
    """Emit readable API activity and keep a durable log for each run."""
    def __init__(self, path: Path | None = None, callback=None):
        self.path = path
        self.callback = callback
        self.lock = threading.Lock()

    def write(self, message: str):
        timestamp = datetime.now(timezone.utc).astimezone().strftime("%Y-%m-%d %H:%M:%S %Z")
        line = f"{timestamp} {message}"
        with self.lock:
            if self.path:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                with self.path.open("a", encoding="utf-8") as stream:
                    stream.write(line + "\n")
        if self.callback:
            self.callback(line)
        else:
            encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
            safe_line = line.encode(encoding, errors="replace").decode(encoding, errors="replace")
            print(safe_line, flush=True)

    def request(self, provider: str, method: str, url: str, status, elapsed: float,
                byte_count: int = 0, detail: str = ""):
        try:
            parsed = urlparse(url)
            safe_url = f"{parsed.netloc}{parsed.path}"
            if parsed.query:
                safe_url += "?" + parsed.query
        except Exception:
            safe_url = url
        result = f"{status}" if status is not None else "ERREUR"
        size = f"{byte_count:,} octets" if byte_count else "taille inconnue"
        suffix = f" · {detail}" if detail else ""
        self.write(f"[API] {provider} {method} {safe_url} -> HTTP {result} | {elapsed:.2f}s | {size}{suffix}")

    def cache(self, provider: str, kind: str, detail: str):
        self.write(f"[CACHE] {provider} {kind} · {detail}")

def norm(text: str) -> str:
    return " ".join(re.sub(r"[^\w]+", " ", str(text).casefold(), flags=re.UNICODE).split())

def resolve_token_refs(refs: list[dict], lookup: Callable[[str], dict | None]) -> list[dict]:
    """Merge printings of one token while retaining different tokens with the same name."""
    unique = {}
    for ref in refs:
        key = (norm(ref["name"]), ref.get("scryfall_id") or ref.get("id") or "")
        if key not in unique:
            unique[key] = dict(ref)
        else:
            unique[key]["quantity"] = max(
                unique[key].get("quantity", 1), ref.get("quantity", 1))
    identified, by_name = {}, {}
    unresolved = []
    for ref in unique.values():
        card_id = ref.get("scryfall_id")
        printing = lookup(card_id) if card_id else None
        if printing and not is_scryfall_token_printing(printing):
            if ref.get("helper"):
                continue
            printing = None
        oracle = (printing or {}).get("oracle_id")
        if not oracle:
            unresolved.append(ref)
            continue
        name = norm(ref["name"])
        by_name.setdefault(name, set()).add(oracle)
        if oracle not in identified:
            identified[oracle] = {
                **ref, "oracle_id": oracle, "printing": printing,
            }
        else:
            current = identified[oracle]
            current["quantity"] = max(current.get("quantity", 1), ref.get("quantity", 1))
            if not current.get("id") and ref.get("id"):
                current["id"] = ref["id"]
    by_unresolved_name = {}
    for ref in unresolved:
        name = norm(ref["name"])
        matches = by_name.get(name, set())
        if len(matches) == 1:
            current = identified[next(iter(matches))]
            current["quantity"] = max(current.get("quantity", 1), ref.get("quantity", 1))
            if not current.get("id") and ref.get("id"):
                current["id"] = ref["id"]
        elif not matches and name not in by_unresolved_name:
            by_unresolved_name[name] = ref
    return [*identified.values(), *by_unresolved_name.values()]

def _detail_cache_key(resource_id: str) -> str:
    """Cache name of a card page; a remote identifier never becomes a path."""
    if re.fullmatch(r"[A-Za-z0-9-]{1,64}", resource_id):
        return "detail-" + resource_id
    return "detail-" + hashlib.sha256(resource_id.encode("utf-8")).hexdigest()

def _rsc_text(html: str) -> str:
    pattern = re.compile(r'self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)', re.S)
    parts = []
    for match in pattern.finditer(html):
        try:
            parts.append(json.loads(match.group(1)))
        except json.JSONDecodeError:
            continue
    return "".join(parts)

def _card_objects(html: str) -> list[dict]:
    text, decoder, cards, pos = _rsc_text(html), json.JSONDecoder(), [], 0
    while True:
        start = text.find('{"resourceId":', pos)
        if start < 0:
            break
        try:
            obj, end = decoder.raw_decode(text, start)
            if isinstance(obj, dict) and obj.get("resourceId"):
                cards.append(obj)
            pos = end
        except json.JSONDecodeError:
            pos = start + 1
    unique = {}
    for card in cards:
        unique[card["resourceId"]] = card
    return list(unique.values())

def _normalise_card(card: dict) -> dict:
    def face_image_uris(face: dict) -> dict[str, str]:
        existing = face.get("image_uris")
        if isinstance(existing, dict):
            return {key: value for key, value in existing.items() if value}
        urls = face.get("imageUrls") or {}
        return {
            key: value
            for key, value in {
                "png": urls.get("default") or urls.get("medium"),
                "large": urls.get("medium") or urls.get("default"),
                "normal": urls.get("small") or urls.get("medium") or urls.get("default"),
            }.items()
            if value
        }

    image_uris = face_image_uris(card)
    faces = card.get("card_faces")
    composite = card.get("compositeCard")
    # Gatherer stores the reverse face in compositeCard instead of Scryfall's
    # card_faces array. Normalize that shape once so preview and PDF use the
    # same generic multiface path for both providers.
    if not (isinstance(faces, list) and len(faces) > 1) and isinstance(composite, dict):
        composite_uris = face_image_uris(composite)
        if image_uris and composite_uris:
            card["card_faces"] = [
                {
                    "name": card.get("instanceName") or card.get("oracleName") or "Face 1",
                    "type_line": card.get("instanceTypeLine") or card.get("oracleTypeLine") or "",
                    "instanceManaText": card.get("instanceManaText"),
                    "oracleManaText": card.get("oracleManaText"),
                    "image_uris": image_uris,
                },
                {
                    "name": composite.get("instanceName") or composite.get("oracleName") or "Face 2",
                    "type_line": composite.get("instanceTypeLine") or composite.get("oracleTypeLine") or "",
                    "instanceManaText": composite.get("instanceManaText"),
                    "oracleManaText": composite.get("oracleManaText"),
                    "image_uris": composite_uris,
                },
            ]
    lang = (card.get("languageCode") or (card.get("language") or {}).get("isoLanguageCode") or "").lower()
    set_code = card.get("setCode") or ""
    number = str(card.get("cardNumber") or "")
    language = (card.get("language") or {}).get("code") or ({"fr": "fr-fr", "en": "en-us"}.get(lang, "en-us"))
    slug = card.get("nameKebab") or quote(card.get("instanceName") or "", safe="-")
    card.update({
        "id": card.get("resourceId") or card.get("id"),
        "oracle_id": norm(card.get("oracleName") or card.get("instanceName") or ""),
        "name": card.get("instanceName") or card.get("oracleName") or "",
        "printed_name": card.get("instanceName") or "",
        "lang": lang,
        "set": set_code,
        "set_name": card.get("setName") or set_code,
        "collector_number": number,
        "released_at": card.get("setReleaseDate") or "",
        "image_uris": image_uris,
        "image_status": "gatherer",
        "highres_image": bool(image_uris),
        "gatherer_uri": f"{BASE}/{set_code}/{language}/{quote(number, safe='')}/{slug}",
    })
    return card

def _gatherer_matches_name(card: dict, wanted: str) -> bool:
    front = card.get("oracleName") or card.get("instanceName") or card.get("name") or ""
    if wanted in {norm(front), norm(card.get("instanceName") or card.get("name") or "")}:
        return True
    reverse = card.get("compositeCard") or {}
    back = reverse.get("oracleName") or reverse.get("instanceName") or ""
    return bool(back and norm(f"{front} // {back}") == wanted)

class GathererCatalog:
    """Cached reader for the public card pages on Gatherer's current website."""
    def __init__(self, cache: Path, logger: ApiLogger | None = None):
        self.cache = cache / "gatherer"
        self.cache.mkdir(parents=True, exist_ok=True)
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.logger = logger or ApiLogger()
        self.last_request = 0.0
        self._owner_thread_id = threading.get_ident()
        self._thread_sessions = threading.local()
        self._request_gate = threading.Lock()
        self._in_flight = threading.BoundedSemaphore(GATHERER_LOOKUP_WORKERS)
        self._next_request_at = 0.0
        self._requests_blocked_until = 0.0
        self._lookup_locks_guard = threading.Lock()
        self._lookup_locks: dict[str, threading.Lock] = {}
        self._index_lock = threading.Lock()
        self.by_id: dict[str, dict] = {}
        self.by_oracle: dict[str, list[dict]] = {}

    def _request_session(self) -> requests.Session:
        """Give each lookup worker its own HTTP session and connection pool."""
        if threading.get_ident() == self._owner_thread_id:
            return self.session
        session = getattr(self._thread_sessions, "session", None)
        if session is None:
            session = requests.Session()
            session.headers.update(HEADERS)
            self._thread_sessions.session = session
        return session

    def reserve_request_slot(self) -> float:
        """Space request starts without holding the gate while waiting."""
        while True:
            with self._request_gate:
                now = time.monotonic()
                delay = max(self._next_request_at, self._requests_blocked_until) - now
                if delay <= 0:
                    self.last_request = now
                    self._next_request_at = now + REQUEST_DELAY
                    return now
            time.sleep(delay)

    def prefetch_printings(
        self,
        names: Iterable[str],
        progress_callback: Callable[[int, int, str], None] | None = None,
    ) -> tuple[dict[str, list[dict[str, object]]], dict[str, requests.RequestException]]:
        """Fetch independent card printing catalogs with bounded concurrency.

        Search detail pages remain part of each lookup because they contain the
        full printing lists. Requests still share one start-rate limit, and
        duplicate names are queried once per preparation.
        """
        names = list(names)  # Iterated twice below.
        results: dict[str, list[dict[str, object]]] = {}
        errors: dict[str, requests.RequestException] = {}
        unique_names = dict.fromkeys(norm(name) for name in names)
        for done, (name, printings, error) in enumerate(self.iter_printings(names), 1):
            key = norm(name)
            if error is None:
                results[key] = printings
            else:
                errors[key] = error
            if progress_callback:
                progress_callback(done, len(unique_names), name)
        return results, errors

    def iter_printings(self, names: list[str], *, cancel: threading.Event | None = None):
        """Yield completed lookups while other Gatherer requests are still running."""
        unique_names: dict[str, str] = {}
        for name in names:
            unique_names.setdefault(norm(name), name)
        if not unique_names:
            return
        workers = min(GATHERER_LOOKUP_WORKERS, len(unique_names))
        def lookup(name):
            if cancel is not None and cancel.is_set():
                return []
            return self.printings_for_name(name)

        with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="gatherer") as pool:
            futures = {
                pool.submit(lookup, name): name
                for name in unique_names.values()
            }
            for future in as_completed(futures):
                name = futures[future]
                try:
                    printings = future.result()
                except requests.RequestException as exc:
                    yield name, [], exc
                else:
                    yield name, printings, None

    def _get(self, url: str) -> str:
        for attempt in range(1, MAX_REQUEST_ATTEMPTS + 1):
            response = None
            give_up = False
            started = time.monotonic()
            try:
                with self._in_flight:
                    started = self.reserve_request_slot()
                    response = _safe_get(self._request_session(), url,
                                         {"gatherer.wizards.com"}, timeout=TIMEOUT)
                if response.status_code in RETRYABLE_STATUS_CODES:
                    # Honour the delay the server asks for, in seconds or as a date;
                    # give up rather than retry before it is over.
                    wait = image_retry_delay(response.headers.get("Retry-After"), attempt - 1)
                    final_attempt = (
                        attempt == MAX_REQUEST_ATTEMPTS or wait > MAX_IMAGE_RETRY_WAIT
                    )
                    self.logger.request(
                        "Gatherer", "GET", url, response.status_code,
                        time.monotonic() - started, len(response.content),
                        detail=(f"tentative {attempt}/{MAX_REQUEST_ATTEMPTS}; "
                                + ("abandon après cette tentative" if final_attempt else f"nouvelle tentative dans {wait:g}s")),
                    )
                    with self._request_gate:
                        # Capped: the other lookups must not freeze for an hour.
                        self._requests_blocked_until = max(
                            self._requests_blocked_until,
                            time.monotonic() + min(wait, MAX_IMAGE_RETRY_WAIT),
                        )
                    if final_attempt:
                        give_up = True
                        response.raise_for_status()
                    response.close()
                    time.sleep(wait)
                    continue
                response.raise_for_status()
                body = response.content
                self.logger.request("Gatherer", "GET", url, response.status_code,
                                    time.monotonic() - started, len(body),
                                    detail=f"tentative {attempt}/{MAX_REQUEST_ATTEMPTS}")
                return response.text
            except requests.RequestException as exc:
                status = getattr(getattr(exc, "response", None), "status_code", None)
                # The retryable HTTP status was already recorded above.
                logged_retryable = response is not None and response.status_code in RETRYABLE_STATUS_CODES
                if not logged_retryable:
                    self.logger.request("Gatherer", "GET", url, status,
                                        time.monotonic() - started, detail=str(exc))
                if response is not None and status not in RETRYABLE_STATUS_CODES:
                    raise
                if attempt == MAX_REQUEST_ATTEMPTS or give_up:
                    raise
                wait = min(2 ** (attempt - 1), 16)
                self.logger.write(f"[API] Gatherer nouvelle tentative {attempt + 1}/{MAX_REQUEST_ATTEMPTS} dans {wait}s après erreur réseau.")
                if response is not None:
                    response.close()
                time.sleep(wait)
        raise RuntimeError("La recherche Gatherer a dépassé le nombre maximal de tentatives.")

    def _cache_read(self, key: str):
        path = self.cache / f"{key}.json"
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            age = time.time() - path.stat().st_mtime
            if age < CACHE_DAYS * 86400:
                return payload
        except (OSError, ValueError):
            pass
        return None

    def _cache_write(self, key: str, data):
        path = self.cache / f"{key}.json"
        _write_metadata_json(path, data)

    def _paged_cards(self, url: str) -> tuple[list[dict], bool]:
        """Follow the page count emitted by Gatherer on both listing routes."""
        html = self._get(url)
        cards = _card_objects(html)
        page_match = re.search(r'"totalPages":\s*(\d+)', _rsc_text(html))
        if page_match:
            separator = "&" if "?" in url else "?"
            for page in range(2, int(page_match.group(1)) + 1):
                try:
                    cards.extend(_card_objects(self._get(f"{url}{separator}page={page}")))
                except requests.RequestException as exc:
                    self.logger.write(
                        f"[AVERTISSEMENT] Gatherer : page {page} indisponible pour {url} : {exc}"
                    )
                    return cards, False
        return cards, True

    def _language_prints(self, slug: str, language: str) -> tuple[list[dict], bool]:
        route_language = {"fr": "fr-fr", "en": "en-us"}[language]
        key = hashlib.sha256(slug.casefold().encode("utf-8")).hexdigest()
        # Old cache files may contain only the first results page.
        prints_key = f"prints-v2-{language}-{key}"
        cached = self._cache_read(prints_key)
        if cached is not None:
            self.logger.cache(
                "Gatherer", "HIT", f"impressions {language.upper()} de {slug} (aucun appel HTTP)"
            )
            return cached, True
        slug = quote(slug, safe="-")
        raw_cards, complete = self._paged_cards(f"{BASE}/prints/{slug}/{route_language}")
        cards = [
            card for card in raw_cards
            if str(card.get("languageCode") or (card.get("language") or {}).get("isoLanguageCode")
                   or "").lower() == language
        ]
        # An empty page may be a maintenance page: the search is not complete.
        complete = complete and bool(raw_cards)
        if complete:
            self._cache_write(prints_key, cards)
        return cards, complete

    def _search(self, name: str) -> list[dict[str, object]]:
        wanted = norm(name)
        # Gatherer indexes double-faced cards under their front face.
        front = name.split(" // ", 1)[0].strip()
        simplified = " ".join(re.sub(r"[^\w\s]", " ", front).split())
        terms = (front, simplified) if simplified and front != simplified else (front,)
        key = hashlib.sha256(wanted.encode()).hexdigest()
        # Earlier cached searches for punctuated names did not try both forms.
        search_version = "v4" if len(terms) > 1 else "v3"
        search_cache_key = f"search-{search_version}-{key}"
        cached = self._cache_read(search_cache_key)
        if cached is not None:
            self.logger.cache("Gatherer", "HIT", f"recherche « {name} » (aucun appel HTTP)")
            return [_normalise_card(card) for card in cached]
        self.logger.cache("Gatherer", "MISS", f"recherche « {name} »")
        for index, term in enumerate(terms):
            params = urlencode({"searchTerm": term, "cardPrints": "true"})
            try:
                raw_cards, complete = self._paged_cards(f"{BASE}/search?{params}")
            except requests.HTTPError as exc:
                if index + 1 == len(terms) or getattr(exc.response, "status_code", None) != 404:
                    raise
                continue
            # Verify the original full name, including both faces where given.
            exact_raw = [card for card in raw_cards if _gatherer_matches_name(card, wanted)]
            if exact_raw:
                break
        enriched = {card["resourceId"]: card for card in exact_raw if card.get("resourceId")}
        for card in list(enriched.values()):
            detail_key = _detail_cache_key(str(card.get("resourceId")))
            detail = self._cache_read(detail_key)
            if detail is None:
                language = (card.get("language") or {}).get("code") or "en-us"
                number = quote(str(card.get("cardNumber") or ""), safe="")
                route = f"{BASE}/{card.get('setCode','')}/{language}/{number}/{card.get('nameKebab','')}"
                cache_detail = True
                try:
                    detail = _card_objects(self._get(route))
                    # An empty page (maintenance, challenge) is not a final answer.
                    cache_detail = bool(detail)
                    complete = complete and cache_detail
                except requests.HTTPError as exc:
                    # Search results can contain a printing whose detail route
                    # returns 404. The result itself is still usable; skip only
                    # this enrichment page and continue collecting the deck.
                    if getattr(getattr(exc, "response", None), "status_code", None) != 404:
                        raise
                    self.logger.write(f"[AVERTISSEMENT] Page Gatherer absente (404) pour « {card.get('instanceName') or name} »; impression de recherche conservée.")
                    detail = []
                if cache_detail:
                    self._cache_write(detail_key, detail)
            else:
                self.logger.cache("Gatherer", "HIT", f"page de carte {card.get('resourceId')} (aucun appel HTTP)")
            for variant in detail:
                if variant.get("resourceId"):
                    enriched[variant["resourceId"]] = variant

        # Searching by an English deck-list name finds English print records. The
        # corresponding /prints page is language-specific and exposes every FR
        # printing, including translated names which cannot match that search term.
        slugs = sorted({
            str(card["nameKebab"]) for card in exact_raw if card.get("nameKebab")
        })
        for slug in slugs:
            try:
                french_prints, complete_french = self._language_prints(slug, "fr")
            except requests.RequestException as exc:
                self.logger.write(
                    f"[AVERTISSEMENT] Gatherer page d’impressions FR indisponible pour « {name} » : {exc}"
                )
                complete = False
                continue
            complete = complete and complete_french
            for card in french_prints:
                if card.get("resourceId"):
                    enriched.setdefault(card["resourceId"], card)

        normalised = [_normalise_card(card) for card in enriched.values()]
        # An empty result may be a maintenance page: ask again next time
        # instead of hiding the card for the whole cache lifetime.
        if complete and normalised:
            self._cache_write(search_cache_key, normalised)
        return normalised

    def printings_for_name(self, name: str) -> list[dict[str, object]]:
        key = norm(name)
        with self._lookup_locks_guard:
            lookup_lock = self._lookup_locks.setdefault(key, threading.Lock())
        # Concurrent duplicate entries must share the cache miss instead of
        # racing into duplicate search and detail requests.
        with lookup_lock:
            cards = self._search(name)
        wanted = norm(name)
        exact = [card for card in cards if _gatherer_matches_name(card, wanted)]
        # Do not silently offer a fuzzy, unrelated card when Gatherer has no exact match.
        result = exact
        for card in result:
            self._remember(card)
        return [card for card in result if has_image(card)]

    def printings_for_language(self, name: str, language: str) -> list[dict[str, object]]:
        """Fetch every exact-name printing from one Gatherer language page."""
        language = str(language).lower()
        if language not in {"fr", "en"}:
            return []

        wanted = norm(name)
        with self._lookup_locks_guard:
            lookup_lock = self._lookup_locks.setdefault(wanted, threading.Lock())
        with lookup_lock:
            exact_cards = [
                card for card in self._search(name) if _gatherer_matches_name(card, wanted)
            ]
            # The search term can be French. Collect all known canonical names
            # from the exact entry before filtering its other-language editions.
            identities = {wanted} | {
                norm(card["oracleName"]) for card in exact_cards if card.get("oracleName")
            }
            english_slugs = {
                str(card["nameKebab"]) for card in exact_cards
                if card.get("lang") == "en" and card.get("nameKebab")
            }
            slugs = english_slugs or {
                str(card["nameKebab"]) for card in exact_cards if card.get("nameKebab")
            }
            by_id = {
                str(card["id"]): card for card in exact_cards
                if card.get("lang") == language and card.get("id")
            }
            for slug in sorted(slugs):
                try:
                    language_prints, _ = self._language_prints(slug, language)
                except requests.RequestException as exc:
                    self.logger.write(
                        f"[AVERTISSEMENT] Gatherer page d’impressions {language.upper()} "
                        f"indisponible pour « {name} » : {exc}"
                    )
                    continue
                for raw_card in language_prints:
                    if any(_gatherer_matches_name(raw_card, identity) for identity in identities):
                        card = _normalise_card(raw_card)
                        card_id = card.get("id")
                        if card_id and str(card_id) not in by_id:
                            by_id[str(card_id)] = card
                            self._remember(card)

            return [card for card in by_id.values() if has_image(card)]

    def printings_for_oracle(self, oracle_id: str) -> list[dict]:
        # Entries are already indexed by _remember. Reading must not grow the index.
        with self._index_lock:
            cards = tuple(self.by_oracle.get(oracle_id, []))
        return [card for card in cards if has_image(card)]

    def _remember(self, card: dict):
        with self._index_lock:
            if card.get("id"):
                self.by_id[card["id"]] = card
            self.by_oracle.setdefault(card.get("oracle_id", ""), []).append(card)

    def print_by_id(self, card_id: str):
        with self._index_lock:
            return self.by_id.get(card_id)

    def related_token_refs(self, card: dict, candidates: Iterable[dict] = ()) -> dict:
        """Collect structured token relationships across providers and editions."""
        refs = {}
        printings = [card, *candidates]
        source_names = {
            norm(printing.get(field) or "")
            for printing in printings
            for field in ("name", "instanceName", "oracleName", "oracle_name")
        }

        def token_part(part: dict, allow_helper: bool) -> bool:
            component = part.get("component")
            if part.get("isToken") or component == "token":
                return True
            if component != "combo_piece" or norm(part.get("name") or "") in source_names:
                return False
            # Scryfall marks reminder cards as combo pieces, alongside ordinary
            # cards. The target's layout is checked again when resolving its ID.
            type_line = norm(part.get("type_line") or "")
            return type_line in {"card", "emblem", "dungeon"} or type_line.startswith("token ") or (
                allow_helper and not type_line)

        def add_token_parts(parts, source: str, allow_helper: bool = False) -> None:
            for part in parts or []:
                if not isinstance(part, dict) or not token_part(part, allow_helper):
                    continue
                name = part.get("instanceName") or part.get("name")
                if not name:
                    continue
                key = norm(name)
                printing = part.get("id") or ""
                previous = refs.get(key)
                if previous and previous.get("scryfall_id") and printing and previous["scryfall_id"] != printing:
                    key = (key, printing)
                ref = refs.setdefault(key, {
                    "oracle_id": norm(part.get("oracleName") or name),
                    "id": part.get("resourceId") or "",
                    "name": name,
                    "scryfall_id": printing,
                    "source": source,
                    "helper": part.get("component") == "combo_piece",
                })
                if printing and not ref.get("scryfall_id"):
                    ref["scryfall_id"] = printing

        text_parts = [card.get(field) for field in ("oracleText", "oracle_text", "instanceText", "printed_text")]
        text_parts.extend(face.get("oracle_text") or face.get("oracleText") or face.get("printed_text")
                          for face in card.get("card_faces") or [] if isinstance(face, dict))
        oracle_text = " ".join(str(part or "") for part in text_parts)
        helper_pattern = r"\b(?:manifest\w*|foretell\w*|foretold|prédict\w*)\b"
        needs_helper = bool(re.search(helper_pattern, oracle_text, re.I))
        creates_token = needs_helper or re.search(
            r"\b(?:tokens?|jetons?|amass|amassez|incubat\w*|living weapon)\b", oracle_text, re.I)
        def collect(printings) -> bool:
            found = False
            for printing in printings:
                add_token_parts(printing.get("relatedCardInstances"), "Gatherer")
                parts = printing.get("all_parts") or []
                add_token_parts(parts, "Scryfall", needs_helper)
                found |= any(
                    isinstance(part, dict) and token_part(part, needs_helper)
                    and (not needs_helper or part.get("component") == "combo_piece")
                    for part in parts
                )
            return found

        found = collect(printings)
        scryfall_candidates = [printing for printing in printings if printing.get("scryfall_uri")]
        has_english_metadata = any(printing.get("lang") == "en" for printing in scryfall_candidates)
        if has_english_metadata:
            return refs
        if creates_token and not found and not scryfall_candidates:
            exact = scryfall_print_for(card, self.cache.parent, self._request_session(), self.logger)
            if exact and collect([exact]) and exact.get("lang") != "fr":
                return refs

        # Localized objects may omit all_parts entirely. Resolve the English
        # metadata even when the rules text has no token keyword.
        search_names = dict.fromkeys(filter(None, (
            card.get("oracleName"), card.get("oracle_name"),
            *(printing.get("name") for printing in scryfall_candidates),
            card.get("name"), card.get("instanceName"))))
        oracle_id = next((
            printing["oracle_id"] for printing in scryfall_candidates
            if re.fullmatch(r"[0-9a-fA-F-]{36}", printing.get("oracle_id") or "")
        ), None)
        for search_name in search_names:
            english = scryfall_printings_for_name(
                search_name, "en", self.cache.parent, self._request_session(), self.logger)
            matches = [
                candidate for candidate in english
                if not oracle_id or candidate.get("oracle_id") == oracle_id
            ]
            if matches:
                collect(matches)
                return refs
        if oracle_id:
            # Search by identity if the name-based listing was ambiguous.
            collect(scryfall_printings_for_name(
                next(iter(search_names), ""), "en", self.cache.parent,
                self._request_session(), self.logger, oracle_id=oracle_id))
        return refs

def image_candidates(card: dict):
    faces = card.get("card_faces") or []
    face_uris = [
        face["image_uris"]
        for face in faces
        if isinstance(face, dict) and face.get("image_uris")
    ]
    if len(face_uris) > 1:
        yield from face_uris
        return
    if card.get("image_uris"):
        yield card["image_uris"]
        return
    yield from face_uris

def image_dpi(path: Path) -> float:
    with Image.open(path) as image:
        return min(image.width / (63.5 / 25.4), image.height / (88.9 / 25.4))

def scryfall_print_for(card: dict, cache_dir: Path, session: requests.Session,
                       logger: ApiLogger | None = None) -> dict | None:
    """Look up the exact Gatherer set/number/language on Scryfall, using a local TTL cache."""
    set_code = str(card.get("set") or card.get("setCode") or "").lower()
    number = str(card.get("collector_number") or card.get("cardNumber") or "")
    lang = str(card.get("lang") or "").lower()
    if not set_code or not number or lang not in {"fr", "en"}:
        return None

    key = hashlib.sha256(f"{set_code}/{number}/{lang}".encode("utf-8")).hexdigest()
    cache_file = cache_dir / "scryfall" / f"print-{key}.json"
    with _metadata_lock(cache_file):
        return _fetch_scryfall_print(set_code, number, lang, session, logger, cache_file)

def _fetch_scryfall_print(set_code: str, number: str, lang: str,
                          session: requests.Session, logger: ApiLogger | None,
                          cache_file: Path) -> dict | None:
    try:
        cached = json.loads(cache_file.read_text(encoding="utf-8"))
        if time.time() - cache_file.stat().st_mtime < CACHE_DAYS * 86400:
            if cached.get("not_found"):
                if logger:
                    logger.cache("Scryfall", "HIT", f"aucune impression {set_code.upper()} #{number} {lang.upper()}")
                return None
            if logger:
                logger.cache("Scryfall", "HIT", f"impression {set_code.upper()} #{number} {lang.upper()}")
            return cached.get("card")
    except (OSError, ValueError, AttributeError):
        pass

    url = (f"{SCRYFALL_API}/cards/{quote(set_code, safe='')}/"
           f"{quote(number, safe='')}/{quote(lang, safe='')}")
    started = time.monotonic()
    try:
        response = (_scryfall_api_get(session, url, logger) if logger
                    else _scryfall_api_get(session, url))
        elapsed = time.monotonic() - started
        if response.status_code == 404:
            if logger:
                logger.request("Scryfall API", "GET", url, response.status_code, elapsed, len(response.content),
                               detail="impression précise absente; Gatherer conservé")
            _write_metadata_json(cache_file, {"not_found": True})
            return None
        response.raise_for_status()
        result = response.json()
        if logger:
            logger.request("Scryfall API", "GET", url, response.status_code, elapsed, len(response.content))
    except (requests.RequestException, ValueError) as exc:
        if logger:
            logger.request("Scryfall API", "GET", url,
                           getattr(getattr(exc, "response", None), "status_code", None),
                           time.monotonic() - started, detail=f"fallback ignoré : {exc}")
        return None

    # Do not substitute a nearby print: all three identity fields must match.
    if (str(result.get("set", "")).lower() != set_code
            or str(result.get("collector_number", "")).casefold() != number.casefold()
            or str(result.get("lang", "")).lower() != lang):
        if logger:
            logger.write(f"[Scryfall] Identité différente pour {set_code.upper()} #{number} {lang.upper()}; Gatherer conservé.")
        return None
    _write_metadata_json(cache_file, {"card": result})
    return result

def scryfall_card_by_id(card_id: str, cache_dir: Path, session: requests.Session,
                        logger: ApiLogger | None = None) -> dict | None:
    """Fetch a related token card from Scryfall, with a local TTL cache."""
    if not card_id:
        return None
    cache_file = cache_dir / "scryfall" / f"card-{hashlib.sha256(card_id.encode('utf-8')).hexdigest()}.json"
    with _metadata_lock(cache_file):
        return _fetch_scryfall_card_by_id(card_id, session, logger, cache_file)

def _fetch_scryfall_card_by_id(card_id: str, session: requests.Session,
                              logger: ApiLogger | None, cache_file: Path) -> dict | None:
    try:
        cached = json.loads(cache_file.read_text(encoding="utf-8"))
        if time.time() - cache_file.stat().st_mtime < CACHE_DAYS * 86400:
            if cached.get("not_found"):
                if logger:
                    logger.cache("Scryfall", "HIT", f"carte liée {card_id} absente")
                return None
            if logger:
                logger.cache("Scryfall", "HIT", f"carte liée {card_id}")
            return cached.get("card")
    except (OSError, ValueError, AttributeError):
        pass

    url = f"{SCRYFALL_API}/cards/{quote(card_id, safe='')}"
    started = time.monotonic()
    try:
        response = (_scryfall_api_get(session, url, logger) if logger
                    else _scryfall_api_get(session, url))
        elapsed = time.monotonic() - started
        if response.status_code == 404:
            if logger:
                logger.request("Scryfall API", "GET", url, 404, elapsed, len(response.content),
                               detail="carte liée absente")
            _write_metadata_json(cache_file, {"not_found": True})
            return None
        response.raise_for_status()
        result = response.json()
        if logger:
            logger.request("Scryfall API", "GET", url, response.status_code, elapsed, len(response.content))
    except (requests.RequestException, ValueError) as exc:
        if logger:
            logger.request("Scryfall API", "GET", url,
                           getattr(getattr(exc, "response", None), "status_code", None),
                           time.monotonic() - started, detail=f"carte liée ignorée : {exc}")
        return None
    _write_metadata_json(cache_file, {"card": result})
    return result

def is_scryfall_token_printing(card: dict, oracle_id: str | None = None) -> bool:
    """Return whether a Scryfall result is a printing of the requested token."""
    layout = str(card.get("layout", "")).lower()
    # Some printable game aids have a normal layout even in a token set.
    in_token_set = layout == "normal" and card.get("set_type") == "token"
    if layout not in TOKEN_LAYOUTS and not in_token_set:
        return False
    return not oracle_id or str(card.get("oracle_id", "")).lower() == oracle_id.lower()

def gatherer_token_matches(card: dict, ref: dict) -> bool:
    if card.get("layout"):
        oracle_id = (ref.get("printing") or {}).get("oracle_id")
        if not oracle_id and re.fullmatch(r"[0-9a-fA-F-]{36}", ref.get("oracle_id") or ""):
            oracle_id = ref["oracle_id"]
        return is_scryfall_token_printing(card, oracle_id)
    if card.get("isToken") is False:
        return False
    reference = ref.get("printing")
    if not reference or not card.get("gatherer_uri"):
        return True
    if (str(card.get("set", "")).lower() == reference.get("set")
            and card.get("collector_number") == reference.get("collector_number")):
        return True
    # A same-name Gatherer result cannot identify a different Scryfall token.
    # Require enough matching attributes to distinguish e.g. white and blue Bird.
    return (card.get("isToken") is True and
            all(card.get(key) == reference.get(key) for key in ("power", "toughness", "colors"))
            and norm(card.get("oracleText", "")) == norm(reference.get("oracle_text", ""))
            and norm(card.get("oracleTypeLine", "")) == norm(reference.get("type_line", "")))

def _scryfall_card_matches_search(card: dict, name: str, language: str,
                                  oracle_id: str | None, use_oracle_id: bool) -> bool:
    """Allow the front of a double-faced card without accepting unrelated reverse faces."""
    if str(card.get("lang", "")).lower() != language:
        return False
    if use_oracle_id:
        return str(card.get("oracle_id", "")).lower() == str(oracle_id).lower()
    wanted = norm(name)
    if any(norm(card.get(field, "")) == wanted for field in ("name", "printed_name")):
        return True
    if card.get("layout") in {"transform", "modal_dfc", "double_faced_token", "reversible_card"}:
        faces = card.get("card_faces") or []
        if faces:
            return any(norm(faces[0].get(field, "")) == wanted for field in ("name", "printed_name"))
    return False

def _scryfall_printings_cache(cache_dir: Path, identity: str, language: str, tokens_only: bool = False) -> Path:
    scope = "/tokens-with-extras-v2" if tokens_only else "/all-print-variants-v2"
    key = hashlib.sha256(f"{identity}/{language}{scope}".encode("utf-8")).hexdigest()
    return cache_dir / "scryfall" / f"search-{key}.json"

def _read_scryfall_listing(path: Path) -> list[dict] | None:
    try:
        cached = json.loads(path.read_text(encoding="utf-8"))
        if time.time() - path.stat().st_mtime < CACHE_DAYS * 86400:
            return cached.get("cards")
    except (OSError, ValueError, AttributeError):
        return None
    return None

def prefetch_scryfall_printings(names: Iterable[str], cache_dir: Path, session: requests.Session,
                                logger: ApiLogger | None = None, *, languages: set[str]) -> None:
    """Fill positive exact-name caches from a complete, paginated union."""
    paths = {}
    terms = {}
    for name in names:
        if not name or any(character in name for character in ('"', "\\")):
            continue
        key = norm(name)
        for language in sorted(languages & {"fr", "en"}):
            path = _scryfall_printings_cache(cache_dir, f"name:{key}", language)
            if _read_scryfall_listing(path) is None:
                paths[key, language] = path
                terms[key] = name
    if len(terms) < 2:
        return
    requested = sorted({language for _, language in paths})
    language_term = " or ".join(f"lang:{language}" for language in requested)
    if len(requested) > 1:
        language_term = f"({language_term})"
    query = "(" + " or ".join(f'!"{name}"' for name in terms.values()) + ") " + language_term
    params = urlencode({"q": query, "unique": "prints", "include_variations": "true",
                        "include_extras": "true"})
    url = f"{SCRYFALL_API}/cards/search?{params}"
    listings: dict[tuple[str, str], dict[str, dict]] = {key: {} for key in paths}
    visited = set()
    while url:
        if url in visited:
            return  # A repeated or incomplete page must not fill the local caches.
        visited.add(url)
        started = time.monotonic()
        try:
            response = _scryfall_api_get(session, url, logger)
            if logger:
                logger.request("Scryfall API", "GET", url, response.status_code,
                               time.monotonic() - started, len(response.content),
                               detail=f"impressions groupées · {len(terms)} noms exacts · {', '.join(requested).upper()}")
            if response.status_code != 200:
                return  # The individual queries still run for these names.
            payload = response.json()
            cards = payload["data"]
            if not isinstance(cards, list):
                return
            for card in cards:
                language = card.get("lang")
                if language not in requested or not card.get("id") or card.get("layout") == "art_series":
                    continue
                for key, name in terms.items():
                    if ((key, language) in listings
                            and _scryfall_card_matches_search(card, name, language, None, False)):
                        listings[key, language].setdefault(card["id"], card)
            if payload.get("has_more"):
                url = payload.get("next_page")
                if not url:
                    return
            else:
                url = None
        except (requests.RequestException, AttributeError, KeyError, ValueError) as exc:
            if logger:
                logger.write(f"[AVERTISSEMENT] Prélecture Scryfall écartée : {exc}")
            return
    for name, cards in listings.items():
        # Absence in a union is always confirmed by the original exact lookup.
        if cards:
            path = paths[name]
            with _metadata_lock(path):
                if _read_scryfall_listing(path) is None:
                    _write_metadata_json(path, {"cards": list(cards.values())})

def scryfall_alternate_name(
    name: str,
    cache_dir: Path,
    session: requests.Session,
    logger: ApiLogger | None = None,
) -> str | None:
    """Resolve an exact printed alternate name using Scryfall's complete index."""
    path = cache_dir / "scryfall" / "alternate-names-v1.json"
    with _metadata_lock(path):
        cards = _read_scryfall_listing(path)
        if cards is None:
            cards = []
            url = f"{SCRYFALL_API}/cards/search?" + urlencode(
                {"q": "is:flavorname", "unique": "prints", "include_extras": "true"}
            )
            visited = set()
            while url:
                if url in visited:
                    raise requests.RequestException("Pagination Scryfall répétée")
                visited.add(url)
                started = time.monotonic()
                response = _scryfall_api_get(session, url, logger)
                if logger:
                    logger.request(
                        "Scryfall API",
                        "GET",
                        url,
                        response.status_code,
                        time.monotonic() - started,
                        len(response.content),
                        detail="index des noms alternatifs",
                    )
                response.raise_for_status()
                payload = response.json()
                data = payload.get("data")
                if not isinstance(data, list):
                    raise requests.RequestException("Index Scryfall invalide")
                cards.extend(data)
                if payload.get("has_more"):
                    url = payload.get("next_page")
                    if not url:
                        raise requests.RequestException(
                            "Pagination Scryfall incomplète"
                        )
                else:
                    url = None
            _write_metadata_json(path, {"cards": cards})
        matches = {
            card.get("name")
            for card in cards
            if card.get("flavor_name")
            and norm(card["flavor_name"]) == norm(name)
            and card.get("name")
        }
        return next(iter(matches)) if len(matches) == 1 else None

def scryfall_printings_for_name(name: str, language: str, cache_dir: Path,
                                session: requests.Session,
                                logger: ApiLogger | None = None,
                                oracle_id: str | None = None,
                                *, tokens_only: bool = False) -> list[dict]:
    """Search all Scryfall printings by exact name or Scryfall oracle id."""
    language = str(language).lower()
    if language not in {"fr", "en"} or (not name and not oracle_id):
        return []
    use_oracle_id = bool(oracle_id and re.fullmatch(r"[0-9a-fA-F-]{36}", oracle_id))
    search_identity = f"oracle:{oracle_id}" if use_oracle_id else f"name:{norm(name)}"
    cache_file = _scryfall_printings_cache(cache_dir, search_identity, language, tokens_only)
    with _metadata_lock(cache_file):
        return _fetch_scryfall_printings(name, language, session, logger, oracle_id,
                                         use_oracle_id, tokens_only, search_identity, cache_file)

def _fetch_scryfall_printings(name: str, language: str, session: requests.Session,
                             logger: ApiLogger | None, oracle_id: str | None,
                             use_oracle_id: bool, tokens_only: bool, search_identity: str,
                             cache_file: Path) -> list[dict]:
    try:
        cached = json.loads(cache_file.read_text(encoding="utf-8"))
        if time.time() - cache_file.stat().st_mtime < CACHE_DAYS * 86400:
            cached_cards = cached.get("cards", [])
            matching_cards = [card for card in cached_cards
                              if _scryfall_card_matches_search(
                                  card, name, language, oracle_id, use_oracle_id)
                              and (not tokens_only or is_scryfall_token_printing(card))]
            if logger:
                filtered = len(cached_cards) - len(matching_cards)
                detail = f"impressions {search_identity} {language.upper()}"
                if filtered:
                    detail += f" · {filtered} résultat(s) hors nom exact ignoré(s)"
                logger.cache("Scryfall API", "HIT", detail)
            return matching_cards
    except (OSError, ValueError, AttributeError):
        pass

    search_term = f"oracleid:{oracle_id}" if use_oracle_id else f'!"{name}"'
    extras = " include:extras" if tokens_only else ""
    params = {"q": f"{search_term} lang:{language}{extras}", "unique": "prints",
              "include_variations": "true", "include_extras": "true"}
    query = urlencode(params)
    url = f"{SCRYFALL_API}/cards/search?{query}"
    cards, seen = [], set()
    first_page = url
    visited = set()
    while url:
        if url in visited:
            raise requests.RequestException("Pagination Scryfall cyclique.")
        visited.add(url)
        started = time.monotonic()
        try:
            response = (_scryfall_api_get(session, url, logger) if logger
                        else _scryfall_api_get(session, url))
            elapsed = time.monotonic() - started
            if response.status_code == 404:
                if logger:
                    logger.request("Scryfall API", "GET", url, 404, elapsed, len(response.content),
                                   detail=f"aucune impression {language.upper()} pour {search_identity}")
                # A disappeared later page leaves the earlier results usable,
                # but the partial listing must not be recorded as complete.
                if url != first_page:
                    raise requests.RequestException("Page Scryfall suivante indisponible.")
                break
            response.raise_for_status()
            payload = response.json()
            if logger:
                logger.request("Scryfall API", "GET", url, response.status_code, elapsed,
                               len(response.content), detail=f"impressions {search_identity} {language.upper()}")
        except (requests.RequestException, ValueError) as exc:
            if logger:
                logger.request("Scryfall API", "GET", url,
                               getattr(getattr(exc, "response", None), "status_code", None),
                               time.monotonic() - started, detail=f"recherche ignorée : {exc}")
            raise requests.RequestException(f"Recherche Scryfall impossible : {exc}") from exc
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, list):
            raise requests.RequestException("Réponse Scryfall invalide.")
        for card in data:
            if (card.get("id") and card["id"] not in seen and card.get("layout") != "art_series"
                    and _scryfall_card_matches_search(card, name, language, oracle_id, use_oracle_id)
                    and (not tokens_only or is_scryfall_token_printing(card))):
                cards.append(card)
                seen.add(card.get("id"))
        if payload.get("has_more"):
            url = payload.get("next_page")
            if not url:
                raise requests.RequestException("Pagination Scryfall incomplète.")
        else:
            url = None

    _write_metadata_json(cache_file, {"cards": cards})
    return cards

def has_image(card: dict) -> bool:
    return any(uri for urls in image_candidates(card) for uri in urls.values())

def has_printable_image(card: dict) -> bool:
    """Distinguish printable faces from placeholders and crop-only images."""
    if str(card.get("image_status", "")).lower() in {"placeholder", "missing"}:
        return False
    faces = list(image_candidates(card))
    return bool(faces) and all(any(uris.get(key) for key in ("png", "large", "normal"))
                               for uris in faces)

def choose_from_printings(cards):
    cards = [card for card in cards if has_printable_image(card)]
    if not cards:
        return None, "Aucune impression avec visuel exploitable trouvée."
    french = [card for card in cards if card.get("lang") == "fr"]
    english = [card for card in cards if card.get("lang") == "en"]
    chosen = max(french or english or cards, key=lambda card: card.get("released_at", ""))
    warning = "" if chosen.get("lang") == "fr" else "Impression non française sélectionnée."
    return chosen, warning

def related_token_refs(catalog, card, candidates=()):
    return catalog.related_token_refs(card, candidates)

def image_formats(uris: dict) -> dict[str, str]:
    """Return distinct whole-card URLs, highest quality first."""
    formats: dict[str, str] = {}
    for name in ("png", "large", "normal"):
        uri = uris.get(name)
        if uri and uri not in formats.values():
            formats[name] = uri
    return formats

def printing_image_uri(card: dict, face_index: int) -> str | None:
    for index, uris in enumerate(image_candidates(card)):
        if index == face_index:
            overrides = card.get("image_formats_by_face")
            name = overrides.get(str(face_index)) if overrides is not None else card.get("image_format")
            if name:
                return uris.get(name)
            return next(iter(image_formats(uris).values()), None)
    return None

def image_retry_delay(header: str | None, attempt: int) -> float:
    fallback = min(2 ** attempt, MAX_IMAGE_RETRY_WAIT)
    if not header:
        return fallback
    try:
        delay = float(header)
    except ValueError:
        try:
            deadline = parsedate_to_datetime(header)
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            delay = deadline.timestamp() - time.time()
        except (TypeError, ValueError, OverflowError, OSError):
            return fallback
    return max(0.0, delay) if math.isfinite(delay) else fallback
