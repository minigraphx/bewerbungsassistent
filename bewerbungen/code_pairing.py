"""First pairing by the code the person types into the extension's popup (#470, G137; docs/design/erweiterung-lokal.md,
«Erste Kopplung ohne Native Messaging», «Code zum Eintippen»).

1. A page of the app asks with its token: `POST /api/erweiterung/code` answers {code, nummer}. The code is CODE_LENGTH
   characters from ALPHABET, drawn with `secrets.choice`; this answer is the only place it stands. The app keeps only
   K = PBKDF2-HMAC-SHA256(code as ASCII, SALT_LABEL + salz, ROUNDS, 32 bytes) and salz, 16 random bytes, in memory.
   Only one code counts at a time, for CODE_SECONDS and once; a new one ends the old one. `nummer` names a code
   without telling it, so a page can read its state in `GET /api/erweiterung/stand` (`codes`).
2. `POST /api/erweiterung/erstkopplung` {weg: "code", kennung, zufall, browser}: beweis = HMAC-SHA256(K,
   "bewerbungsbegleiter-code-app:<port>:<zufall>:<kennung>"), hex, and salz, hex, so the extension can derive K.
   A used code is proved until it expires, so a second extension gets as far as the finish and the app sees the
   double use.
3. `POST /api/erweiterung/erstkopplung/abschluss` {weg, kennung, geheimnis, browser, nachweis}, nachweis =
   HMAC-SHA256(K, "bewerbungsbegleiter-code-erweiterung:<port>:<kennung>:<geheimnis>"). The answer holds bestaetigung
   and siegel = HMAC-SHA256(K, "bewerbungsbegleiter-code-bestaetigung:<port>:<kennung>:<bestaetigung>"); the key is
   derive_key(geheimnis, bestaetigung). Only someone who sees the screen knows the code, so the pairing counts at once.

Failed attempts are not counted: a counter would let any program burn the person's code. Never in a log or an address:
the code, K, nachweis, beweis, siegel, geheimnis.
"""
import dataclasses
import hashlib
import hmac
import secrets

from link_pairing import Used

CODE_PATH = "/api/erweiterung/code"
WAY = "code"
ALPHABET = "23456789ACDEFGHJKMNPQRTVWXY"  # no 0, O, 1, I, L, B, S, Z or U
CODE_LENGTH = 10
CODE_SECONDS = 600
ROUNDS = 600_000  # OWASP's figure for PBKDF2-HMAC-SHA256
SALT_LABEL = b"bewerbungsbegleiter-code:v1:"
SALT_BYTES = 16
KEY_BYTES = 32
# Ended codes whose state a page may still ask for: its box says what became of its code
KEPT_ENDS = 8
APP_LABEL = "bewerbungsbegleiter-code-app:{port}:{zufall}:{kennung}"
EXTENSION_LABEL = "bewerbungsbegleiter-code-erweiterung:{port}:{kennung}:{geheimnis}"
SEAL_LABEL = "bewerbungsbegleiter-code-bestaetigung:{port}:{kennung}:{bestaetigung}"
# What a page reads about its code
OPEN, CONNECTED, EXPIRED, TWICE, REPLACED = "offen", "verbunden", "abgelaufen", "doppelt", "ersetzt"


@dataclasses.dataclass(frozen=True)
class TypedCode:
    """What the app keeps of the code it showed: K and the salt, never the code."""
    nummer: str
    key: bytes = dataclasses.field(repr=False)
    salz: str
    since: float
    used: Used | None = None
    browser: str = ""


@dataclasses.dataclass(frozen=True)
class Ended:
    stand: str
    browser: str = ""


def new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


def derive(code: str, salz: str) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", code.encode("ascii"), SALT_LABEL + bytes.fromhex(salz), ROUNDS, KEY_BYTES)


def make(now: float) -> tuple[str, TypedCode]:
    """A new code and what the app keeps of it. Deriving K takes a moment: call it outside any lock."""
    code, salz = new_code(), secrets.token_hex(SALT_BYTES)
    return code, TypedCode(secrets.token_hex(8), derive(code, salz), salz, now)


def _mac(key: bytes, message: str) -> str:
    return hmac.new(key, message.encode("utf-8"), hashlib.sha256).hexdigest()


def app_proof(key: bytes, port: int, zufall: str, kennung: str) -> str:
    return _mac(key, APP_LABEL.format(port=port, zufall=zufall, kennung=kennung))


def extension_proof(key: bytes, port: int, kennung: str, geheimnis: str) -> str:
    return _mac(key, EXTENSION_LABEL.format(port=port, kennung=kennung, geheimnis=geheimnis))


def confirmation_seal(key: bytes, port: int, kennung: str, bestaetigung: str) -> str:
    return _mac(key, SEAL_LABEL.format(port=port, kennung=kennung, bestaetigung=bestaetigung))


def current(held: TypedCode | None, now: float) -> TypedCode | None:
    return held if held is not None and now - held.since <= CODE_SECONDS else None


def state_of(held: TypedCode, now: float) -> Ended:
    """The state of the code that counts last: used, open or run out."""
    if held.used is not None:
        return Ended(CONNECTED, held.browser)
    return Ended(OPEN) if current(held, now) else Ended(EXPIRED)


def with_end(ends: dict[str, Ended], nummer: str, ended: Ended) -> dict[str, Ended]:
    kept = [(other, entry) for other, entry in ends.items() if other != nummer][-(KEPT_ENDS - 1):]
    return {**dict(kept), nummer: ended}


def overview(held: TypedCode | None, ends: dict[str, Ended], now: float) -> list[dict]:
    """For the pages: the state of each code they may show, never the code."""
    states = {**ends, **({held.nummer: state_of(held, now)} if held else {})}
    return [{"nummer": nummer, "stand": ended.stand, **({"browser": ended.browser} if ended.browser else {})}
            for nummer, ended in states.items()]
