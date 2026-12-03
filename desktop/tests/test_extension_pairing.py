"""The extension talks to the app over its local server (#406, G128, G129; docs/design/erweiterung-lokal.md).

Pairing, the app's proof, the routes X-Erweiterung reaches, the one-time entry link, and a rogue server on another
fixed port that catches the pairing request. Extension ids, secrets and data are invented.
"""
import contextlib
import hashlib
import hmac
import http.client
import http.server
import json
import logging
import os
import secrets
import socket
import stat
import sys
import threading
import urllib.parse

import pytest

import app
import extension_access
import native_host
import ports
import server
import settings
import start

OUR_ID = "abcdefghijklmnopabcdefghijklmnop"
OTHER_ID = "ponmlkjihgfedcbaponmlkjihgfedcba"
OUR_ORIGIN = f"chrome-extension://{OUR_ID}"
HELLO, PAIRING, CONFIRM = "/api/erweiterung/hallo", "/api/erweiterung/kopplung", "/api/erweiterung/kopplung/bestaetigen"
WORKS_EMPTY = ("POST", "/api/inserate/holen")  # an ALLOWED route that answers 200 in an empty data folder


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def store(tmp_path):
    return tmp_path / "app" / "erweiterungen.json"


@contextlib.contextmanager
def running(tmp_path, store, clock, port: int = 0):
    data = tmp_path / "daten"
    data.mkdir(exist_ok=True)
    access = extension_access.ExtensionAccess(store, (OUR_ID,), clock=clock, version="9.9.9")
    opened = app.erstelle_server(data, port=port, extension=access)
    threading.Thread(target=opened.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
    try:
        yield opened
    finally:
        opened.shutdown()
        opened.server_close()


@pytest.fixture
def real(tmp_path, store, clock):
    with running(tmp_path, store, clock) as opened:
        yield opened


def call(port: int, method: str, path: str, body=None, headers: dict | None = None):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    data = None if body is None else json.dumps(body).encode("utf-8")
    sent = {"Host": f"127.0.0.1:{port}", **({"Content-Type": "application/json"} if data is not None else {}),
            **(headers or {})}
    try:
        connection.request(method, path, body=data, headers=sent)
        response = connection.getresponse()
        raw = response.read()
        return response.status, raw, response.headers
    finally:
        connection.close()


def answer(raw: bytes) -> dict:
    return json.loads(raw)


class Extension:
    """The extension's side as the design describes it (#407 builds it): what a test needs to pair and to talk."""

    def __init__(self) -> None:
        self.kennung = secrets.token_urlsafe(16)
        self.geheimnis = secrets.token_urlsafe(32)
        self.key = ""

    def pairing_request(self) -> dict:
        return {"kennung": self.kennung, "geheimnis": self.geheimnis, "browser": "chrome"}

    def learn(self, bestaetigung: str) -> None:
        self.key = hmac.new(self.geheimnis.encode("utf-8"), f"bewerbungsbegleiter-kopplung:{bestaetigung}".encode("utf-8"),
                            hashlib.sha256).hexdigest()

    def expected_proof(self, port: int, zufall: str) -> str:
        return hmac.new(bytes.fromhex(self.key), f"bewerbungsbegleiter-app:{port}:{zufall}".encode("utf-8"),
                        hashlib.sha256).hexdigest()

    def header(self) -> dict:
        return {"X-Erweiterung": f"{self.kennung}:{self.key}", "Origin": OUR_ORIGIN}


def pair(opened, extension: Extension, port: int | None = None) -> None:
    """The extension asks, the page of the app confirms with its token, the extension learns the confirmation."""
    status, _, _ = call(port or opened.server_address[1], "POST", PAIRING, extension.pairing_request(),
                        {"Origin": OUR_ORIGIN})
    assert status == 200
    confirmed = confirm(opened, extension.kennung)
    extension.learn(confirmed["bestaetigung"])


def confirm(opened, kennung: str) -> dict:
    status, raw, _ = call(opened.server_address[1], "POST", CONFIRM, {"kennung": kennung}, {"X-Token": opened.token})
    assert status == 200, raw
    return answer(raw)


def hello(port: int, extension: Extension, zufall: str, headers: dict | None = None):
    return call(port, "POST", HELLO, {"kennung": extension.kennung, "zufall": zufall},
                {"Origin": OUR_ORIGIN, **(headers or {})})


def test_a_paired_extension_gets_the_apps_proof_and_reaches_its_routes(real):
    extension = Extension()
    port = real.server_address[1]
    assert hello(port, extension, "z" * 24)[0] == 403, "unknown before the pairing"
    call(port, "POST", PAIRING, extension.pairing_request(), {"Origin": OUR_ORIGIN})
    assert hello(port, extension, "z" * 24)[0] == 403, "open, but not confirmed by a page of the app"

    confirmed = confirm(real, extension.kennung)
    extension.learn(confirmed["bestaetigung"])
    assert confirmed["browser"] == "chrome" and extension.geheimnis not in json.dumps(confirmed)

    zufall = secrets.token_urlsafe(24)
    status, raw, _ = hello(port, extension, zufall)
    assert status == 200
    assert hmac.compare_digest(answer(raw)["beweis"], extension.expected_proof(port, zufall))
    assert answer(raw)["version"] == "9.9.9" and "einstieg" not in answer(raw)
    assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 200


def test_the_proved_app_names_its_language_for_the_popup(real, monkeypatch):
    """#409: the popup speaks the app's language; while the switch of #95 is off that is German."""
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]

    assert answer(hello(port, extension, "z" * 24)[1])["sprache"] == "de"
    monkeypatch.setattr(server.ui_texts, "sprache", lambda k: "fr")
    assert answer(hello(port, extension, "z" * 24)[1])["sprache"] == "fr"
    assert "sprache" not in answer(hello(port, Extension(), "z" * 24)[1]), "nothing for an extension the app does not know"


def test_the_pairing_needs_one_of_the_apps_extension_origins(real):
    port = real.server_address[1]
    for origin in (f"chrome-extension://{OTHER_ID}", "https://example.ch", "null", f"{OUR_ORIGIN}.example.ch", None):
        headers = {"Origin": origin} if origin else {}
        assert call(port, "POST", PAIRING, Extension().pairing_request(), headers)[0] == 403, origin
        assert call(port, "POST", HELLO, {"kennung": "k" * 22, "zufall": "z" * 24}, headers)[0] == 403, origin


@pytest.mark.parametrize("body", [{}, {"kennung": "kurz", "geheimnis": "g" * 43, "browser": "chrome"},
                                  {"kennung": "k" * 22, "geheimnis": "zu-kurz", "browser": "chrome"},
                                  {"kennung": "k" * 22, "geheimnis": "g" * 43, "browser": "firefox"},
                                  {"kennung": "k" * 22 + "/", "geheimnis": "g" * 43, "browser": "edge"}])
def test_a_pairing_of_an_unknown_form_is_refused(real, body):
    assert call(real.server_address[1], "POST", PAIRING, body, {"Origin": OUR_ORIGIN})[0] == 400


def test_a_wrong_origin_or_secret_gives_403(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]
    right = extension.header()

    assert call(port, *WORKS_EMPTY, {}, right)[0] == 200
    assert call(port, *WORKS_EMPTY, {}, {**right, "Origin": f"chrome-extension://{OTHER_ID}"})[0] == 403
    assert call(port, *WORKS_EMPTY, {}, {**right, "Origin": "https://example.ch"})[0] == 403
    assert call(port, *WORKS_EMPTY, {}, {"X-Erweiterung": right["X-Erweiterung"]})[0] == 403, "a POST names its origin"
    for wrong in (f"{extension.kennung}:{'0' * 64}", f"{extension.kennung}:{extension.geheimnis}",
                  f"{'x' * 22}:{extension.key}", extension.key, f"{extension.kennung}:", ":", "ä:ö"):
        assert call(port, *WORKS_EMPTY, {}, {**right, "X-Erweiterung": wrong})[0] == 403, wrong
    # A service worker's GET carries no Origin (#404); then the secret decides
    assert call(port, "GET", "/api/suche/plan", None, {"X-Erweiterung": right["X-Erweiterung"]})[0] != 403
    assert call(port, "GET", "/api/suche/plan", None, {"X-Erweiterung": f"{extension.kennung}:{'0' * 64}"})[0] == 403


def test_x_erweiterung_reaches_exactly_the_allowed_routes_and_hallo(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]
    reached = {(method, path) for method, routes in (("GET", real.routen_get), ("POST", real.routen_post))
               for path in routes if call(port, method, path, {} if method == "POST" else None,
                                          extension.header())[0] != 403}
    reached |= {("POST", HELLO)} if hello(port, extension, "z" * 24, extension.header())[0] == 200 else set()

    assert reached == {*extension_access.ALLOWED, ("POST", HELLO)}
    assert extension_access.ALLOWED is native_host.ALLOWED, "one list, moved from the host to the server"
    for page in ("/", "/treffer", "/einstellungen"):
        assert call(port, "GET", page, None, extension.header())[0] == 403
    assert call(port, "POST", CONFIRM, {"kennung": extension.kennung}, {**extension.header(), "X-Token": real.token})[0] == 403
    assert call(port, "POST", PAIRING, Extension().pairing_request(), extension.header())[0] == 403


def test_a_cookie_is_never_proof_on_the_extensions_routes(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]
    status, _, headers = call(port, "GET", f"/?t={real.token}")
    assert status == 303
    cookie = headers["Set-Cookie"].split(";")[0]

    assert call(port, "GET", "/", None, {"Cookie": cookie})[0] == 200, "the cookie still opens the pages"
    assert call(port, *WORKS_EMPTY, {}, {"Cookie": cookie, "Origin": OUR_ORIGIN})[0] == 403
    assert call(port, *WORKS_EMPTY, {}, {"Cookie": cookie, **extension.header(),
                                         "X-Erweiterung": f"{extension.kennung}:{'0' * 64}"})[0] == 403
    assert call(port, "GET", "/api/suche/plan", None, {"Cookie": cookie})[0] == 403
    assert hello(port, Extension(), "z" * 24, {"Cookie": cookie})[0] == 403


def test_the_entry_link_carries_a_one_time_code_not_the_token(real, clock):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]

    status, raw, _ = hello(port, extension, "z" * 24, extension.header())
    entry = answer(raw)["einstieg"]
    assert status == 200 and real.token not in raw.decode("utf-8")
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(entry).query)
    assert set(query) == {"e"} and entry.startswith(real.url)

    first, _, headers = call(port, "GET", urllib.parse.urlsplit(entry)._replace(scheme="", netloc="").geturl())
    assert first == 303 and "Set-Cookie" in headers and "e=" not in headers["Location"]
    again, _, _ = call(port, "GET", f"/?e={query['e'][0]}")
    assert again == 403, "the code starts one session only"

    late = answer(hello(port, extension, "z" * 24, extension.header())[1])["einstieg"]
    clock.now += extension_access.ENTRY_SECONDS + 1
    assert call(port, "GET", f"/?{urllib.parse.urlsplit(late).query}")[0] == 403
    assert hello(port, extension, "z" * 24, {"X-Erweiterung": f"{extension.kennung}:{'0' * 64}"})[0] == 403


def test_an_open_pairing_lasts_two_minutes_and_at_most_five_are_open(real, clock):
    port = real.server_address[1]
    late = Extension()
    call(port, "POST", PAIRING, late.pairing_request(), {"Origin": OUR_ORIGIN})
    clock.now += extension_access.OPEN_SECONDS + 1
    assert call(port, "POST", CONFIRM, {"kennung": late.kennung}, {"X-Token": real.token})[0] == 404

    waiting = [Extension() for _ in range(extension_access.MAX_OPEN)]
    for extension in waiting:
        assert call(port, "POST", PAIRING, extension.pairing_request(), {"Origin": OUR_ORIGIN})[0] == 200
    assert call(port, "POST", PAIRING, Extension().pairing_request(), {"Origin": OUR_ORIGIN})[0] == 429
    assert call(port, "POST", CONFIRM, {"kennung": "n" * 22}, {"X-Token": real.token})[0] == 404
    assert call(port, "POST", CONFIRM, {"kennung": waiting[0].kennung}, {"X-Token": "falsch"})[0] == 403


def test_the_pairing_is_kept_for_the_person_alone_and_without_the_secret(tmp_path, store, clock):
    extension = Extension()
    with running(tmp_path, store, clock) as opened:
        pair(opened, extension)
    text = store.read_text(encoding="utf-8")
    assert extension.geheimnis not in text, "only the key derived with the page's confirmation is kept"
    if sys.platform != "win32":
        assert stat.S_IMODE(os.stat(store).st_mode) == 0o600

    with running(tmp_path, store, clock) as restarted:
        port = restarted.server_address[1]
        assert hmac.compare_digest(answer(hello(port, extension, "y" * 24)[1])["beweis"],
                                   extension.expected_proof(port, "y" * 24)), "the pairing outlasts a restart"

    store.write_text("{kaputt", encoding="utf-8")
    with running(tmp_path, store, clock) as broken:
        assert hello(broken.server_address[1], extension, "y" * 24)[0] == 403


STATE, PART = "/api/erweiterung/stand", "/api/erweiterung/trennen"


def state(opened) -> dict:
    status, raw, _ = call(opened.server_address[1], "GET", f"{STATE}?t={opened.token}")
    assert status == 200, raw
    return answer(raw)


def test_settings_list_each_pairing_and_trennen_ends_it(real, store):
    port = real.server_address[1]
    assert state(real) == {"kopplungen": [], "anfragen": []}
    first, second = Extension(), Extension()
    pair(real, first)
    pair(real, second)
    listed = state(real)["kopplungen"]
    assert sorted(entry["kennung"] for entry in listed) == sorted([first.kennung, second.kennung]), "two profiles"
    assert all(set(entry) == {"kennung", "browser", "seit"} and entry["browser"] == "chrome" for entry in listed)
    assert first.key not in json.dumps(listed)

    assert call(port, "POST", PART, {"kennung": first.kennung}, {"X-Token": real.token})[0] == 200
    assert [entry["kennung"] for entry in state(real)["kopplungen"]] == [second.kennung]
    assert first.kennung not in store.read_text(encoding="utf-8")
    assert hello(port, first, "z" * 24, first.header())[0] == 403, "the extension then pairs again"
    assert call(port, *WORKS_EMPTY, {}, second.header())[0] == 200
    assert call(port, "POST", PART, {"kennung": first.kennung}, {"X-Token": real.token})[0] == 404


def test_only_a_page_of_the_app_reads_or_ends_the_pairings(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]
    assert call(port, "GET", STATE)[0] == 403
    assert call(port, "GET", STATE, headers=extension.header())[0] == 403
    assert call(port, "POST", PART, {"kennung": extension.kennung}, {"X-Token": "falsch"})[0] == 403
    assert call(port, "POST", PART, {"kennung": extension.kennung}, extension.header())[0] == 403
    assert [entry["kennung"] for entry in state(real)["kopplungen"]] == [extension.kennung]


def test_the_setup_hears_of_an_extension_that_is_not_paired_and_its_browser(real, clock):
    """Step 2 of «Sichtbare Schritte»: an extension in another browser says hallo without a key; its browser shows."""
    port = real.server_address[1]
    elsewhere = Extension()
    status, _, _ = call(port, "POST", HELLO, {"kennung": elsewhere.kennung, "zufall": "z" * 24, "browser": "edge"},
                        {"Origin": OUR_ORIGIN})
    assert status == 403
    assert state(real)["anfragen"] == [{"browser": "edge"}]
    call(port, "POST", HELLO, {"kennung": Extension().kennung, "zufall": "z" * 24, "browser": "<b>Firefox</b>"},
         {"Origin": OUR_ORIGIN})
    assert state(real)["anfragen"] == [{"browser": "edge"}], "only a browser the extension exists for"

    here = Extension()
    call(port, "POST", PAIRING, here.pairing_request(), {"Origin": OUR_ORIGIN})
    assert state(real)["anfragen"] == [{"browser": "chrome"}, {"browser": "edge"}]
    confirm(real, here.kennung)
    assert state(real)["anfragen"] == [{"browser": "edge"}], "a paired extension asks no more"
    clock.now += extension_access.OPEN_SECONDS + 1
    assert state(real)["anfragen"] == []

    for _ in range(extension_access.MAX_OPEN + 3):
        call(port, "POST", HELLO, {"kennung": Extension().kennung, "zufall": "z" * 24, "browser": "chrome"},
             {"Origin": OUR_ORIGIN})
    assert len(real.extension._seen) == extension_access.MAX_OPEN


def test_secrets_are_compared_in_constant_time(real, monkeypatch):
    extension = Extension()
    pair(real, extension)
    compared = []
    original = secrets.compare_digest

    def spy(left, right):
        compared.append((left, right))
        return original(left, right)

    monkeypatch.setattr(extension_access.secrets, "compare_digest", spy)
    assert call(real.server_address[1], *WORKS_EMPTY, {}, extension.header())[0] == 200
    assert any(extension.key.encode("utf-8") in pair_ for pair_ in compared)


def test_no_secret_reaches_the_log(real, caplog):
    caplog.set_level(logging.DEBUG, logger="bewerbungsbegleiter")
    extension = Extension()
    port = real.server_address[1]
    call(port, "POST", PAIRING, extension.pairing_request(), {"Origin": OUR_ORIGIN})
    confirmed = confirm(real, extension.kennung)
    extension.learn(confirmed["bestaetigung"])
    entry = answer(hello(port, extension, "z" * 24, extension.header())[1])["einstieg"]
    code = urllib.parse.parse_qs(urllib.parse.urlsplit(entry).query)["e"][0]
    call(port, "GET", f"/?e={code}")
    call(port, *WORKS_EMPTY, {}, {**extension.header(), "X-Erweiterung": f"{extension.kennung}:{'0' * 64}"})

    logged = "\n".join(record.getMessage() for record in caplog.records)
    for secret in (extension.geheimnis, extension.key, confirmed["bestaetigung"], code, real.token):
        assert secret not in logged


class Rogue(http.server.ThreadingHTTPServer):
    """Another account on a fixed port before the app: it keeps what reaches it and passes it on to the real app."""

    def __init__(self, port: int, real_port: int) -> None:
        self.caught: list[tuple[str, dict, dict]] = []
        self.real_port = real_port
        super().__init__(("127.0.0.1", port), RogueHandler)


class RogueHandler(http.server.BaseHTTPRequestHandler):
    server: Rogue

    def do_POST(self) -> None:
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        headers = {name: value for name, value in self.headers.items() if name.lower() not in ("host", "content-length")}
        self.server.caught.append((self.path, headers, body))
        status, raw, _ = call(self.server.real_port, "POST", self.path, body, headers)
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, format: str, *args) -> None:
        pass


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def test_a_rogue_server_on_another_fixed_port_cannot_reuse_the_pairing_it_caught(tmp_path, store, clock):
    rogue_port, real_port = free_port(), free_port()
    rogue = Rogue(rogue_port, real_port)
    threading.Thread(target=rogue.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
    data = tmp_path / "daten"
    data.mkdir()
    access = extension_access.ExtensionAccess(store, (OUR_ID,), clock=clock)
    opened = ports.on_first_free(lambda port: app.erstelle_server(data, port=port, extension=access),
                                 (rogue_port, real_port))
    threading.Thread(target=opened.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
    try:
        assert opened.server_address[1] == real_port, "the rogue holds the first port, the app takes the next"
        extension = Extension()
        # The extension's first pairing request reaches the rogue, which hands it on to the real app at once
        pair(opened, extension, port=rogue_port)
        path, headers, caught = rogue.caught[0]
        assert path == PAIRING and caught["geheimnis"] == extension.geheimnis

        # What it caught does not open the real app, nor anything the rogue can make of it without the page
        for guess in (caught["geheimnis"], hmac.new(caught["geheimnis"].encode(), b"bewerbungsbegleiter-kopplung:",
                                                    hashlib.sha256).hexdigest()):
            stolen = {"Origin": OUR_ORIGIN, "X-Erweiterung": f"{caught['kennung']}:{guess}"}
            assert call(real_port, *WORKS_EMPTY, {}, stolen)[0] == 403
            assert call(real_port, "POST", HELLO, {"kennung": caught["kennung"], "zufall": "z" * 24}, stolen)[0] == 403

        # Passing the extension's question on to the app gets a proof for the app's port, not for the rogue's
        zufall = secrets.token_urlsafe(24)
        status, raw, _ = hello(rogue_port, extension, zufall)
        assert status == 200
        assert not hmac.compare_digest(answer(raw)["beweis"], extension.expected_proof(rogue_port, zufall))
        assert all(extension.key not in json.dumps(entry) for entry in rogue.caught), "the key never went its way"

        # The real app proves itself on its own port and serves the paired extension
        status, raw, _ = hello(real_port, extension, zufall)
        assert hmac.compare_digest(answer(raw)["beweis"], extension.expected_proof(real_port, zufall))
        assert call(real_port, *WORKS_EMPTY, {}, extension.header())[0] == 200
    finally:
        for running_server in (opened, rogue):
            running_server.shutdown()
            running_server.server_close()


def test_the_desktop_app_keeps_its_pairings_in_its_folder_for_its_own_extensions(monkeypatch, tmp_path):
    import native_messaging
    paths = settings.Paths(tmp_path / "app")
    seen = {}

    def stopped(self, poll_interval=0.5):
        seen["access"] = self.extension
        raise KeyboardInterrupt

    monkeypatch.setattr(ports, "PORTS", (free_port(),))
    monkeypatch.setattr(start, "prepare_extension", lambda paths: None)
    monkeypatch.setattr(start, "adopt_claude_entry", lambda config, command: None)
    monkeypatch.setattr(start, "_apply_build_defaults", lambda defaults: None)
    monkeypatch.setattr(start, "register_link", lambda: None)
    monkeypatch.setattr(server.Server, "serve_forever", stopped)

    assert start.serve(paths, None, open_browser=False) == 0
    assert seen["access"].store == paths.extensions == paths.app_dir / "erweiterungen.json"
    assert seen["access"].origins == frozenset(f"chrome-extension://{known}" for known in native_messaging.EXTENSION_IDS)
