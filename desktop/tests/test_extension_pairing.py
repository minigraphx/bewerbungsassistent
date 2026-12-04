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
import pathlib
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
SEAL = "X-Erweiterung-Siegel"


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
        self.sitzung = ""

    def pairing_request(self) -> dict:
        return {"kennung": self.kennung, "geheimnis": self.geheimnis, "browser": "chrome"}

    def learn(self, bestaetigung: str) -> None:
        self.key = hmac.new(self.geheimnis.encode("utf-8"), f"bewerbungsbegleiter-kopplung:{bestaetigung}".encode("utf-8"),
                            hashlib.sha256).hexdigest()

    def expected_proof(self, port: int, zufall: str) -> str:
        return hmac.new(bytes.fromhex(self.key), f"bewerbungsbegleiter-app:{port}:{zufall}".encode("utf-8"),
                        hashlib.sha256).hexdigest()

    def session_from(self, port: int, zufall: str, zufall_app: str) -> str:
        message = f"bewerbungsbegleiter-sitzung:{port}:{zufall}:{zufall_app}".encode("utf-8")
        return hmac.new(bytes.fromhex(self.key), message, hashlib.sha256).hexdigest()

    def start_session(self, port: int) -> None:
        """hallo without a header; only after the app's proof does anything derived from the key go out (#467).
        A refusal ends the pairing only when it proves the app parted from this key (#475)."""
        zufall = secrets.token_urlsafe(18)
        status, raw, _ = hello(port, self, zufall)
        body = answer(raw) if raw.startswith(b"{") else {}
        if status == 403 and hmac.compare_digest(str(body.get("abschied", "")), self.parting_proof(port, zufall)):
            self.key = ""
            raise Unproven("the app parted from this pairing")
        if status != 200 or not hmac.compare_digest(str(body.get("beweis", "")), self.expected_proof(port, zufall)):
            raise Unproven(f"no proof on port {port}")
        self.sitzung = self.session_from(port, zufall, body["zufall_app"])

    def tag(self) -> str:
        """What X-Erweiterung carries (#475): derived from the session, so the key of the seals never goes out."""
        return mac(self.sitzung, b"bewerbungsbegleiter-anfrage")

    def seal_of(self, status: int, raw: bytes) -> str:
        return mac(self.sitzung, f"bewerbungsbegleiter-antwort:{status}:".encode("utf-8") + raw)

    def parting_proof(self, port: int, zufall: str) -> str:
        parting = mac(self.key, b"bewerbungsbegleiter-trennung") if self.key else "0" * 64
        return mac(parting, f"bewerbungsbegleiter-getrennt:{port}:{zufall}".encode("utf-8"))

    def accept(self, status: int, raw: bytes, headers) -> bytes:
        """An answer counts only with the seal of this session over its status and body (#475)."""
        if not hmac.compare_digest(headers.get(SEAL, "") or "", self.seal_of(status, raw)):
            raise Unproven("an answer without the seal of this session")
        return raw

    def request(self, port: int, method: str, path: str, body=None) -> tuple[int, bytes]:
        """As the extension sends data (#475): a fresh hallo that proves the app, then the request, then the seal."""
        self.start_session(port)
        status, raw, headers = call(port, method, path, body, self.header())
        return status, self.accept(status, raw, headers)

    def header(self) -> dict:
        return {"X-Erweiterung": f"{self.kennung}:{self.tag()}", "Origin": OUR_ORIGIN}


class Unproven(Exception):
    """The extension sends nothing more and believes nothing it got: no proof, no seal, or a proof of parting."""


def mac(key_hex: str, message: bytes) -> str:
    return hmac.new(bytes.fromhex(key_hex), message, hashlib.sha256).hexdigest()


def pair(opened, extension: Extension, port: int | None = None) -> None:
    """The extension asks, the page of the app confirms with its token, the extension learns the confirmation and
    starts a session with the app."""
    status, _, _ = call(port or opened.server_address[1], "POST", PAIRING, extension.pairing_request(),
                        {"Origin": OUR_ORIGIN})
    assert status == 200
    confirmed = confirm(opened, extension.kennung)
    extension.learn(confirmed["bestaetigung"])
    extension.start_session(opened.server_address[1])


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
    extension.sitzung = extension.session_from(port, zufall, answer(raw)["zufall_app"])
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
                  f"{extension.kennung}:{extension.key}", f"{'x' * 22}:{extension.tag()}", extension.tag(),
                  f"{extension.kennung}:{extension.sitzung}",
                  f"{extension.kennung}:", ":", "ä:ö"):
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
    assert state(real) == {"kopplungen": [], "anfragen": [], "codes": []}
    first, second = Extension(), Extension()
    pair(real, first)
    pair(real, second)
    listed = state(real)["kopplungen"]
    assert sorted(entry["kennung"] for entry in listed) == sorted([first.kennung, second.kennung]), "two profiles"
    assert all(set(entry) == {"kennung", "browser", "seit"} and entry["browser"] == "chrome" for entry in listed)
    assert first.key not in json.dumps(listed)

    assert call(port, "POST", PART, {"kennung": first.kennung}, {"X-Token": real.token})[0] == 200
    assert [entry["kennung"] for entry in state(real)["kopplungen"]] == [second.kennung]
    kept = json.loads(store.read_text(encoding="utf-8"))
    assert first.kennung not in kept["kopplungen"] and first.key not in json.dumps(kept), "only its proof of parting"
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
    assert any(extension.tag().encode("utf-8") in pair_ for pair_ in compared)


def test_no_secret_reaches_the_log(real, caplog):
    caplog.set_level(logging.DEBUG, logger="bewerbungsbegleiter")
    extension = Extension()
    port = real.server_address[1]
    call(port, "POST", PAIRING, extension.pairing_request(), {"Origin": OUR_ORIGIN})
    confirmed = confirm(real, extension.kennung)
    extension.learn(confirmed["bestaetigung"])
    extension.start_session(port)
    entry = answer(hello(port, extension, "z" * 24, extension.header())[1])["einstieg"]
    code = urllib.parse.parse_qs(urllib.parse.urlsplit(entry).query)["e"][0]
    call(port, "GET", f"/?e={code}")
    call(port, *WORKS_EMPTY, {}, extension.header())
    call(port, *WORKS_EMPTY, {}, {**extension.header(), "X-Erweiterung": f"{extension.kennung}:{'0' * 64}"})

    logged = "\n".join(record.getMessage() for record in caplog.records)
    for secret in (extension.geheimnis, extension.key, extension.sitzung, extension.tag(), confirmed["bestaetigung"], code,
                   real.token):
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


# ---------- the session key (#467, HIGH 4 of the review of #465) ----------

VALUES = json.loads((pathlib.Path(__file__).resolve().parents[2] / "erweiterung" / "tests" / "kopplung-werte.json")
                    .read_text(encoding="utf-8"))


@pytest.mark.parametrize("at", VALUES["ports"], ids=lambda at: str(at["port"]))
def test_key_proof_and_session_are_those_the_extension_computes(at):
    """The same values erweiterung/tests/local-app.test.mjs checks for the extension."""
    key = extension_access.derive_key(VALUES["geheimnis"], VALUES["bestaetigung"])

    assert key == VALUES["schluessel"]
    assert extension_access.proof(key, at["port"], VALUES["zufall"]) == at["beweis"]
    assert extension_access.session_key(key, at["port"], VALUES["zufall"], VALUES["zufall_app"]) == at["sitzung"]


def test_the_header_never_carries_the_long_term_key(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]

    assert extension.sitzung != extension.key
    assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 200
    with_key = {**extension.header(), "X-Erweiterung": f"{extension.kennung}:{extension.key}"}
    assert call(port, *WORKS_EMPTY, {}, with_key)[0] == 403, "the key of the pairing no longer opens a route"
    assert hello(port, extension, "z" * 24, with_key)[0] == 403
    status, raw, _ = hello(port, extension, "z" * 24)
    assert status == 200 and extension.key not in raw.decode("utf-8")


def test_each_hallo_starts_a_session_bound_to_its_port_and_random_values(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]
    first = extension.sitzung

    extension.start_session(port)
    assert extension.sitzung != first
    assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 200
    elsewhere = {**extension.header(), "X-Erweiterung": f"{extension.kennung}:"
                 f"{extension.session_from(port + 1, 'z' * 24, 'a' * 24)}"}
    assert call(port, *WORKS_EMPTY, {}, elsewhere)[0] == 403, "a session the app never started"


def test_a_hallo_with_the_session_renews_it_and_brings_the_entry_link(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]
    zufall = secrets.token_urlsafe(18)

    status, raw, _ = hello(port, extension, zufall, extension.header())
    assert status == 200 and "einstieg" in answer(raw)
    extension.sitzung = extension.session_from(port, zufall, answer(raw)["zufall_app"])
    assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 200


def test_only_the_newest_sessions_of_a_kennung_count(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]
    oldest = extension.header()
    for _ in range(extension_access.MAX_SESSIONS):
        extension.start_session(port)

    assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 200
    assert call(port, *WORKS_EMPTY, {}, oldest)[0] == 403
    assert all(len(kept) <= extension_access.MAX_SESSIONS for kept in real.extension._sessions.values())
    assert hello(port, Extension(), "z" * 24)[0] == 403
    assert list(real.extension._sessions) == [extension.kennung], "no session for a kennung the app does not know"


def test_trennen_ends_the_sessions_of_that_pairing(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]

    assert call(port, "POST", "/api/erweiterung/trennen", {"kennung": extension.kennung}, {"X-Token": real.token})[0] == 200
    assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 403


def test_sessions_end_when_the_app_restarts(tmp_path, store, clock):
    extension = Extension()
    with running(tmp_path, store, clock) as first:
        pair(first, extension)
        assert call(first.server_address[1], *WORKS_EMPTY, {}, extension.header())[0] == 200
    old = extension.header()

    with running(tmp_path, store, clock) as restarted:
        port = restarted.server_address[1]
        assert call(port, *WORKS_EMPTY, {}, old)[0] == 403
        assert hello(port, extension, "z" * 24, old)[0] == 403
        extension.start_session(port)
        assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 200, "the pairing itself outlasts the restart"


class Catcher(http.server.ThreadingHTTPServer):
    """Another account that took the app's port after the app quit: it keeps everything and answers like an app,
    with a made-up proof ("proof") or with a refusal and a made-up proof of parting ("refuse")."""

    def __init__(self, port: int, mode: str) -> None:
        self.caught: list[tuple[str, dict, dict]] = []
        self.mode = mode
        super().__init__(("127.0.0.1", port), CatcherHandler)


class CatcherHandler(http.server.BaseHTTPRequestHandler):
    server: Catcher

    def do_POST(self) -> None:
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.caught.append((self.path, dict(self.headers.items()), body))
        refuse = self.server.mode == "refuse"
        made_up = ({"fehler": "Diese Anfrage ist für die Erweiterung nicht erlaubt.", "abschied": "ab" * 32} if refuse
                   else {"beweis": "ab" * 32, "zufall_app": "c" * 24, "version": "9.9.9", "laden": []})
        raw = json.dumps(made_up).encode("utf-8")
        self.send_response(403 if refuse else 200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header(SEAL, "cd" * 32)
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, format: str, *args) -> None:
        pass


@contextlib.contextmanager
def catching(port: int, mode: str):
    rogue = Catcher(port, mode)
    threading.Thread(target=rogue.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
    try:
        yield rogue
    finally:
        rogue.shutdown()
        rogue.server_close()


def test_a_rogue_that_takes_the_port_after_the_app_quits_sees_no_body_and_ends_no_pairing(tmp_path, store, clock):
    extension = Extension()
    port = free_port()
    with running(tmp_path, store, clock, port=port) as first:
        pair(first, extension)
        assert extension.request(port, *WORKS_EMPTY, {})[0] == 200
    key = extension.key

    for mode in ("proof", "refuse"):
        with catching(port, mode) as rogue:
            with pytest.raises(Unproven):
                extension.request(port, *WORKS_EMPTY, {"treffer": ["erfunden-475"]})
        assert [path for path, _, _ in rogue.caught] == [HELLO], f"{mode}: it hears one hallo and nothing else"
        for _, headers, body in rogue.caught:
            assert sorted(body) == ["kennung", "zufall"] and "X-Erweiterung" not in headers
        caught = json.dumps(rogue.caught)
        assert "erfunden-475" not in caught and key not in caught and extension.geheimnis not in caught
        assert extension.key == key, f"{mode}: a refusal without a proof of parting keeps the pairing"

    with running(tmp_path, store, clock) as restarted:
        assert extension.request(restarted.server_address[1], *WORKS_EMPTY, {})[0] == 200


# ---------- sealed answers and a proof of parting (#475) ----------

def part(opened, kennung: str) -> None:
    status, _, _ = call(opened.server_address[1], "POST", "/api/erweiterung/trennen", {"kennung": kennung},
                        {"X-Token": opened.token})
    assert status == 200


@pytest.mark.parametrize("at", VALUES["ports"], ids=lambda at: str(at["port"]))
def test_tag_seal_and_parting_are_those_the_extension_computes(at):
    """The same values erweiterung/tests/local-app.test.mjs checks for the extension."""
    reply = VALUES["antwort"]
    assert extension_access.request_tag(at["sitzung"]) == at["anfrage"]
    assert extension_access.answer_seal(at["sitzung"], reply["status"], reply["inhalt"].encode("utf-8")) == at["siegel"]
    assert extension_access.parting_key(VALUES["schluessel"]) == VALUES["trennung"]
    assert extension_access.parting_proof(VALUES["trennung"], at["port"], VALUES["zufall"]) == at["abschied"]


def test_every_answer_to_a_session_carries_its_seal_and_a_forged_one_fails(real):
    extension = Extension()
    pair(real, extension)
    port = real.server_address[1]

    status, raw, headers = call(port, *WORKS_EMPTY, {}, extension.header())
    assert status == 200 and extension.accept(status, raw, headers) == raw
    forged = json.dumps({"laden": [{"id": "erfunden"}]}).encode("utf-8")
    for seal in ("", headers[SEAL], mac("0" * 64, b"bewerbungsbegleiter-antwort:200:" + forged)):
        with pytest.raises(Unproven):
            extension.accept(200, forged, {SEAL: seal})
    with pytest.raises(Unproven):
        extension.accept(403, raw, headers)

    for reply in (hello(port, extension, "z" * 24, extension.header()), call(port, "POST", "/api/kuerzungen", {},
                                                                             extension.header())):
        extension.accept(*reply)
    assert call(port, "POST", "/api/kuerzungen", {}, extension.header())[0] == 403, "still only the allowed routes"
    assert SEAL not in hello(port, extension, "z" * 24)[2], "without a session there is nothing to seal with"
    refused = call(port, *WORKS_EMPTY, {}, {**extension.header(), "X-Erweiterung": f"{extension.kennung}:{'0' * 64}"})
    assert refused[0] == 403 and SEAL not in refused[2]


def test_trennen_leaves_a_proof_of_parting_that_only_the_paired_extension_can_check(tmp_path, store, clock):
    extension, stranger = Extension(), Extension()
    with running(tmp_path, store, clock) as opened:
        port = opened.server_address[1]
        pair(opened, extension)
        part(opened, extension.kennung)
        zufall = secrets.token_urlsafe(18)
        status, raw, _ = hello(port, extension, zufall)
        assert status == 403 and answer(raw)["abschied"] == extension.parting_proof(port, zufall)
        assert answer(raw)["abschied"] != extension.parting_proof(port + 1, zufall), "bound to its port"
        assert "abschied" not in answer(hello(port, stranger, zufall)[1]), "a kennung the app never paired"
        assert extension.key not in store.read_text(encoding="utf-8")

    with running(tmp_path, store, clock) as restarted:
        with pytest.raises(Unproven, match="parted"):
            extension.start_session(restarted.server_address[1])
        assert extension.key == "", "kept in the app folder, so it still ends the pairing after a restart"


def test_pairing_again_ends_the_proof_of_parting(real, store):
    extension = Extension()
    pair(real, extension)
    part(real, extension.kennung)
    extension.geheimnis = secrets.token_urlsafe(32)
    pair(real, extension)

    assert extension.kennung not in json.loads(store.read_text(encoding="utf-8")).get("getrennt", {})
    assert extension.request(real.server_address[1], *WORKS_EMPTY, {})[0] == 200


def test_only_the_newest_proofs_of_parting_are_kept(real, store):
    for _ in range(extension_access.MAX_PARTED + 2):
        extension = Extension()
        pair(real, extension)
        part(real, extension.kennung)

    kept = json.loads(store.read_text(encoding="utf-8"))["getrennt"]
    assert len(kept) == extension_access.MAX_PARTED and extension.kennung in kept
