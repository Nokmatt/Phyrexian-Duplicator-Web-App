"""Prepare deck entries and selected source images without a GUI dependency."""

# pyright: basic
# The legacy provider is dynamically typed; tighten the adapter as it is migrated.
from __future__ import annotations

import hashlib
import logging
import threading
from collections import deque
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path
from typing import Any, Literal

import requests

from backend.app import deck_imports
from backend.app.image_cache import ImageCache, ImageCacheError, ImageCancelled, RetryDeferred
from backend.app.jobs import Cancelled, Job
from backend.app.performance import timed
from backend.legacy import providers


def printing_uris(printing: dict[str, Any]) -> list[str]:
    uris: list[str] = []
    for index, _ in enumerate(providers.image_candidates(printing)):
        uri = providers.printing_image_uri(printing, index)
        if not uri:
            raise ValueError("Image de face absente.")
        uris.append(uri)
    return uris


def _restore_alternative(identifier: str, ids: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    base, _, suffix = identifier.rpartition("-alt-")
    card = ids.get(base)
    if not card or not suffix:
        return None
    faces = list(providers.image_candidates(card))
    parts = suffix.split("-")
    if len(parts) % 2:
        return None
    overrides: dict[str, str] = {}
    for index, name in zip(parts[::2], parts[1::2], strict=True):
        if not index.isdecimal() or len(index) > 2 or int(index) >= len(faces):
            return None
        if name not in providers.image_formats(faces[int(index)]):
            return None
        overrides[index] = name
    return {**card, "id": identifier, "image_formats_by_face": overrides}


def _languages(requested: set[str]) -> list[str]:
    return [language for language in ("fr", "en") if language in requested]


@timed("prepare")
def prepare(
    job: Job,
    source: str,
    kind: Literal["text", "url"],
    languages: set[str],
    include_tokens: bool,
    cache_dir: Path,
    image_cache: ImageCache,
    previous: dict[str, list[dict[str, str]]] | None = None,
    resume: dict[str, Any] | None = None,
) -> None:
    """Publish each prepared entry as soon as its metadata and selected images are ready."""
    job.progress("Lecture du deck", 0, None)
    state = resume.get("state") if resume else None
    if state is not None:
        assert resume is not None
        if (not isinstance(state, dict) or state.get("version") != 1
                or set(state.get("languages", [])) != languages
                or state.get("include_tokens") != include_tokens
                or not isinstance(state.get("rows"), list)
                or not isinstance(state.get("refs"), list)
                or not isinstance(state.get("next_index"), int)
                or not 0 <= state["next_index"] <= len(state["rows"])):
            raise ValueError("Point de reprise invalide ou options différentes.")
        rows = state["rows"]
        with job.lock:
            job.entries = list(resume["entries"])
            job.assets = dict(resume["assets"])
            job.problems = list(resume.get("problems", []))
        if len(job.entries) != state["next_index"]:
            raise ValueError("Point de reprise incomplet.")
    else:
        rows = deck_imports.import_url(source) if kind == "url" else deck_imports.import_text(source)
    job.check_cancelled()
    if len(rows) > 500:
        raise ValueError("Le deck contient plus de 500 entrées distinctes.")
    # Workers collect effects privately. Only the publisher mutates the job.
    local = threading.local()

    def warn(code: str, message: str, name: str = "") -> None:
        notes = getattr(local, "notes", None)
        if notes is not None:
            notes.append((code, message, name))
        else:
            job.warn(code, message, name)

    def provider_log(line: str) -> None:
        if "[AVERTISSEMENT]" in line:
            warn("provider_incomplete", "Une source a retourné des résultats incomplets.")

    logger = providers.ApiLogger(callback=provider_log)
    catalog = providers.GathererCatalog(cache_dir, logger)
    session = catalog.session
    session.trust_env = False
    batches: dict[str, Future[None]] = {}
    records: dict[tuple[str, str], Future[dict[str, Any]]] = {}
    if hasattr(catalog, "metadata_session"):
        catalog.cancel = job.cancel

    def metadata_session() -> requests.Session:
        return catalog.metadata_session() if hasattr(catalog, "metadata_session") else session

    def batch(names: list[str]) -> None:
        job.check_cancelled()
        local.notes = []
        try:
            catalog.prefetch_names(names, languages)
        except requests.RequestException:
            # No partial listing is published. Exact queries confirm misses below.
            pass
        with job.lock:
            job.counters["scryfall"] += 1

    def prefetch_land(name: str) -> None:
        # Basic lands have hundreds of prints per language. Start their
        # individual pagination alongside Gatherer, outside the union query.
        local.notes = []
        for lang in _languages(languages):
            job.check_cancelled()
            try:
                providers.scryfall_printings_for_name(name, lang, cache_dir, metadata_session(), logger)
            except requests.RequestException:
                # The normal lookup confirms missing/failed pages and reports errors.
                return

    def init_images() -> None:
        worker = requests.Session()
        image_cache.bind_worker(worker)
        with job.lock:
            image_sessions.append(worker)

    image_sessions: list[requests.Session] = []
    refs: list[dict[str, Any]] = list(state["refs"]) if state is not None else []
    explicit_tokens: list[dict[str, Any]] = [item for item in job.entries if item.get("board") == "token"]

    def token_identity(token: dict[str, Any] | None) -> str:
        if token is None:
            return "card"
        printing = token.get("printing") or {}
        return str(token.get("oracle_id") or printing.get("oracle_id")
                   or token.get("scryfall_id") or token.get("id") or "unidentified")

    def fetch_known(card_id: str, name: str) -> dict[str, Any] | None:
        try:
            return providers.scryfall_card_by_id(card_id, cache_dir, metadata_session(), logger)
        except requests.RequestException:
            warn("source_printing_unavailable", "Édition d’origine indisponible.", name)
            return None

    def lookup(name: str, token: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        gathered: dict[str, dict[str, Any]] = {}
        # Windows seeds the token catalogue with the source printing. Stable
        # date/language sorting then keeps it first among tied releases.
        seed = (token or {}).get("printing")
        if seed and seed.get("id") and providers.has_printable_image(seed):
            gathered[str(seed["id"])] = seed
        searched: set[tuple[str, str]] = set()

        def load(term: str, requested: set[str]) -> None:
            for language in _languages(requested):
                if (term, language) in searched:
                    continue
                searched.add((term, language))
                job.check_cancelled()
                try:
                    results = catalog.printings_for_language(term, language)
                    for card in results:
                        if card.get("id") and (
                            not token or providers.gatherer_token_matches(card, token)
                        ):
                            gathered[str(card["id"])] = card
                except requests.RequestException:
                    warn("gatherer_unavailable", f"Gatherer {language.upper()} indisponible.", name)
                job.check_cancelled()
                try:
                    pending_batch = batches.get(providers.norm(term))
                    if pending_batch and not token:
                        pending_batch.result()
                    job.check_cancelled()
                    exact = token.get("printing") if token else None
                    oracle = exact.get("oracle_id") if isinstance(exact, dict) else None
                    results = providers.scryfall_printings_for_name(
                        term, language, cache_dir, metadata_session(), logger,
                        oracle_id=oracle, tokens_only=token is not None,
                    )
                    for card in results:
                        if card.get("id"):
                            gathered[str(card["id"])] = card
                except requests.RequestException:
                    warn("scryfall_unavailable", f"Scryfall {language.upper()} indisponible.", name)

        def available(requested: set[str]) -> list[dict[str, Any]]:
            cards = [card for card in gathered.values()
                     if card.get("lang") in requested and providers.has_printable_image(card)]
            return sorted(cards, key=lambda card: (card.get("lang") == "fr",
                                                     str(card.get("released_at") or "")), reverse=True)

        load(name, languages)
        if token and token.get("id"):
            linked = catalog.print_by_id(token["id"])
            if linked and linked.get("id") and providers.gatherer_token_matches(linked, token):
                gathered[str(linked["id"])] = linked
        canonical = next((str(card["name"]) for card in gathered.values()
                          if card.get("name") and card.get("printed_name")
                          and providers.norm(card["printed_name"]) == providers.norm(name)
                          and providers.norm(card["name"]) != providers.norm(name)), None)
        if canonical:
            load(canonical, languages)
        candidates = available(languages)
        if not candidates:
            load(canonical or name, {"fr", "en"})
            candidates = available({"fr", "en"})
            if candidates:
                warn("language_fallback", "Aucun visuel dans les langues demandées.", name)
        if not candidates and token is None:
            try:
                alternate = providers.scryfall_alternate_name(name, cache_dir, metadata_session(), logger)
                if alternate:
                    load(alternate, {"fr", "en"})
                    candidates = available(languages) or available({"fr", "en"})
            except requests.RequestException:
                warn("alternate_lookup_failed", "Recherche du nom alternatif indisponible.", name)
        return candidates

    def materialize(item: dict[str, Any], selection: dict[str, Any] | None,
                    assets: dict[str, str], alternatives: list[dict[str, Any]]) -> None:
        if not selection:
            warn("image_missing", "Aucun visuel FR/EN disponible.", item["name"])
            return
        faces: list[dict[str, Any]] = []
        overrides: dict[str, str] = {}
        alternative_faces: list[dict[str, Any]] = []
        for face_index, formats in enumerate(providers.image_candidates(selection)):
            job.check_cancelled()
            uri = providers.printing_image_uri(selection, face_index)
            if not uri:
                warn("image_missing", "Image de face indisponible.", item["name"])
                continue
            try:
                image = image_cache.get(uri, cancel=job.cancel)
            except ImageCancelled as exc:
                raise Cancelled from exc
            except RetryDeferred as exc:
                warn("image_retry_deferred", f"Le serveur demande de réessayer dans {exc.seconds:.0f} s.",
                         item["name"])
                continue
            except (ImageCacheError, OSError):
                warn("image_failed", "Téléchargement de l’image impossible.", item["name"])
                # Offer a verified lower format separately, never silently change
                # what is selected for print, even for one face of a DFC.
                best = None
                for label, other in providers.image_formats(formats).items():
                    if other == uri:
                        continue
                    try:
                        image = image_cache.get(other, cancel=job.cancel)
                    except ImageCancelled as exc:
                        raise Cancelled from exc
                    except RetryDeferred:
                        break
                    except (ImageCacheError, OSError):
                        continue
                    if best is None or image.dpi > best[0].dpi:
                        best = (image, label, other)
                if best is None:
                    continue
                image, overrides[str(face_index)], uri = best
            key = hashlib.sha256(uri.encode("utf-8")).hexdigest()
            assets[key] = str(image.original)
            if image.original.is_file():
                try:
                    image_cache.preview(image.original)
                except (OSError, ValueError):
                    logging.getLogger(__name__).warning("Miniature indisponible pour %s", key)
            face = {"face_index": face_index, "asset_id": key, "width_px": image.width,
                    "height_px": image.height, "dpi": image.dpi, "format": image.format}
            alternative_faces.append(face)
            if str(face_index) not in overrides:
                faces.append(face)
        if overrides and len(alternative_faces) == len(list(providers.image_candidates(selection))):
            variant = {**selection, "id": selection["id"] + "-alt-" + "-".join(
                f"{i}-{label}" for i, label in overrides.items()),
                "image_formats_by_face": overrides,
                "fallback_dpi": min(face["dpi"] for face in alternative_faces)}
            alternatives.append(variant)
            item["fallback"] = (variant["id"], alternative_faces)
        item["selected_images"] = faces

    def resolve(name: str, token: dict[str, Any] | None,
                known: dict[str, Any] | None) -> dict[str, Any]:
        local.notes = []
        candidates = lookup(name, token)
        if (known and known.get("lang") in languages and providers.has_printable_image(known)
                and not any(card.get("id") == known.get("id") for card in candidates)):
            candidates.append(known)
        selected, warning = providers.choose_from_printings(candidates)
        g = sum(card.get("image_status") == "gatherer" for card in candidates)
        logging.getLogger(__name__).info("%s · Gatherer %d · Scryfall %d", name, g, len(candidates) - g)
        return {"candidates": candidates, "selected": selected, "warning": warning,
                "notes": local.notes}

    def calculate(row: dict[str, Any], index: int, token: dict[str, Any] | None,
                  resume_key: str | None, record_future: Future[dict[str, Any]],
                  first: bool, notes: list[Any], producers: list[Any] | None) -> Any:
        job.check_cancelled()
        name = str(row["input_name"])
        record = record_future.result()
        if first:
            notes.extend(record["notes"])
        local.notes = notes
        candidates = record["candidates"]
        selected = record["selected"]
        # Windows keeps the explicit token printing when it wins on language.
        # Apply this per input row, never to the shared catalogue or saved copies.
        if token and selected and row.get("source") in {"Moxfield", "Archidekt"}:
            exact = next((p for p in candidates if p.get("id") == row.get("scryfall_id")), None)
            if exact and exact.get("lang") == selected.get("lang"):
                selected = exact
        if producers is None:
            with job.lock:
                job.counters["gatherer"] += 1
        resume_key = resume_key or str(index)
        old_choices = (previous or {}).get(resume_key, [])
        old_ids = [choice["printing_id"] for choice in old_choices]
        ids = {str(card.get("id")): card for card in candidates}
        selected_copies: list[str] = []
        if old_ids and len(old_ids) == row["quantity"]:
            selected_copies = list(old_ids)
            for old_id in old_ids:
                if old_id not in ids:
                    variant = _restore_alternative(old_id, ids)
                    if variant:
                        candidates = [*candidates, variant]
                        ids[old_id] = variant
                        continue
                    warn("saved_selection_missing", "Une édition enregistrée est indisponible.", name)
        item: dict[str, Any] = {"index": index, "name": name, "quantity": row["quantity"],
                                "board": row["board"], "resume_key": resume_key, "candidates": candidates,
                                "selected": selected, "warning": record["warning"],
                                "copy_printing_ids": selected_copies,
                                "copy_selections": old_choices if selected_copies else []}
        if selected and not selected_copies:
            item["copy_printing_ids"] = [str(selected["id"])] * int(row["quantity"])
            item["copy_selections"] = [
                {"printing_id": str(selected["id"]), "face_mode": "both"}
                for _ in range(int(row["quantity"]))
            ]
        if selected_copies:
            item["selected"] = ids.get(selected_copies[0])
        related_refs: list[dict[str, Any]] = []
        if producers is not None:
            item["producers"] = producers
        if token is not None:
            item["token_oracle_id"] = str(token.get("oracle_id") or
                                          (token.get("printing") or {}).get("oracle_id") or "")
            item["token_source_id"] = str(row.get("scryfall_id") or token.get("scryfall_id") or "")
        if include_tokens and token is None and selected:
            try:
                related = providers.related_token_refs(catalog, selected, candidates)
                related_refs.extend({**ref, "producer_index": index, "producer_name": name}
                            for ref in related.values())
            except requests.RequestException:
                warn("token_lookup_failed", "Recherche des tokens associés indisponible.", name)
        return downloads.submit(download, item, ids, notes, related_refs)

    def download(item: dict[str, Any], ids: dict[str, Any], notes: list[Any],
                 related_refs: list[dict[str, Any]]) -> Any:
        job.check_cancelled()
        local.notes = notes
        assets: dict[str, str] = {}
        alternatives: list[dict[str, Any]] = []
        images_by_printing: dict[str, Any] = {}
        for printing_id in dict.fromkeys(item["copy_printing_ids"]):
            selection = ids.get(printing_id)
            if selection:
                temporary: dict[str, Any] = {"name": item["name"]}
                materialize(temporary, selection, assets, alternatives)
                images_by_printing[printing_id] = temporary.get("selected_images", [])
                if temporary.get("fallback"):
                    alt_id, faces = temporary["fallback"]
                    images_by_printing[alt_id] = faces
        if not item["copy_printing_ids"]:
            materialize(item, None, assets, alternatives)
        if alternatives:
            item["candidates"] = [*item["candidates"], *(alt for alt in alternatives if alt["id"] not in ids)]
        item["images_by_printing"] = images_by_printing
        item["selected_images"] = images_by_printing.get(
            str((item["selected"] or {}).get("id", "")), []
        )
        return item, notes, related_refs, assets

    def schedule(row: dict[str, Any], index: int, token: dict[str, Any] | None,
                 resume_key: str | None = None, producers: list[Any] | None = None) -> Future[Any]:
        # Resolve source aliases before electing a leader, in input order. Even
        # different source IDs for the same name retain the first row's choice.
        job.check_cancelled()
        name = str(row["input_name"])
        search_name = name
        known = None
        notes: list[Any] = []
        if row.get("scryfall_id"):
            local.notes = notes
            try:
                source_id = str(row["scryfall_id"])
                known, warnings = identified[source_id].result()
                notes.extend((code, message, name) for code, message, _ in warnings)
                if known and known.get("name"):
                    search_name = str(known["name"])
                    if token is not None:
                        token = {**token, "printing": known}
                elif known is None:
                    warn("source_printing_unavailable", "Édition d’origine indisponible.", name)
            finally:
                del local.notes
        key = (providers.norm(search_name), token_identity(token))
        first = key not in records
        if first:
            records[key] = metadata.submit(resolve, search_name, token, known)
        return assembly.submit(calculate, row, index, token, resume_key, records[key],
                               first, notes, producers)

    def publish(future: Future[Any]) -> dict[str, Any]:
        item, notes, related_refs, assets = future.result().result()
        job.check_cancelled()
        for note in notes:
            job.warn(*note)
        for key, path in assets.items():
            job.register_asset(key, path)
        refs.extend(related_refs)
        job.publish(item)
        return item

    def identify(card_id: str, primed: Future[None] | None) -> tuple[Any, list[Any]]:
        if primed is not None:
            primed.result()
        job.check_cancelled()
        local.notes = []
        return fetch_known(card_id, ""), local.notes

    # Start identification while other rows are in flight. Results are consumed
    # only in producer order after the last durable card boundary.
    identified: dict[str, Future[tuple[Any, list[Any]]]] = {}
    def prime_ids(ids: list[str]) -> None:
        job.check_cancelled()
        local.notes = []
        providers.prefetch_token_ids(ids, cache_dir, metadata_session(), logger)

    waiting: dict[str, None] = {}

    def preidentify(related: list[dict[str, Any]], *, accumulate: bool = False) -> None:
        for ref in related:
            card_id = ref.get("scryfall_id")
            if card_id and card_id not in identified:
                waiting.setdefault(card_id, None)
        if not waiting or (accumulate and len(waiting) < 12):
            return
        ids = list(waiting)
        waiting.clear()
        # The producer always queues the batch before consumers in this FIFO
        # pool. Missing IDs still pass through the usual exact lookup.
        primed = (prefetch.submit(prime_ids, ids)
                  if len(ids) > 1 and hasattr(catalog, "prefetch_names") else None)
        for card_id in ids:
            identified[card_id] = prefetch.submit(identify, card_id, primed)

    stack = ExitStack()
    def pool(size: int, name: str, initializer: Any = None) -> ThreadPoolExecutor:
        executor = ThreadPoolExecutor(size, name, initializer=initializer)
        stack.callback(executor.shutdown, wait=True, cancel_futures=True)
        return executor
    try:
        # Join dependants first. A worker never waits on the pool it belongs to.
        downloads = pool(6, "original", init_images)
        prefetch = pool(2, "scryfall")
        metadata = pool(6, "metadata")
        assembly = pool(6, "prepare")
        # Resolve imported token boards once, before assigning checkpoint
        # indices. Repeated art references describe the same token quantity.
        # Never collapse homonyms or alter an already published checkpoint.
        explicit = [row for row in rows if row["board"] == "token" and row.get("scryfall_id")]
        if state is None and len(explicit) > 1:
            preidentify([dict(row) for row in explicit])
            positions: dict[str, int] = {}
            distinct: list[deck_imports.ImportRow] = []
            for row in rows:
                job.check_cancelled()
                token_id = row.get("scryfall_id") if row["board"] == "token" else None
                known_token = identified[token_id].result()[0] if token_id else None
                oracle = (known_token or {}).get("oracle_id")
                if oracle and oracle in positions:
                    pos = positions[oracle]
                    first_row = distinct[pos]
                    distinct[pos] = {**first_row, "quantity": max(first_row["quantity"], row["quantity"])}
                    continue
                if oracle:
                    positions[oracle] = len(distinct)
                distinct.append(row)
            rows = distinct
        total = len(rows)
        start_index = state["next_index"] if state is not None else 0
        job.commit_checkpoint({"version": 1, "rows": rows, "languages": sorted(languages),
                               "include_tokens": include_tokens, "next_index": start_index,
                               "refs": refs})
        basic = {"plains", "island", "swamp", "mountain", "forest", "wastes",
                 "plaine", "île", "marais", "montagne", "forêt", "lande"}
        names = list(dict.fromkeys(str(row["input_name"]) for row in rows[start_index:]
                                  if row["board"] != "token" and not row.get("scryfall_id")
                                  and providers.norm(row["input_name"]) not in basic))
        lots = [names[i:i + 8] for i in range(0, len(names), 8)
                if len(names[i:i + 8]) > 1 and hasattr(catalog, "prefetch_names")]
        with job.lock:
            job.counters = {"gatherer": start_index, "scryfall": 0, "batches": len(lots)}
        # Do not let a known source at the front of the deck wait behind
        # every Scryfall batch.
        preidentify([dict(row) for row in rows[start_index:start_index + 6]
                     if row.get("scryfall_id")])
        if hasattr(catalog, "prefetch_names"):
            leading = {providers.norm(r["input_name"]): str(r["input_name"])
                       for r in rows[start_index:start_index + 4]
                       if r["board"] != "token" and not r.get("scryfall_id")
                       and providers.norm(r["input_name"]) in basic}
            if leading:
                lands = pool(1, "land")
                for key, name in leading.items():
                    batches[key] = lands.submit(prefetch_land, name)
        for names_in_batch in lots:
            task = prefetch.submit(batch, names_in_batch)
            for name in names_in_batch:
                batches[providers.norm(name)] = task
        preidentify([dict(row) for row in rows[start_index:] if row.get("scryfall_id")])
        if include_tokens:
            preidentify(refs)
        pending: deque[Future[Any]] = deque()
        cursor = start_index
        for index in range(start_index, total):
            job.progress("Préparation des cartes", index, total)
            # Keep the queues fed behind very long first rows (e.g. 2,000+
            # printings). The number of active workers and provider rates stay fixed.
            while cursor < total and len(pending) < 42:
                row = rows[cursor]
                if (pending and row.get("scryfall_id")
                        and not identified[str(row.get("scryfall_id"))].done()):
                    break
                token = {"name": row["input_name"]} if row["board"] == "token" else None
                pending.append(schedule(dict(row), cursor, token))
                cursor += 1
            previous_refs = len(refs)
            item = publish(pending.popleft())
            explicit_token = item if item["board"] == "token" else None
            if explicit_token is not None:
                explicit_tokens.append(item)
            job.commit_checkpoint({"version": 1, "rows": rows, "languages": sorted(languages),
                                   "include_tokens": include_tokens, "next_index": index + 1,
                                   "refs": refs})
            # A token lookup can be interrupted immediately. Its producer must
            # already belong to a durable boundary when that happens.
            preidentify(refs[previous_refs:], accumulate=True)
        job.progress("Préparation des cartes", total, total)
        if include_tokens and refs:
            preidentify([])
            job.progress("Identification des tokens", 0, len(refs))
            found: dict[str, Any] = {}
            for number, ref in enumerate(refs, 1):
                job.check_cancelled()
                card_id = ref.get("scryfall_id")
                if card_id and card_id not in found:
                    found[card_id], notes = identified[card_id].result()
                    for code, message, _ in notes:
                        job.warn(code, message, str(ref.get("name", "")))
                    if found[card_id] is None:
                        warn("token_reference_unavailable", "Une référence de token est indisponible.",
                                 str(ref.get("name", "")))
                job.progress("Identification des tokens", number, len(refs))
            tokens = providers.resolve_token_refs(refs, found.get)
            same_name_counts: dict[str, int] = {}
            for ref in tokens:
                normalized = providers.norm(ref["name"])
                same_name_counts[normalized] = same_name_counts.get(normalized, 0) + 1
            job.progress("Préparation des tokens", 0, len(tokens))
            token_tasks: list[tuple[int, Future[Any]]] = []
            for number, ref in enumerate(tokens):
                normalized = providers.norm(ref["name"])
                identity = token_identity(ref)
                producers = ref.get("producers", [])
                existing = next((item for item in explicit_tokens
                                 if (ref.get("oracle_id") and
                                     item.get("token_oracle_id") == ref["oracle_id"]) or
                                 (ref.get("scryfall_id") and
                                  item.get("token_source_id") == ref["scryfall_id"])), None)
                if existing is None and same_name_counts[normalized] == 1:
                    unidentified = [item for item in explicit_tokens
                                    if not item.get("token_oracle_id") and not item.get("token_source_id")
                                    and providers.norm(item["name"]) == normalized]
                    if len(unidentified) == 1:
                        existing = unidentified[0]
                if existing is not None:
                    # Replace rather than mutate a published object: older checkpoints
                    # must remain unchanged if token discovery is interrupted.
                    updated = {**existing, "producers": producers}
                    with job.lock:
                        job.entries = [updated if current is existing else current
                                       for current in job.entries]
                    explicit_tokens = [updated if current is existing else current
                                       for current in explicit_tokens]
                    continue
                row = {"input_name": ref["name"], "quantity": ref.get("quantity", 1), "board": "token"}
                token_tasks.append((number, schedule(row, total + number, ref,
                                                      f"token:{normalized}:{identity}", producers)))
            for number, task in token_tasks:
                publish(task)
                job.progress("Préparation des tokens", number + 1, len(tokens))
            job.progress("Préparation des tokens", len(tokens), len(tokens))
    finally:
        stack.close()
        for worker in image_sessions:
            worker.close()
        if hasattr(catalog, "close"):
            catalog.close()
        else:
            session.close()
