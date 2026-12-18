"""Portable, validated local deck archives independent of image cache lifetime."""

# pyright: basic
# Archives are validated dynamically before their JSON structures are consumed.
from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
from collections.abc import Mapping
from io import BytesIO
from pathlib import Path
from typing import Any
from uuid import uuid4
from zipfile import ZIP_DEFLATED, BadZipFile, ZipFile

from PIL import Image, UnidentifiedImageError

from backend.app.print_surfaces import shares_printed_side
from backend.app.storage_limits import MAX_MANIFEST

MAX_ARCHIVE = 256 * 1024 * 1024
MAX_ASSET = 32 * 1024 * 1024
MAX_PIXELS = 40_000_000
ASSET_ID = re.compile(r"[0-9a-f]{64}\Z")
DECK_ID = re.compile(r"[0-9a-f]{32}\Z")


class DeckStorageError(ValueError):
    """Saved deck is invalid, incomplete or exceeds safe size limits."""


def _image(data: bytes) -> None:
    if not data or len(data) > MAX_ASSET:
        raise DeckStorageError("Image absente ou trop volumineuse.")
    try:
        with Image.open(BytesIO(data)) as image:
            if image.format not in {"PNG", "JPEG", "WEBP"}:
                raise DeckStorageError("Format d’image non pris en charge.")
            width, height = image.size
            if width < 1 or height < 1 or width * height > MAX_PIXELS:
                raise DeckStorageError("Dimensions d’image non prises en charge.")
            image.verify()
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise DeckStorageError("Image de sauvegarde invalide.") from exc


def _portable(value: Any) -> None:
    """Reject machine-local file paths instead of embedding inaccessible references."""
    if isinstance(value, dict):
        for item in value.values():
            _portable(item)
    elif isinstance(value, list):
        for item in value:
            _portable(item)
    elif isinstance(value, str) and (value.lower().startswith("file:") or
                                      re.match(r"^[A-Za-z]:[\\\\/]", value)):
        raise DeckStorageError("La sauvegarde contient un chemin local non portable.")


def _validate_entries(entries: Any) -> None:
    if not isinstance(entries, list) or len(entries) > 500:
        raise DeckStorageError("Liste de cartes invalide ou trop volumineuse.")
    indices: set[int] = set()
    for item in entries:
        if not isinstance(item, dict):
            raise DeckStorageError("Carte enregistrée invalide.")
        index, name, quantity = item.get("index"), item.get("name"), item.get("quantity")
        if (type(index) is not int or index < 0 or index in indices or not isinstance(name, str)
                or not name.strip() or type(quantity) is not int or not 0 <= quantity <= 500):
            raise DeckStorageError("Identité ou quantité de carte invalide.")
        indices.add(index)
        board = item.get("board", "mainboard")
        if not isinstance(board, str) or board not in {"mainboard", "commander", "token"}:
            raise DeckStorageError("Section de carte invalide.")
        selected_images = item.get("selected_images", [])
        image_sets = item.get("images_by_printing", {})
        if not isinstance(selected_images, list) or not isinstance(image_sets, dict):
            raise DeckStorageError("Images de la carte invalides.")
        groups = [selected_images]
        for printing_id, images in image_sets.items():
            if not isinstance(printing_id, str) or not isinstance(images, list):
                raise DeckStorageError("Images de l’édition invalides.")
            groups.append(images)
        for images in groups:
            seen_faces: set[int] = set()
            for image in images:
                if not isinstance(image, dict):
                    raise DeckStorageError("Image de la carte invalide.")
                asset = image.get("asset_id")
                face = image.get("face_index")
                if not isinstance(asset, str) or not ASSET_ID.fullmatch(asset):
                    raise DeckStorageError("Identité d’image invalide.")
                if face is not None:
                    if type(face) is not int or face < 0 or face in seen_faces:
                        raise DeckStorageError("Face de carte invalide ou dupliquée.")
                    seen_faces.add(face)
        candidates = item.get("candidates", [])
        if not isinstance(candidates, list) or any(not isinstance(c, dict) or
                not isinstance(c.get("id"), str) for c in candidates):
            raise DeckStorageError("Éditions de carte invalides.")
        if len({candidate["id"] for candidate in candidates}) != len(candidates):
            raise DeckStorageError("Identifiants d’éditions dupliqués.")
        choices = item.get("copy_selections", [])
        if not isinstance(choices, list) or (choices and len(choices) != quantity):
            raise DeckStorageError("Choix par exemplaire invalides.")
        if any(not isinstance(c, dict) or not isinstance(c.get("printing_id"), str) or
               (not isinstance(c.get("face_mode"), str) or
                c.get("face_mode") not in {"both", "face1", "face2"}) for c in choices):
            raise DeckStorageError("Choix de face ou d’édition invalide.")
        candidate_ids = {candidate["id"] for candidate in candidates}
        if any(choice["printing_id"] not in candidate_ids for choice in choices):
            raise DeckStorageError("Une édition sélectionnée est absente du deck.")
        selected = item.get("selected")
        if selected is not None and (not isinstance(selected, dict) or
                not isinstance(selected.get("id"), str) or
                selected.get("id") not in candidate_ids):
            raise DeckStorageError("L’édition affichée est absente du deck.")


def restore_print_surfaces(entries: Any) -> None:
    """Repair legacy panel images in memory without changing archives or original files."""
    if not isinstance(entries, list):
        return
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get("candidates"), list):
            continue
        selected = entry.get("selected")
        shared: set[str] = set()
        for card in [*entry["candidates"], selected]:
            if not isinstance(card, dict) or not isinstance(card.get("id"), str) or not shares_printed_side(card):
                continue
            shared.add(card["id"])
            # Full API snapshots expose the original fields, including panel names.
            if card.get("image_uris") and isinstance(card.get("card_faces"), list):
                for panel in card["card_faces"]:
                    if isinstance(panel, dict):
                        panel.pop("image_uris", None)
        if not shared:
            continue
        groups = entry.get("images_by_printing") or {}
        for key in shared:
            if key in groups:
                groups[key] = _front_only(groups[key])
        if isinstance(selected, dict) and selected.get("id") in shared:
            entry["face_mode"] = "both"
            if "selected_images" in entry:
                entry["selected_images"] = _front_only(entry["selected_images"])
        for choice in entry.get("copy_selections") or []:
            if isinstance(choice, dict) and choice.get("printing_id") in shared:
                choice["face_mode"] = "both"


def _front_only(images: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # Indexed images can be stored in reverse order. Never promote a back to index 0.
    for index, image in enumerate(images):
        if isinstance(image, dict) and image.get("face_index", index) == 0:
            return [image]
    return []


def _asset_refs(value: Any) -> set[str]:
    refs: set[str] = set()

    def collect(node: Any) -> None:
        if isinstance(node, dict):
            for key, child in node.items():
                if key in {"asset_id", "custom_asset"} and isinstance(child, str):
                    refs.add(child)
                elif isinstance(child, (dict, list)):
                    collect(child)
        elif isinstance(node, list):
            for child in node:
                if isinstance(child, (dict, list)):
                    collect(child)

    collect(value)
    return refs


def _decode(data: bytes) -> tuple[dict[str, Any], dict[str, bytes]]:
    if len(data) > MAX_ARCHIVE:
        raise DeckStorageError("Sauvegarde trop volumineuse.")
    try:
        with ZipFile(BytesIO(data)) as archive:
            names = archive.namelist()
            if len(names) != len(set(names)) or "manifest.json" not in names:
                raise DeckStorageError("Contenu de sauvegarde invalide.")
            info = archive.getinfo("manifest.json")
            if info.file_size > MAX_MANIFEST:
                raise DeckStorageError("Manifeste trop volumineux.")
            manifest = json.loads(archive.read(info))
            if not isinstance(manifest, dict) or manifest.get("format") != "phyrexian-web-deck" or manifest.get("version") != 1:
                raise DeckStorageError("Format de sauvegarde non reconnu.")
            if (not isinstance(manifest.get("name"), str) or not manifest["name"].strip()
                    or len(manifest["name"]) > 200 or not isinstance(manifest.get("metadata", {}), dict)):
                raise DeckStorageError("Nom ou métadonnées du deck invalides.")
            _portable(manifest)
            _validate_entries(manifest.get("entries"))
            mapping = manifest.get("assets")
            if not isinstance(mapping, dict) or len(mapping) > 5000:
                raise DeckStorageError("Liste des images invalide.")
            total = info.file_size
            blobs: dict[str, bytes] = {}
            for key, digest in mapping.items():
                if (not isinstance(key, str) or not ASSET_ID.fullmatch(key) or
                        not isinstance(digest, str) or not ASSET_ID.fullmatch(digest)):
                    raise DeckStorageError("Identité d’image invalide.")
                filename = f"assets/{digest}"
                if filename not in names:
                    raise DeckStorageError("Une image de la sauvegarde est manquante.")
                image_info = archive.getinfo(filename)
                total += image_info.file_size
                if image_info.file_size > MAX_ASSET or total > MAX_ARCHIVE:
                    raise DeckStorageError("Images de sauvegarde trop volumineuses.")
                blob = archive.read(image_info)
                if hashlib.sha256(blob).hexdigest() != digest:
                    raise DeckStorageError("Image de sauvegarde corrompue.")
                _image(blob)
                blobs[key] = blob
            if set(names) != {"manifest.json", *(f"assets/{v}" for v in mapping.values())}:
                raise DeckStorageError("Fichier inattendu dans la sauvegarde.")
            if not (_asset_refs(manifest["entries"]) | _asset_refs(manifest.get("metadata", {}))).issubset(blobs):
                raise DeckStorageError("Un visuel référencé est manquant.")
            return manifest, blobs
    except (BadZipFile, KeyError, json.JSONDecodeError, UnicodeDecodeError, RuntimeError) as exc:
        raise DeckStorageError("Sauvegarde illisible ou corrompue.") from exc


class DeckStorage:
    """Each deck is stored as one atomically replaced, self-contained archive."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def _path(self, deck_id: str) -> Path:
        if not DECK_ID.fullmatch(deck_id):
            raise DeckStorageError("Identifiant de deck invalide.")
        return self.root / "decks" / f"{deck_id}.zip"

    def save(self, name: str, entries: list[dict[str, Any]], assets: Mapping[str, str],
             *, metadata: dict[str, Any] | None = None) -> dict[str, Any]:
        if not isinstance(name, str) or not name.strip() or len(name) > 200:
            raise DeckStorageError("Nom de deck invalide.")
        _portable(entries)
        _portable(metadata)
        _validate_entries(entries)
        blobs: dict[str, bytes] = {}
        lookup: dict[str, str] = {}
        total = 0
        # Only images referenced by the deck or its metadata are portable assets.
        # Gallery previews can register thousands of unrelated originals in a job.
        needed = _asset_refs(entries) | _asset_refs(metadata)
        if not needed.issubset(assets):
            raise DeckStorageError("Un visuel référencé est manquant.")
        for key in sorted(needed):
            filename = assets[key]
            if not ASSET_ID.fullmatch(key):
                raise DeckStorageError("Identité d’image invalide.")
            try:
                path = Path(filename)
                if not path.is_file() or path.stat().st_size > MAX_ASSET:
                    raise DeckStorageError("Une image de la sauvegarde est manquante ou trop volumineuse.")
                content = path.read_bytes()
            except OSError as exc:
                raise DeckStorageError("Une image de la sauvegarde est inaccessible.") from exc
            total += len(content)
            if total > MAX_ARCHIVE:
                raise DeckStorageError("Images de sauvegarde trop volumineuses.")
            _image(content)
            digest = hashlib.sha256(content).hexdigest()
            lookup[key] = digest
            blobs[digest] = content
        if not (_asset_refs(entries) | _asset_refs(metadata)).issubset(lookup):
            raise DeckStorageError("Un visuel référencé est manquant.")
        manifest = {"format": "phyrexian-web-deck", "version": 1, "name": name.strip(),
                    "entries": entries, "metadata": metadata or {}, "assets": lookup}
        try:
            serialized = json.dumps(manifest, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
        except (ValueError, TypeError) as exc:
            raise DeckStorageError("Données de deck non sérialisables.") from exc
        if len(serialized) > MAX_MANIFEST or len(serialized) + total > MAX_ARCHIVE:
            raise DeckStorageError("Manifeste trop volumineux.")
        buffer = BytesIO()
        with ZipFile(buffer, "w", compression=ZIP_DEFLATED) as archive:
            archive.writestr("manifest.json", serialized)
            for digest, blob in blobs.items():
                archive.writestr(f"assets/{digest}", blob)
        payload = buffer.getvalue()
        if len(payload) > MAX_ARCHIVE:
            raise DeckStorageError("Sauvegarde trop volumineuse.")
        deck_id = uuid4().hex
        self._write(deck_id, payload)
        return {"id": deck_id, "name": name.strip(), "metadata": metadata or {}}

    def _write(self, deck_id: str, payload: bytes) -> None:
        target = self._path(deck_id)
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(dir=target.parent, suffix=".tmp", delete=False) as file:
                temporary = Path(file.name)
                file.write(payload)
                file.flush()
                os.fsync(file.fileno())
            temporary.replace(target)
        finally:
            if temporary:
                temporary.unlink(missing_ok=True)

    def import_archive(self, payload: bytes) -> dict[str, Any]:
        manifest, _ = _decode(payload)
        deck_id = uuid4().hex
        self._write(deck_id, payload)
        return {"id": deck_id, "name": manifest["name"], "metadata": manifest.get("metadata", {})}

    def _read_archive(self, deck_id: str) -> bytes:
        try:
            path = self._path(deck_id)
            if path.stat().st_size > MAX_ARCHIVE:
                raise DeckStorageError("Sauvegarde trop volumineuse.")
            return path.read_bytes()
        except OSError as exc:
            raise DeckStorageError("Deck introuvable.") from exc

    def export(self, deck_id: str) -> bytes:
        payload = self._read_archive(deck_id)
        _decode(payload)
        return payload

    def load(self, deck_id: str) -> tuple[dict[str, Any], dict[str, str]]:
        # Both public operations validate the whole archive before releasing any data.
        manifest, blobs = _decode(self._read_archive(deck_id))
        directory = self.root / "materialized" / deck_id
        directory.mkdir(parents=True, exist_ok=True)
        result: dict[str, str] = {}
        for key, blob in blobs.items():
            target = directory / key
            temporary: Path | None = None
            try:
                with tempfile.NamedTemporaryFile(dir=directory, suffix=".tmp", delete=False) as file:
                    temporary = Path(file.name)
                    file.write(blob)
                temporary.replace(target)
            finally:
                if temporary:
                    temporary.unlink(missing_ok=True)
            result[key] = str(target)
        restore_print_surfaces(manifest["entries"])
        return manifest, result

    def cover(self, deck_id: str) -> bytes | None:
        """Read and validate only the cover, without extracting the entire deck."""
        try:
            path = self._path(deck_id)
            if path.stat().st_size > MAX_ARCHIVE:
                raise DeckStorageError("Sauvegarde trop volumineuse.")
            with ZipFile(path) as archive:
                names = archive.namelist()
                if len(names) != len(set(names)) or "manifest.json" not in names:
                    raise DeckStorageError("Contenu de sauvegarde invalide.")
                manifest_info = archive.getinfo("manifest.json")
                if manifest_info.file_size > MAX_MANIFEST:
                    raise DeckStorageError("Manifeste trop volumineux.")
                manifest = json.loads(archive.read(manifest_info))
                if (not isinstance(manifest, dict) or manifest.get("format") != "phyrexian-web-deck"
                        or manifest.get("version") != 1):
                    raise DeckStorageError("Format de sauvegarde non reconnu.")
                metadata = manifest.get("metadata", {})
                if not isinstance(metadata, dict):
                    raise DeckStorageError("Métadonnées invalides.")
                cover = metadata.get("cover")
                if cover is None:
                    return None
                if not isinstance(cover, dict):
                    raise DeckStorageError("Couverture invalide.")
                key = cover.get("asset_id")
                mapping = manifest.get("assets")
                if not isinstance(key, str) or not ASSET_ID.fullmatch(key) or not isinstance(mapping, dict):
                    raise DeckStorageError("Identité de couverture invalide.")
                digest = mapping.get(key)
                if not isinstance(digest, str) or not ASSET_ID.fullmatch(digest):
                    raise DeckStorageError("Couverture manquante.")
                info = archive.getinfo(f"assets/{digest}")
                if info.file_size > MAX_ASSET:
                    raise DeckStorageError("Couverture trop volumineuse.")
                blob = archive.read(info)
                if hashlib.sha256(blob).hexdigest() != digest:
                    raise DeckStorageError("Couverture corrompue.")
                _image(blob)
                return blob
        except (OSError, BadZipFile, KeyError, ValueError, UnicodeDecodeError, RuntimeError) as exc:
            raise DeckStorageError("Sauvegarde ou couverture illisible.") from exc

    def list(self) -> list[dict[str, Any]]:
        directory = self.root / "decks"
        if not directory.exists():
            return []
        result: list[dict[str, Any]] = []
        for path in sorted(directory.glob("*.zip")):
            if not DECK_ID.fullmatch(path.stem):
                continue
            try:
                if path.stat().st_size > MAX_ARCHIVE:
                    raise DeckStorageError("Sauvegarde trop volumineuse.")
                with ZipFile(path) as archive:
                    info = archive.getinfo("manifest.json")
                    if info.file_size > MAX_MANIFEST:
                        raise DeckStorageError("Manifeste trop volumineux.")
                    manifest = json.loads(archive.read(info))
                if (not isinstance(manifest, dict) or manifest.get("format") != "phyrexian-web-deck"
                        or manifest.get("version") != 1 or not isinstance(manifest.get("name"), str)
                        or not isinstance(manifest.get("metadata", {}), dict)):
                    raise DeckStorageError("Manifeste invalide.")
                result.append({"id": path.stem, "name": manifest["name"],
                               "metadata": manifest.get("metadata", {})})
            except (DeckStorageError, OSError, BadZipFile, KeyError, ValueError):
                result.append({"id": path.stem, "name": "Sauvegarde illisible", "error": True})
        return result

    def delete(self, deck_id: str) -> None:
        path = self._path(deck_id)
        try:
            path.unlink()
        except OSError as exc:
            raise DeckStorageError("Deck introuvable ou inaccessible.") from exc
