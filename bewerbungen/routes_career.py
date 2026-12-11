"""Routes for what to search for (MIN-375): suggestions from the AI, adding and removing; only for the page of the app.

A person adds own terms through the same route as a suggestion (#216). Rückgängig after Entfernen brings the former
profile back only if it differs from the current one in exactly that term; otherwise the term goes back at the end.
The order of the terms (G87) comes as the whole list and is refused unless it holds exactly the terms searched now.
"""
import hashlib
import re

import ai_settings
import line_labels
import preferences
import profile_limits
import required_words
import routes_ai
import search_plan
import search_terms
import term_pairs
from ai import career
from dateien import schreibe_atomar
from server import json_antwort
from ui_texts import T

NO_PROFILE = search_plan.NO_PROFILE
BOTH_NEEDED = {search_plan.KIND_APPRENTICESHIP: T("Schreib zu beidem etwas: was du gern machst und was du gut kannst."),
               search_plan.KIND_JOB: T("Bitte zu beidem etwas schreiben: Interessen und Fähigkeiten.")}
NOT_VALID = {search_plan.KIND_APPRENTICESHIP: T("Das ist kein Beruf mit EFZ oder EBA."),
             search_plan.KIND_JOB: T("Das passt nicht als Suchbegriff.")}
NO_NAME = "Welcher Eintrag soll weg?"
EMPTY = {search_plan.KIND_APPRENTICESHIP: T("Bitte einen Beruf mit EFZ oder EBA eintragen."),
         search_plan.KIND_JOB: T("Bitte einen Suchbegriff eintragen.")}
ALREADY = "„{name}“ wird schon gesucht."
TOO_LONG = "„{value}…“ ist zu lang: höchstens {limit} Zeichen."
NO_UNDO = "Rückgängig geht hier nicht mehr. Bitte den Begriff neu aufnehmen."
NO_ORDER = "Diese Reihenfolge geht nicht. Bitte die Seite neu laden."
ORDER_SAVED = "Reihenfolge der Suche geändert"
NOTE_GONE = T("Diese Zeile steht nicht mehr als Notiz unter Keywords. Bitte die Seite neu laden.")
MAX_NOTE_LINE = 2000
MAX_ORDERED = 200  # far above what a profile lists; bounds only what a request can make the server compare
SHA256 = re.compile(r"[0-9a-f]{64}")
# The longest entry the page can show, and so remove: a direction as long as Meine Angaben takes it (#316).
MAX_SHOWN = max(search_plan.MAX_DIRECTION, search_plan.MAX_PROFESSION_NAME, search_plan.MAX_VALUE)


def _profile(k):
    path = k.daten / search_plan.PROFILE
    if not path.is_file():
        raise ValueError(NO_PROFILE)
    return path


def _searched(path) -> list[str]:
    return list(search_terms.current(path.read_text(encoding="utf-8")))


def searched_now(k) -> dict:
    """What the profile names, also if the plan cannot search yet: the page lists it and compares its suggestions with it."""
    path = k.daten / search_plan.PROFILE
    text = path.read_text(encoding="utf-8") if path.is_file() else ""
    names = list(search_terms.current(text)) if text else []
    groups = search_terms.group_captions(text)
    return {"gesuchte_berufe": names, "gesuchte_schluessel": [search_terms.key(name) for name in names],
            "begriff_laenge": profile_limits.of_term(preferences.strictest_kind(k.daten)).chars,
            # #494: where a term of a free group comes from, and the lines under Keywords the search takes for notes
            "begriff_gruppe": [{"begriff": term, "gruppe": label} for term, label in groups.items()],
            "nicht_gesucht": unsearched_notes(text),
            "notizen_ziel": search_terms.new_term_target(text)}  # #543: where «übernehmen» puts the terms


def suggest(k, parameter, body):
    ai_settings.require(k.daten, ai_settings.SEARCH)
    path = _profile(k)
    kind = preferences.strictest_kind(k.daten)
    answers = career.clean_answers(body)
    if not answers["interests"] or not answers["strengths"]:
        raise ValueError(BOTH_NEEDED[kind])

    def task():
        gateway, material = routes_ai.ai_gateway(k, ai_settings.SEARCH)
        return career.recommend(gateway, material, answers, kind)

    result = routes_ai.run_ai(task)
    searched = set(map(search_plan.profession_words, _searched(path)))
    return json_antwort({"vorschlaege": [
        {"beruf": item["profession"], "warum": item["why"], "alltag": item["daily"], "pruefen": item["check"],
         "schon_gesucht": search_plan.profession_words(item["profession"]) in searched,
         "schluessel": search_terms.key(item["profession"])} for item in result["recommendations"]]})


def _write(k, path, description: str, change) -> str:
    """The text before the change; `change` runs under the lock with the current text."""
    def write() -> str:
        # read under the lock: two quick clicks, or a change of the offers, must not lose each other's line
        text = path.read_text(encoding="utf-8")
        changed = change(text)
        if changed != text:
            schreibe_atomar(path, changed.encode("utf-8"))
        return text

    return k.mit_entwurf(path, description, write)


def _answer(k, **extra) -> dict:
    now = searched_now(k)
    return json_antwort({"berufe": now["gesuchte_berufe"], "schluessel": now["gesuchte_schluessel"], **extra})


def _change(k, path, description: str, change) -> dict:
    _write(k, path, description, change)
    return _answer(k)


def _removed_name(body) -> str:
    name = body.get("beruf") if isinstance(body, dict) else None
    if not isinstance(name, str) or not name.strip() or len(name) > MAX_SHOWN:
        raise ValueError(NO_NAME)
    return name.strip()


def _digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _own_term(name: object, kind: str) -> str:
    """The term as it goes into the profile, as long as Meine Angaben takes it in its field (#310)."""
    if name is None or (isinstance(name, str) and not name.strip()):
        raise ValueError(EMPTY[kind])
    chars = profile_limits.of_term(kind).chars
    clean = " ".join(name.split()) if isinstance(name, str) else ""
    if len(clean) > chars:
        raise ValueError(T(TOO_LONG, value=clean[:20], limit=chars))
    remark = search_plan.REQUIRED_REMARK.search(clean) if kind == search_plan.KIND_JOB else None
    if remark is not None:
        return _with_remark(clean, remark, chars)
    if not career.is_own_term(name, kind, chars):
        raise ValueError(NOT_VALID[kind])
    return clean


def _with_remark(clean: str, remark, chars: int) -> str:
    """«Berufsbildner (nur mit Informatik, ICT)» (G110): a term and, at its end, the words its hits need."""
    term = clean[:remark.start()].strip()
    if clean[remark.end():].strip() or not required_words.is_remark_valid(clean) or not career.is_own_term(term, search_plan.KIND_JOB, chars):
        raise ValueError(NOT_VALID[search_plan.KIND_JOB])
    return required_words.with_words(term, required_words.words_in(clean))


def add(k, parameter, body):
    path = _profile(k)
    kind = preferences.strictest_kind(k.daten)
    clean = _own_term(body.get("beruf") if isinstance(body, dict) else None, kind)
    sought = preferences.load(k.daten).sought

    def change(text: str) -> str:
        if search_terms.is_searched(text, clean):
            raise ValueError(T(ALREADY, name=clean))
        return search_terms.added(text, clean, sought)

    return _change(k, path, f"In die Suche aufgenommen: {clean}", change)


def remove(k, parameter, body):
    """Also says how to undo it: the digest of the former profile, whose draft `mit_entwurf` keeps."""
    path = _profile(k)
    clean = _removed_name(body)
    changed = {}

    def change(text: str) -> str:
        changed["after"] = search_terms.removed(text, clean)
        return changed["after"]

    before = _write(k, path, f"Aus der Suche entfernt: {clean}", change)
    return _answer(k, rueckgaengig=_digest(before) if changed["after"] != before else None)


def _former_text(k, path, digest: str) -> str | None:
    found = next((d for d in k.ablage.liste(path) if d.hash == digest), None)
    return k.ablage.inhalt(found.id).decode("utf-8") if found else None


def _line(body) -> str | None:
    """«Doppelt gesucht» (#377) removes a term from one line only; its Rückgängig names that line."""
    line = body.get("zeile")
    if line is not None and (not isinstance(line, str) or not line or len(line) > term_pairs.MAX_ID):
        raise ValueError(NO_UNDO)
    return line


def undo(k, parameter, body):
    """Rückgängig after Entfernen: the term back at its former place, or at the end if the profile changed since."""
    path = _profile(k)
    clean = _removed_name(body)
    digest = body.get("vorher")
    if not isinstance(digest, str) or not SHA256.fullmatch(digest):
        raise ValueError(NO_UNDO)
    line = _line(body)
    former = _former_text(k, path, digest)
    kind = preferences.strictest_kind(k.daten)
    sought = preferences.load(k.daten).sought
    at_end = {"value": False}

    def change(text: str) -> str:
        if line is not None:
            restored = term_pairs.restored(former, text, clean, line)
            at_end["value"] = restored != former
            if at_end["value"] and restored != text and not career.is_own_term(clean, kind, profile_limits.of_term(kind).chars):
                raise ValueError(NO_UNDO)
            return restored
        if former is not None and former != text and search_terms.removed(former, clean) == text:
            return former
        at_end["value"] = True
        if search_terms.is_searched(text, clean):
            return text
        if not career.is_own_term(clean, kind, profile_limits.of_term(kind).chars):
            raise ValueError(NO_UNDO)
        # G110: the term comes back with the required words it had
        words = required_words.written_words(former, clean) if former is not None else ()
        return search_terms.added(text, required_words.with_words(clean, words) if words else clean, sought)

    _write(k, path, f"Wieder in die Suche aufgenommen: {clean}", change)
    return _answer(k, am_ende=at_end["value"])


def _order(body) -> list[str]:
    names = body.get("berufe") if isinstance(body, dict) else None
    if (not isinstance(names, list) or len(names) > MAX_ORDERED
            or not all(isinstance(name, str) and name.strip() and len(name) <= MAX_SHOWN for name in names)):
        raise ValueError(NO_ORDER)
    return names


def reorder(k, parameter, body):
    """The order from Suche einstellen (G87): all terms searched now, the most important first, or nothing changes."""
    path = _profile(k)
    names = _order(body)
    return _change(k, path, ORDER_SAVED, lambda text: search_terms.reordered(text, names))


def _note_line(body) -> str:
    line = body.get("zeile") if isinstance(body, dict) else None
    if not isinstance(line, str) or not line.strip() or len(line) > MAX_NOTE_LINE:
        raise ValueError(NOTE_GONE)
    return line.strip()


def _note(text: str, line: str):
    """The note under Keywords written exactly as `line`, or None."""
    lines = search_plan.section_lines(text, search_terms.KEYWORDS_SECTION)
    return next((entry for entry in search_plan.keyword_lines(lines)
                 if entry.kind == line_labels.NOTE and entry.text == line), None)


def _note_terms(note) -> list[str]:
    """The terms of a note under Keywords as a group line would give them, each with its required words (G110)."""
    value = note.value if note.label else note.text[1:].strip()  # a line whose colon separates nothing is all terms
    return [required_words.with_words(term, required_words.words_in(part)) if required_words.words_in(part) else term
            for part in search_plan.ENTRY_COMMA.split(value)
            for term in map(str.strip, search_plan.split_terms(part)) if term]


def _adoptable(text: str, note) -> tuple[list[str], list[str], list[str]]:
    """The terms of a note, those not searched yet and those of them adopting would add. A line with sentences adds
    nothing (UI/UX ruling 6.12.2026), so the page, get_search_plan and the route agree."""
    if note.reason == line_labels.SENTENCES:
        return [], [], []
    terms = _note_terms(note)
    fresh = [term for term in terms if not search_terms.is_searched(text, term)]
    return terms, fresh, [clean for clean in map(_valid_job_term, fresh) if clean]


def unsearched_notes(text: str) -> list[dict]:
    """`nicht_gesucht` for Suche einstellen and get_search_plan: each note with its reason, whether «In die Kernliste
    übernehmen» would add a term (`uebernehmbar`) and whether all its terms are searched already (`alle_gesucht`)."""
    shown = []
    for entry in search_plan.unsearched_lines(text):
        note = _note(text, entry["zeile"])
        terms, fresh, valid = _adoptable(text, note) if note else ([], [], [])
        shown.append({**entry, "uebernehmbar": bool(valid), "alle_gesucht": bool(terms) and not fresh})
    return shown


def _adopted_to(path) -> str:
    """Where the draft says the terms went (#543); drafts are German, like the profile."""
    target = search_terms.new_term_target(path.read_text(encoding="utf-8"))
    if target["art"] == "suchrichtungen":
        return "als Suchrichtungen"
    return f"in „{target['gruppe']}“" if target["art"] == "gruppe" else "in die Kernliste"


def adopt_note(k, parameter, body):
    """«In die Kernliste übernehmen» (#494): the terms of a note join the search like own terms, the note stays as
    written; the whole line or nothing, so a full list writes no part of it."""
    path = _profile(k)
    line = _note_line(body)
    sought = preferences.load(k.daten).sought
    added = {"count": 0, "target": None}

    def change(text: str) -> str:
        added["target"] = search_terms.new_term_target(text)
        note = _note(text, line)
        if note is None:
            raise ValueError(NOTE_GONE)
        terms, fresh, valid = _adoptable(text, note)
        if not valid:
            raise ValueError(T(ALREADY, name=", ".join(terms)) if terms and not fresh else NOT_VALID[search_plan.KIND_JOB])
        changed = text
        for term in valid:
            before = changed
            changed = search_terms.added(changed, term, sought)
            added["count"] += changed != before
        return changed

    _write(k, path, f"Aus einer Notiz {_adopted_to(path)} übernommen: {line[:MAX_SHOWN]}", change)
    return _answer(k, anzahl=added["count"], ziel=added["target"])


def _valid_job_term(term: str) -> str | None:
    try:
        return _own_term(term, search_plan.KIND_JOB)
    except ValueError:
        return None


GET: dict = {}
POST = {"/api/beruf/vorschlag": suggest, "/api/beruf/aufnehmen": add, "/api/beruf/entfernen": remove,
        "/api/beruf/rueckgaengig": undo, "/api/beruf/reihenfolge": reorder, "/api/beruf/notiz-uebernehmen": adopt_note}
