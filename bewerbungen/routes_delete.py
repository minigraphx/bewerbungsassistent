"""Deleting an application that was not sent, and its «Rückgängig» (#516, G148).

The register and every file of the application's folder get a draft before, the register one after too, so the
application stays under Entwürfe. The folder moves to `.entwuerfe/geloescht/`, so a new application with the same id
starts empty and «Rückgängig» brings back the very files. The hit taken into it links to another application for the
same job, else it goes to «Nicht jetzt». «Rückgängig» puts all of it back exactly, only while nothing changed since;
the record lives in `k.cache`, so it ends with the app. Neither the extension nor Claude reach these routes.
"""
import dataclasses
import pathlib
import secrets
from http import HTTPStatus

import unterlagen
from ablage import ORDNER as DRAFTS
from entry_removal import is_sent, relinked
from hits import Hits
from register import RegisterChanged
from server import StatusError, json_antwort
from ui_texts import T

TOO_LATE = "Rückgängig geht nicht mehr. Die Bewerbung liegt unter Entwürfe."
SENT = "Verschickte Bewerbungen lassen sich nicht löschen."
KEPT_FOLDERS = "geloescht"
CACHE_PREFIX = "bewerbung-geloescht:"
ATTEMPTS = 3  # the hits are written under their own lock; a search writing in between only costs another round


@dataclasses.dataclass(frozen=True)
class Deleted:
    entry: dict
    register_before: bytes
    register_after: bytes
    folder: pathlib.Path
    kept: pathlib.Path | None
    hits: tuple[tuple[dict, dict], ...]


def _text(body, name: str) -> str:
    if not isinstance(body, dict) or not isinstance(body.get(name), str) or not body[name]:
        raise ValueError(T("Erwartet: {feld}", feld=name))
    return body[name]


def _refuse_sent(entry: dict) -> None:
    if is_sent(entry):
        raise StatusError(T(SENT), HTTPStatus.CONFLICT)


def draft_folder(k, folder: pathlib.Path, entry_id: str) -> None:
    """Every file of the folder as a draft, so it stays under Entwürfe; the copies for forms are only copies. Undoing
    Merken removes an application the same way (#588)."""
    if folder.is_dir():
        for path in sorted(p for p in folder.iterdir() if p.is_file() and not p.name.startswith(".")):
            k.ablage.speichere(path, f"Stand vor: Bewerbung {entry_id} gelöscht")


def _move_hits(store: Hits, entry_id: str, entries: list[dict], today) -> tuple[tuple[dict, dict], ...]:
    for _ in range(ATTEMPTS):
        all_hits = store.all()
        changes = tuple((hit, relinked(hit, entry_id, entries, all_hits, today))
                        for hit in all_hits if hit.get("bewerbung_id") == entry_id)
        if store.swap(list(changes)):
            return changes
    raise StatusError(T("Die Treffer haben sich gerade geändert. Bitte nochmals versuchen."), HTTPStatus.CONFLICT)


def delete(k, parameter, body):
    entry_id = _text(body, "id")
    register = k.register()
    _refuse_sent(register.hole(entry_id))  # a missing entry is a 404, a sent one a 409, before any draft
    folder = unterlagen.bewerbungsordner(k.daten, entry_id)
    draft_folder(k, folder, entry_id)
    entry, before, after = k.mit_entwurf(register.pfad, f"Bewerbung {entry_id} gelöscht",
                                         lambda: register.remove(entry_id, _refuse_sent))
    token = secrets.token_hex(8)
    kept = None
    if folder.is_dir():
        kept = k.daten / DRAFTS / KEPT_FOLDERS / f"{entry_id}-{token}"
        kept.parent.mkdir(parents=True, exist_ok=True)
        folder.rename(kept)
    hits = _move_hits(Hits(k.daten, today=k.heute), entry_id, register.alle(), k.heute())
    k.cache[CACHE_PREFIX + token] = Deleted(entry, before, after, folder, kept, hits)
    return json_antwort({"token": token, "bewerbung": entry})


def _too_late() -> StatusError:
    return StatusError(T(TOO_LATE), HTTPStatus.CONFLICT)


def undo(k, parameter, body):
    token = _text(body, "token")
    record = k.cache.get(CACHE_PREFIX + token)
    if record is None:
        raise _too_late()
    store = Hits(k.daten, today=k.heute)
    stored = {hit["id"]: hit for hit in store.all()}
    if any(stored.get(after["id"]) != after for _, after in record.hits) or record.folder.exists():
        raise _too_late()
    register = k.register()
    try:
        k.mit_entwurf(register.pfad, f"Bewerbung {record.entry['id']} wiederhergestellt",
                      lambda: register.put_back(record.register_after, record.register_before))
    except RegisterChanged:
        raise _too_late() from None
    k.cache.pop(CACHE_PREFIX + token, None)
    if record.kept is not None and record.kept.is_dir():
        record.kept.rename(record.folder)
    store.swap([(after, before) for before, after in record.hits])
    return json_antwort({"bewerbung": record.entry})


POST = {
    "/api/bewerbung/loeschen": delete,
    "/api/bewerbung/loeschen/rueckgaengig": undo,
}
