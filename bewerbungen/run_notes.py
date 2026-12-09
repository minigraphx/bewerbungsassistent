"""A portal's run notes as codes (#547): what the extension's run noted, checked before the app stores it.

The extension reports `notizen`, a list of {code, values}, instead of German text (erweiterung/lib/run-notes.js);
the pages word each code in the app language (seiten/portal-status.js). Known codes keep only the values they need,
in their type and length; anything else becomes the unknown code, so no raw text of the extension is stored.
"""
from collections.abc import Mapping

KEY = "notizen"
UNKNOWN = "unbekannt"
MAX_NOTES = 30
MAX_COUNT = 100_000
MAX_VALUE = 100
MIN_STATUS, MAX_STATUS = 100, 599

_COUNT = ("anzahl",)
_TERM = ("wert",)
# The values each code may carry; a code without values carries none
CODES: Mapping[str, tuple[str, ...]] = {
    "abgebrochen": (), "rueckfall": (), "aeltere-app": (), UNKNOWN: (), "ausgesetzt": (), "nichts-gefunden": (),
    "ohne-begriffe": (), "zugriff-fehlt": (), "anmeldung": (), "pruefung": (),
    "beruf-unbekannt": _TERM, "ort-unbekannt": _TERM, "status": ("status",), "weiterleitung": ("host",),
    "spaeter": _COUNT, "ohne-text": _COUNT, "nicht-geladen": _COUNT, "seite-spaeter": _COUNT,
    "ausgelassen": (*_COUNT, "hoechstens"),
}


def _number(value, low: int, high: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def _value(name: str, value):
    """The value as stored, or None when it is not what the code needs."""
    if name == "status":
        return value if _number(value, MIN_STATUS, MAX_STATUS) else None
    if name in ("anzahl", "hoechstens"):
        return value if _number(value, 0, MAX_COUNT) else None
    return " ".join(value.split())[:MAX_VALUE] if isinstance(value, str) else None


def _note(raw) -> dict:
    code = raw.get("code") if isinstance(raw, dict) else None
    if not isinstance(code, str) or code not in CODES:
        return {"code": UNKNOWN}
    values = {name: _value(name, raw.get(name)) for name in CODES[code]}
    return {"code": code, **{name: value for name, value in values.items() if value is not None}}


def checked(raw: list) -> list[dict]:
    """The notes to store, each once, in the order they came, at most MAX_NOTES."""
    notes: list[dict] = []
    for item in raw:
        note = _note(item)
        if note not in notes:
            notes.append(note)
    return notes[:MAX_NOTES]
