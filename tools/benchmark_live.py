"""Opt-in live comparisons. Keep individual raw measurements in ignored .cache."""
import argparse
import hashlib
import json
import os
import re
import threading
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
from unittest.mock import patch
from urllib.parse import urlsplit
from uuid import uuid4

import requests
from fastapi import HTTPException

from backend.app import preparation
from backend.app.auto_checkpoint import AutoCheckpointStore
from backend.app.auto_checkpoint_api import run_with_checkpoint
from backend.app.finished_drafts import FinishedDraftStore
from backend.app.image_cache import ImageCache
from tools.benchmark_preparation import TimedJob

if os.getenv("PHYREXIAN_PERF") == "1":
    from backend.app.performance import snapshot

URLS = [
    "https://moxfield.com/decks/uCkGZGl0OECSXkgz_zfluA",
    "https://moxfield.com/decks/6SJiDf4NbECNaAU5mjmp5A",
    "https://edhrec.com/deckpreview/asni1QH7R4ouvws2ycflzg",
    "https://edhrec.com/deckpreview/V06Co5KNtE12Rxa8-LpfoA",
    "https://archidekt.com/decks/29329382/raffine_control",
    "https://archidekt.com/decks/23952721/wubrg_dance_of_the_elements"
]


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def verify_pdf(job, root):
    """Outside the preparation timer. Validate every placed face against its source."""
    from backend.app.export_api import _copies_locked
    from backend.app.pdf_export import build_pdf

    copies = _copies_locked(job.entries, job.assets)
    start = perf_counter()
    pdf = build_pdf(copies, root / "benchmark.pdf")
    seconds = round(perf_counter() - start, 3)
    return {"seconds": seconds, **verify_download(job, pdf)}


def verify_download(job, pdf):
    """Check the file actually delivered to the browser or written by the benchmark."""
    from io import BytesIO

    from PIL import Image, ImageOps
    from pypdf import PdfReader

    from backend.app.export_api import _copies_locked

    copies = _copies_locked(job.entries, job.assets)
    faces = [face for copy in copies for face in copy.faces]
    pages = PdfReader(pdf).pages
    assert len(pages) == (len(faces) + 8) // 9
    placed = 0
    jpeg = 0
    pixels = []
    for page in pages:
        assert abs(float(page.mediabox.width) - 595.2756) < 0.001
        assert abs(float(page.mediabox.height) - 841.8898) < 0.001
        resources = page["/Resources"]["/XObject"]
        transform = []
        for args, op in page.get_contents().operations:
            if op == b"cm":
                transform = list(map(float, args))
            if op != b"Do":
                continue
            assert transform[:4] == [180.0, 0.0, 0.0, 252.0]
            # Check positions independently of the exporter's layout routine.
            slot = placed % 9
            left = (float(page.mediabox.width) - 3 * 180 - 2 * 1.44) / 2
            bottom = (float(page.mediabox.height) - 3 * 252 - 2 * 1.44) / 2
            assert abs(transform[4] - left - slot % 3 * 181.44) < 0.001
            assert abs(transform[5] - bottom - (2 - slot // 3) * 253.44) < 0.001
            stream = resources[args[0]].get_object()
            original = faces[placed].read_bytes()
            embedded = stream.get_data()
            with Image.open(BytesIO(original)) as raw, ImageOps.exif_transpose(raw) as image:
                assert image.size == (stream["/Width"], stream["/Height"])
                if "/DCTDecode" in str(stream.get("/Filter")):
                    assert original == embedded
                    jpeg += 1
                else:
                    mode = {"/DeviceGray": "L", "/DeviceRGB": "RGB", "/DeviceCMYK": "CMYK"}
                    palette = image.mode == "P" and "transparency" in image.info
                    source = image.convert("RGBA") if palette else image
                    assert source.convert(mode[str(stream["/ColorSpace"])]).tobytes() == embedded
                    if source.mode in ("LA", "RGBA"):
                        assert "/SMask" in stream
                        assert source.getchannel("A").tobytes() == stream["/SMask"].get_data()
            pixels.append(hashlib.sha256(embedded).hexdigest())
            placed += 1
    assert placed == len(faces)
    return {"pages": len(pages), "faces": placed,
            "jpeg_unchanged": jpeg, "digest": digest(pixels)}


def measure(url, root, cold):
    cache = ImageCache(root / "images")
    stats = Counter()
    endpoints = Counter()
    paths = Counter()
    seconds = Counter()
    lock = threading.Lock()
    send = requests.Session.send

    def timed(session, request, **kwargs):
        host = urlsplit(request.url).hostname
        start = perf_counter()
        status = "exception"
        try:
            response = send(session, request, **kwargs)
            status = response.status_code
            return response
        finally:
            with lock:
                stats[f"{host}/{status}"] += 1
                if host == "api.scryfall.com":
                    endpoint = urlsplit(request.url).path.split("/")[-1]
                    endpoints[endpoint if endpoint in {"search", "collection"} else "single"] += 1
                if host == "gatherer.wizards.com":
                    category = urlsplit(request.url).path.split("/")[1]
                    if category not in {"prints", "search"}:
                        category = "detail"
                    paths[f"{category}/{status}"] += 1
                seconds[host] += perf_counter() - start

    checkpoints = AutoCheckpointStore(root / "checkpoints")
    drafts = FinishedDraftStore(root / "drafts")
    job = TimedJob(uuid4(), status="running", finalize_draft_hook=drafts.finalize,
                   draft_hook=drafts.schedule)
    error = ""
    try:
        with patch.object(requests.Session, "send", timed):
            if os.getenv("PHYREXIAN_PERF") == "1":
                snapshot(reset=True)
            start = perf_counter()
            try:
                run_with_checkpoint(job, checkpoints, lambda: preparation.prepare(
                    job, url, "url", {"fr", "en"}, True, root, cache))
                job.finish()
            except (ValueError, RuntimeError, OSError, requests.RequestException) as exc:
                error = f"{type(exc).__name__}: {exc}"[:300]
            elapsed = perf_counter() - start
    finally:
        checkpoints.close()
        drafts.close()
    entries = job.entries
    originals = {k: hashlib.sha256(Path(p).read_bytes()).hexdigest() for k, p in job.assets.items()}
    result = dict_result(url, cold, error, elapsed, job, start, entries, originals, stats, seconds)
    result["gatherer_paths"] = paths
    result["scryfall_paths"] = endpoints
    if cold and not error and not result["missing"] and os.getenv("PHYREXIAN_PERF") == "1":
        try:
            result["pdf"] = verify_pdf(job, root)
        except (AssertionError, HTTPException, IndexError, KeyError, OSError, TypeError, ValueError, RuntimeError) as exc:
            result["pdf"] = {"error": type(exc).__name__ + ": " + str(exc)[:160]}
    return result


def dict_result(url, cold, error, elapsed, job, start, entries, originals, stats, seconds):
    poll_start = perf_counter()
    changes = getattr(job, "changes", None)
    poll = changes(max(len(entries) - 1, 0)) if changes else job.snapshot()
    poll_size = len(json.dumps(poll, ensure_ascii=False).encode())
    poll_ms = round((perf_counter() - poll_start) * 1000, 3)
    return {
        "poll_bytes": poll_size, "poll_ms": poll_ms,
        "stages": snapshot() if os.getenv("PHYREXIAN_PERF") == "1" else {},
        "url": url, "cold": cold, "error": error, "seconds": round(elapsed, 3),
        "first": round(job.first - start, 3) if job.first else None,
        "requests": stats, "http_seconds": {k: round(v, 3) for k, v in seconds.items()},
        "cards": sum(e["quantity"] for e in entries if e["board"] != "token"),
        "tokens": sum(e["quantity"] for e in entries if e["board"] == "token"),
        "prints": sum(len(e["candidates"]) for e in entries),
        "missing": sum(not e["selected_images"] for e in entries),
        "originals": originals, "problems": job.problems, "entries_digest": digest(entries),
        "rows": [{"name": e["name"], "board": e["board"], "quantity": e["quantity"],
                  "uri_digest": digest([(c["id"], preparation.printing_uris(c)) for c in e["candidates"]]),
                  "source_counts": Counter(
                      "Gatherer" if c.get("image_status") == "gatherer" else "Scryfall"
                      for c in e["candidates"]),
                  "selected_source": (e.get("selected") or {}).get("image_status"),
                  "selected_uris": [urlsplit(uri).path.split("/")[1]
                                    for uri in preparation.printing_uris(e["selected"])] if e.get("selected") else [],
                  "ids": [p["id"] for p in e["candidates"]], "choices": e["copy_selections"],
                  "images": e["selected_images"], "producers": e.get("producers", [])} for e in entries],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("label")
    parser.add_argument("decks", type=int, nargs="*", default=list(range(1, 7)))
    parser.add_argument("--warm", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", args.label) or not all(1 <= i <= len(URLS) for i in args.decks):
        parser.error("Use a short label and deck numbers from 1 to 6")
    output = Path(".cache/plan06") / args.label
    output.mkdir(exist_ok=True, parents=True)
    for index in args.decks:
        with TemporaryDirectory(dir=output) as temp:
            for cold in ([True, False] if args.warm else [True]):
                print("Starting", index, "cold" if cold else "warm", flush=True)
                result = measure(URLS[index - 1], Path(temp).resolve(), cold)
                path = output / f"{index}-{'cold' if cold else 'warm'}.json"
                path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
                print(index, {k: v for k, v in result.items() if k not in
                              ("originals", "rows", "problems", "entries_digest", "stages")},
                      "warnings", len(result["problems"]), flush=True)
                if result["error"] or any(k.endswith("/429") for k in result["requests"]):
                    break
