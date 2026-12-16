"""Prepare deck entries and selected source images without a GUI dependency."""

# pyright: basic
# The legacy provider is dynamically typed; tighten the adapter as it is migrated.
from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any, Literal

import requests

from backend.app import deck_imports
from backend.app.image_cache import ImageCache, ImageCacheError, ImageCancelled, RetryDeferred
from backend.app.jobs import Cancelled, Job
from backend.legacy import providers


def printing_uris(printing: dict[str, Any]) -> list[str]:
    uris: list[str] = []
    for index, _ in enumerate(providers.image_candidates(printing)):
        uri = providers.printing_image_uri(printing, index)
        if not uri:
            raise ValueError("Image de face absente.")
        uris.append(uri)
    return uris


def _languages(requested: set[str]) -> list[str]:
    return [language for language in ("fr", "en") if language in requested]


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
    def provider_log(line: str) -> None:
        if "[AVERTISSEMENT]" in line:
            job.warn("provider_incomplete", "Une source a retourné des résultats incomplets.")

    logger = providers.ApiLogger(callback=provider_log)
    catalog = providers.GathererCatalog(cache_dir, logger)
    session = catalog.session
    session.trust_env = False
    entries: dict[tuple[str, str], dict[str, Any]] = {}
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
            return providers.scryfall_card_by_id(card_id, cache_dir, session, logger)
        except requests.RequestException:
            job.warn("source_printing_unavailable", "Édition d’origine indisponible.", name)
            return None

    def lookup(name: str, token: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        gathered: dict[str, dict[str, Any]] = {}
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
                    job.warn("gatherer_unavailable", f"Gatherer {language.upper()} indisponible.", name)
                job.check_cancelled()
                try:
                    exact = token.get("printing") if token else None
                    oracle = exact.get("oracle_id") if isinstance(exact, dict) else None
                    results = providers.scryfall_printings_for_name(
                        term, language, cache_dir, session, logger,
                        oracle_id=oracle, tokens_only=token is not None,
                    )
                    for card in results:
                        if card.get("id"):
                            gathered[str(card["id"])] = card
                except requests.RequestException:
                    job.warn("scryfall_unavailable", f"Scryfall {language.upper()} indisponible.", name)

        def available(requested: set[str]) -> list[dict[str, Any]]:
            cards = [card for card in gathered.values()
                     if card.get("lang") in requested and providers.has_printable_image(card)]
            return sorted(cards, key=lambda card: (card.get("lang") == "fr",
                                                     str(card.get("released_at") or "")), reverse=True)

        load(name, languages)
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
                job.warn("language_fallback", "Aucun visuel dans les langues demandées.", name)
        if not candidates and token is None:
            try:
                alternate = providers.scryfall_alternate_name(name, cache_dir, session, logger)
                if alternate:
                    load(alternate, {"fr", "en"})
                    candidates = available(languages) or available({"fr", "en"})
            except requests.RequestException:
                job.warn("alternate_lookup_failed", "Recherche du nom alternatif indisponible.", name)
        return candidates

    def materialize(item: dict[str, Any], selection: dict[str, Any] | None) -> None:
        if not selection:
            job.warn("image_missing", "Aucun visuel FR/EN disponible.", item["name"])
            return
        faces: list[dict[str, Any]] = []
        for face_index, _ in enumerate(providers.image_candidates(selection)):
            job.check_cancelled()
            uri = providers.printing_image_uri(selection, face_index)
            if not uri:
                job.warn("image_missing", "Image de face indisponible.", item["name"])
                continue
            try:
                image = image_cache.get(uri, cancel=job.cancel)
            except ImageCancelled as exc:
                raise Cancelled from exc
            except RetryDeferred as exc:
                job.warn("image_retry_deferred", f"Le serveur demande de réessayer dans {exc.seconds:.0f} s.",
                         item["name"])
                continue
            except (ImageCacheError, OSError):
                job.warn("image_failed", "Téléchargement de l’image impossible.", item["name"])
                continue
            key = hashlib.sha256(uri.encode("utf-8")).hexdigest()
            job.register_asset(key, str(image.original))
            faces.append({"face_index": face_index, "asset_id": key, "width_px": image.width,
                          "height_px": image.height, "dpi": image.dpi, "format": image.format})
        item["selected_images"] = faces

    def prepare_row(row: dict[str, Any], index: int, token: dict[str, Any] | None = None,
                    resume_key: str | None = None) -> dict[str, Any]:
        job.check_cancelled()
        name = str(row["input_name"])
        search_name = name
        known_printing = None
        if row.get("scryfall_id"):
            job.check_cancelled()
            known_printing = fetch_known(str(row["scryfall_id"]), name)
            if known_printing and known_printing.get("name"):
                search_name = str(known_printing["name"])
                if token is not None:
                    token = {**token, "printing": known_printing}
            elif known_printing is None:
                job.warn("source_printing_unavailable", "Édition d’origine indisponible.", name)
        key = (providers.norm(search_name), token_identity(token))
        if key not in entries:
            candidates = lookup(search_name, token)
            if (known_printing and known_printing.get("lang") in languages
                    and providers.has_printable_image(known_printing)
                    and not any(card.get("id") == known_printing.get("id") for card in candidates)):
                candidates.append(known_printing)
            selected, warning = providers.choose_from_printings(candidates)
            entries[key] = {"candidates": candidates, "selected": selected, "warning": warning}
        record = entries[key]
        candidates = record["candidates"]
        selected = record["selected"]
        resume_key = resume_key or str(index)
        old_choices = (previous or {}).get(resume_key, [])
        old_ids = [choice["printing_id"] for choice in old_choices]
        ids = {str(card.get("id")): card for card in candidates}
        selected_copies: list[str] = []
        if old_ids and len(old_ids) == row["quantity"]:
            selected_copies = list(old_ids)
            for old_id in old_ids:
                if old_id not in ids:
                    job.warn("saved_selection_missing", "Une édition enregistrée est indisponible.", name)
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
        images_by_printing: dict[str, Any] = {}
        for printing_id in dict.fromkeys(item["copy_printing_ids"]):
            selection = ids.get(printing_id)
            if selection:
                temporary: dict[str, Any] = {"name": name}
                materialize(temporary, selection)
                images_by_printing[printing_id] = temporary.get("selected_images", [])
        if not item["copy_printing_ids"]:
            materialize(item, None)
        item["images_by_printing"] = images_by_printing
        item["selected_images"] = images_by_printing.get(
            str((item["selected"] or {}).get("id", "")), []
        )
        if token is not None:
            item["token_oracle_id"] = str(token.get("oracle_id") or
                                          (token.get("printing") or {}).get("oracle_id") or "")
            item["token_source_id"] = str(row.get("scryfall_id") or token.get("scryfall_id") or "")
        if include_tokens and token is None and selected:
            try:
                related = providers.related_token_refs(catalog, selected, candidates)
                refs.extend({**ref, "producer_index": index, "producer_name": name}
                            for ref in related.values())
            except requests.RequestException:
                job.warn("token_lookup_failed", "Recherche des tokens associés indisponible.", name)
        job.publish(item)
        return item

    total = len(rows)
    try:
        start_index = state["next_index"] if state is not None else 0
        job.commit_checkpoint({"version": 1, "rows": rows, "languages": sorted(languages),
                               "include_tokens": include_tokens, "next_index": start_index,
                               "refs": refs})
        for index in range(start_index, len(rows)):
            row = rows[index]
            job.progress("Préparation des cartes", index, total)
            explicit_token = {"name": row["input_name"]} if row["board"] == "token" else None
            item = prepare_row(dict(row), index, explicit_token)
            if explicit_token is not None:
                explicit_tokens.append(item)
            job.commit_checkpoint({"version": 1, "rows": rows, "languages": sorted(languages),
                                   "include_tokens": include_tokens, "next_index": index + 1,
                                   "refs": refs})
        job.progress("Préparation des cartes", total, total)
        if include_tokens and refs:
            job.progress("Identification des tokens", 0, len(refs))
            found: dict[str, Any] = {}
            for number, ref in enumerate(refs, 1):
                job.check_cancelled()
                card_id = ref.get("scryfall_id")
                if card_id and card_id not in found:
                    found[card_id] = fetch_known(card_id, str(ref.get("name", "")))
                    if found[card_id] is None:
                        job.warn("token_reference_unavailable", "Une référence de token est indisponible.",
                                 str(ref.get("name", "")))
                job.progress("Identification des tokens", number, len(refs))
            tokens = providers.resolve_token_refs(refs, found.get)
            same_name_counts: dict[str, int] = {}
            for ref in tokens:
                normalized = providers.norm(ref["name"])
                same_name_counts[normalized] = same_name_counts.get(normalized, 0) + 1
            for number, ref in enumerate(tokens):
                job.progress("Préparation des tokens", number, len(tokens))
                normalized = providers.norm(ref["name"])
                identity = token_identity(ref)
                producers = []
                for source_ref in refs:
                    source_card = found.get(str(source_ref.get("scryfall_id") or "")) or {}
                    source_identity = str(source_card.get("oracle_id") or source_ref.get("scryfall_id")
                                          or source_ref.get("id") or "unidentified")
                    if (source_identity == identity or
                            (source_identity == "unidentified" and
                             providers.norm(source_ref["name"]) == normalized and
                             same_name_counts[normalized] == 1)):
                        producer = {"index": source_ref["producer_index"],
                                    "name": source_ref["producer_name"]}
                        if producer not in producers:
                            producers.append(producer)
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
                item = prepare_row(row, total + number, ref, f"token:{normalized}:{identity}")
                with job.lock:
                    item["producers"] = producers
            job.progress("Préparation des tokens", len(tokens), len(tokens))
    finally:
        session.close()
