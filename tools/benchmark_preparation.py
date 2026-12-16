"""Run with uv run --locked python -m tools.benchmark_preparation (no network)."""

import json
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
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


class Catalogue:
    def __init__(self, _cache, _logger):
        self.session = requests.Session()

    def printings_for_language(self, name, language):
        return [{"id": name, "name": name, "lang": language,
                 "image_uris": {"png": f"https://cards.scryfall.io/{name}.png"}}]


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


def benchmark(count):
    # Generate distinct fixtures outside the timer. No user cache or library is opened.
    images = {f"Card{i}": original(i) for i in range(count)}
    source = "\n".join(f"1 {name}" for name in images)

    def serve(url, **kwargs):
        response = requests.Response()
        response.status_code = 200
        response.raw = BytesIO(images[Path(url).stem])
        return response

    with TemporaryDirectory() as folder:
        root = Path(folder)
        cache = ImageCache(root / "images")
        with (patch.object(preparation.providers, "GathererCatalog", Catalogue),
              patch.object(preparation.providers, "scryfall_printings_for_name", return_value=[]),
              patch("backend.app.image_cache.validate_remote_url", return_value="192.0.2.1"),
              patch.object(requests.Session, "get", side_effect=serve) as get):
            for cold in (True, False):
                get.reset_mock()
                # Persist recovery points just as the local server does.
                checkpoints = AutoCheckpointStore(root / "checkpoints")
                drafts = FinishedDraftStore(root / "drafts")
                try:
                    job = TimedJob(uuid4(), status="running", finalize_draft_hook=drafts.finalize,
                                   draft_hook=drafts.schedule)
                    started = perf_counter()
                    run_with_checkpoint(job, checkpoints, lambda job=job: preparation.prepare(
                        job, source, "text", {"fr"}, False, root, cache))
                    job.finish()
                    ready = perf_counter()
                    assert job.first and len(job.entries) == count and not job.problems
                    assert get.call_count == (count if cold else 0)
                    assert len(job.assets) == count
                    for entry in job.entries:
                        key = entry["selected_images"][0]["asset_id"]
                        assert Path(job.assets[key]).read_bytes() == images[entry["name"]]
                    pdf_start = perf_counter()
                    pdf = build_pdf(_copies_locked(job.entries, job.assets), root / "test.pdf")
                    end = perf_counter()
                    assert len(PdfReader(pdf).pages) == (count + 8) // 9
                    print(json.dumps({
                        "cards": count, "cold": cold, "image_requests": get.call_count,
                        "first_ms": round((job.first - started) * 1000),
                        "ready_ms": round((ready - started) * 1000),
                        "pdf_ms": round((end - pdf_start) * 1000),
                        "cache_bytes": sum(p.stat().st_size for p in cache.root.rglob("*.img")),
                    }), flush=True)
                finally:
                    checkpoints.close()
                    drafts.close()


if __name__ == "__main__":
    for size in (25, 100, 250):
        benchmark(size)
