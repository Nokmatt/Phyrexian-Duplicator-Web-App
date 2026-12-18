"""Convert explicit desktop v1 JSON and uploaded assets into web deck data.

Never interpret a path from the uploaded JSON as a server filesystem path.
"""

# pyright: basic
from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Callable, Mapping
from io import BytesIO
from typing import Any
from zipfile import BadZipFile, ZipFile

from backend.app.image_cache import MAX_BYTES, ImageCache, ImageCacheError
from backend.app.jobs import Job
from backend.app.print_surfaces import shares_printed_side
from backend.legacy import providers

_MAX_JSON = 16 * 1024 * 1024
_ASSET = re.compile(r"([0-9a-f]{64})\.(?:png|jpg|jpeg)\Z")


class DesktopImportError(ValueError):
    """The submitted desktop save cannot be restored without losing data."""


def _desktop_pending(value: Any) -> dict[str, Any]:
    """Only store a validated public link or literal card list. No local paths."""
    from backend.app.deck_imports import deck_endpoint, import_text

    if not isinstance(value, dict):
        raise DesktopImportError("Préparation Windows interrompue invalide.")
    source = value.get("source")
    if (not isinstance(source, str) or not 1 <= len(source) <= 1_000_000
            or any(type(value.get(k)) is not bool for k in ("is_url", "append", "include_tokens"))
            or value.get("languages") not in (["en"], ["fr"], ["en", "fr"], ["fr", "en"])
            or (value["is_url"] and value["append"])):
        raise DesktopImportError("Paramètres de reprise Windows invalides.")
    try:
        if value["is_url"]:
            deck_endpoint(source)
        else:
            import_text(source)
    except ValueError as exc:
        raise DesktopImportError("Source de reprise Windows invalide.") from exc
    return {"operation": "desktop", "version": 1,
            **{k: value[k] for k in ("source", "is_url", "append", "languages", "include_tokens")}}


def resume_desktop(job: Job, state: dict[str, Any], saved: list[dict[str, Any]],
                   assets: dict[str, str], cache: ImageCache, prepare_fn: Callable[..., None]) -> None:
    """Replay the desktop source, then merge choices before publishing anything.

    The original library entry stays recoverable if replay is cancelled or the
    source changed. Never publish an intermediate default deck over saved choices.
    """
    from backend.app.deck_extension import ExtensionStage, prepare_extension

    pending = _desktop_pending(state)
    common = (set(pending["languages"]), pending["include_tokens"], cache.root.parent, cache)
    if pending["append"]:
        with job.lock:
            job.entries, job.assets = saved, assets
        prepare_extension(job, pending["source"], *common, prepare_fn)
        return

    stage = ExtensionStage(job, "Reprise")
    prepare_fn(stage, pending["source"], "url" if pending["is_url"] else "text", *common)
    job.check_cancelled()
    cards = [r for r in stage.entries if r["board"] != "token"]
    tokens = [r for r in stage.entries if r["board"] == "token"]
    used: set[int] = set()
    for entry in saved:
        if entry["board"] == "token":
            names = {providers.norm(entry["name"]), providers.norm(entry.get("search_name") or "")}
            matches = [t for t in tokens if providers.norm(t["name"]) in names]
            for field in ("token_oracle_id", "token_source_id"):
                if entry.get(field):
                    matches = [t for t in tokens if t.get(field) == entry[field]]
                    break
        else:
            pos = entry.get("desktop_index", entry["index"])
            matches = [cards[pos]] if type(pos) is int and 0 <= pos < len(cards) else []
            if matches and matches[0]["name"] != entry["name"]:
                matches = []
        if len(matches) != 1 or matches[0]["index"] in used:
            raise DesktopImportError("Le deck a changé ou un choix est ambigu. Archive d’origine conservée.")
        target = matches[0]
        used.add(target["index"])
        editions = {c["id"]: c for c in target["candidates"]}
        editions.update({c["id"]: c for c in entry["candidates"]})
        target["candidates"] = list(editions.values())
        if entry["copy_selections"] or entry["quantity"] == 0:
            for field in ("quantity", "selected", "selected_images", "copy_selections", "copy_printing_ids"):
                target[field] = entry[field]
            target["images_by_printing"].update(entry["images_by_printing"])
        else:
            target["quantity"] = entry["quantity"]
            if target.get("selected"):
                chosen = target["selected"]["id"]
                target["copy_printing_ids"] = [chosen] * entry["quantity"]
                target["copy_selections"] = [
                    {"printing_id": chosen, "face_mode": entry["face_mode"]}
                    for _ in range(entry["quantity"])
                ]
    with job.lock:
        job.check_cancelled()
        job.entries, job.assets, job.problems = stage.entries, {**stage.assets, **assets}, stage.problems


def convert_desktop(payload: bytes, uploaded_assets: Mapping[str, bytes], cache: ImageCache) -> tuple[list[dict[str, Any]], dict[str, str], dict[str, Any]]:
    """Resolve selected originals and uploaded assets before returning any deck state.

    Keys in uploaded_assets are basename-only desktop asset names, not paths. All
    remote fetches use ImageCache's host allowlist, DNS pinning and size checks.
    """
    if len(payload) > _MAX_JSON:
        raise DesktopImportError("Sauvegarde desktop trop volumineuse.")
    try:
        raw = json.loads(payload.decode("utf-8-sig"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise DesktopImportError("Sauvegarde desktop illisible.") from exc
    if not isinstance(raw, dict) or raw.get("version") != 1:
        raise DesktopImportError("Deck desktop version 1 requis.")
    pending = _desktop_pending(raw["pending"]) if raw.get("pending") is not None else None
    deck = raw.get("deck")
    if pending and not pending["append"]:
        partial = raw.get("partial_cards", [])
        if not isinstance(partial, list) or not all(isinstance(c, dict) for c in partial):
            raise DesktopImportError("Choix partiels Windows invalides.")
        deck = {"rows": [{} for _ in partial], "cards": partial, "tokens": raw.get("partial_tokens", []),
                "languages": pending["languages"], "include_tokens": pending["include_tokens"]}
    if not isinstance(deck, dict) or (not pending and (raw.get("partial_cards") or raw.get("partial_tokens"))):
        raise DesktopImportError("État du deck Windows incomplet.")
    rows, cards, tokens = deck.get("rows"), deck.get("cards"), deck.get("tokens")
    if (not isinstance(rows, list) or not isinstance(cards, list) or not isinstance(tokens, list)
            or len(rows) != len(cards) or len(cards) + len(tokens) > 500):
        raise DesktopImportError("Contenu du deck desktop invalide.")
    if any(not isinstance(row, dict) for row in rows):
        raise DesktopImportError("Lignes du deck desktop invalides.")
    for key, data in uploaded_assets.items():
        match = _ASSET.fullmatch(key)
        if match is None or not isinstance(data, bytes) or hashlib.sha256(data).hexdigest() != match[1]:
            raise DesktopImportError("Nom ou empreinte d’image personnalisée invalide.")
    assets: dict[str, str] = {}
    materialized: dict[str, dict[str, Any]] = {}

    def image_for_uri(uri: str) -> dict[str, Any]:
        if uri in materialized:
            return materialized[uri]
        if uri.startswith("custom-asset:"):
            key = uri.removeprefix("custom-asset:")
            if not _ASSET.fullmatch(key) or key not in uploaded_assets:
                raise DesktopImportError("Image personnalisée desktop manquante ou invalide.")
            try:
                image = cache.store_custom(uploaded_assets[key])
            except ImageCacheError as exc:
                raise DesktopImportError("Image personnalisée desktop illisible.") from exc
            asset = image.original.stem
        else:
            if not uri.startswith("https://"):
                raise DesktopImportError("Chemin local ou adresse d’image non autorisée.")
            try:
                image = cache.get(uri)
            except (ImageCacheError, OSError) as exc:
                raise DesktopImportError("Image originale desktop indisponible.") from exc
            asset = hashlib.sha256(uri.encode("utf-8")).hexdigest()
        assets[asset] = str(image.original)
        info = {"asset_id": asset, "width_px": image.width, "height_px": image.height,
                "dpi": image.dpi, "format": image.format}
        materialized[uri] = info
        return info

    def sanitize(value: Any) -> Any:
        if isinstance(value, dict):
            return {k: sanitize(v) for k, v in value.items()}
        if isinstance(value, list):
            return [sanitize(v) for v in value]
        if isinstance(value, str):
            if value.startswith("custom-asset:"):
                image_for_uri(value)
                return value
            if value.lower().startswith("file:") or re.match(r"^[A-Za-z]:[\\\\/]", value):
                raise DesktopImportError("Chemin local interdit dans les données de carte.")
        return value

    def validate_faces(card: dict[str, Any]) -> None:
        faces = card.get("card_faces")
        if faces is None:
            return
        if not isinstance(faces, list) or not all(isinstance(f, dict) for f in faces):
            raise DesktopImportError("Faces desktop invalides.")
        for face in faces:
            face.pop("custom_asset", None)
            if card.get("image_uris") and shares_printed_side(card):
                face.pop("image_uris", None)
        # Split cards can have face metadata and one shared image. A partial
        # series of face images, however, must never shift the reverse to slot 0.
        count = sum(bool(f.get("image_uris")) for f in faces)
        if 0 < count < len(faces):
            raise DesktopImportError("Faces desktop incomplètes.")

    def print_faces(card: dict[str, Any]) -> list[dict[str, Any]]:
        try:
            uri_sets = list(providers.image_candidates(card))
            uris = [providers.printing_image_uri(card, i) for i in range(len(uri_sets))]
        except (AttributeError, TypeError, KeyError) as exc:
            raise DesktopImportError("Impression desktop invalide.") from exc
        if not uris or any(not isinstance(uri, str) or not uri for uri in uris):
            raise DesktopImportError("Image sélectionnée desktop manquante.")
        result = []
        for face, uri in enumerate(uris):
            assert isinstance(uri, str)
            result.append({**image_for_uri(uri), "face_index": face})
        custom = [uri for uri in uris if isinstance(uri, str) and uri.startswith("custom-asset:")]
        if custom and len(uris) == 1:
            card["custom_asset"] = result[0]["asset_id"]
        return result

    entries: list[dict[str, Any]] = []
    for index, item in enumerate([*cards, *tokens]):
        if not isinstance(item, dict) or not isinstance(item.get("name"), str) or not item["name"].strip():
            raise DesktopImportError("Carte desktop invalide.")
        quantity = item.get("quantity")
        if type(quantity) is not int or not 0 <= quantity <= 500:
            raise DesktopImportError("Quantité de carte invalide.")
        candidates = item.get("candidates")
        if not isinstance(candidates, list) or any(not isinstance(c, dict) or not isinstance(c.get("id"), str) for c in candidates):
            raise DesktopImportError("Impressions desktop invalides.")
        if len({candidate["id"] for candidate in candidates}) != len(candidates):
            raise DesktopImportError("Identifiants d’éditions desktop dupliqués.")
        candidates = sanitize(candidates)
        # Prepare every custom candidate, including editions not currently selected.
        for candidate in candidates:
            validate_faces(candidate)
            try:
                images = list(providers.image_candidates(candidate))
                custom_uris = [providers.printing_image_uri(candidate, i) for i in range(len(images))]
            except (AttributeError, TypeError, KeyError) as exc:
                raise DesktopImportError("Impression desktop invalide.") from exc
            # Store a per-face reference for portable decks, even on unselected
            # editions. A single top-level custom_asset would hide the reverse.
            candidate.pop("custom_asset", None)
            if any(isinstance(uri, str) and uri.startswith("custom-asset:") for uri in custom_uris):
                if len(custom_uris) == 1 and isinstance(custom_uris[0], str):
                    candidate["custom_asset"] = image_for_uri(custom_uris[0])["asset_id"]
                else:
                    for face, face_uri in zip(candidate["card_faces"], custom_uris, strict=True):
                        if isinstance(face_uri, str) and face_uri.startswith("custom-asset:"):
                            face["custom_asset"] = image_for_uri(face_uri)["asset_id"]
        by_id = {card["id"]: card for card in candidates}
        selected = item.get("selected")
        selected_id = selected.get("id") if isinstance(selected, dict) else None
        if selected_id is not None and not isinstance(selected_id, str):
            raise DesktopImportError("Identité d’impression sélectionnée desktop invalide.")
        if selected_id and selected_id not in by_id:
            raise DesktopImportError("Impression sélectionnée desktop introuvable.")
        raw_ids = item.get("copy_printing_ids")
        if raw_ids is None:
            copy_ids = [selected_id] * quantity if selected_id else []
        elif isinstance(raw_ids, list) and len(raw_ids) == quantity and all(isinstance(v, str) and v in by_id for v in raw_ids):
            copy_ids = raw_ids
        else:
            raise DesktopImportError("Choix par exemplaire desktop invalides.")
        raw_mode = item.get("face_mode", "both")
        if not isinstance(raw_mode, str):
            raise DesktopImportError("Sélection de face desktop invalide.")
        face_mode = {"front": "face1", "back": "face2"}.get(raw_mode, raw_mode)
        if face_mode not in {"both", "face1", "face2"}:
            raise DesktopImportError("Sélection de face desktop invalide.")
        retained_ids = list(copy_ids)
        if quantity == 0 and selected_id and selected_id not in retained_ids:
            retained_ids.append(selected_id)
        image_sets = {card_id: print_faces(by_id[card_id]) for card_id in dict.fromkeys(retained_ids)}
        # Legacy desktop saves applied one face selector to the whole row.
        if retained_ids and all(shares_printed_side(by_id[key]) for key in retained_ids):
            face_mode = "both"
        if face_mode == "face2" and any(len(faces) < 2 and not shares_printed_side(by_id[key])
                                        for key, faces in image_sets.items()):
            raise DesktopImportError("Deuxième face sélectionnée introuvable.")
        board = "token" if index >= len(cards) else item.get("board") or rows[index].get("board") or "mainboard"
        if isinstance(board, str):
            # Moxfield exports use plural board names in desktop v1 JSON.
            board = {"commanders": "commander", "tokens": "token"}.get(board.casefold(), board.casefold())
        if not isinstance(board, str) or board not in {"token", "commander", "mainboard"}:
            raise DesktopImportError("Section de carte desktop invalide.")
        first = by_id.get(copy_ids[0] if copy_ids else selected_id)
        entries.append({"index": index, "name": item["name"], "board": board, "quantity": quantity,
                        "candidates": candidates, "selected": first, "face_mode": face_mode, "warning": item.get("warning", ""),
                        "copy_printing_ids": copy_ids,
                        "copy_selections": [{"printing_id": card_id,
                                             "face_mode": "both" if shares_printed_side(by_id[card_id]) else face_mode}
                                            for card_id in copy_ids],
                        "selected_images": image_sets.get(first["id"], []) if first else [],
                        "images_by_printing": image_sets})
        if board == "token":
            if isinstance(item.get("search_name"), str):
                entries[-1]["search_name"] = item["search_name"]
            entries[-1].update(token_oracle_id=item.get("oracle_id"), token_source_id=item.get("scryfall_id"))
        elif pending and not pending["append"]:
            entries[-1]["desktop_index"] = item.get("index", index)
    metadata: dict[str, Any] = {"desktop_version": 1, "languages": deck.get("languages", []),
                                "include_tokens": deck.get("include_tokens", True)}
    if pending:
        metadata["checkpoint"] = pending
    back = raw.get("custom_back")
    if back:
        if not isinstance(back, str):
            raise DesktopImportError("Dos personnalisé desktop invalide.")
        metadata["back"] = image_for_uri(back)
        metadata["back_mode"] = "custom"
    else:
        metadata["back_mode"] = "official"
    if isinstance(raw.get("duplex"), bool):
        metadata["duplex"] = raw["duplex"]
    cover = raw.get("cover")
    if cover is not None:
        if not isinstance(cover, dict):
            raise DesktopImportError("Couverture desktop invalide.")
        sanitized_cover = sanitize(cover)
        if not isinstance(sanitized_cover, dict):
            raise DesktopImportError("Couverture desktop invalide.")
        validate_faces(sanitized_cover)
        cover_faces = print_faces(sanitized_cover)
        if cover_faces:
            metadata["cover"] = cover_faces[0]
    if "cover" not in metadata:
        commander = next((entry for entry in entries if entry["board"] == "commander"), None)
        if commander and commander.get("selected_images"):
            metadata["cover"] = commander["selected_images"][0]
    return entries, assets, metadata


def convert_desktop_zip(payload: bytes, cache: ImageCache) -> tuple[list[dict[str, Any]], dict[str, str], dict[str, Any], str]:
    """Accept a ZIP containing one desktop JSON and its sibling *_assets folder.

    Paths remain archive names; nothing is extracted. Decompressed sizes are
    bounded before each entry is read. Hidden and extraneous files are rejected.
    """
    if len(payload) > 256 * 1024 * 1024:
        raise DesktopImportError("Archive desktop trop volumineuse.")
    try:
        with ZipFile(BytesIO(payload)) as archive:
            entries = archive.infolist()
            names = [entry.filename for entry in entries]
            if len(names) != len(set(names)) or len(names) > 5001:
                raise DesktopImportError("Archive desktop invalide.")
            json_names = [name for name in names if re.fullmatch(r"[^/\\]+\.json", name, re.IGNORECASE)]
            if len(json_names) != 1:
                raise DesktopImportError("L’archive doit contenir exactement un fichier JSON à la racine.")
            json_name = json_names[0]
            stem = json_name[:-5]
            total = 0
            uploaded: dict[str, bytes] = {}
            for entry in entries:
                total += entry.file_size
                limit = _MAX_JSON if entry.filename == json_name else MAX_BYTES
                if entry.is_dir() and entry.filename == stem + "_assets/" and entry.file_size == 0:
                    continue
                if entry.file_size > limit or total > 256 * 1024 * 1024 or entry.is_dir():
                    raise DesktopImportError("Fichier d’archive trop volumineux ou invalide.")
                if entry.filename == json_name:
                    continue
                prefix = stem + "_assets/"
                if not entry.filename.startswith(prefix):
                    raise DesktopImportError("Fichier inattendu dans l’archive desktop.")
                key = entry.filename[len(prefix):]
                if not _ASSET.fullmatch(key):
                    raise DesktopImportError("Nom d’image desktop invalide.")
                uploaded[key] = archive.read(entry)
            document = archive.read(json_name)
    except (BadZipFile, RuntimeError, OSError, NotImplementedError) as exc:
        raise DesktopImportError("Archive desktop illisible.") from exc
    converted, images, metadata = convert_desktop(document, uploaded, cache)
    return converted, images, metadata, stem
