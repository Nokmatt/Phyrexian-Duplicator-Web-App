"""Opt-in cumulative stage timings. Disabled functions are left untouched."""
from __future__ import annotations

import logging
import os
import threading
from collections import Counter, defaultdict
from collections.abc import Callable
from functools import wraps
from time import perf_counter
from typing import ParamSpec, TypeVar

P = ParamSpec("P")
R = TypeVar("R")
ENABLED = os.getenv("PHYREXIAN_PERF") == "1"
_lock = threading.Lock()
_seconds: defaultdict[str, float] = defaultdict(float)
_calls: Counter[str] = Counter()


def timed(label: str) -> Callable[[Callable[P, R]], Callable[P, R]]:
    def decorate(fn: Callable[P, R]) -> Callable[P, R]:
        if not ENABLED:
            return fn

        @wraps(fn)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            start = perf_counter()
            try:
                return fn(*args, **kwargs)
            finally:
                elapsed = perf_counter() - start
                with _lock:
                    _seconds[label] += elapsed
                    _calls[label] += 1
                if label == "prepare":
                    logging.getLogger(__name__).info("PHYREXIAN_PERF %s", snapshot())
        return wrapper
    return decorate


def snapshot(*, reset: bool = False) -> dict[str, dict[str, float]]:
    """Process totals include overlapping calls. Only reset on an isolated bench."""
    with _lock:
        result: dict[str, dict[str, float]] = {k: {"seconds": round(v, 4), "calls": _calls[k]} for k, v in _seconds.items()}
        if reset:
            _seconds.clear()
            _calls.clear()
        return result
