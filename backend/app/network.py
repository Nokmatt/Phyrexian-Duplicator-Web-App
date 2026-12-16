"""Pin allowed HTTPS hosts to validated public addresses against DNS rebinding."""

from __future__ import annotations

import ipaddress
import socket
import threading
import time
import weakref
from collections.abc import Generator
from contextlib import contextmanager

import requests

from backend.app.image_cache import _PinnedHTTPSAdapter  # pyright: ignore[reportPrivateUsage]

_session_locks: weakref.WeakKeyDictionary[requests.Session, threading.Lock] = weakref.WeakKeyDictionary()
_registry_lock = threading.Lock()


@contextmanager
def session_lock(session: requests.Session) -> Generator[None]:
    """Keep a session adapter stable until its current response is consumed."""
    with _registry_lock:
        lock = _session_locks.get(session)
        if lock is None:
            lock = threading.Lock()
            _session_locks[session] = lock
    with lock:
        yield


def pin_public_host(session: requests.Session, host: str) -> None:
    """Resolve once, reject every private answer, and connect only to that result.

    Callers must hold session_lock and validate the hostname against their allowlist.
    TLS SNI and certificate checking still use the hostname, not the IP address.
    """
    prefix = f"https://{host}/"
    previous = getattr(session, "adapters", {}).get(prefix)
    session.trust_env = False
    # Only worker-owned sessions opt in. Short-lived import sessions recheck
    # every request. During the TTL connections can only reach the pinned IP.
    now = time.monotonic()
    if (isinstance(previous, _PinnedHTTPSAdapter) and getattr(session, "reuse_pin", False)
            and previous.checked_at + 60 > now):
        return
    try:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        allowed = bool(addresses) and all(
            ipaddress.ip_address(info[4][0]).is_global for info in addresses
        )
    except (OSError, ValueError) as exc:
        raise requests.RequestException("Adresse réseau du fournisseur invalide.") from exc
    if not allowed:
        raise requests.RequestException("Adresse réseau du fournisseur interdite.")

    public = [str(info[4][0]) for info in addresses]
    if isinstance(previous, _PinnedHTTPSAdapter) and previous.pool.host in public:
        previous.checked_at = now
        return
    address = next((ip for ip in public if ":" not in ip), public[0])
    adapter = _PinnedHTTPSAdapter(address, host)
    session.mount(prefix, adapter)
    session.mount(f"https://{host}:443/", adapter)
    if isinstance(previous, _PinnedHTTPSAdapter):
        previous.close()
