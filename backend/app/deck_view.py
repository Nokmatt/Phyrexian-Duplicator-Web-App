"""Lightweight read models. None of these dictionaries are used for printing or persistence."""
from __future__ import annotations

from typing import Any, cast
from urllib.parse import urlsplit

from backend.app.print_surfaces import shares_printed_side

# Fields used by deck-wide queries (type, search, mana, extension, faces, finishes).
_INDEX = ("id", "name", "printed_name", "lang", "set", "set_name", "setName",
          "type_line", "typeLine", "instanceType", "instanceTypeLine", "oracleTypeLine",
          "mana_cost", "manaCost", "collector_number", "full_art", "fullArt", "foil",
          "finishes", "released_at", "custom_asset", "source", "image_status", "fallback_dpi")


def _faces(card: dict[str, Any]) -> list[dict[str, Any]]:
    return [f for f in cast(list[Any], card.get("card_faces") or []) if isinstance(f, dict)]


def _uris(card: dict[str, Any]) -> dict[str, Any]:
    faces = [] if shares_printed_side(card) else [f for f in _faces(card) if f.get("image_uris")]
    source = faces[0] if len(faces) > 1 or (faces and not card.get("image_uris")) else card
    value = source.get("image_uris")
    return cast(dict[str, Any], value) if isinstance(value, dict) else {}


def gallery_uri(card: dict[str, Any]) -> str | None:
    if card.get("custom_asset") or card.get("image_status") == "gatherer":
        return None
    uris = _uris(card)
    uri = uris.get("small") or uris.get("normal")
    if (isinstance(uri, str) and uri.startswith("https://cards.scryfall.io/")
            and urlsplit(uri).path.startswith(("/small/", "/normal/"))
            and uri != (uris.get("png") or uris.get("large") or uris.get("normal"))):
        return uri
    return None


def printing(card: dict[str, Any], *, detail: bool = False) -> dict[str, Any]:
    result = {k: card[k] for k in _INDEX if k in card}
    gatherer = card.get("image_status") == "gatherer"
    if gatherer:
        result["source"] = "Gatherer"
    if card.get("card_faces"):
        shared = shares_printed_side(card)
        result["card_faces"] = [
            {**{k: f[k] for k in ("name", "printed_name", "type_line", "mana_cost") if k in f},
             "image_uris": not shared and bool(f.get("image_uris"))} for f in _faces(card)]
    if detail:
        uris = _uris(card)
        overrides = card.get("image_formats_by_face")
        specific = cast(dict[str, Any], overrides).get("0") if isinstance(overrides, dict) else None
        fmt = specific or card.get("image_format") or next(
            (key for key in ("png", "large", "normal") if uris.get(key)), "")
        if gatherer:
            urls = cast(dict[str, Any], card.get("imageUrls") or {})
            fmt = "default" if urls.get("default") and fmt != "large" else "medium"
        result.update(gallery_image=bool(gallery_uri(card)), file_variant=fmt)
    return result


def entry_view(entry: dict[str, Any], *, index: bool = False) -> dict[str, Any]:
    selected = printing(entry["selected"]) if entry.get("selected") else None
    candidates = ([printing(card) for card in entry.get("candidates", [])]
                  if index else [selected] if selected else [])
    return {**entry, "selected": selected, "candidates": candidates, "has_catalogue": index}
