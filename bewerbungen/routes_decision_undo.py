"""«Rückgängig» after a decision on Stellen: Merken, «Nicht jetzt» or «Passt nicht» (#588, G152).

The routes of a decision keep the hit before and after it in `k.cache` under a token, which their answer carries as
`rueckgaengig`; the record ends with the app, as the line on the page ends with its next render. The undo puts the
hit back exactly, its state and the day of its decision, so it lands in its tab and week group again, but only while
it is still stored as the decision left it; else 409.

Undoing Merken also removes the application Merken created (Andy, 11.12.2026), the way deleting one does (#516): drafts
of its files and of the register before and after, its folder moved to `.entwuerfe/geloescht/`. Only while it is
untouched: the register entry as Merken wrote it, not sent, and its folder holding nothing but Merken's stelle.md
with the same bytes. Otherwise the hit stays saved and the answer says `geaendert`. An application Merken only
attached the hit to (#517) is never touched. Neither the extension nor Claude reach the route.
"""
import dataclasses
import hashlib
import pathlib
import secrets
from http import HTTPStatus

import unterlagen
from ablage import ORDNER as DRAFTS
from entry_removal import is_sent
from hits import Hits
from place_notices import NO_UNDO
from routes_delete import KEPT_FOLDERS, draft_folder
from server import StatusError, json_antwort
from ui_texts import T

UNDO_KEY = "rueckgaengig"  # the token in the answer of a decision
CACHE_PREFIX = "entscheid:"
AD_FILE = "stelle.md"
MAX_HELD = 50


class _Touched(Exception):
    """The application is no longer as Merken left it."""


@dataclasses.dataclass(frozen=True)
class Decision:
    before: dict
    after: dict
    entry: dict | None = None  # the application Merken created, as it wrote it; None for the other decisions
    ad_hash: str | None = None  # the bytes of the stelle.md Merken wrote


def _hash(path: pathlib.Path) -> str | None:
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None


def _remember(k, record: Decision) -> str:
    """The page offers «Rückgängig» only until its next render, so the oldest records may go once there are many."""
    for key in [key for key in list(k.cache) if key.startswith(CACHE_PREFIX)][:-MAX_HELD + 1]:
        k.cache.pop(key, None)
    token = secrets.token_hex(8)
    k.cache[CACHE_PREFIX + token] = record
    return token


def remember_move(k, before: dict, after: dict) -> str:
    """The token for undoing «Nicht jetzt», «Passt nicht» or Zurückholen of one hit."""
    return _remember(k, Decision(before, after))


def remember_take_over(k, before: dict, store: Hits, known_ids: set[str]) -> str:
    """The token for undoing Merken; `known_ids` are the applications there were before it, so one it only attached
    the hit to (#517) is told apart from one it created."""
    after = store.get(before["id"])
    entry_id = after.get("bewerbung_id")
    if entry_id in known_ids:
        return _remember(k, Decision(before, after))
    entry = k.register().hole(entry_id)
    ad = unterlagen.bewerbungsordner(k.daten, entry_id) / AD_FILE
    return _remember(k, Decision(before, after, entry, _hash(ad)))


def _too_late() -> StatusError:
    return StatusError(T(NO_UNDO), HTTPStatus.CONFLICT)


def _stored(store: Hits, hit_id: str) -> dict | None:
    return next((hit for hit in store.all() if hit["id"] == hit_id), None)


def _untouched(k, record: Decision) -> bool:
    entry = next((one for one in k.register().alle() if one["id"] == record.entry["id"]), None)
    if entry != record.entry or is_sent(entry):
        return False
    folder = unterlagen.bewerbungsordner(k.daten, entry["id"])
    names = sorted(path.name for path in folder.iterdir()) if folder.is_dir() else []
    return names == [AD_FILE] and _hash(folder / AD_FILE) == record.ad_hash


def _refuse_touched(record: Decision):
    def check(entry: dict) -> None:
        if entry != record.entry or is_sent(entry):
            raise _Touched()
    return check


def _remove_entry(k, record: Decision, token: str) -> None:
    """As deleting an application (#516): drafts first, then out of the register under its lock, the folder kept."""
    entry_id = record.entry["id"]
    folder = unterlagen.bewerbungsordner(k.daten, entry_id)
    register = k.register()
    draft_folder(k, folder, entry_id)
    k.mit_entwurf(register.pfad, f"Bewerbung {entry_id} entfernt: Merken rückgängig gemacht",
                  lambda: register.remove(entry_id, _refuse_touched(record)))
    if folder.is_dir():
        kept = k.daten / DRAFTS / KEPT_FOLDERS / f"{entry_id}-{token}"
        kept.parent.mkdir(parents=True, exist_ok=True)
        folder.rename(kept)


def _token(body) -> str:
    if not isinstance(body, dict) or not isinstance(body.get("token"), str) or not body["token"]:
        raise ValueError(T("Erwartet: {feld}", feld="token"))
    return body["token"]


def undo(k, parameter, body):
    token = _token(body)
    record = k.cache.get(CACHE_PREFIX + token)
    store = Hits(k.daten, today=k.heute)
    if record is None or _stored(store, record.after["id"]) != record.after:
        raise _too_late()
    if record.entry is not None and not _untouched(k, record):
        return json_antwort({"geaendert": True})
    if not store.swap([(record.after, record.before)]):
        raise _too_late()
    if record.entry is not None:
        try:
            _remove_entry(k, record, token)
        except _Touched:
            store.swap([(record.before, record.after)])
            return json_antwort({"geaendert": True})
    k.cache.pop(CACHE_PREFIX + token, None)
    return json_antwort({"treffer": record.before, "bewerbung_entfernt": record.entry is not None})


POST = {"/api/suche/entscheid/rueckgaengig": undo}
