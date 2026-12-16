"""Convert explicit desktop v1 JSON and uploaded assets into web deck data.

Never interpret a path from the uploaded JSON as a server filesystem path.
"""

# pyright: basic
from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Mapping
from io import BytesIO
from typing import Any
from zipfile import BadZipFile, ZipFile

from backend.app.image_cache import MAX_BYTES, ImageCache, ImageCacheError
from backend.legacy import providers

_MAX_JSON = 16 * 1024 * 1024
_ASSET = re.compile(r"([0-9a-f]{64})\.(?:png|jpg|jpeg)\Z")


class DesktopImportError(ValueError):
    """The submitted desktop save cannot be restored without losing data."""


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
    if not isinstance(raw, dict) or raw.get("version") != 1 or not isinstance(raw.get("deck"), dict):
        raise DesktopImportError("Deck desktop version 1 préparé requis.")
    if raw.get("pending") is not None or raw.get("partial_cards") or raw.get("partial_tokens"):
        raise DesktopImportError("La reprise d’une préparation desktop interrompue n’est pas encore prise en charge.")
    deck = raw["deck"]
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
        if custom:
            if len(uris) != 1:
                raise DesktopImportError("Impression personnalisée multiface non prise en charge.")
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
            try:
                images = list(providers.image_candidates(candidate))
                custom_uris = [providers.printing_image_uri(candidate, i) for i in range(len(images))]
            except (AttributeError, TypeError, KeyError) as exc:
                raise DesktopImportError("Impression desktop invalide.") from exc
            if any(isinstance(uri, str) and uri.startswith("custom-asset:") for uri in custom_uris):
                if len(custom_uris) != 1 or not isinstance(custom_uris[0], str):
                    raise DesktopImportError("Impression personnalisée multiface non prise en charge.")
                candidate["custom_asset"] = image_for_uri(custom_uris[0])["asset_id"]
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
        if face_mode == "face2" and any(len(faces) < 2 for faces in image_sets.values()):
            raise DesktopImportError("Deuxième face sélectionnée introuvable.")
        board = "token" if index >= len(cards) else item.get("board") or rows[index].get("board") or "mainboard"
        if board not in {"token", "commander", "mainboard"}:
            raise DesktopImportError("Section de carte desktop invalide.")
        first = by_id.get(copy_ids[0] if copy_ids else selected_id)
        entries.append({"index": index, "name": item["name"], "board": board, "quantity": quantity,
                        "candidates": candidates, "selected": first, "face_mode": face_mode, "warning": item.get("warning", ""),
                        "copy_printing_ids": copy_ids,
                        "copy_selections": [{"printing_id": card_id, "face_mode": face_mode} for card_id in copy_ids],
                        "selected_images": image_sets.get(first["id"], []) if first else [],
                        "images_by_printing": image_sets})
    metadata: dict[str, Any] = {"desktop_version": 1, "languages": deck.get("languages", []),
                                "include_tokens": deck.get("include_tokens", True)}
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
