"""The app listens on the first free port of a fixed sequence, otherwise on any free one (#405, G127).

The extension finds the app by trying these ports. Tests use a sequence of ports they found free themselves, so a
running app on this computer does not change the outcome; they bind 127.0.0.1 only and close every socket.
"""
import contextlib
import errno
import json
import socket

import pytest

import ports
import server
import settings
import start

OCCUPIED = 3


@contextlib.contextmanager
def listening(count: int):
    """Sockets that listen on free ports of 127.0.0.1, as another program would, closed afterwards."""
    sockets = []
    try:
        for _ in range(count):
            held = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sockets.append(held)
            held.bind(("127.0.0.1", 0))
            held.listen()
        yield tuple(held.getsockname()[1] for held in sockets)
    finally:
        for held in sockets:
            held.close()


def a_free_port() -> int:
    with listening(1) as (port,):
        return port


def started_app(monkeypatch, tmp_path, sequence: tuple[int, ...]) -> tuple[int, int]:
    """Starts the app as the desktop does, on the given sequence; returns its port and the port in its instance file."""
    paths = settings.Paths(tmp_path / "app")
    seen = {}

    def stopped(self, poll_interval=0.5):
        seen["port"] = self.server_address[1]
        seen["instance"] = json.loads(paths.instance.read_text(encoding="utf-8"))["port"]
        raise KeyboardInterrupt

    monkeypatch.setattr(ports, "PORTS", sequence)
    monkeypatch.setattr(start, "prepare_extension", lambda paths: None)
    monkeypatch.setattr(start, "adopt_claude_entry", lambda config, command: None)
    monkeypatch.setattr(start, "_apply_build_defaults", lambda defaults: None)
    monkeypatch.setattr(start, "register_link", lambda: None)
    monkeypatch.setattr(server.Server, "serve_forever", stopped)

    assert start.serve(paths, None, open_browser=False) == 0
    assert not paths.instance.exists(), "the instance file goes with the app"
    return seen["port"], seen["instance"]


def test_the_sequence_is_ten_ports_below_the_ranges_systems_give_out():
    assert ports.PORTS == tuple(range(31470, 31480))
    assert max(ports.PORTS) < 32768, "Linux gives out ports from 32768, Windows and macOS from 49152"


def test_the_app_takes_the_next_free_port_when_the_first_ones_are_taken(monkeypatch, tmp_path):
    spare = a_free_port()
    with listening(OCCUPIED) as taken:
        port, written = started_app(monkeypatch, tmp_path, (*taken, spare, a_free_port()))

    assert port == spare
    assert written == spare, "a second start finds the app on the port it took"


def test_the_app_takes_any_free_port_when_the_whole_sequence_is_taken(monkeypatch, tmp_path):
    with listening(OCCUPIED) as taken:
        port, written = started_app(monkeypatch, tmp_path, taken)

    assert port not in taken and port > 0
    assert written == port


def test_the_app_takes_the_first_port_of_the_sequence_when_it_is_free(monkeypatch, tmp_path):
    first, second = a_free_port(), a_free_port()
    port, written = started_app(monkeypatch, tmp_path, (first, second))

    assert (port, written) == (first, first)


@pytest.mark.parametrize("code", [errno.EADDRINUSE, errno.EACCES, 10048, 10013])
def test_a_port_in_use_or_reserved_counts_as_taken(code):
    # 10048 and 10013 are what Windows reports for a port in use and for one it reserves
    tried = []

    def open_server(port):
        tried.append(port)
        if port:
            raise OSError(code, "taken")
        return "server"

    assert ports.on_first_free(open_server, (31470, 31471)) == "server"
    assert tried == [31470, 31471, ports.ANY_FREE_PORT]


def test_another_failure_is_not_hidden_by_trying_the_next_port():
    tried = []

    def open_server(port):
        tried.append(port)
        raise OSError(errno.EADDRNOTAVAIL, "no such address")

    with pytest.raises(OSError):
        ports.on_first_free(open_server, (31470, 31471))
    assert tried == [31470]


def test_on_windows_the_server_does_not_share_a_port_another_program_listens_on(monkeypatch, tmp_path):
    # Windows lets SO_REUSEADDR bind a port in use; there the server asks for the port alone. SO_KEEPALIVE stands
    # in for SO_EXCLUSIVEADDRUSE, which this system does not have.
    import app
    monkeypatch.setattr(socket, "SO_EXCLUSIVEADDRUSE", socket.SO_KEEPALIVE, raising=False)
    data = tmp_path / "daten"
    data.mkdir()
    opened = app.erstelle_server(data)
    try:
        assert opened.socket.getsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE) != 0
        assert opened.socket.getsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR) == 0
    finally:
        opened.server_close()


def test_elsewhere_a_restart_can_take_its_port_again_at_once(tmp_path):
    import app
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        pytest.skip("Windows asks for the port alone")
    data = tmp_path / "daten"
    data.mkdir()
    opened = app.erstelle_server(data)
    try:
        assert opened.socket.getsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR) != 0
    finally:
        opened.server_close()
