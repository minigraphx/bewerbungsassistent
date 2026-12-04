"""First pairing by the code in the link of «App öffnen» or «Verbinden» (#468, G137; docs/design/erweiterung-lokal.md,
«Erste Kopplung ohne Native Messaging», «Code im Link»).

1. The popup opens `bewerbungsbegleiter://oeffnen?browser=…&koppeln=<L>`; L is 32 random bytes, base64url, 43
   characters. Only the app registered for the scheme gets it: on macOS the running app through the Apple Event
   (desktop/apple_events.py), on Windows a second start that hands it over with `POST /api/app/kopplungslink` and the
   token; with no app running, the starting app keeps it. The app holds at most MAX_CODES, CODE_SECONDS each.
2. `POST /api/erweiterung/erstkopplung` {weg: "link", kennung, zufall, browser, codekennung}, codekennung =
   SHA-256("bewerbungsbegleiter-link-id:" + L), hex. The app proves it holds L: beweis = HMAC-SHA256(K,
   "bewerbungsbegleiter-link-app:<port>:<zufall>:<kennung>"), hex, K = L as UTF-8 bytes. A used code is proved until
   it expires, so a second extension gets as far as the finish and the app sees the double use.
3. `POST /api/erweiterung/erstkopplung/abschluss` {weg, kennung, geheimnis, browser, nachweis, codekennung}, nachweis =
   HMAC-SHA256(K, "bewerbungsbegleiter-link-erweiterung:<port>:<kennung>:<geheimnis>"). The answer holds bestaetigung
   and siegel = HMAC-SHA256(K, "bewerbungsbegleiter-link-bestaetigung:<port>:<kennung>:<bestaetigung>"); the key is
   derive_key(geheimnis, bestaetigung), as for every pairing.
4. The pairing stays provisional until a page of the app confirms its kennung with `kopplung/bestaetigen`, which only
   flips its state; unconfirmed it expires after PROVISIONAL_SECONDS. Provisional, hallo gives the proof alone.

<port> is the one the server listens on. Never in a log or an address: L, codekennung, nachweis, beweis, siegel,
geheimnis. The typed code (weg "code") is code_pairing.py (#470).
"""
import dataclasses
import hashlib
import hmac
import re

LINK_PATH = "/api/app/kopplungslink"
FIRST_PATH = "/api/erweiterung/erstkopplung"
FINISH_PATH = "/api/erweiterung/erstkopplung/abschluss"
WAY = "link"
LINK_CODE = re.compile(r"[A-Za-z0-9_-]{43}")
CODE_ID = re.compile(r"[0-9a-f]{64}")
MAX_CODES = 3
CODE_SECONDS = 120
PROVISIONAL_SECONDS = 120
ID_LABEL = "bewerbungsbegleiter-link-id:"
APP_LABEL = "bewerbungsbegleiter-link-app:{port}:{zufall}:{kennung}"
EXTENSION_LABEL = "bewerbungsbegleiter-link-erweiterung:{port}:{kennung}:{geheimnis}"
SEAL_LABEL = "bewerbungsbegleiter-link-bestaetigung:{port}:{kennung}:{bestaetigung}"


@dataclasses.dataclass(frozen=True)
class Used:
    """Who used a code and what came of it, kept until the code expires (once only)."""
    kennung: str
    bestaetigung: str = dataclasses.field(repr=False)
    key: str = dataclasses.field(repr=False)


@dataclasses.dataclass(frozen=True)
class LinkCode:
    code: str = dataclasses.field(repr=False)
    since: float
    used: Used | None = None


@dataclasses.dataclass(frozen=True)
class Provisional:
    """A link pairing no page has confirmed yet: hallo proves the app with it, nothing more."""
    key: str = dataclasses.field(repr=False)
    browser: str
    since: float


def code_id(code: str) -> str:
    """Names a code without telling it."""
    return hashlib.sha256((ID_LABEL + code).encode("utf-8")).hexdigest()


def _mac(code: str, message: str) -> str:
    return hmac.new(code.encode("utf-8"), message.encode("utf-8"), hashlib.sha256).hexdigest()


def app_proof(code: str, port: int, zufall: str, kennung: str) -> str:
    return _mac(code, APP_LABEL.format(port=port, zufall=zufall, kennung=kennung))


def extension_proof(code: str, port: int, kennung: str, geheimnis: str) -> str:
    return _mac(code, EXTENSION_LABEL.format(port=port, kennung=kennung, geheimnis=geheimnis))


def confirmation_seal(code: str, port: int, kennung: str, bestaetigung: str) -> str:
    return _mac(code, SEAL_LABEL.format(port=port, kennung=kennung, bestaetigung=bestaetigung))


def same(given: str, expected: str) -> bool:
    return hmac.compare_digest(given.encode("utf-8"), expected.encode("utf-8"))


def current(codes: dict[str, LinkCode], now: float) -> dict[str, LinkCode]:
    return {name: held for name, held in codes.items() if now - held.since <= CODE_SECONDS}


def with_code(codes: dict[str, LinkCode], code: str, now: float) -> dict[str, LinkCode]:
    """The codes held after this one came: a fourth pushes out the oldest. The same code again changes nothing, so
    handing it over twice never makes a used code new."""
    name, held_now = code_id(code), current(codes, now)
    if name in held_now:
        return held_now
    others = sorted(held_now.items(), key=lambda item: item[1].since)
    return {**dict(others[-(MAX_CODES - 1):]), name: LinkCode(code, now)}


def current_provisional(provisional: dict[str, Provisional], now: float) -> dict[str, Provisional]:
    return {kennung: entry for kennung, entry in provisional.items() if now - entry.since <= PROVISIONAL_SECONDS}
