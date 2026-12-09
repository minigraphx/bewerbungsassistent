"""Bewerbungsregister (MIN-306): alle Bewerbungen mit Daten und Status; die Job-Room-Angaben werden daraus abgeleitet.

Gespeichert in `bewerbungen.yaml` im Datenordner. Jede Bewerbung hat eine eindeutige ID; geschrieben wird
nur über die ID, nie über eine Position. Import und Export im Spaltenformat der Google-Sheet-Jobliste.

  python register.py importiere jobliste.csv ../../daten
  python register.py exportiere ../../daten > jobliste.csv
"""
import argparse
import csv
import datetime
import pathlib
import re
import sys
import threading
import unicodedata
from typing import Callable

import reposts
from dateien import lies_yaml, schreibe_atomar, schreibe_yaml

DATEI = "bewerbungen.yaml"
STATUS = ("Gemerkt", "Bewerben", "Beworben", "Gespräch", "Absage", "Zusage", "Verworfen", "Zurückgezogen")
FORM_STATES = ("geoeffnet", "ausgefuellt", "abgeschickt")  # MIN-346, how far a form in the browser is
DOCUMENT_CHOICES = ("einzeln", "dossier")  # G40: cover letter and CV as two files (preset) or a dossier as well
DOSSIER_DESIGNS = ("siegel", "raster", "register")  # G39, the designs in lebenslauf/themes/dossier-<name>
DESIGN_PAGES = ("deckblatt", "anschreiben", "lebenslauf", "weitere")  # pages with a design of their own (G41)
CV_DESIGNS = ("zweispaltig", "einspaltig")  # G61, the themes in lebenslauf/themes that build a CV alone; preset first
DOCUMENT_LANGUAGES = ("de", "fr", "en")  # #438: the language of CV, letter and AI draft of this application
TEXTFELDER = ("art", "formular_link", "firma_schluessel", "firma", "stelle", "ort", "pensum", "vermittler", "portal", "link", "notiz", "variante",
              "adresse", "kontaktperson", "kontakt")
STAGE_CHANGED = "stand_geaendert_am"  # G135: set by the app on every real change of stage, never by a form
INTERVIEW_NO_ANSWER = "gespraech_offen_am"  # #490: «Noch keine Antwort» after the interview, from Heute
DATUMSFELDER = ("eingetragen_am", "beworben_am", "frist", "absage_am", "gespraech_am", INTERVIEW_NO_ANSWER, "rav_eingetragen_am",
                STAGE_CHANGED)
FORMULA_STARTS = ("=", "+", "-", "@")
JOBROOM_ART = ("elektronisch", "schriftlich", "persönlich", "telefonisch")
# Früher gespeichertes Feld `jobroom`: diese Werte wandern in die Bewerbung, der Rest wird abgeleitet
JOBROOM_UEBERNAHME = ("adresse", "kontaktperson", "kontakt", "pensum", "rav_zuweisung")
SPALTEN = ["Firmen-Schlüssel", "Arbeitgeber", "Stelle", "Ort", "Pensum", "Inserent / Vermittler", "Portal(e)",
           "Link", "Status", "Beworben am", "Frist", "Notiz"]
ZUSATZ_SPALTEN = ["Eingetragen am", "Passung"]  # Spalten N und O der Jobliste (M ist die Duplikat-Formel)
MAX_ID = 64
ID_MUSTER = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


# Werte prüfen


def iso_datum(wert, feld: str) -> str:
    """ISO (2026-09-23) oder Schweizer Format (23.09.2026) → ISO; alles andere ist ein Fehler."""
    from ui_texts import T  # imported late, see Register.hole; the pages show these in the app language (#420)
    text = str(wert).strip()
    for format in ("%Y-%m-%d", "%d.%m.%Y"):
        try:
            return datetime.datetime.strptime(text, format).date().isoformat()
        except ValueError:
            continue
    raise ValueError(T("{feld}: kein gültiges Datum ({text}), erwartet z.B. 23.09.2026", feld=feld, text=repr(text)))


def schweizer_datum(iso: str | None) -> str:
    return datetime.date.fromisoformat(iso).strftime("%d.%m.%Y") if iso else ""


def pruefe_passung(wert) -> int | float:
    """Passung als Schweizer Note 1–6 in halben Schritten (6 = passt ohne Haken); auch "4,5" aus der Jobliste."""
    from ui_texts import T  # imported late, see Register.hole
    if isinstance(wert, bool):
        raise ValueError("passung muss eine Note von 1 bis 6 sein")
    try:
        note = float(str(wert).strip().replace(",", "."))
    except ValueError:
        raise ValueError(T("passung muss eine Note von 1 bis 6 sein, nicht {wert}", wert=repr(wert))) from None
    if not 1 <= note <= 6 or note * 2 != int(note * 2):
        raise ValueError(T("passung muss eine Note von 1 bis 6 in halben Schritten sein, nicht {wert}", wert=repr(wert)))
    return int(note) if note.is_integer() else note


def _uebernimm_jobroom(b: dict) -> dict:
    """Früheres Feld `jobroom` auflösen: fehlende Angaben der Bewerbung daraus ergänzen, den Rest verwerfen."""
    alt = b.get("jobroom")
    ohne = {k: v for k, v in b.items() if k != "jobroom"}
    if not alt:
        return ohne
    if not isinstance(alt, dict):
        raise ValueError("jobroom muss eine Zuordnung sein")
    fehlend = {k: alt[k] for k in JOBROOM_UEBERNAHME if alt.get(k) not in (None, "") and ohne.get(k) in (None, "")}
    return {**ohne, **fehlend}


def _dossier_design(b: dict) -> tuple[str | None, dict[str, str]]:
    """The design of the dossier and the pages with another one; both empty means the preset."""
    from ui_texts import T  # imported late, see Register.hole
    choices = ", ".join(DOSSIER_DESIGNS)
    design = b.get("dossier_design") or None
    if design is not None and design not in DOSSIER_DESIGNS:
        raise ValueError(T("dossier_design muss eines von {choices} sein, nicht {design}", choices=choices, design=repr(design)))
    pages = b.get("dossier_seiten") or {}
    if not isinstance(pages, dict):
        raise ValueError("dossier_seiten muss eine Zuordnung von Seite zu Design sein")
    unknown = sorted(set(pages) - set(DESIGN_PAGES))
    if unknown:
        raise ValueError(T("dossier_seiten: unbekannte Seiten {unknown}, möglich sind {seiten}", unknown=unknown,
                           seiten=", ".join(DESIGN_PAGES)))
    wrong = sorted(page for page, name in pages.items() if name not in DOSSIER_DESIGNS)
    if wrong:
        raise ValueError(T("dossier_seiten: Design muss eines von {choices} sein ({seiten})", choices=choices,
                           seiten=", ".join(wrong)))
    return design, {page: pages[page] for page in DESIGN_PAGES if page in pages}


def pruefe_bewerbung(b: dict) -> dict:
    """Bewerbung prüfen und als neues, bereinigtes Dict liefern (leere Felder entfallen)."""
    from ui_texts import T  # imported late, see Register.hole
    if not isinstance(b, dict):
        raise ValueError("Bewerbung muss eine Zuordnung sein")
    b = _uebernimm_jobroom(b)
    bekannt = {"id", "status", "versand", "passung", "rav_zuweisung", "zertifikate", "ausfuellen", "unterlagen",
               "dossier_design", "dossier_seiten", "lebenslauf_design", "sprache", reposts.KEY, *TEXTFELDER,
               *DATUMSFELDER}
    unbekannt = set(b) - bekannt
    if unbekannt:
        raise ValueError(T("Unbekannte Felder: {felder}", felder=sorted(unbekannt)))
    if not isinstance(b.get("id"), str) or not ID_MUSTER.fullmatch(b["id"]):
        raise ValueError(T("id muss aus Kleinbuchstaben, Ziffern und Bindestrichen bestehen, nicht {id}", id=repr(b.get("id"))))
    for pflicht in ("firma", "stelle"):
        if not b.get(pflicht) or not str(b[pflicht]).strip():
            raise ValueError(T("{feld} fehlt", feld=pflicht))
    status = b.get("status") or "Gemerkt"
    if status not in STATUS:
        raise ValueError(T("status muss eines von {staende} sein, nicht {status}", staende=", ".join(STATUS), status=repr(status)))
    link = str(b.get("link") or "").strip()
    if link and not link.startswith(("https://", "http://")):
        raise ValueError("link muss mit https:// oder http:// beginnen")
    if b.get("formular_link") and not str(b["formular_link"]).strip().startswith(("https://", "http://")):
        raise ValueError("formular_link muss mit https:// oder http:// beginnen")
    if b.get("ausfuellen") not in (None, "", *FORM_STATES):
        raise ValueError(T("ausfuellen muss eines von {staende} sein", staende=", ".join(FORM_STATES)))
    if b.get("unterlagen") not in (None, "", *DOCUMENT_CHOICES):
        raise ValueError(T("unterlagen muss eines von {wahl} sein, nicht {wert}", wahl=", ".join(DOCUMENT_CHOICES),
                           wert=repr(b["unterlagen"])))
    design, pages = _dossier_design(b)
    cv_design = b.get("lebenslauf_design") or None
    if cv_design is not None and cv_design not in CV_DESIGNS:
        raise ValueError(T("lebenslauf_design muss eines von {designs} sein, nicht {design}", designs=", ".join(CV_DESIGNS),
                           design=repr(cv_design)))
    language = b.get("sprache") or None
    if language is not None and language not in DOCUMENT_LANGUAGES:
        raise ValueError(T("sprache muss eine von {sprachen} sein, nicht {wert}", sprachen=", ".join(DOCUMENT_LANGUAGES),
                           wert=repr(language)))
    neu = {"id": b["id"], "status": status}
    if "zertifikate" in b:
        if not isinstance(b["zertifikate"], list) or not all(isinstance(p, str) for p in b["zertifikate"]):
            raise ValueError("zertifikate muss eine Liste von Dateien sein")
        neu["zertifikate"] = list(b["zertifikate"])
    if b.get("ausfuellen"):
        neu["ausfuellen"] = b["ausfuellen"]
    if b.get("unterlagen"):
        neu["unterlagen"] = b["unterlagen"]
    if design:
        neu["dossier_design"] = design
    if pages:
        neu["dossier_seiten"] = pages
    if cv_design:
        neu["lebenslauf_design"] = cv_design
    if language:
        neu["sprache"] = language
    for key in TEXTFELDER:
        if b.get(key) not in (None, ""):
            neu[key] = str(b[key]).strip()
    for key in DATUMSFELDER:
        if b.get(key) not in (None, ""):
            neu[key] = iso_datum(b[key], key)
    if b.get("passung") not in (None, ""):
        neu["passung"] = pruefe_passung(b["passung"])
    if b.get("rav_zuweisung") not in (None, "", False):
        if b["rav_zuweisung"] is not True:
            raise ValueError("rav_zuweisung muss true oder false sein")
        neu["rav_zuweisung"] = True
    if b.get("versand"):
        if not isinstance(b["versand"], dict):
            raise ValueError("versand muss eine Zuordnung sein")
        neu["versand"] = dict(b["versand"])
    if b.get(reposts.KEY):
        neu[reposts.KEY] = reposts.checked(b[reposts.KEY])
    return neu


def slug(text: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")


def erzeuge_id(firma: str, stelle: str, vorhandene: set[str]) -> str:
    basis = f"{slug(firma)}-{slug(stelle)}".strip("-") or "bewerbung"
    if len(basis) > MAX_ID:
        basis = basis[:MAX_ID + 1].rsplit("-", 1)[0]  # an einer Wortgrenze kürzen
    kandidat, n = basis, 2
    while kandidat in vorhandene:
        kandidat, n = f"{basis}-{n}", n + 1
    return kandidat


# Job-Room (Nachweis der Arbeitsbemühungen)


def jobroom_ergebnis(b: dict) -> str:
    """Ergebnis fürs Job-Room: eine Absage gilt immer, auch wenn vorher ein Gespräch stattfand."""
    if b.get("status") == "Zusage":
        return "Anstellung"
    if b.get("status") == "Absage" or b.get("absage_am"):
        return "Absage"
    if b.get("status") == "Gespräch" or b.get("gespraech_am"):
        return "Vorstellungsgespräch"
    return "offen"


def jobroom_pensum(text: str | None) -> str | None:
    text = (text or "").lower()
    if "voll" in text or "teil" in text:
        return "Vollzeit" if "voll" in text else "Teilzeit"
    zahlen = [int(z) for z in re.findall(r"\d+", text)]
    return ("Vollzeit" if min(zahlen) >= 100 else "Teilzeit") if zahlen else None


def jobroom_angaben(b: dict) -> dict:
    """Angaben fürs Formular „Arbeitsbemühungen“ im Job-Room, nur aus der Bewerbung abgeleitet (nichts wird gespeichert)."""
    angaben = {
        "datum": b.get("beworben_am"),
        "arbeitgeber": b.get("firma"),
        "adresse": b.get("adresse"),
        "kontaktperson": b.get("kontaktperson"),
        "kontakt": b.get("kontakt"),
        "stelle": b.get("stelle"),
        "pensum": jobroom_pensum(b.get("pensum")),
        "art": (b.get("versand") or {}).get("art", "elektronisch"),
        "ergebnis": jobroom_ergebnis(b),
        "rav_zuweisung": bool(b.get("rav_zuweisung")),
        # Job-Room has no result for an interview and asks for it apart (#493), so a rejection after one still says so.
        "vorstellungsgespraech": bool(b.get("gespraech_am")) or b.get("status") == "Gespräch",
    }
    return {k: v for k, v in angaben.items() if v not in (None, "")}


def stage_dated(before: dict | None, after: dict, today: datetime.date) -> dict:
    """`after` with today as the date of the last change of stage when its stage differs from `before` (G135).
    A new entry has no change yet; the same stage again keeps the date it had."""
    if before is None or (before.get("status") or "Gemerkt") == (after.get("status") or "Gemerkt"):
        return after
    return {**after, STAGE_CHANGED: today.isoformat()}


# What a change of stage on the application's page may touch, and so what its «Rückgängig» puts back (#486)
STAGE_FIELDS = ("status", "gespraech_am", "absage_am", INTERVIEW_NO_ANSWER, STAGE_CHANGED)


class StageMoved(Exception):
    """The entry changed again since the change an undo was meant for; nothing was written."""


class RegisterChanged(Exception):
    """The register is no longer as a deletion left it, so its «Rückgängig» would undo more (#516); nothing was written."""


def stage_snapshot(entry: dict) -> dict:
    """The fields of STAGE_FIELDS, an empty one as ""; a missing stage counts as saved, as everywhere."""
    return {key: str(entry.get(key) or ("Gemerkt" if key == "status" else "")) for key in STAGE_FIELDS}


def with_stage(entry: dict, stage: str, today: datetime.date) -> dict:
    """A copy at the new stage; a rejection without a date gets today's, as on the application's page."""
    changed = stage_dated(entry, {**entry, "status": stage}, today)
    if stage == "Absage" and not entry.get("absage_am"):
        return {**changed, "absage_am": today.isoformat()}
    return changed


# Register


class Register:
    def __init__(self, ordner: pathlib.Path, today: Callable[[], datetime.date] = datetime.date.today) -> None:
        self.ordner = ordner.resolve()
        self.pfad = self.ordner / DATEI
        self._sperre = threading.Lock()
        self._today = today  # the day a change of stage is recorded with (G135); the app passes its own

    def alle(self) -> list[dict]:
        return [pruefe_bewerbung(b) for b in lies_yaml(self.pfad, [])]

    def hole(self, bewerbung_id: str) -> dict:
        from ui_texts import T  # imported late, like the routes: the CLI of this module needs no catalog (#419)
        for b in self.alle():
            if b["id"] == bewerbung_id:
                return b
        raise KeyError(T("Bewerbung {id} nicht gefunden", id=repr(bewerbung_id)))

    def _schreibe(self, bewerbungen: list[dict]) -> None:
        schreibe_yaml(self.pfad, bewerbungen, "# Bewerbungsregister, geschrieben vom Bewerbungsbegleiter\n")

    def speichere(self, bewerbung: dict) -> dict:
        """Bewerbung neu anlegen oder per ID ersetzen."""
        neu = pruefe_bewerbung(bewerbung)
        with self._sperre:
            alle = self.alle()
            # compared under the lock with what is stored, so every way of saving records a change of stage
            neu = stage_dated(next((b for b in alle if b["id"] == neu["id"]), None), neu, self._today())
            ids = [b["id"] for b in alle]
            liste = [neu if b["id"] == neu["id"] else b for b in alle] if neu["id"] in ids else alle + [neu]
            self._schreibe(liste)
        return neu

    def restore_stage(self, entry_id: str, before: dict, after: dict) -> dict:
        """«Rückgängig» beside the stage pill (#486): the fields of STAGE_FIELDS as `before` had them, the day of the
        last change included, so the undone change leaves no trace; only while the entry is still as `after` says."""
        with self._sperre:
            entries = self.alle()
            entry = next((b for b in entries if b["id"] == entry_id), None)
            if entry is None:
                return self.hole(entry_id)  # raises the KeyError for a missing entry
            if stage_snapshot(entry) != stage_snapshot(after):
                raise StageMoved(entry_id)
            kept = {key: value for key, value in entry.items() if key not in STAGE_FIELDS}
            restored = pruefe_bewerbung({**kept, **{key: value for key, value in before.items() if value}})
            self._schreibe([restored if b["id"] == entry_id else b for b in entries])
        return restored

    def check_stage_change(self, entry_ids: list[str], stage: str, entries: list[dict] | None = None) -> None:
        """Refuse an unknown stage or id before anything is written (#170)."""
        from ui_texts import T  # the start page shows these in the app language (#419)
        if stage not in STATUS:
            raise ValueError(T("Diesen Stand gibt es nicht: {stand}. Möglich sind {staende}.", stand=stage,
                               staende=", ".join(STATUS)))
        known = {b["id"] for b in (self.alle() if entries is None else entries)}
        missing = [entry_id for entry_id in entry_ids if entry_id not in known]
        if missing:
            raise ValueError(T("Diese Bewerbungen gibt es nicht: {ids}. Es wurde nichts geändert.", ids=", ".join(missing)))

    def set_stage(self, entry_ids: list[str], stage: str, today: datetime.date) -> list[dict]:
        """Set one stage for several applications in a single write; returns the changed ones."""
        wanted = set(entry_ids)
        with self._sperre:
            entries = self.alle()
            self.check_stage_change(entry_ids, stage, entries)
            updated = [pruefe_bewerbung(with_stage(b, stage, today)) if b["id"] in wanted else b for b in entries]
            self._schreibe(updated)
        return [b for b in updated if b["id"] in wanted]

    def add_reposts(self, by_id: dict[str, list[dict]]) -> list[dict]:
        """Reposts of known jobs (G109) on their entries, in one write; an entry gone by now is left out."""
        with self._sperre:
            entries = self.alle()
            updated = [pruefe_bewerbung(reposts.appended(b, by_id[b["id"]])) if b["id"] in by_id else b for b in entries]
            self._schreibe(updated)
        return [b for b in updated if b["id"] in by_id]

    def remove(self, entry_id: str, may_remove: Callable[[dict], None]) -> tuple[dict, bytes, bytes]:
        """Take one entry out (#516); `may_remove` raises under the lock for an entry that must stay. Returns the entry
        and the file before and after, so «Rückgängig» can put it back byte for byte."""
        with self._sperre:
            entries = self.alle()
            entry = next((b for b in entries if b["id"] == entry_id), None)
            if entry is None:
                self.hole(entry_id)  # raises the KeyError for a missing entry
            may_remove(entry)
            before = self.pfad.read_bytes()
            self._schreibe([b for b in entries if b["id"] != entry_id])
            return entry, before, self.pfad.read_bytes()

    def put_back(self, expected: bytes, wanted: bytes) -> None:
        """The file as `wanted` holds it, only while it is still `expected`; else RegisterChanged (#516)."""
        with self._sperre:
            if self.pfad.read_bytes() != expected:
                raise RegisterChanged()
            schreibe_atomar(self.pfad, wanted)

    def neu(self, firma: str, stelle: str, **felder) -> dict:
        from ui_texts import T  # imported late, see hole
        vorhandene = {b["id"] for b in self.alle()}
        bewerbung_id = felder.pop("id", None) or erzeuge_id(felder.get("firma_schluessel") or firma, stelle, vorhandene)
        if bewerbung_id in vorhandene:
            raise ValueError(T("Bewerbung {id} gibt es schon", id=repr(bewerbung_id)))
        eingetragen = felder.pop("eingetragen_am", None) or datetime.date.today().isoformat()
        return self.speichere({"id": bewerbung_id, "firma": firma, "stelle": stelle, "eingetragen_am": eingetragen,
                               **felder})

    def fuehre_zusammen(self, importiert: list[dict]) -> list[dict]:
        """Importierte Bewerbungen ergänzen; vorhandene IDs bleiben unverändert. Liefert die neuen."""
        with self._sperre:
            alle = self.alle()
            vorhandene = {b["id"] for b in alle}
            neue = [pruefe_bewerbung(b) for b in importiert if b["id"] not in vorhandene]
            self._schreibe(alle + neue)
        return neue


# Jobliste (Google Sheet, Tab "Stellen")


def _aus_zeile(zeile: list[str], vorhandene: set[str]) -> dict:
    werte = (list(zeile) + [""] * 13)[:13]
    zusatz = [str(w).strip() for w in (list(zeile) + [""] * 15)[13:15]]
    schluessel, firma, stelle, ort, pensum, vermittler, portal, link, status_roh, beworben, frist, notiz, dup = (
        w.strip() for w in werte
    )
    notizen = [notiz] if notiz else []
    status = next((s for s in STATUS if status_roh.startswith(s)), "Gemerkt")
    if status_roh and status_roh != status:
        notizen.append(f"Status in der Jobliste: {status_roh}")
    b = {"id": erzeuge_id(schluessel or firma, stelle, vorhandene), "firma_schluessel": schluessel, "firma": firma,
         "stelle": stelle, "ort": ort, "pensum": pensum, "vermittler": vermittler, "portal": portal,
         "status": status}
    if link.startswith(("https://", "http://")):
        b["link"] = link
    elif link:
        notizen.append(f"Link: {link}")
    for key, text in (("beworben_am", beworben), ("frist", frist)):
        try:
            if text:
                b[key] = iso_datum(text, key)
        except ValueError:
            notizen.append(f"{'Beworben' if key == 'beworben_am' else 'Frist'}: {text}")
    if zusatz[0]:
        b["eingetragen_am"] = iso_datum(zusatz[0], "eingetragen_am")
    if zusatz[1]:
        b["passung"] = zusatz[1]
    absage = re.search(r"Absage (\d{2}\.\d{2}\.\d{4})", notiz)
    if absage:
        b["absage_am"] = iso_datum(absage.group(1), "absage_am")
    if dup:
        notizen.append(dup)
    b["notiz"] = "; ".join(notizen)
    return pruefe_bewerbung(b)


def aus_jobliste(zeilen: list[list[str]]) -> list[dict]:
    """Zeilen der Jobliste (mit Kopfzeile) in Bewerbungen umwandeln; leere Zeilen werden übersprungen."""
    bewerbungen, vorhandene = [], set()
    for zeile in zeilen[1:]:
        if len(zeile) < 3 or not (zeile[1].strip() and zeile[2].strip()):
            continue
        b = _aus_zeile([_from_cell(wert) for wert in zeile], vorhandene)
        vorhandene.add(b["id"])
        bewerbungen.append(b)
    return bewerbungen


def zusatzspalten(b: dict) -> list:
    """Werte für die Spalten N und O der Jobliste; die Passung als Zahl, damit das Sheet sie als Note zeigt."""
    return [schweizer_datum(b.get("eingetragen_am")), b.get("passung", "")]


def _as_cell(value: str) -> str:
    """Titles and companies come from portals: in a spreadsheet nothing of that may run as a formula."""
    text = str(value).lstrip()
    return f"'{text}" if text.startswith(FORMULA_STARTS) else str(value)


def _from_cell(value: str) -> str:
    return value[1:] if value.startswith("'") and value[1:].startswith(FORMULA_STARTS) else value


def als_jobliste(bewerbungen: list[dict]) -> list[list[str]]:
    zeilen = [list(SPALTEN)]
    for b in bewerbungen:
        zeilen.append([*map(_as_cell, (b.get("firma_schluessel", ""), b["firma"], b["stelle"], b.get("ort", ""), b.get("pensum", ""),
                                       b.get("vermittler", ""), b.get("portal", ""), b.get("link", ""))), b["status"],
                       schweizer_datum(b.get("beworben_am")), schweizer_datum(b.get("frist")), _as_cell(b.get("notiz", ""))])
    return zeilen


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Bewerbungsregister: Import und Export im Format der Jobliste")
    sub = ap.add_subparsers(dest="befehl", required=True)
    imp = sub.add_parser("importiere", help="CSV-Export der Jobliste ins Register übernehmen (vorhandene bleiben)")
    imp.add_argument("csv")
    imp.add_argument("daten")
    exp = sub.add_parser("exportiere", help="Register als CSV im Format der Jobliste ausgeben")
    exp.add_argument("daten")
    args = ap.parse_args(argv)
    reg = Register(pathlib.Path(args.daten))
    if args.befehl == "importiere":
        with open(args.csv, newline="", encoding="utf-8") as f:
            neue = reg.fuehre_zusammen(aus_jobliste(list(csv.reader(f))))
        print(f"{len(neue)} neue Bewerbungen übernommen")
    else:
        csv.writer(sys.stdout).writerows(als_jobliste(reg.alle()))


if __name__ == "__main__":
    main()
