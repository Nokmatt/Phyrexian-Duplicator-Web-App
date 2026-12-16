"""Measure the sibling Tk application from its repository, using its headless runner."""
import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory


def measure(url):
    # The desktop app resolves its storage on import. Do not import it any earlier.
    sys.path.insert(0, str(Path.cwd()))
    import gatherer
    import gui
    from benchmarks.app_driver import running_app
    from benchmarks.tk_runtime import fine_timer_resolution

    if gui.DATA_DIR_OVERRIDE != Path(os.environ["PHYREXIAN_DATA_DIR"]):
        raise RuntimeError("The desktop data folder must be isolated")
    with fine_timer_resolution(), running_app() as handle:
        app = handle.app
        app.mode.set("moxfield")
        app._switch_source()
        app.moxfield_url.set(url)
        marks = {}

        def check():
            if "first" not in marks and handle.any_painted():
                marks["first"] = round(time.perf_counter() - start, 3)
            return handle.preparation_done()

        start = time.perf_counter()
        handle.pump.timed_action("Préparer", app.prepare)
        handle.pump.run_until(check, timeout_s=600, what="Préparation")
        marks["prepared"] = round(time.perf_counter() - start, 3)
        handle.background_idle("Vérifications", timeout_s=600)
        marks["seconds"] = round(time.perf_counter() - start, 3)
        originals = {}
        rows = []

        def urls(card):
            return [gatherer.printing_image_uri(card, i) for i, _ in enumerate(gatherer.image_candidates(card))]

        for item in handle.items():
            selected = item.get("selected") or {}
            for uri in filter(None, urls(selected)):
                image = gatherer.preview_image_path(gui.PREVIEW_DIR, uri)
                if image.is_file():
                    originals[image.stem] = hashlib.sha256(image.read_bytes()).hexdigest()
            candidates = [(c.get("id"), urls(c)) for c in item.get("candidates", [])]
            digest = hashlib.sha256(json.dumps(candidates, ensure_ascii=False).encode()).hexdigest()
            rows.append({"name": item.get("search_name") or item["name"], "quantity": item["quantity"],
                         "board": item.get("board"), "ids": [i for i, _ in candidates],
                         "uri_digest": digest, "selected": selected.get("id")})
        print(marks, "entries", len(rows), "files", len(originals), "errors", handle.dialogs.errors()[:1], flush=True)
        return {**marks, "rows": rows, "originals": originals}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=args.output.parent) as temp:
        os.environ["PHYREXIAN_DATA_DIR"] = str(Path(temp).resolve())
        args.output.write_text(json.dumps(measure(args.url), ensure_ascii=False), encoding="utf-8")
