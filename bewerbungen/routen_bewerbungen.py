"""API-Routen für Bewerbungen: Register, Stellentext, Varianten, Unterlagen, Prüfung, Versand."""
import dataclasses
import datetime
import pathlib
from http import HTTPStatus

import yaml

import pfade  # noqa: F401  (makes the module lebenslauf importable)
import anschreiben
import cut_choice
import document_language
import layout_confirmed
import letter_approval
import letter_edit
import page_note
import pdf_thumbnail
import pruefung
import routes_missing_ads
import search_plan
import unterlagen
import versand
from dateien import im_ordner, schreibe_atomar
from own_files import MAX_FILE_BYTES
from register import STAGE_CHANGED, STAGE_FIELDS, STATUS, StageMoved, jobroom_angaben
from server import Antwort, NichtGefunden, StatusError, datei_antwort, json_antwort, pflicht
from ui_texts import T
from varianten import vorschlagen

EIGENE_ROUTEN = ("versand", "zertifikate", "ausfuellen", "rav_eingetragen_am", "wieder_ausgeschrieben",  # this one only by the search (G109)
                 STAGE_CHANGED)  # only the register sets it, on a change of stage (G135)
STATUS_REIHENFOLGE = {s: i for i, s in enumerate(("Bewerben", "Gespräch", "Beworben", "Gemerkt", "Zusage",
                                                   "Absage", "Verworfen", "Zurückgezogen"))}


def _stellentext(k, bewerbung_id: str) -> str:
    pfad = unterlagen.bewerbungsordner(k.daten, bewerbung_id) / "stelle.md"
    return pfad.read_text(encoding="utf-8") if pfad.is_file() else ""


def liste(k, parameter, body):
    alle = sorted(k.register().alle(), key=lambda b: (STATUS_REIHENFOLGE.get(b["status"], 99),
                                                      b.get("beworben_am") or "9999", b["firma"].lower()))
    return json_antwort({"bewerbungen": alle, "status": list(STATUS)})


def grundlagen(k, parameter, body):
    """Whether the person has entered the basics yet; the first start leads to „Meine Angaben“ (MIN-366)."""
    own_cv = (k.daten / unterlagen.OWN_CV).is_file()
    return json_antwort({"lebenslauf": own_cv or (k.daten / "cv.yaml").is_file(), "suchprofil": (k.daten / "suchprofil.md").is_file()})


def _shown_pdfs(k, b: dict) -> dict[str, pathlib.Path]:
    """The files the page shows: the two that count, and the dossier only while it is chosen or once it was sent (G40)."""
    pfade = unterlagen.wirksame_pdfs(k.daten, b)
    dossier = unterlagen.dossier_file(k.daten, b)
    return {**pfade, unterlagen.DOSSIER: dossier} if dossier else pfade


def details(k, parameter, body):
    b = k.register().hole(pflicht(parameter, "id"))
    pfade = unterlagen.wirksame_pdfs(k.daten, b)
    shown = _shown_pdfs(k, b)
    return json_antwort({
        "bewerbung": b,
        "jobroom": jobroom_angaben(b),
        "stellentext": _stellentext(k, b["id"]),
        "text_fehlt": routes_missing_ads.note_for_saved(k, b),
        "pdfs": {art: p.is_file() for art, p in shown.items()},
        "pdf_stand": {art: p.stat().st_mtime_ns if p.is_file() else None for art, p in shown.items()},
        "seiten": page_note.notes(k.cache, k.daten, b, shown),
        "eigener_lebenslauf": unterlagen.eigener_lebenslauf(k.daten, b) is not None,
        "eigener_lebenslauf_da": (k.daten / unterlagen.OWN_CV).is_file(),
        "eigenes_anschreiben": unterlagen.own_letter(k.daten, b) is not None,
        "hat_anschreiben": pfade["anschreiben"].is_file() or unterlagen.letter_source(k.daten, b["id"]).is_file(),
        "anschreiben_text": _letter_text(k, b["id"]),
        "anschreiben_freigabe": letter_approval.state(k.daten, b),
        "ki_pruefung": letter_approval.review(k.daten, b["id"]),
        "kuerzungen": cut_choice.state(k.daten, b),
        "formular_abweichend": versand.form_differs(k.daten, b),
        "max_datei": MAX_FILE_BYTES,
        "varianten": k.varianten().alle(),
        "status": list(STATUS),
        "portal_namen": search_plan.PORTAL_NAMES,  # «Job-Room» as Stellen names it (#524)
        "unterlagen_sprache": document_language.state(k.daten, b).as_dict(),  # #438
    })


def _letter_text(k, entry_id: str) -> dict | None:
    """The draft as the page shows it for reading; None without one or when it cannot be read."""
    path = unterlagen.letter_source(k.daten, entry_id)
    try:
        letter = yaml.safe_load(path.read_text(encoding="utf-8")) if path.is_file() else None
    except (OSError, yaml.YAMLError):
        return None
    if not isinstance(letter, dict):
        return None
    # split as the build and the check do, so the place of the longest paragraph (G94) is the same here
    paragraphs = anschreiben.absaetze(str(letter.get("text") or ""))
    return {"betreff": str(letter.get("betreff") or ""), "anrede": str(letter.get("anrede") or ""),
            "absaetze": [" ".join(part.split()) for part in paragraphs], "gruss": str(letter.get("gruss") or ""),
            # the editor (#332) sends the fingerprint back, so a letter changed meanwhile is not overwritten
            "fingerabdruck": letter_approval.fingerprint(path), "zeichen_pro_zeile": letter_edit.CHARS_PER_LINE}


def freigeben(k, parameter, body):
    entry = k.register().hole(pflicht(body if isinstance(body, dict) else {}, "id"))
    return json_antwort(letter_approval.approve(k.daten, entry, k.heute()))


def speichern(k, parameter, body):
    if not isinstance(body, dict) or not body.get("id"):
        raise ValueError("Bewerbung mit id erwartet")
    register = k.register()

    def schreiben():
        # Unter der Sperre lesen: ein gleichzeitiger Versand darf nicht überschrieben werden.
        # Versand, Zertifikate, Stand des Formulars und Eintrag im RAV setzen eigene Routen, nie das Formular.
        # Fields not named stay: the page and Claude write side by side (MIN-377), each only sends what it changes.
        alt = register.hole(body["id"])
        return alt, register.speichere({**alt, **{key: v for key, v in body.items() if key not in EIGENE_ROUTEN}})

    alt, gespeichert = k.mit_entwurf(register.pfad, f"Bewerbung {body['id']} geändert", schreiben)
    if "sprache" in body:
        document_language.follow_change(k, alt, gespeichert)  # #438: letter and built PDFs follow
    return json_antwort(gespeichert)


def _stage_request(body) -> tuple[list[str], str]:
    """The ids (each once, in the given order) and the stage of a request from the overview."""
    if not isinstance(body, dict):
        raise ValueError("Erwartet: ids der Bewerbungen und status")
    entry_ids, stage = body.get("ids"), body.get("status")
    if not isinstance(entry_ids, list) or not all(isinstance(entry_id, str) for entry_id in entry_ids):
        raise ValueError("ids muss eine Liste von Bewerbungen sein")
    if not entry_ids:
        raise ValueError("Keine Bewerbung ausgewählt")
    if not isinstance(stage, str) or not stage:
        raise ValueError("Welcher Stand? status fehlt")
    return list(dict.fromkeys(entry_ids)), stage


def set_stage(k, parameter, body):
    """Several applications to one stage at once (#170): one write, one draft before and one after."""
    entry_ids, stage = _stage_request(body)
    register = k.register()
    register.check_stage_change(entry_ids, stage)  # refused before the draft, so nothing changes
    count = f"{len(entry_ids)} {'Bewerbung' if len(entry_ids) == 1 else 'Bewerbungen'}"
    changed = k.mit_entwurf(register.pfad, f"Stand von {count} auf {stage} gesetzt",
                            lambda: register.set_stage(entry_ids, stage, k.heute()))
    return json_antwort({"bewerbungen": changed})


def _undo_request(body) -> tuple[str, dict, dict]:
    """The id and the two snapshots of an undo; each holds exactly the fields of STAGE_FIELDS, as text."""
    if not isinstance(body, dict) or not isinstance(body.get("id"), str) or not body["id"]:
        raise ValueError("Erwartet: id, vorher und nachher")
    snapshots = [body.get("vorher"), body.get("nachher")]
    for snapshot in snapshots:
        if not isinstance(snapshot, dict) or set(snapshot) != set(STAGE_FIELDS) or not all(
                isinstance(value, str) for value in snapshot.values()):
            raise ValueError(T("vorher und nachher brauchen genau diese Felder: {felder}", felder=", ".join(STAGE_FIELDS)))
    return body["id"], snapshots[0], snapshots[1]


def undo_stage(k, parameter, body):
    """«Rückgängig» beside the stage pill (#486, C): the stage, its dates and the day of the last change as they were
    before, only while the entry is still as the change left it; else 409 and nothing is written."""
    entry_id, before, after = _undo_request(body)
    register = k.register()
    register.hole(entry_id)  # a missing entry is a 404 before the draft
    try:
        restored = k.mit_entwurf(register.pfad, f"Stand von Bewerbung {entry_id} zurückgenommen",
                                 lambda: register.restore_stage(entry_id, before, after))
    except StageMoved:
        raise StatusError(T("Die Bewerbung hat sich inzwischen geändert; es wurde nichts zurückgenommen."),
                          HTTPStatus.CONFLICT) from None
    return json_antwort(restored)


def neu_anlegen(k, parameter, body):
    if not isinstance(body, dict):
        raise ValueError("firma und stelle erwartet")
    register = k.register()
    firma, stelle = str(body.get("firma") or "").strip(), str(body.get("stelle") or "").strip()
    if not firma or not stelle:
        raise ValueError("firma und stelle angeben")
    b = k.mit_entwurf(register.pfad, f"Bewerbung {firma} – {stelle} angelegt", lambda: register.neu(firma=firma, stelle=stelle))
    return json_antwort(b)


def stellentext_speichern(k, parameter, body):
    b = k.register().hole(pflicht(parameter, "id"))
    if not isinstance(body, dict) or not isinstance(body.get("text"), str):
        raise ValueError("text erwartet")
    pfad = unterlagen.bewerbungsordner(k.daten, b["id"]) / "stelle.md"
    k.mit_entwurf(pfad, f"Stellentext {b['firma']}", lambda: schreibe_atomar(pfad, body["text"].encode("utf-8")))
    return json_antwort({"ok": True})


def varianten_vorschlag(k, parameter, body):
    b = k.register().hole(pflicht(parameter, "id"))
    text = _stellentext(k, b["id"])
    if not text.strip():
        raise ValueError("Zuerst den Stellentext einfügen und speichern")
    return json_antwort({"vorschlaege": vorschlagen(text, k.varianten().alle())})


def unterlagen_bauen(k, parameter, body):
    wanted = pflicht(parameter, "id")
    entry = k.register().hole(wanted)
    if not entry.get("versand"):
        document_language.settle(k, entry)  # the first build stores the suggested language (#438)
    with k.sperre:
        b = k.register().hole(wanted)
        if b.get("versand"):  # a letter built now would look like the one that went out
            raise ValueError(unterlagen.SENT_STAYS)
        gebaut = unterlagen.baue(k.daten, b, k.build)
        document_language.mark_built(k.daten, b)
    return json_antwort({"gebaut": sorted(gebaut)})


def _shown_pdf(k, parameter) -> pathlib.Path:
    art = pflicht(parameter, "art")
    wanted = pflicht(parameter, "id")
    if art not in unterlagen.pdf_pfade(k.daten, wanted) and art != unterlagen.DOSSIER:
        raise ValueError("art muss lebenslauf, anschreiben oder dossier sein")
    shown = _shown_pdfs(k, k.register().hole(wanted))
    if art not in shown:
        raise ValueError("Für diese Bewerbung ist kein Dossier gewählt")
    return shown[art]


def pdf(k, parameter, body):
    return datei_antwort(_shown_pdf(k, parameter), "application/pdf")


def thumbnail(k, parameter, body):
    """Page 1 as PNG for the tile of the document (#321)."""
    path = _shown_pdf(k, parameter)
    if not path.is_file():
        raise NichtGefunden(T("{datei} nicht gefunden", datei=path.name))
    return Antwort(HTTPStatus.OK, "image/png", pdf_thumbnail.cached(k.cache, path, k.build))


def versendet(k, parameter, body):
    rel = pflicht(parameter, "datei")
    typ = {".pdf": "application/pdf", ".zip": "application/zip"}.get(pathlib.PurePosixPath(rel).suffix)
    if not rel.startswith(f"{versand.ORDNER}/") or typ is None:
        raise ValueError("Nur Dateien aus versendet/")
    return datei_antwort(im_ordner(k.daten, rel), typ)


def pruefen(k, parameter, body):
    b = k.register().hole(pflicht(parameter, "id"))
    return json_antwort({"befunde": [dataclasses.asdict(x) for x in pruefung.pruefe(k.daten, b, k.heute())]})


def bestaetigen(k, parameter, body):
    """The person has looked at a layout breach and sends it as it is (G52)."""
    if not isinstance(body, dict) or not isinstance(body.get("schluessel"), str):
        raise ValueError("id und schluessel erwartet")
    with k.sperre:
        entry = k.register().hole(pflicht(body, "id"))
        # G92: a CV over its limit is cut or allowed three pages, confirmed as it is only with neither left (#330)
        current = [b.schluessel for b in pruefung.pruefe(k.daten, entry, k.heute()) if b.schluessel and not b.kuerzen]
        layout_confirmed.confirm(k.daten, entry, body["schluessel"], current)
        befunde = pruefung.pruefe(k.daten, entry, k.heute())
    return json_antwort({"befunde": [dataclasses.asdict(x) for x in befunde]})


def versenden(k, parameter, body):
    if not isinstance(body, dict):
        raise ValueError("datum und art erwartet")
    datum = datetime.date.fromisoformat(str(body.get("datum") or k.heute().isoformat()))
    with k.sperre:
        ergebnis = versand.erfasse_versand(k.daten, pflicht(parameter, "id"), datum, k.versionierung,
                                           art=body.get("art") or "elektronisch",
                                           from_form=body.get("fassung_formular") is True, today=k.heute)
    return json_antwort(ergebnis)


GET = {
    "/api/bewerbungen": liste,
    "/api/grundlagen": grundlagen,
    "/api/bewerbung": details,
    "/api/varianten/vorschlag": varianten_vorschlag,
    "/api/pdf": pdf,
    "/api/pdf/miniatur": thumbnail,
    "/api/versendet": versendet,
    "/api/pruefung": pruefen,
}
POST = {
    "/api/bewerbung": speichern,
    "/api/bewerbung/neu": neu_anlegen,
    "/api/bewerbungen/stand": set_stage,
    "/api/bewerbung/stand/rueckgaengig": undo_stage,
    "/api/anschreiben/freigeben": freigeben,
    "/api/stellentext": stellentext_speichern,
    "/api/unterlagen": unterlagen_bauen,
    "/api/versand": versenden,
    "/api/pruefung/bestaetigen": bestaetigen,
}
