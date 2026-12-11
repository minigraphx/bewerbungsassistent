"""Lokaler HTTP-Server des Bewerbungsbegleiters: nur 127.0.0.1, Token pro Start, Host-Prüfung gegen
DNS-Rebinding, Content-Security-Policy ohne Inline-Skripte.

Routen sind Funktionen `(kontext, parameter, body) -> Antwort`. Alle `/api/`-Routen brauchen das Token:
GET als Parameter `t`, POST als Header `X-Token` mit JSON-Body. Eine Seite (HTML) enthält es und geht nur mit Sitzung
hinaus: Der Link mit dem Token (`entry_url`) setzt das Cookie, denn den Port erreichen auch andere Konten des Rechners.
Die Browser-Erweiterung hat einen eigenen Weg mit dem Header `X-Erweiterung` (extension_access.py, #406).
"""
import contextlib
import dataclasses
import http.cookies
import json
import logging
import mimetypes
import pathlib
import re
import secrets
import socket
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable, ContextManager

import code_pairing
import extension_access
import link_pairing
import page_translation
import translation_catalog
import ui_texts
from extension_access import ExtensionAccess

FIRST_PAIRING_PATHS = (link_pairing.FIRST_PATH, link_pairing.FINISH_PATH)

SEITEN = pathlib.Path(__file__).resolve().parent / "seiten"
MAX_BODY = 2 * 1024 * 1024
MAX_DISCARD = 64 * 1024 * 1024  # a larger request is cut off, its answer may get lost
DISCARD_CHUNK = 64 * 1024
FRAMING = "frame-ancestors 'self'"
CSP = ("default-src 'self'; img-src 'self' blob: data:; frame-src 'self' blob:; object-src 'self'; "
       f"style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'; {FRAMING}")
# A page may bring its own policy as meta tag (the template with hashes); it then replaces the default one.
EIGENE_CSP = re.compile(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)">')
log = logging.getLogger("bewerbungsbegleiter")


SESSION_COOKIE = "bewerbungsbegleiter-{port}"  # cookies do not tell ports apart
SESSION_DAYS = 30  # the session ends with the app anyway; this keeps it across a restart of the browser
# The sentence is a T so the catalog has it; page_translation says the page in the app language (#416).
LOCKED_TEXT = ui_texts.T("Diese Seite öffnet sich nur über die App. Bitte den Bewerbungsbegleiter über sein "
                         "Programmsymbol öffnen, auch wenn er schon läuft.")
PAGE_LOCKED = ("<!doctype html><html lang=\"de-CH\"><head><meta charset=\"utf-8\"><title>Bewerbungsbegleiter</title>"
               "<link rel=\"stylesheet\" href=\"/stil.css\"></head><body><main class=\"einrichtung\"><h1>Bewerbungsbegleiter</h1>"
               f"<p>{LOCKED_TEXT}</p></main></body></html>")
# Messages of the server itself, said in the app language by _fehler
NOT_FOUND = ui_texts.T("Nicht gefunden")
UNKNOWN_HOST = ui_texts.T("Unbekannter Host")
INVALID_TOKEN = ui_texts.T("Ungültiges Token")
JSON_EXPECTED = ui_texts.T("Erwartet application/json")
INVALID_JSON = ui_texts.T("Ungültiges JSON")
INTERNAL_ERROR = ui_texts.T("Interner Fehler, Details in der Konsole")


UNSAFE_IN_HEADER = re.compile(r"[^A-Za-z0-9._ -]")
# A query can carry the token or a one-time code; the log keeps only the path
QUERY_IN_LOG = re.compile(r"\?[^\s\"]*")
NO_BODY = object()


class NichtGefunden(KeyError):
    pass


class ActionError(ValueError):
    """A 400 whose answer also names what the page can do about it, such as opening the window „KI einrichten“."""

    def __init__(self, message: str, action: str) -> None:
        super().__init__(message)
        self.action = action


class StatusError(Exception):
    """A message for the person with a status of its own: a failure that is not about the values sent, so the page
    does not tie it to a field (G97, #350)."""

    def __init__(self, message: str, status: int) -> None:
        super().__init__(message)
        self.status = status


@dataclasses.dataclass(frozen=True)
class Antwort:
    status: int
    typ: str
    inhalt: bytes
    kopf: tuple[tuple[str, str], ...] = ()
    # The value of a JSON answer: the handler says its T messages in the app language before it goes out (#415).
    wert: Any = dataclasses.field(default=None, compare=False, repr=False)


def _json(wert: Any) -> bytes:
    return json.dumps(wert, ensure_ascii=False).encode("utf-8")


def json_antwort(wert: Any, status: int = HTTPStatus.OK) -> Antwort:
    return Antwort(status, "application/json; charset=utf-8", _json(wert), wert=wert)


def message_of(error: Exception, keyed: bool = False) -> str:
    """What an error says to the person. A T stays a T, so _fehler can say it in the app language; otherwise the text
    as before: str() of the error, of its first argument for a KeyError, whose own str() would quote it. Routes that
    pass an error on in another one keep its T through this too."""
    first = error.args[0] if error.args else None
    if isinstance(first, ui_texts.T):
        return first
    return str(first) if keyed and error.args else str(error)


def _header_name(name: str) -> str:
    """Own files can have any name; a header only takes plain characters and must not end early."""
    return UNSAFE_IN_HEADER.sub("_", name)


def datei_antwort(pfad: pathlib.Path, typ: str | None = None) -> Antwort:
    if not pfad.is_file():
        raise NichtGefunden(ui_texts.T("{datei} nicht gefunden", datei=pfad.name))
    return Antwort(HTTPStatus.OK, typ or mimetypes.guess_type(pfad.name)[0] or "application/octet-stream",
                   pfad.read_bytes(), (("Content-Disposition", f'inline; filename="{_header_name(pfad.name)}"'),))


Route = Callable[[Any, dict[str, str], Any], Antwort]
Activity = Callable[[str], ContextManager[Any]]


def access_route(act: Callable[[Any], dict]) -> Route:
    """A route around one step of the extension's access; its refusals keep their status."""
    def route(kontext: Any, parameter: dict, body: Any) -> Antwort:
        try:
            return json_antwort(act(body))
        except extension_access.Refused as refused:
            if refused.extra:
                return json_antwort({"fehler": refused.message, **refused.extra}, refused.status)
            raise StatusError(refused.message, refused.status) from None
    return route


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 32  # a browser opens several connections at once

    def __init__(self, kontext: Any, routen_get: dict[str, Route], routen_post: dict[str, Route],
                 seiten: dict[str, str], port: int = 0, grenzen: dict[str, int] | None = None,
                 hidden_links: Callable[[Any], tuple[str, ...]] | None = None, activity: Activity | None = None,
                 stand_ins: dict[str, tuple[str, str]] | None = None, extension: ExtensionAccess | None = None) -> None:
        self.kontext = kontext
        self.routen_get = routen_get
        self.seiten = seiten  # Pfad -> Dateiname in seiten/
        self.grenzen = dict(grenzen or {})  # Pfad -> grösste Anfrage, wo MAX_BODY nicht reicht
        # The extension's way in (#406): without it, a request with X-Erweiterung gets 403
        self.extension = extension
        self.routen_post = routen_post
        if extension is not None:
            self.routen_get = {**routen_get, extension_access.STATE_PATH: access_route(extension.overview)}
            self.routen_post = {**routen_post, extension_access.CONFIRM_PATH: access_route(extension.confirm),
                                extension_access.PART_PATH: access_route(extension.remove),
                                link_pairing.LINK_PATH: access_route(extension.take_link_code),
                                code_pairing.CODE_PATH: access_route(extension.show_code)}
            self.grenzen = {**self.grenzen, **{path: extension_access.BODY_LIMIT for path in
                                               (extension_access.HELLO_PATH, extension_access.PAIRING_PATH,
                                                extension_access.CONFIRM_PATH, extension_access.PART_PATH,
                                                link_pairing.LINK_PATH, code_pairing.CODE_PATH,
                                                *FIRST_PAIRING_PATHS)}}
        # links in the fixed menu of the pages to pages that are switched off, asked per request of the current
        # data folder, so a change in the settings shows on the next page without a restart (#598)
        self._hidden_links = hidden_links or (lambda kontext: ())
        # page -> (route it needs, file shown while that route is missing); decided per request, since the
        # desktop app and its tests register routes after the server is built (#308)
        self.stand_ins = dict(stand_ins or {})
        self.activity = activity or (lambda path: contextlib.nullcontext())  # the desktop app watches for open pages (G36)
        self.token = secrets.token_urlsafe(32)
        self.session = secrets.token_urlsafe(32)
        super().__init__(("127.0.0.1", port), Handler)

    @property
    def hidden_links(self) -> tuple[str, ...]:
        return self._hidden_links(self.kontext)

    def server_bind(self) -> None:
        # #405: with a fixed port, Windows would let SO_REUSEADDR bind a port another program listens on, so there the
        # server asks for the port alone; elsewhere SO_REUSEADDR only lets a restart take its port again at once.
        exclusive = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
        if exclusive is not None:
            self.allow_reuse_address = False
            self.socket.setsockopt(socket.SOL_SOCKET, exclusive, 1)
        super().server_bind()

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.server_address[1]}/"

    @property
    def entry_url(self) -> str:
        """The address to open: other accounts on this computer reach the port too, so a page needs proof."""
        return f"{self.url}?t={self.token}"


class Handler(BaseHTTPRequestHandler):
    server: Server
    # The session of the extension's request being answered (#475): its answer goes out sealed, whatever it says
    _seal_with: str | None = None

    def _senden(self, antwort: Antwort) -> None:
        seal, self._seal_with = self._seal_with, None
        self.send_response(antwort.status)
        if seal is not None:
            self.send_header(extension_access.SEAL_HEADER,
                             extension_access.answer_seal(seal, antwort.status, antwort.inhalt))
        self.send_header("Content-Type", antwort.typ)
        self.send_header("Content-Length", str(len(antwort.inhalt)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if not any(name == "Content-Security-Policy" for name, _ in antwort.kopf):
            self.send_header("Content-Security-Policy", CSP)
        for name, wert in antwort.kopf:
            self.send_header(name, wert)
        self.end_headers()
        self.wfile.write(antwort.inhalt)

    def _language(self) -> str:
        """The app language of the data folder this server serves; it answers the extension's requests too."""
        return ui_texts.sprache(self.server.kontext)

    def _fehler(self, status: int, meldung: str, action: str | None = None) -> None:
        text = ui_texts.uebersetze(meldung, self._language())
        self._senden(json_antwort({"fehler": text, **({"aktion": action} if action else {})}, status))

    def _in_language(self, antwort: Antwort) -> Antwort:
        """A JSON answer with its T messages in the app language; in German it goes out as the route encoded it."""
        language = self._language()
        if antwort.wert is None or language == ui_texts.GERMAN:
            return antwort
        return dataclasses.replace(antwort, inhalt=_json(ui_texts.translate_marked(antwort.wert, language)))

    def _host_erlaubt(self) -> bool:
        port = self.server.server_address[1]
        return self.headers.get("Host", "") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def _token_gueltig(self, token: str | None) -> bool:
        # Als Bytes vergleichen: compare_digest wirft sonst bei Nicht-ASCII-Zeichen einen TypeError
        return token is not None and secrets.compare_digest(token.encode("utf-8"), self.server.token.encode("utf-8"))

    def _seite(self, datei: str) -> Antwort:
        pfad = SEITEN / datei
        if pfad.suffix == ".html":
            html = pfad.read_text(encoding="utf-8").replace("__TOKEN__", self.server.token)
            for link in self.server.hidden_links:
                html = html.replace(link, "")
            html = page_translation.translate(html, ui_texts.sprache(self.server.kontext))
            eigene = EIGENE_CSP.search(html)
            # frame-ancestors only counts in the header, a meta tag cannot carry it
            kopf = (("Content-Security-Policy", f"{eigene.group(1)}; {FRAMING}"),) if eigene else ()
            return Antwort(HTTPStatus.OK, "text/html; charset=utf-8", html.encode("utf-8"), kopf)
        return datei_antwort(pfad)

    def _translation_script(self, query: str) -> Antwort:
        """The catalog of one language for the scripts of a page (#414); like texte.js it holds nothing personal."""
        language = dict(urllib.parse.parse_qsl(query)).get("sprache")
        if language not in translation_catalog.LANGUAGES:
            raise NichtGefunden(NOT_FOUND)
        return Antwort(HTTPStatus.OK, "text/javascript; charset=utf-8",
                       translation_catalog.script(language).encode("utf-8"))

    def _page_file(self, path: str) -> str:
        needed = self.server.stand_ins.get(path)
        if needed and needed[0] not in self.server.routen_get:
            return needed[1]
        return self.server.seiten[path]

    def _session_cookie_name(self) -> str:
        return SESSION_COOKIE.format(port=self.server.server_address[1])

    def _has_session(self) -> bool:
        try:
            morsel = http.cookies.SimpleCookie(self.headers.get("Cookie", "")).get(self._session_cookie_name())
        except http.cookies.CookieError:
            return False
        return morsel is not None and secrets.compare_digest(morsel.value.encode("utf-8"),
                                                             self.server.session.encode("utf-8"))

    def _page_with_proof(self, teile: urllib.parse.SplitResult) -> Antwort:
        """A page holds the token. It goes out with the session; the link with the token starts the session."""
        datei = self._page_file(teile.path)
        if not datei.endswith(".html"):
            return self._seite(datei)
        query = urllib.parse.parse_qsl(teile.query, keep_blank_values=True)
        proofs = ("t", extension_access.ENTRY_PARAMETER)
        if self._token_gueltig(dict(query).get("t")) or self._entry_redeemed(dict(query).get(proofs[1])):
            rest = urllib.parse.urlencode([(key, value) for key, value in query if key not in proofs])
            cookie = (f"{self._session_cookie_name()}={self.server.session}; Path=/; HttpOnly; SameSite=Lax; "
                      f"Max-Age={SESSION_DAYS * 24 * 3600}")
            return Antwort(HTTPStatus.SEE_OTHER, "text/plain; charset=utf-8", b"",
                           (("Location", teile.path + (f"?{rest}" if rest else "")), ("Set-Cookie", cookie)))
        if self._has_session():
            return self._seite(datei)
        locked = page_translation.translate(PAGE_LOCKED, self._language())
        return Antwort(HTTPStatus.FORBIDDEN, "text/html; charset=utf-8", locked.encode("utf-8"))

    def _entry_redeemed(self, code: str | None) -> bool:
        """The extension's link holds a one-time code instead of the token (#406)."""
        return self.server.extension is not None and self.server.extension.redeem(code)

    def _for_extension(self, path: str) -> bool:
        return (self.headers.get(extension_access.HEADER) is not None
                or path in (extension_access.HELLO_PATH, extension_access.PAIRING_PATH, *FIRST_PAIRING_PATHS))

    def _refuse_extension(self) -> None:
        self._fehler(HTTPStatus.FORBIDDEN, extension_access.REFUSED)

    def _extension_request(self, teile: urllib.parse.SplitResult) -> None:
        """The extension's way in: its origin and its key, never the token or a cookie, and only the routes it needs."""
        access, method, path = self.server.extension, self.command, teile.path
        header = self.headers.get(extension_access.HEADER)
        self._seal_with = None
        if access is None or not access.origin_allowed(self.headers.get("Origin"), method):
            return self._refuse_extension()
        if (method, path) == ("POST", extension_access.PAIRING_PATH):
            if header is not None:
                return self._refuse_extension()
            return self._extension_body_route(path, access_route(access.open_pairing))
        if path in FIRST_PAIRING_PATHS:
            return self._first_pairing(method, path, header)
        found = access.session(header) if header is not None else None
        if header is not None and found is None:
            return self._refuse_extension()
        caller = found[0] if found else None
        self._seal_with = found[1] if found else None
        if (method, path) == ("POST", extension_access.HELLO_PATH):
            return self._extension_body_route(path, access_route(lambda body: self._hello(body, caller)))
        if caller is None or (method, path) not in extension_access.ALLOWED:
            return self._refuse_extension()
        route = (self.server.routen_get if method == "GET" else self.server.routen_post).get(path)
        if route is None:
            return self._fehler(HTTPStatus.NOT_FOUND, NOT_FOUND)
        if method == "POST":
            return self._extension_body_route(path, route, self._parameters(teile))
        self._ausfuehren(route, self._parameters(teile), None)

    def _extension_body_route(self, path: str, route: Route, parameter: dict | None = None) -> None:
        body = self._json_body(path)
        if body is not NO_BODY:
            self._ausfuehren(route, parameter or {}, body)

    def _first_pairing(self, method: str, path: str, header: str | None) -> None:
        """The first pairing by the code in the link (#468): before any key, so never with X-Erweiterung."""
        access, port = self.server.extension, self.server.server_address[1]
        if method != "POST" or header is not None:
            return self._refuse_extension()
        act = access.first_pairing if path == link_pairing.FIRST_PATH else access.finish_first_pairing
        self._extension_body_route(path, access_route(lambda body: act(body, port)))

    def _hello(self, body: Any, caller: str | None) -> dict:
        access = self.server.extension
        proved = access.hello(body, self.server.server_address[1], caller)
        if "zufall_app" not in proved:
            return proved  # a provisional link pairing (#468): the proof alone, nothing that starts a session
        # The popup speaks the app's language (#409); only a proved app tells it
        answer = {**proved, "app": self.server.url, "sprache": ui_texts.sprache(self.server.kontext)}
        if caller is None:
            return answer
        return {**answer, "einstieg": f"{self.server.url}?{extension_access.ENTRY_PARAMETER}={access.entry_code()}"}

    @staticmethod
    def _parameters(teile: urllib.parse.SplitResult) -> dict:
        """Query parameters for a route of the extension; a token in them proves nothing on this way."""
        return {k: v[-1] for k, v in urllib.parse.parse_qs(teile.query).items() if k != "t"}

    def do_GET(self) -> None:
        if not self._host_erlaubt():
            return self._fehler(HTTPStatus.FORBIDDEN, UNKNOWN_HOST)
        teile = urllib.parse.urlsplit(self.path)
        if self._for_extension(teile.path):
            return self._extension_request(teile)
        if teile.path in self.server.seiten:
            return self._senden(self._page_with_proof(teile))
        if teile.path == page_translation.SCRIPT_PATH:
            return self._run_route(lambda kontext, parameter, body: self._translation_script(teile.query), {}, None)
        route = self.server.routen_get.get(teile.path)
        if route is None:
            return self._fehler(HTTPStatus.NOT_FOUND, NOT_FOUND)
        parameter = {k: v[-1] for k, v in urllib.parse.parse_qs(teile.query).items()}
        if not self._token_gueltig(parameter.pop("t", None)):
            return self._fehler(HTTPStatus.FORBIDDEN, INVALID_TOKEN)
        self._ausfuehren(route, parameter, None)

    def do_POST(self) -> None:
        if not self._host_erlaubt():
            return self._fehler(HTTPStatus.FORBIDDEN, UNKNOWN_HOST)
        teile = urllib.parse.urlsplit(self.path)
        if self._for_extension(teile.path):
            return self._extension_request(teile)
        route = self.server.routen_post.get(teile.path)
        if route is None:
            return self._fehler(HTTPStatus.NOT_FOUND, NOT_FOUND)
        if not self._token_gueltig(self.headers.get("X-Token")):
            return self._fehler(HTTPStatus.FORBIDDEN, INVALID_TOKEN)
        body = self._json_body(teile.path)
        if body is NO_BODY:
            return None
        parameter = {k: v[-1] for k, v in urllib.parse.parse_qs(teile.query).items()}
        self._ausfuehren(route, parameter, body)

    def _json_body(self, path: str) -> Any:
        """The JSON body of a POST, or NO_BODY once the error has gone out."""
        if self.headers.get_content_type() != "application/json":
            self._fehler(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, JSON_EXPECTED)
            return NO_BODY
        try:
            laenge = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            laenge = -1
        grenze = self.server.grenzen.get(path, MAX_BODY)
        if not 0 < laenge <= grenze:
            self._discard_body(laenge)
            self._fehler(HTTPStatus.BAD_REQUEST, ui_texts.T("Anfrage leer oder grösser als {grenze} Bytes", grenze=grenze))
            return NO_BODY
        try:
            return json.loads(self.rfile.read(laenge))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._fehler(HTTPStatus.BAD_REQUEST, INVALID_JSON)
            return NO_BODY

    def _discard_body(self, length: int) -> None:
        """Read what the browser is still sending; if it cannot finish, it never sees the answer."""
        remaining = min(length, MAX_DISCARD)
        while remaining > 0:
            chunk = self.rfile.read(min(remaining, DISCARD_CHUNK))
            if not chunk:
                break
            remaining -= len(chunk)
        self.close_connection = True

    def _ausfuehren(self, route: Route, parameter: dict, body: Any) -> None:
        with self.server.activity(urllib.parse.urlsplit(self.path).path):
            self._run_route(route, parameter, body)

    def _run_route(self, route: Route, parameter: dict, body: Any) -> None:
        try:
            antwort = route(self.server.kontext, parameter, body)
        except KeyError as fehler:  # NichtGefunden among them
            return self._fehler(HTTPStatus.NOT_FOUND, message_of(fehler, keyed=True))
        except ValueError as fehler:
            return self._fehler(HTTPStatus.BAD_REQUEST, message_of(fehler), getattr(fehler, "action", None))
        except StatusError as fehler:
            return self._fehler(fehler.status, message_of(fehler))
        except Exception:
            log.exception("Fehler bei %s %s", self.command, urllib.parse.urlsplit(self.path).path)
            return self._fehler(HTTPStatus.INTERNAL_SERVER_ERROR, INTERNAL_ERROR)
        self._senden(self._in_language(antwort))

    def log_message(self, format: str, *args) -> None:
        log.debug(format, *(QUERY_IN_LOG.sub("?…", arg) if isinstance(arg, str) else arg for arg in args))


def pflicht(parameter: dict, name: str) -> str:
    wert = parameter.get(name)
    if not wert:
        raise ValueError(ui_texts.T("Parameter {name} fehlt", name=name))
    return wert
