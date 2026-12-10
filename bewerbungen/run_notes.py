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
# Notes that count ads or searches left for later (#556): with these alone no search of the portal failed
COUNTED = ("spaeter", "ohne-text", "nicht-geladen", "seite-spaeter", "ausgelassen")
# Counted notes whose ads never reached the app (#577): nothing stores them, so only the same window brings them back.
# «ohne-text» is not one: those ads are stored and get their text later (G37). «seite-spaeter» and «ausgelassen» come
# only from further sites, which search without a window; they are here so that the rule stays one rule.
LEFT_BEHIND = ("spaeter", "nicht-geladen", "seite-spaeter", "ausgelassen")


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


def search_failed(portal: Mapping) -> bool:
    """Whether a search of the portal failed: its own problem text, a reason code, or a note that counts nothing."""
    notes = portal.get(KEY)
    noted = notes if isinstance(notes, list) else []
    return bool(portal.get("problem") or portal.get("grund")
                or any(not isinstance(item, dict) or item.get("code") not in COUNTED for item in noted))


def left_ads_behind(portal: Mapping) -> bool:
    """Whether the portal's run left ads that the app never got, which the next run must catch up (#577)."""
    notes = portal.get(KEY)
    return isinstance(notes, list) and any(isinstance(item, dict) and item.get("code") in LEFT_BEHIND for item in notes)


NOT_SEARCHED = "nicht_gesucht"
SET_ASIDE = "ausgesetzt"
QUERIES = "abfragen"


def not_searched(raw: Mapping) -> bool:
    """Whether the extension's summary of a portal says it was not searched, by the popup's rule (#558, as levelOf in
    erweiterung/lib/progress.js, #528): a problem, no hit and no search that ran to its end. A portal set aside stopped
    on purpose; an older extension sends no list of searches, so nothing tells."""
    notes = raw.get(KEY)
    problem = bool(raw.get("problem") or raw.get("grund") or (isinstance(notes, list) and notes))
    queries = raw.get(QUERIES)
    return problem and not raw.get(SET_ASIDE) and not raw.get("treffer") and isinstance(queries, list) and not queries


def checked(raw: list) -> list[dict]:
    """The notes to store, each once, in the order they came, at most MAX_NOTES."""
    notes: list[dict] = []
    for item in raw:
        note = _note(item)
        if note not in notes:
            notes.append(note)
    return notes[:MAX_NOTES]
