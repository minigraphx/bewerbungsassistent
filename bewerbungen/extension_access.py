"""Who may speak for the browser extension on the local server (#406, G128, G129; docs/design/erweiterung-lokal.md).

Pairing, as the extension (#407) carries it out:
1. `POST /api/erweiterung/kopplung` with {kennung, geheimnis, browser} and the Origin of one of our extension ids. The
   app holds it open, at most MAX_OPEN at once and OPEN_SECONDS each.
2. A page of the app confirms the kennung with its token: `POST /api/erweiterung/kopplung/bestaetigen` {kennung}. The
   answer holds `bestaetigung`, which the page hands to the extension through its content script.
3. Both sides derive the key: HMAC-SHA256(key=geheimnis, "bewerbungsbegleiter-kopplung:" + bestaetigung), as hex.
   The app keeps only this key, never the geheimnis. Whoever caught the pairing request on a port before the app's
   (another account on this computer) knows the geheimnis but not the bestaetigung, which only the page sees.
Without Native Messaging the first pairing goes by the code in the link instead (#468, link_pairing.py): it stays
provisional until a page confirms the kennung, and then counts like any other. Or by a code the person types into
the popup (#470, code_pairing.py): a page shows it, and its pairing counts at once.

Each session:
- `POST /api/erweiterung/hallo` {kennung, zufall}: the app proves itself with
  HMAC-SHA256(key=bytes.fromhex(key), "bewerbungsbegleiter-app:<port>:" + zufall), as hex. The port is the one the
  extension asked, so a server passing the question on to the app gets a proof that does not fit its own port.
- The answer also holds `zufall_app`. Both sides derive the session key (#467): HMAC-SHA256(key=bytes.fromhex(key),
  "bewerbungsbegleiter-sitzung:<port>:<zufall>:<zufall_app>"), as hex. The app keeps it in memory for this run only,
  the newest MAX_SESSIONS per kennung.
- The extension says hallo right before each request (#475), so no request body reaches a port that has not proved
  itself just now. The request carries `X-Erweiterung: <kennung>:<tag>`, tag = HMAC-SHA256(key=bytes.fromhex(session),
  "bewerbungsbegleiter-anfrage"), and reaches only the routes in ALLOWED and hallo; the key of the pairing and the
  session never go over the line. With the header, hallo also returns `einstieg`, the app's address with a one-time
  code that starts one session of the pages.
- Every answer to a request with a valid tag carries SEAL_HEADER: HMAC-SHA256(key=bytes.fromhex(session),
  "bewerbungsbegleiter-antwort:<status>:" + body bytes). The extension believes no answer without it.
- „Trennen“ keeps a parting key, HMAC-SHA256(key=bytes.fromhex(key), "bewerbungsbegleiter-trennung"), in place of the
  key, the newest MAX_PARTED. A hallo of that kennung then gets 403 with `abschied`: HMAC-SHA256(key=parting key,
  "bewerbungsbegleiter-getrennt:<port>:<zufall>"). Only this refusal makes the extension forget its pairing, so a
  server on a freed port cannot.

The pages of the app (#408): `GET /api/erweiterung/stand` lists the pairings for Einstellungen and, for the setup, the
browsers an unpaired extension asked from in the last OPEN_SECONDS (a pairing request, or a hallo naming its browser);
`POST /api/erweiterung/trennen` {kennung} ends a pairing. Both need the token, never the extension's key.
"""
import dataclasses
import datetime
import hashlib
import hmac
import json
import logging
import os
import pathlib
import re
import secrets
import threading
import time
from typing import Any, Callable, Iterable

import code_pairing
import link_pairing
import ui_texts
from link_pairing import LinkCode, Provisional, Used

HEADER = "X-Erweiterung"
ORIGIN_PREFIX = "chrome-extension://"
HELLO_PATH = "/api/erweiterung/hallo"
PAIRING_PATH = "/api/erweiterung/kopplung"
CONFIRM_PATH = "/api/erweiterung/kopplung/bestaetigen"
STATE_PATH = "/api/erweiterung/stand"
PART_PATH = "/api/erweiterung/trennen"
ENTRY_PARAMETER = "e"
# Moved here from desktop/native_host.py: what the extension may ask of the app, on either way it reaches it
ALLOWED = frozenset({
    ("GET", "/api/suche/plan"), ("POST", "/api/suche/sichten"), ("POST", "/api/suche/treffer"),
    ("POST", "/api/suche/abschluss"), ("POST", "/api/suche/seite-lesen"), ("POST", "/api/seite/pruefen"),
    ("POST", "/api/seite/speichern"),
    ("POST", "/api/bewerben/start"), ("GET", "/api/bewerben/daten"), ("GET", "/api/bewerben/datei"),
    ("POST", "/api/bewerben/stand"), ("POST", "/api/bewerben/abgeschickt"),
    ("POST", "/api/bewerben/felder"), ("POST", "/api/bewerben/ordner"),
    ("POST", "/api/rav/start"), ("GET", "/api/rav/angaben"), ("POST", "/api/rav/eingetragen"),
    ("POST", "/api/firmen/kununu"),  # what the extension read at kununu on the person's click (#189)
    ("POST", "/api/inserate/holen"), ("POST", "/api/inserate/texte"),  # missing ad texts at the start (G37)
})
OPEN_SECONDS = 120
MAX_OPEN = 5
ENTRY_SECONDS = 120
MAX_ENTRIES = 5
BODY_LIMIT = 4096
BROWSERS = ("chrome", "edge")
KENNUNG = re.compile(r"[A-Za-z0-9_-]{16,64}")
GEHEIMNIS = re.compile(r"[A-Za-z0-9_-]{43,128}")  # 32 random bytes or more, base64url
ZUFALL = re.compile(r"[A-Za-z0-9_-]{16,128}")
KEY = re.compile(r"[0-9a-f]{64}")
PAIRING_LABEL = "bewerbungsbegleiter-kopplung:"
PROOF_LABEL = "bewerbungsbegleiter-app:{port}:{zufall}"
SESSION_LABEL = "bewerbungsbegleiter-sitzung:{port}:{zufall}:{zufall_app}"
SESSION_RANDOM_BYTES = 18
# One per request in flight (#475: each request has its own hallo); the worker sends them one after another
MAX_SESSIONS = 8
SEAL_HEADER = "X-Erweiterung-Siegel"
REQUEST_LABEL = b"bewerbungsbegleiter-anfrage"
ANSWER_LABEL = "bewerbungsbegleiter-antwort:{status}:"
PARTING_LABEL = b"bewerbungsbegleiter-trennung"
PARTED_LABEL = "bewerbungsbegleiter-getrennt:{port}:{zufall}"
# Proofs of parting kept after „Trennen“; an extension that asks after more pairings ended just keeps its own
MAX_PARTED = 16
STORE_VERSION = 1
# Compared against when the kennung is unknown, so an unknown one takes as long as a wrong key
NO_KEY = "0" * 64
TOO_MANY_OPEN = 429
# The wording the native host has used; one sentence for every refusal, so none tells which check failed
REFUSED = ui_texts.T("Diese Anfrage ist für die Erweiterung nicht erlaubt.")
UNKNOWN_FORM = ui_texts.T("Die Anfrage hat eine unbekannte Form.")
NOT_FOUND = ui_texts.T("Nicht gefunden")
log = logging.getLogger("bewerbungsbegleiter")


class Refused(Exception):
    def __init__(self, message: str, status: int, extra: dict | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.status = status
        self.extra = extra or {}  # goes out beside the message, like the proof of parting


@dataclasses.dataclass(frozen=True)
class Pending:
    geheimnis: str
    browser: str
    since: float


@dataclasses.dataclass(frozen=True)
class Seen:
    browser: str
    since: float


@dataclasses.dataclass(frozen=True)
class Pairing:
    key: str
    browser: str
    since: str


def derive_key(geheimnis: str, bestaetigung: str) -> str:
    return hmac.new(geheimnis.encode("utf-8"), (PAIRING_LABEL + bestaetigung).encode("utf-8"), hashlib.sha256).hexdigest()


def proof(key: str, port: int, zufall: str) -> str:
    message = PROOF_LABEL.format(port=port, zufall=zufall).encode("utf-8")
    return hmac.new(bytes.fromhex(key), message, hashlib.sha256).hexdigest()


def _mac(key: str, message: bytes) -> str:
    return hmac.new(bytes.fromhex(key), message, hashlib.sha256).hexdigest()


def session_key(key: str, port: int, zufall: str, zufall_app: str) -> str:
    return _mac(key, SESSION_LABEL.format(port=port, zufall=zufall, zufall_app=zufall_app).encode("utf-8"))


def request_tag(session: str) -> str:
    """What X-Erweiterung carries (#475), so the session that seals the answers never goes over the line."""
    return _mac(session, REQUEST_LABEL)


def answer_seal(session: str, status: int, body: bytes) -> str:
    return _mac(session, ANSWER_LABEL.format(status=status).encode("utf-8") + body)


def parting_key(key: str) -> str:
    """Kept after „Trennen“ instead of the key: it proves the parting and opens nothing."""
    return _mac(key, PARTING_LABEL)


def parting_proof(parting: str, port: int, zufall: str) -> str:
    return _mac(parting, PARTED_LABEL.format(port=port, zufall=zufall).encode("utf-8"))


def _field(body: Any, name: str, pattern: re.Pattern) -> str:
    value = body.get(name) if isinstance(body, dict) else None
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise Refused(UNKNOWN_FORM, 400)
    return value


def _browser(body: dict) -> str:
    value = body.get("browser")
    if value not in BROWSERS:
        raise Refused(UNKNOWN_FORM, 400)
    return value


def _way(body: Any) -> str:
    """The code in the link (#468) or the typed code (#470)."""
    way = body.get("weg") if isinstance(body, dict) else None
    if way not in (link_pairing.WAY, code_pairing.WAY):
        raise Refused(UNKNOWN_FORM, 400)
    return way


def _valid_entry(kennung: Any, entry: Any) -> bool:
    return (isinstance(kennung, str) and KENNUNG.fullmatch(kennung) is not None and isinstance(entry, dict)
            and isinstance(entry.get("schluessel"), str) and KEY.fullmatch(entry["schluessel"]) is not None
            and entry.get("browser") in BROWSERS and isinstance(entry.get("seit"), str))


def load(store: pathlib.Path) -> dict[str, Pairing]:
    """The pairings kept in the app folder; an unreadable file counts as none, so the extension pairs again."""
    try:
        data = json.loads(store.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as error:
        log.warning("Kopplungen der Erweiterung nicht lesbar (%s), sie gelten als keine", type(error).__name__)
        return {}
    kept = data.get("kopplungen") if isinstance(data, dict) else None
    if not isinstance(kept, dict):
        log.warning("Kopplungen der Erweiterung in unbekannter Form, sie gelten als keine")
        return {}
    return {kennung: Pairing(entry["schluessel"], entry["browser"], entry["seit"])
            for kennung, entry in kept.items() if _valid_entry(kennung, entry)}


def load_parted(store: pathlib.Path) -> dict[str, str]:
    """The proofs of parting kept in the same file (#475); an older file has none."""
    try:
        data = json.loads(store.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}  # load() above already says what is wrong with the file
    kept = data.get("getrennt") if isinstance(data, dict) else None
    if not isinstance(kept, dict):
        return {}
    return {kennung: parting for kennung, parting in kept.items()
            if isinstance(kennung, str) and KENNUNG.fullmatch(kennung) and isinstance(parting, str)
            and KEY.fullmatch(parting)}


def save(store: pathlib.Path, paired: dict[str, Pairing], parted: dict[str, str] | None = None) -> None:
    """Written readable by the person alone (like instanz.json), first beside the file, then put in its place."""
    data = {"version": STORE_VERSION, "kopplungen": {
        kennung: {"schluessel": pairing.key, "browser": pairing.browser, "seit": pairing.since}
        for kennung, pairing in paired.items()}, "getrennt": dict(parted or {})}
    store.parent.mkdir(parents=True, exist_ok=True)
    fresh = store.with_name(store.name + ".neu")
    fresh.unlink(missing_ok=True)
    # O_EXCL: a file or link left in its place never decides who may read the keys
    fd = os.open(fresh, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        json.dump(data, handle)
    os.replace(fresh, store)


class ExtensionAccess:
    def __init__(self, store: pathlib.Path, extension_ids: Iterable[str], version: str = "",
                 clock: Callable[[], float] = time.monotonic,
                 today: Callable[[], datetime.date] = datetime.date.today) -> None:
        self.store = store
        self.origins = frozenset(ORIGIN_PREFIX + known for known in extension_ids)
        self.version = version
        self._clock = clock
        self._today = today
        self._lock = threading.Lock()
        self._open: dict[str, Pending] = {}
        self._entries: dict[str, float] = {}
        self._seen: dict[str, Seen] = {}  # hallo without a pairing, for the setup's step 2
        # this run only, so a restart ends every session: (tag in X-Erweiterung, session that seals the answers)
        self._sessions: dict[str, tuple[tuple[str, str], ...]] = {}
        self._codes: dict[str, LinkCode] = {}  # codes from links by codekennung, in memory only (#468)
        self._provisional: dict[str, Provisional] = {}
        self._typed: code_pairing.TypedCode | None = None  # K and salt of the typed code, never the code (#470)
        self._code_ends: dict[str, code_pairing.Ended] = {}
        self._paired = load(store)
        self._parted = load_parted(store)

    def origin_allowed(self, origin: str | None, method: str) -> bool:
        """A POST of the extension names its origin; its service worker's GET carries none (#404). Then the key decides,
        and a web page cannot set the header without a preflight the server never answers."""
        if origin is None:
            return method == "GET"
        return origin in self.origins

    def open_pairing(self, body: Any) -> dict:
        kennung = _field(body, "kennung", KENNUNG)
        pending = Pending(_field(body, "geheimnis", GEHEIMNIS), _browser(body), self._clock())
        with self._lock:
            current = self._current_open()
            if kennung not in current and len(current) >= MAX_OPEN:
                raise Refused(REFUSED, TOO_MANY_OPEN)
            self._open = {**current, kennung: pending}  # asked again: the newer request counts
        return {}

    def confirm(self, body: Any) -> dict:
        """Called by a page of the app with its token: the pairing counts from now on."""
        kennung = _field(body, "kennung", KENNUNG)
        with self._lock:
            current = self._current_open()
            pending = current.get(kennung)
            # An open request first: its key needs the bestaetigung only this page sees, whoever asked with the kennung
            confirmed = self._confirm_provisional(kennung) if pending is None else None
            if confirmed is not None:
                return confirmed
            if pending is None:
                self._open = current
                raise Refused(NOT_FOUND, 404)
            bestaetigung = secrets.token_urlsafe(32)
            pairing = Pairing(derive_key(pending.geheimnis, bestaetigung), pending.browser, self._today().isoformat())
            paired = {**self._paired, kennung: pairing}
            parted = {other: kept for other, kept in self._parted.items() if other != kennung}
            save(self.store, paired, parted)
            self._paired, self._parted = paired, parted
            self._open = {other: entry for other, entry in current.items() if other != kennung}
        return {"kennung": kennung, "browser": pairing.browser, "bestaetigung": bestaetigung}

    def _confirm_provisional(self, kennung: str) -> dict | None:
        """A link pairing only flips to confirmed: no new bestaetigung, the key stays (#468). Called under the lock."""
        provisional = link_pairing.current_provisional(self._provisional, self._clock())
        found = provisional.get(kennung)
        self._provisional = provisional
        if found is None:
            return None
        paired = {**self._paired, kennung: Pairing(found.key, found.browser, self._today().isoformat())}
        parted = {other: kept for other, kept in self._parted.items() if other != kennung}
        save(self.store, paired, parted)
        self._paired, self._parted = paired, parted
        self._provisional = {other: entry for other, entry in provisional.items() if other != kennung}
        return {"kennung": kennung, "browser": found.browser}

    def hold_link_code(self, code: Any) -> None:
        """A code from the link of «App öffnen» or «Verbinden», from this start, a second one or the Apple Event."""
        if not isinstance(code, str) or not link_pairing.LINK_CODE.fullmatch(code):
            raise Refused(UNKNOWN_FORM, 400)
        with self._lock:
            self._codes = link_pairing.with_code(self._codes, code, self._clock())

    def take_link_code(self, body: Any) -> dict:
        """`POST /api/app/kopplungslink` with the token: a second start hands over the code of its link."""
        self.hold_link_code(body.get("code") if isinstance(body, dict) else None)
        return {}

    def first_pairing(self, body: Any, port: int) -> dict:
        """Step 1 of the first pairing: the proof that the app holds the code of the link or the typed code."""
        way = _way(body)
        kennung = _field(body, "kennung", KENNUNG)
        zufall = _field(body, "zufall", ZUFALL)
        _browser(body)
        if way == code_pairing.WAY:
            return self._first_by_code(port, zufall, kennung)
        name = _field(body, "codekennung", link_pairing.CODE_ID)
        with self._lock:
            self._codes = link_pairing.current(self._codes, self._clock())
            held = self._codes.get(name)
        if held is None:
            raise Refused(REFUSED, 403)
        return {"beweis": link_pairing.app_proof(held.code, port, zufall, kennung)}

    def finish_first_pairing(self, body: Any, port: int) -> dict:
        """The finish: once per code; the same kennung again with the same key gets the same answer, else double use."""
        way = _way(body)
        kennung = _field(body, "kennung", KENNUNG)
        geheimnis = _field(body, "geheimnis", GEHEIMNIS)
        browser = _browser(body)
        nachweis = _field(body, "nachweis", KEY)
        if way == code_pairing.WAY:
            return self._finish_by_code(port, kennung, geheimnis, browser, nachweis)
        name = _field(body, "codekennung", link_pairing.CODE_ID)
        with self._lock:
            codes = link_pairing.current(self._codes, self._clock())
            self._codes = codes
            held = codes.get(name)
            expected = link_pairing.extension_proof(held.code, port, kennung, geheimnis) if held else NO_KEY
            if not link_pairing.same(nachweis, expected) or held is None:
                raise Refused(REFUSED, 403)
            used = held.used
            if used is None and kennung in link_pairing.current_provisional(self._provisional, self._clock()):
                self._kennung_twice(name, kennung)
                raise Refused(REFUSED, 403)
            if used is None:
                bestaetigung = self._use(name, held, kennung, geheimnis, browser)
            elif used.kennung == kennung and link_pairing.same(derive_key(geheimnis, used.bestaetigung), used.key):
                bestaetigung = used.bestaetigung
            else:
                self._double_use(name, used)
                raise Refused(REFUSED, 403)
        return {"bestaetigung": bestaetigung,
                "siegel": link_pairing.confirmation_seal(held.code, port, kennung, bestaetigung)}

    def _use(self, name: str, held: LinkCode, kennung: str, geheimnis: str, browser: str) -> str:
        bestaetigung = secrets.token_urlsafe(32)
        key = derive_key(geheimnis, bestaetigung)
        now = self._clock()
        self._codes = {**self._codes, name: dataclasses.replace(held, used=Used(kennung, bestaetigung, key))}
        provisional = link_pairing.current_provisional(self._provisional, now)
        self._provisional = {**provisional, kennung: Provisional(key, browser, now)}
        return bestaetigung

    def _double_use(self, name: str, used: Used) -> None:
        """The code was known twice: the pairing it made goes, provisional or confirmed, and the code with it."""
        first = used.kennung
        self._provisional = {kennung: entry for kennung, entry in self._provisional.items()
                             if not (kennung == first and link_pairing.same(entry.key, used.key))}
        pairing = self._paired.get(first)
        if pairing is not None and link_pairing.same(pairing.key, used.key):
            paired = {kennung: kept for kennung, kept in self._paired.items() if kennung != first}
            save(self.store, paired, self._parted)
            self._paired = paired
            self._sessions = {kennung: kept for kennung, kept in self._sessions.items() if kennung != first}
        self._codes = {other: held for other, held in self._codes.items() if other != name}
        log.warning("Ein Code aus dem Link der Erweiterung wurde zweimal verwendet; die Kopplung damit ist aufgehoben")

    def _kennung_twice(self, name: str, kennung: str) -> None:
        """A second code for a kennung that is still provisional: the kennung goes to every port in step 1, so someone
        with another code (one a web page put in a link) could finish in its name. Neither pairing stands."""
        self._provisional = {other: entry for other, entry in self._provisional.items() if other != kennung}
        self._codes = {other: held for other, held in self._codes.items() if other != name}
        log.warning("Zwei Codes aus Links für dieselbe Erweiterung; keine der Kopplungen gilt")

    def show_code(self, body: Any = None) -> dict:
        """`POST /api/erweiterung/code` with the token (#470): a new code, the only place it stands; the old one ends."""
        code, made = code_pairing.make(self._clock())  # outside the lock: PBKDF2 takes a moment
        with self._lock:
            old = self._typed
            if old is not None:
                ended = code_pairing.state_of(old, self._clock())
                ended = code_pairing.Ended(code_pairing.REPLACED) if ended.stand == code_pairing.OPEN else ended
                self._code_ends = code_pairing.with_end(self._code_ends, old.nummer, ended)
            self._typed = made
        return {"code": code, "nummer": made.nummer}

    def _held_code(self) -> code_pairing.TypedCode | None:
        """Called under the lock: the typed code while it counts; a run-out one moves to the ended."""
        held = self._typed
        if held is not None and code_pairing.current(held, self._clock()) is None:
            self._code_ends = code_pairing.with_end(self._code_ends, held.nummer,
                                                    code_pairing.state_of(held, self._clock()))
            self._typed = held = None
        return held

    def _first_by_code(self, port: int, zufall: str, kennung: str) -> dict:
        """Step 1 with the typed code: proved until it runs out, used or not, so a double use reaches the finish."""
        with self._lock:
            held = self._held_code()
        if held is None:
            raise Refused(REFUSED, 403)
        return {"beweis": code_pairing.app_proof(held.key, port, zufall, kennung), "salz": held.salz}

    def _finish_by_code(self, port: int, kennung: str, geheimnis: str, browser: str, nachweis: str) -> dict:
        """Once: only someone who sees the screen knows the code, so the pairing counts at once, without the page."""
        with self._lock:
            held = self._held_code()
            expected = code_pairing.extension_proof(held.key, port, kennung, geheimnis) if held else NO_KEY
            if not link_pairing.same(nachweis, expected) or held is None:
                raise Refused(REFUSED, 403)
            used = held.used
            if used is None:
                bestaetigung = secrets.token_urlsafe(32)
                key = derive_key(geheimnis, bestaetigung)
                paired = {**self._paired, kennung: Pairing(key, browser, self._today().isoformat())}
                parted = {other: kept for other, kept in self._parted.items() if other != kennung}
                save(self.store, paired, parted)
                self._paired, self._parted = paired, parted
                self._typed = dataclasses.replace(held, used=Used(kennung, bestaetigung, key), browser=browser)
            elif used.kennung == kennung and link_pairing.same(derive_key(geheimnis, used.bestaetigung), used.key):
                bestaetigung = used.bestaetigung
            else:
                self._code_double_use(held, used)
                raise Refused(REFUSED, 403)
        return {"bestaetigung": bestaetigung,
                "siegel": code_pairing.confirmation_seal(held.key, port, kennung, bestaetigung)}

    def _code_double_use(self, held: code_pairing.TypedCode, used: Used) -> None:
        """The typed code was known twice: the pairing it made goes, and the code; the pages show a new one (step 18)."""
        pairing = self._paired.get(used.kennung)
        if pairing is not None and link_pairing.same(pairing.key, used.key):
            paired = {kennung: kept for kennung, kept in self._paired.items() if kennung != used.kennung}
            save(self.store, paired, self._parted)
            self._paired = paired
            self._sessions = {kennung: kept for kennung, kept in self._sessions.items() if kennung != used.kennung}
        self._code_ends = code_pairing.with_end(self._code_ends, held.nummer, code_pairing.Ended(code_pairing.TWICE))
        self._typed = None
        log.warning("Ein getippter Code für die Erweiterung wurde zweimal verwendet; die Kopplung damit ist aufgehoben")

    def authorized(self, header: str | None) -> str | None:
        """The kennung whose session of this run the header carries, or None. The key of the pairing is no session."""
        found = self.session(header)
        return found[0] if found else None

    def session(self, header: str | None) -> tuple[str, str] | None:
        """The kennung and the session whose tag the header carries; the session seals the answer (#475)."""
        kennung, separator, given = (header or "").partition(":")
        if not separator or not KENNUNG.fullmatch(kennung) or not KEY.fullmatch(given):
            return None
        with self._lock:
            known = self._sessions.get(kennung, ()) if kennung in self._paired else ()
        # Every kept session is compared, and an unknown kennung still costs one comparison
        matches = [session for tag, session in known or ((NO_KEY, NO_KEY),)
                   if secrets.compare_digest(given.encode("utf-8"), tag.encode("utf-8"))]
        return (kennung, matches[0]) if known and matches else None

    def hello(self, body: Any, port: int, caller: str | None) -> dict:
        """The app's proof for the extension's zufall, on the port it was asked on, and a new session for both."""
        kennung = _field(body, "kennung", KENNUNG)
        zufall = _field(body, "zufall", ZUFALL)
        pairing = self._paired.get(kennung)
        if pairing is None:
            with self._lock:
                self._provisional = link_pairing.current_provisional(self._provisional, self._clock())
                provisional = self._provisional.get(kennung)
            if provisional is not None and caller is None:
                # Not yet confirmed by a page (#468): the proof alone, no session, so no einstieg and no caller
                return {"beweis": proof(provisional.key, port, zufall)}
        if pairing is None and isinstance(body, dict) and body.get("browser") in BROWSERS:
            self._saw(kennung, body["browser"])
        parted = self._parted.get(kennung)
        if pairing is None and caller is None and parted is not None:
            # Only this proof lets the extension forget the pairing: a server on a freed port cannot make it (#475)
            raise Refused(REFUSED, 403, {"abschied": parting_proof(parted, port, zufall)})
        if pairing is None or (caller is not None and caller != kennung):
            raise Refused(REFUSED, 403)
        zufall_app = secrets.token_urlsafe(SESSION_RANDOM_BYTES)
        session = session_key(pairing.key, port, zufall, zufall_app)
        with self._lock:
            kept = self._sessions.get(kennung, ())[-(MAX_SESSIONS - 1):]
            self._sessions = {**self._sessions, kennung: (*kept, (request_tag(session), session))}
        return {"beweis": proof(pairing.key, port, zufall), "zufall_app": zufall_app, "version": self.version}

    def overview(self, body: Any = None) -> dict:
        """For the pages of the app: the pairings, and the browsers an unpaired extension asked from lately."""
        with self._lock:
            paired = dict(self._paired)
            codes = code_pairing.overview(self._held_code(), self._code_ends, self._clock())
            asking ={**self._current_seen(), **{kennung: Seen(entry.browser, entry.since)
                                                for kennung, entry in self._current_open().items()}}
        pairings = [{"kennung": kennung, "browser": pairing.browser, "seit": pairing.since}
                    for kennung, pairing in sorted(paired.items(), key=lambda item: item[1].since)]
        browsers = sorted({seen.browser for kennung, seen in asking.items() if kennung not in paired})
        return {"kopplungen": pairings, "anfragen": [{"browser": browser} for browser in browsers], "codes": codes}

    def remove(self, body: Any) -> dict:
        """„Trennen“ in Einstellungen: the app answers this kennung with 403, and the extension pairs again."""
        kennung = _field(body, "kennung", KENNUNG)
        with self._lock:
            if kennung not in self._paired:
                raise Refused(NOT_FOUND, 404)
            paired = {other: pairing for other, pairing in self._paired.items() if other != kennung}
            others = [(other, kept) for other, kept in self._parted.items() if other != kennung]
            parted = dict([*others[-(MAX_PARTED - 1):], (kennung, parting_key(self._paired[kennung].key))])
            save(self.store, paired, parted)
            self._paired, self._parted = paired, parted
            self._sessions = {other: kept for other, kept in self._sessions.items() if other != kennung}
        return {}

    def _saw(self, kennung: str, browser: str) -> None:
        with self._lock:
            current = self._current_seen()
            kept = dict(sorted(current.items(), key=lambda item: item[1].since)[-(MAX_OPEN - 1):]) if current else {}
            self._seen = {**{other: seen for other, seen in kept.items() if other != kennung},
                          kennung: Seen(browser, self._clock())}

    def entry_code(self) -> str:
        code = secrets.token_urlsafe(32)
        with self._lock:
            current = self._current_entries()
            kept = dict(sorted(current.items(), key=lambda item: item[1])[-(MAX_ENTRIES - 1):]) if current else {}
            self._entries = {**kept, code: self._clock()}
        return code

    def redeem(self, code: str | None) -> bool:
        """Whether the code was handed out and still holds; it holds once."""
        if not code:
            return False
        given = code.encode("utf-8")
        with self._lock:
            current = self._current_entries()
            found = [known for known in current if secrets.compare_digest(given, known.encode("utf-8"))]
            self._entries = {known: since for known, since in current.items() if known not in found}
        return bool(found)

    def _current_open(self) -> dict[str, Pending]:
        now = self._clock()
        return {kennung: entry for kennung, entry in self._open.items() if now - entry.since <= OPEN_SECONDS}

    def _current_seen(self) -> dict[str, "Seen"]:
        now = self._clock()
        return {kennung: seen for kennung, seen in self._seen.items() if now - seen.since <= OPEN_SECONDS}

    def _current_entries(self) -> dict[str, float]:
        now = self._clock()
        return {code: since for code, since in self._entries.items() if now - since <= ENTRY_SECONDS}
