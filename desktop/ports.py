"""The ports the app listens on (#405, G127): the first free one of a fixed sequence, otherwise any free one.

The extension finds the app by trying the same sequence (docs/design/erweiterung-lokal.md, «Die App finden»). It lies
below 32768, outside the ranges Windows, macOS and Linux give out for outgoing connections, so a browser's own
connections rarely hold one of them.
"""
import errno
from typing import Callable, TypeVar

FIRST_PORT = 31470
PORT_COUNT = 10
PORTS = tuple(range(FIRST_PORT, FIRST_PORT + PORT_COUNT))
ANY_FREE_PORT = 0
# Windows reports a port in use as 10048 and one it reserves (Hyper-V, WSL) as 10013, elsewhere these two are errno's
WINDOWS_IN_USE, WINDOWS_RESERVED = 10048, 10013
TAKEN = frozenset({errno.EADDRINUSE, errno.EACCES, WINDOWS_IN_USE, WINDOWS_RESERVED})

Opened = TypeVar("Opened")


def taken(error: OSError) -> bool:
    """Whether binding failed because the port is not ours to take, so the next one may do."""
    return error.errno in TAKEN or getattr(error, "winerror", None) in TAKEN


def on_first_free(open_server: Callable[[int], Opened], sequence: tuple[int, ...] | None = None) -> Opened:
    """What open_server returns for the first port of the sequence it can bind, otherwise for any free port.

    Any other failure stops at once: the next port would fail the same way and hide the reason."""
    for port in PORTS if sequence is None else sequence:
        try:
            return open_server(port)
        except OSError as error:
            if not taken(error):
                raise
    return open_server(ANY_FREE_PORT)
