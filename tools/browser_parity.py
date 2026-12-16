"""Run the production browser bundle against an isolated real local API.

Opt-in only: public deck preparations contact external services. Run from
the project root after building frontend/dist and installing Chromium.
"""
import argparse
import hashlib
import json
import os
import socket
import subprocess
import threading
import time
from collections import Counter
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import urlsplit
from uuid import UUID

import requests
import uvicorn
from fastapi.staticfiles import StaticFiles

from tools.benchmark_live import URLS, digest, verify_download

REPORTS = Path(".cache/plan07")
BROWSER = Path("frontend/parity.cjs")


@contextmanager
def serve(root: Path):
    os.environ["PHYREXIAN_CACHE_DIR"] = str(root / "images")
    os.environ["PHYREXIAN_DECK_DIR"] = str(root / "library")
    from backend.app.main import app
    app.mount("/", StaticFiles(directory="frontend/dist", html=True))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{sock.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
        runner = threading.Thread(target=server.run, kwargs={"sockets": [sock]})
        runner.start()
        try:
            while not server.started:
                if not runner.is_alive():
                    raise RuntimeError("API did not start")
                time.sleep(.05)
            yield app, url
        finally:
            server.should_exit = True
            runner.join()


def run_deck(number: int, root: Path) -> None:
    from backend.app.preparation import printing_uris

    counts = Counter()
    send = requests.Session.send

    def track(session, request, **kwargs):
        response = send(session, request, **kwargs)
        counts[f"{urlsplit(request.url).hostname}/{response.status_code}"] += 1
        return response

    with serve(root) as (app, url), patch.object(requests.Session, "send", track):
        for phase in ("cold", "warm"):
            counts.clear()
            result = subprocess.check_output(
                ["node", str(BROWSER), url, str(root), URLS[number - 1], phase],
                encoding="utf-8", timeout=380,
            )
            report = json.loads(result)
            job = app.state.jobs.get(UUID(report["id"]))
            assert job.status == "complete"
            report.update(
                requests=dict(counts), seconds=job.elapsed(), problems=job.problems,
                rows=[{"name": e["name"], "board": e["board"], "quantity": e["quantity"],
                       "choices": e["copy_selections"], "images": e["selected_images"],
                       "ids": [p["id"] for p in e["candidates"]],
                       "uri_digest": digest([(c["id"], printing_uris(c)) for c in e["candidates"]]),
                       "producers": e.get("producers", []),
                       "oracle": e.get("token_oracle_id"), "sourceId": e.get("token_source_id")}
                      for e in job.entries],
                originals={k: hashlib.sha256(Path(p).read_bytes()).hexdigest() for k, p in job.assets.items()},
            )
            if phase == "cold":
                report["pdf"] = verify_download(job, root / "printed.pdf")
            print(number, phase, {k: v for k, v in report.items()
                                  if k not in {"rows", "originals", "problems", "id"}}, flush=True)
            (REPORTS / f"{number}-{phase}.json").write_text(json.dumps(report), encoding="utf-8")
            assert sum(r["quantity"] for r in report["rows"] if r["board"] != "token") == 100
            if any(k.endswith("/429") for k in counts):
                raise RuntimeError("Provider throttled the run")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", required=True, help="Allow real provider requests")
    parser.add_argument("number", choices=range(1, len(URLS)+1), type=int)
    args = parser.parse_args()
    REPORTS.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=REPORTS) as tmp:
        run_deck(args.number, Path(tmp).resolve())
