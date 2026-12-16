"""Cross-check imports with an isolated Windows v1.5.6 checkout on the same payloads."""
import argparse
import os
import sys
import time
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import requests

from backend.app import deck_imports
from tools.benchmark_live import URLS

EXTRA = ["https://archidekt.com/decks/3738599/war_games",
         "https://edhrec.com/precons/federation-fleet",
         "https://edhrec.com/average-decks/atraxa-praetors-voice"]


def identity(rows):
    aliases = {"commanders": "commander", "tokens": "token"}
    return [(aliases.get(row["board"], row["board"]), row["input_name"], row["quantity"])
            for row in rows]


def compare(url, desktop):
    # Capture only the bounded body consumed by the web importer. Never store headers.
    bodies = {}
    fetch = deck_imports._fetch

    def capture(endpoint, session, headers):
        bodies[endpoint] = fetch(endpoint, session, headers)
        return bodies[endpoint]

    def replay(session, request, **_):
        if request.url not in bodies:
            raise AssertionError(f"Unrecorded request to {request.url.split('/')[2]}")
        response = requests.Response()
        response.status_code = 200
        response.url = request.url
        response.encoding = "utf-8"
        response._content = bodies[request.url].encode()
        response._content_consumed = True
        return response

    with patch.object(deck_imports, "_fetch", capture):
        web = identity(deck_imports.import_url(url))
    with patch.object(requests.Session, "send", replay), requests.Session() as session:
        win = identity(desktop.parse_deck_url(url, session))
    print(sum(q for board, _, q in win if board == "commander"), "commander(s)", len(bodies), "responses", len(web), len(win), "ordered:", web == win,
          "only web:", list((Counter(web) - Counter(win)).items())[:3],
          "only desktop:", list((Counter(win) - Counter(web)).items())[:3], flush=True)
    return web == win


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", required=True)
    parser.add_argument("desktop", type=Path, help="Trusted, extracted v1.5.6 source directory")
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        os.environ["PHYREXIAN_DATA_DIR"] = tmp
        sys.path.insert(0, str(args.desktop.resolve()))
        import gatherer

        results = []
        for i, url in enumerate([*URLS, *EXTRA], 1):
            print(i, url, flush=True)
            try:
                results.append(compare(url, gatherer))
            except (ValueError, AssertionError, requests.RequestException) as exc:
                print(type(exc).__name__, str(exc)[:150])
                results.append(False)
            time.sleep(.5)
        if not all(results):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
