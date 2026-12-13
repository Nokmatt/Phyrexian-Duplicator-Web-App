"""Pin allowed HTTPS hosts to validated public addresses against DNS rebinding."""

from __future__ import annotations

import ipaddress
import socket
import threading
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
    try:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        allowed = bool(addresses) and all(
            ipaddress.ip_address(info[4][0]).is_global for info in addresses
        )
    except (OSError, ValueError) as exc:
        raise requests.RequestException("Adresse réseau du fournisseur invalide.") from exc
    if not allowed:
        raise requests.RequestException("Adresse réseau du fournisseur interdite.")

    prefix = f"https://{host}/"
    adapters = getattr(session, "adapters", {})
    previous = adapters.get(prefix)
    session.trust_env = False
    session.mount(prefix, _PinnedHTTPSAdapter(str(addresses[0][4][0]), host))
    if isinstance(previous, _PinnedHTTPSAdapter):
        previous.close()
