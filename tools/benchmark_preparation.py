"""Run with uv run --locked python -m tools.benchmark_preparation (no network)."""

import argparse
import json
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Thread
from time import perf_counter, sleep
from unittest.mock import patch
from uuid import uuid4

import requests
from PIL import Image
from pypdf import PdfReader

from backend.app import preparation
from backend.app.auto_checkpoint import AutoCheckpointStore
from backend.app.auto_checkpoint_api import run_with_checkpoint
from backend.app.export_api import _copies_locked
from backend.app.finished_drafts import FinishedDraftStore
from backend.app.image_cache import ImageCache
from backend.app.jobs import Job
from backend.app.pdf_export import build_pdf

options = argparse.Namespace(prints=30, land=False, latency_gatherer_ms=0, latency_image_ms=0,
                             latency_scryfall_ms=0, connection_ms=0, tokens=0, poll_ms=0)


class Catalogue:
    def __init__(self, _cache, _logger):
        self.session = requests.Session()

    def printings_for_language(self, name, language):
        sleep(options.latency_gatherer_ms / 1000)
        return [{"id": f"{name}-{i}", "name": name, "lang": language,
                 "set": f"set{i}", "set_name": "Edition " + str(i),
                 "oracle_text": "Sample text. " * 25,
                 "image_uris": {"png": f"https://cards.scryfall.io/{name}.png"}}
                for i in range(2000 if options.land and name == "Card0" else options.prints)]


def scryfall(*args, **kwargs):
    sleep(options.latency_scryfall_ms / 1000)
    return []


class TimedJob(Job):
    first = None

    def publish(self, entry):
        super().publish(entry)
        if self.first is None:
            self.first = perf_counter()


def original(i):
    output = BytesIO()
    with Image.new("RGB", (750, 1050), (i, 80, 120)) as image:
        image.paste("white", (50, 50, 700, 900))
        image.save(output, "PNG")
    return output.getvalue()


@contextmanager
def observe(job, delay_ms):
    """Simulate a single browser polling the API while the job runs."""
    done = Event()
    measurements = []
    failures = []

    def watch():
        cursor = 0
        changes = getattr(job, "changes", None)
        while not done.wait(delay_ms / 1000):
            try:
                start = perf_counter()
                response = changes(cursor) if changes else job.snapshot()
                cursor = response.get("cursor", len(response["entries"]))
                size = len(json.dumps(response, ensure_ascii=False).encode())
                measurements.append((size, (perf_counter() - start) * 1000))
            except (TypeError, ValueError, RuntimeError, KeyError) as exc:
                failures.append(exc)
                return

    thread = Thread(target=watch) if delay_ms > 0 else None
    if thread:
        thread.start()
    try:
        yield measurements
    finally:
        done.set()
        if thread:
            thread.join()
    if failures:
        raise failures[0]


def benchmark(count):
    # Generate distinct fixtures outside the timer. No user cache or library is opened.
    images = {f"Card{i}": original(i) for i in range(count)}
    source = "\n".join(f"1 {name}" for name in images)
    images.update({f"Token{i}": original(i) for i in range(options.tokens)})

    def related(catalog, selected, candidates):
        i = int(selected["name"].removeprefix("Card"))
        return {str(i): {"name": f"Token{i}", "id": str(i)}} if i < options.tokens else {}

    connected = set()

    def serve(session, url, **kwargs):
        delay = options.latency_image_ms
        if session not in connected:
            delay += options.connection_ms
            connected.add(session)
        sleep(delay / 1000)
        response = requests.Response()
        response.status_code = 200
        response.raw = BytesIO(images[Path(url).stem])
        return response

    with TemporaryDirectory() as folder:
        root = Path(folder)
        cache = ImageCache(root / "images")
        with (patch.object(preparation.providers, "GathererCatalog", Catalogue),
              patch.object(preparation.providers, "scryfall_printings_for_name", side_effect=scryfall),
              patch.object(preparation.providers, "related_token_refs", side_effect=related),
              patch("backend.app.image_cache.validate_remote_url", return_value="192.0.2.1"),
              patch.object(requests.Session, "get", autospec=True, side_effect=serve) as get):
            for cold in (True, False):
                get.reset_mock()
                # Persist recovery points just as the local server does.
                checkpoints = AutoCheckpointStore(root / "checkpoints")
                drafts = FinishedDraftStore(root / "drafts")
                try:
                    job = TimedJob(uuid4(), status="running", finalize_draft_hook=drafts.finalize,
                                   draft_hook=drafts.schedule)
                    started = perf_counter()
                    with observe(job, options.poll_ms) as samples:
                        run_with_checkpoint(job, checkpoints, lambda job=job: preparation.prepare(
                            job, source, "text", {"fr"}, bool(options.tokens), root, cache))
                        job.finish()
                    ready = perf_counter()
                    assert job.first and len(job.entries) == len(images) and not job.problems
                    assert get.call_count == (len(images) if cold else 0)
                    assert len(job.assets) == len(images)
                    for entry in job.entries:
                        key = entry["selected_images"][0]["asset_id"]
                        assert Path(job.assets[key]).read_bytes() == images[entry["name"]]
                    poll_start = perf_counter()
                    poll = getattr(job, "changes", None)
                    size = len(json.dumps(poll(len(images) - 1) if poll else job.snapshot()).encode())
                    poll_ms = (perf_counter() - poll_start) * 1000
                    pdf_start = perf_counter()
                    pdf = build_pdf(_copies_locked(job.entries, job.assets), root / "test.pdf")
                    end = perf_counter()
                    assert len(PdfReader(pdf).pages) == (len(images) + 8) // 9
                    print(json.dumps({
                        "polls": len(samples),
                        "peak_poll_bytes": max((b for b, _ in samples), default=0),
                        "peak_poll_ms": round(max((ms for _, ms in samples), default=0), 2),
                        "cards": count, "poll_bytes": size, "poll_ms": round(poll_ms, 2), "cold": cold, "image_requests": get.call_count,
                        "first_ms": round((job.first - started) * 1000),
                        "ready_ms": round((ready - started) * 1000),
                        "pdf_ms": round((end - pdf_start) * 1000),
                        "cache_bytes": sum(p.stat().st_size for p in cache.root.rglob("*.img")),
                    }), flush=True)
                finally:
                    checkpoints.close()
                    drafts.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cards", nargs="+", type=int, default=[25, 100, 250])
    parser.add_argument("--prints", type=int, default=30)
    parser.add_argument("--land", action="store_true")
    for key in ("poll-ms", "latency-gatherer-ms", "latency-scryfall-ms", "latency-image-ms", "connection-ms", "tokens"):
        parser.add_argument("--" + key, type=int, default=0)
    options = parser.parse_args()
    for size in options.cards:
        benchmark(size)
