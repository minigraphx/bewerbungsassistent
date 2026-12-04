"""Missing translations (#414, G10, docs/design/sprachen.md).

    python -m sprachen_pruefen [--alle] [--katalog <ordner>] [datei …]

Prints `datei:zeile: text [fr,en]` for each text that lacks a language in the catalog, `[Texte.t]` for a German
literal a script shows without Texte.t and `[T]` for a Python message built with an f-string outside T; the exit code is 1 with a gap. Without files it checks FERTIG, with --alle
every source of the app. tests/test_sprachen.py runs the same checks in the gate, together with the catalog's own
consistency (catalog_problems) and entries no source uses (orphans).
"""
import argparse
import dataclasses
import pathlib
import re
import sys
from typing import Iterable, Iterator, Mapping

import language_sources
import translation_catalog
from translation_catalog import FALLBACK, LANGUAGES, SET_PREFIX

BASE = language_sources.BASE
DESKTOP = BASE.parent / "desktop"
ROOT = BASE.parent
ONBOARDING = ROOT / "onboarding"
LEBENSLAUF = ROOT / "lebenslauf"
# Files whose every text is in the catalog in fr and en; each item of #95 adds the files of its page, the last one
# replaces the list with every source (Andy, 23.11.2026: after the switch, every new text needs fr and en).
# Entries as BASE / "seiten/heute.html".
FERTIG: tuple[pathlib.Path, ...] = (
    # The shared frame of every page (#416): navigation, messages, update and backup, consent and the window
    # „KI einrichten“, with the server's own messages and the routes of the AI and of Suche einstellen.
    BASE / "seiten/nur-in-der-app.html", BASE / "seiten/app.js", BASE / "seiten/sidebar.js",
    BASE / "seiten/sidebar-logic.js", BASE / "seiten/meldungen.js", BASE / "seiten/einwilligung.js",
    BASE / "seiten/ki-zugang.js", BASE / "seiten/ki-fenster.js",
    BASE / "server.py", BASE / "ai/errors.py", BASE / "routes_ai.py", BASE / "ai/consent.py", BASE / "routes_frame.py",
    # The page Einstellungen (#417): its scripts, texte.js and uebersicht-logik.js that it loads, and the routes it
    # calls, also those the desktop app adds.
    BASE / "seiten/einstellungen.html", BASE / "seiten/texte.js", BASE / "seiten/dot-line.js",
    BASE / "seiten/uebersicht-logik.js", BASE / "seiten/einstellungen-logik.js", BASE / "seiten/einstellungen.js",
    BASE / "seiten/claude-abo.js", BASE / "seiten/vorabversionen.js", BASE / "seiten/browser-wahl-logik.js",
    BASE / "seiten/browser-wahl.js", BASE / "seiten/seitengrenze.js", BASE / "seiten/sprache-logik.js",
    BASE / "seiten/sprache.js", BASE / "seiten/sprachwahl.js",  # the language switch on every page (#435)
    BASE / "seiten/erweiterung-kopplung-logik.js", BASE / "seiten/erweiterung-kopplungen.js",  # pairings (#408)
    BASE / "seiten/verbindungscode-logik.js", BASE / "seiten/verbindungscode.js",  # the code to connect (#470)
    BASE / "routes_own_key.py", BASE / "ai/own_key.py", BASE / "routes_language_settings.py",
    BASE / "language_settings.py", BASE / "routes_preferences.py", BASE / "preferences.py",
    BASE / "routes_page_limit.py", BASE / "page_limit.py", BASE / "ai/connection.py",
    DESKTOP / "routes_app.py", DESKTOP / "routes_claude.py", DESKTOP / "routes_browser.py",
    # The page Einrichtung (#418): its scripts, the routes of the first run with the folder check and the native
    # dialogs, and the folder that „Ordner zeigen“ opens.
    BASE / "seiten/einrichtung.html", BASE / "seiten/einrichtung-logik.js", BASE / "seiten/einrichtung.js",
    BASE / "ordner.py",
    DESKTOP / "routes_setup.py", DESKTOP / "setup.py", DESKTOP / "dialogs.py",
    # The page Heute (#419): its scripts, the Job-Room routes and why an ad text is missing. The routes of the register
    # (routen_bewerbungen.py, register.py), of applying (routes_apply.py, apply.py) and of the search (routes_search.py)
    # mainly serve other pages; their messages Heute shows are translated, the modules follow with those pages.
    BASE / "seiten/uebersicht.html", BASE / "seiten/heute-logic.js", BASE / "seiten/pass.js", BASE / "seiten/uebersicht.js",
    BASE / "routes_rav.py", BASE / "rav.py", BASE / "missing_ads.py",
    # The page Bewerbungen (#420): its scripts, the register and the routes of the list, of entering a job and of the
    # choice to apply. apply.py and the modules behind the documents and the dispatch follow with the Bewerbung page.
    BASE / "seiten/bewerbungen.html", BASE / "seiten/bewerbungen-logic.js", BASE / "seiten/wieder-logik.js",
    BASE / "seiten/bewerbungen.js", BASE / "routen_bewerbungen.py", BASE / "register.py", BASE / "routes_apply.py",
    # The shared search logic (#421): the scripts without DOM that Stellen, Suche einstellen, Suchbegriffe prüfen and
    # Firmen share, with the kununu check and the exclusion of companies; the pages follow with #422 to #424.
    BASE / "seiten/treffer-logik.js", BASE / "seiten/suchbegriffe-logik.js", BASE / "seiten/verworfen-woerter-logik.js",
    BASE / "seiten/suche-anzeige.js", BASE / "seiten/firmen-logik.js", BASE / "seiten/kununu-pruefen.js",
    BASE / "seiten/firmen-ausschluss.js",
    # The page Stellen (#422): its scripts and the modules behind its routes. search_plan.py, hits.py and the routes of
    # Firmen and of Suche einstellen mainly serve other pages: the hints and refusals Stellen shows are translated,
    # the modules follow with #423 to #425.
    BASE / "seiten/treffer.html", BASE / "seiten/suchlauf-logik.js", BASE / "seiten/treffer-firma.js",
    BASE / "seiten/suchbegriffe-start.js", BASE / "seiten/haken-ausschluss-logik.js", BASE / "seiten/haken-ausschluss.js",
    BASE / "seiten/treffer-wieder.js", BASE / "seiten/treffer.js", BASE / "seiten/merken-ab-note-logik.js",
    BASE / "seiten/merken-ab-note.js",
    BASE / "routes_search.py", BASE / "routes_rate_all.py", BASE / "rate_all.py", BASE / "routes_adopt_by_grade.py",
    BASE / "routes_adopt_exclusion.py", BASE / "excluded_companies.py", BASE / "search_window.py",
    BASE / "search_stages.py", BASE / "amount_text.py", BASE / "ui_message.py",
    # The page Firmen (#423): its scripts and the modules behind its routes; /api/suche/liste for the tab counts is
    # routes_search.py above.
    BASE / "seiten/firmen.html", BASE / "seiten/firmen.js", BASE / "seiten/stellen-reiter.js",
    BASE / "routes_companies.py", BASE / "companies.py",
    # Suche einstellen, part A (#424): the page, the search list, portals, time window, region card, place notices and
    # suggestions, with the modules behind /api/beruf/*, /rahmen, /zeitfenster and /orte-hinweise*; /liste,
    # /einstellungen and /angebot are routes_search.py above. Yield, duplicates, further sites, the words from dismissed
    # hits, the AI exclusions and Suchbegriffe prüfen follow with #425.
    BASE / "seiten/suche-einstellen.html", BASE / "seiten/suche-einstellen.js", BASE / "seiten/suchliste-logik.js",
    BASE / "seiten/suchliste.js", BASE / "seiten/portal-wahl.js", BASE / "seiten/zeitfenster.js",
    BASE / "seiten/suche-rahmen-logik.js", BASE / "seiten/suche-rahmen.js", BASE / "seiten/orte-hinweise.js",
    BASE / "seiten/beruf-vorschlag.js",
    BASE / "routes_career.py", BASE / "ai/career.py", BASE / "search_terms.py", BASE / "routes_window.py",
    BASE / "routes_place_notices.py", BASE / "place_notices.py", BASE / "search_frame.py", BASE / "portal_places.py",
    BASE / "search_plan.py", BASE / "routes_frame.py",
    # Suche einstellen, part B, and Suchbegriffe prüfen (#425): yield, duplicates, further sites, the words from
    # dismissed hits, the AI exclusions and the title filter examples, the page /suchbegriffe, and the modules behind
    # /api/suche/ertrag, /doppelt*, /weitere-seiten, /verworfen-woerter*, /ki-ausschluesse* and /api/suchbegriffe/*.
    BASE / "seiten/suche-ertrag-logik.js", BASE / "seiten/suche-ertrag.js", BASE / "seiten/doppelt-gesucht.js",
    BASE / "seiten/weitere-seiten.js", BASE / "seiten/verworfen-woerter.js", BASE / "seiten/ki-ausschluesse-logik.js",
    BASE / "seiten/ki-ausschluesse.js", BASE / "seiten/titelfilter-logik.js", BASE / "seiten/titelfilter-beispiele.js",
    BASE / "seiten/suchbegriffe.html", BASE / "seiten/suchbegriffe-schalter.js", BASE / "seiten/suchbegriffe-gezaehlt.js",
    BASE / "seiten/suchbegriffe.js",
    BASE / "search_yield.py", BASE / "routes_search_yield.py", BASE / "title_examples.py", BASE / "routes_terms.py",
    BASE / "term_evidence.py", BASE / "term_changes.py", BASE / "term_moves.py", BASE / "ai/term_review.py",
    BASE / "term_pairs.py", BASE / "term_pair_texts.py", BASE / "routes_term_pairs.py", BASE / "own_sites.py",
    BASE / "routes_sites.py", BASE / "ai/site_list.py", BASE / "dismissed_words.py", BASE / "routes_dismissed_words.py",
    BASE / "routes_ai_exclusions.py", BASE / "ai/exclusion_reasons.py", BASE / "rating_exclusion.py",
    # The page Bewerbung and its steps (#426): the page itself, its logic without DOM, the form, the notice of a job
    # advertised again, applying through the form, recording the dispatch and approving the letter. routes_apply,
    # routes_rav, rav and routen_bewerbungen are above; the main script, the check, the AI, the documents and the
    # editors the page loads follow with #427 and later steps.
    BASE / "seiten/bewerbung.html", BASE / "seiten/bewerbung-logik.js", BASE / "seiten/formular-logik.js",
    BASE / "seiten/bewerbung-wieder.js",
    BASE / "apply.py", BASE / "versand.py", BASE / "letter_approval.py", BASE / "form_copy.py",
    # The main script of the page Bewerbung and its check (#427): bewerbung.js and its words, the AI step, the own
    # letter, the folder of files and the exclusion of the company, and the modules behind the findings, the documents,
    # the variants and the certificates.
    BASE / "seiten/bewerbung.js", BASE / "seiten/bewerbung-texte.js", BASE / "seiten/ki.js", BASE / "seiten/firma-ausschliessen.js",
    BASE / "seiten/eigenes-anschreiben.js", BASE / "seiten/dateien-ordner.js",
    BASE / "pruefung.py", BASE / "layout_check.py", BASE / "layout_confirmed.py", BASE / "unterlagen.py",
    BASE / "varianten.py", BASE / "certificates.py", BASE / "routes_certificates.py",
    # Lebenslauf erstellen, its preview and the AI's suggestions, the documents step and the cuts (#428), with the
    # routes and modules behind them.
    BASE / "seiten/lebenslauf-erstellen-logik.js", BASE / "seiten/lebenslauf-erstellen.js",
    BASE / "seiten/lebenslauf-vorschau-logik.js", BASE / "seiten/lebenslauf-vorschau.js",
    BASE / "seiten/lebenslauf-anpassen.js", BASE / "seiten/unterlagen-wahl.js", BASE / "seiten/unterlagen-ergebnis.js",
    BASE / "seiten/unterlagen-schritt.js", BASE / "seiten/kuerzen-logik.js", BASE / "seiten/kuerzen.js",
    BASE / "routes_cv_creation.py", BASE / "cv_creation.py", BASE / "created_look.py", BASE / "cv_design.py",
    BASE / "routes_cv_preview.py", BASE / "cv_preview.py", BASE / "pdf_thumbnail.py", BASE / "routes_cv_suggestions.py",
    BASE / "ai/cv_suggestions.py", BASE / "routes_cuts.py", BASE / "cut_choice.py", BASE / "cv_cuts.py",
    # The letter editor, greeting and thanks, the mark and the dialog «Dossier gestalten» (#429), the last scripts of
    # the page Bewerbung, with every route module its scripts call and the modules behind them: the own letter, the
    # drafts and the backup. routen_inhalte and proof_kinds, which serve other pages, follow below with #430.
    BASE / "seiten/finding-row.js", BASE / "seiten/letter-editor-logik.js", BASE / "seiten/letter-editor.js",
    BASE / "seiten/dossier-texte.js", BASE / "seiten/zeichen-logik.js", BASE / "seiten/zeichen.js",
    BASE / "seiten/dossier-dialog-logik.js", BASE / "seiten/dossier-dialog.js",
    BASE / "routes_letter_edit.py", BASE / "letter_edit.py", BASE / "inhalte.py", BASE / "routes_dossier.py",
    BASE / "dossier_texts.py", BASE / "ai/tasks.py", BASE / "routes_mark.py", BASE / "mark_settings.py",
    BASE / "logo_file.py", BASE / "routes_own_files.py", BASE / "own_files.py", BASE / "routen_ablage.py",
    BASE / "draft_groups.py", BASE / "routes_backup.py", BASE / "backup.py",
    # Lebenslauf und Dateien, Foto, Entwürfe, Inhalte and Fragen (#430): the five pages, their scripts, every route
    # module they call and the modules behind them, the photos, the chat, the drafts, the versions and the data folder.
    BASE / "seiten/dateien.html", BASE / "seiten/dateien-logik.js", BASE / "seiten/dateien.js",
    BASE / "seiten/foto.html", BASE / "seiten/foto.js", BASE / "seiten/entwuerfe.html", BASE / "seiten/entwuerfe-logik.js",
    BASE / "seiten/entwuerfe.js", BASE / "seiten/inhalte.html", BASE / "seiten/inhalte.js", BASE / "seiten/fragen.html",
    BASE / "seiten/fragen.js",
    BASE / "routen_foto.py", BASE / "photo_file.py", BASE / "photos.py", BASE / "photo_shown.py", BASE / "routen_inhalte.py",
    BASE / "routes_chat.py", BASE / "ai/chat.py", BASE / "proof_kinds.py", BASE / "ablage.py", BASE / "versionen.py",
    BASE / "dateien.py",
    # Meine Angaben, the form (#431): the page around it, built from onboarding/src/template.html, the texts of
    # form.json and the T the scripts say them through; the steps and checks with their own words (#432).
    # Under ROOT, so that the guide's check of the data folder sees form.json as part of the app.
    BASE / "seiten/angaben.html", ROOT / "onboarding/form.json", ROOT / "onboarding/src/words.js",
    ROOT / "onboarding/src/app.js", ROOT / "onboarding/src/steps.js", ROOT / "onboarding/src/dom.js",
    ROOT / "onboarding/src/validate.js",
    # Meine Angaben, the documents and the prefill (#433): every other script the page runs, its routes and the
    # onboarding modules behind them. The skill einstieg and the import scripts keep their German, since T is German.
    ROOT / "onboarding/src/model.js", ROOT / "onboarding/src/presets.js", ROOT / "onboarding/src/documents.js",
    ROOT / "onboarding/src/zip.js", ROOT / "onboarding/src/uploadstore.js", ROOT / "onboarding/src/uploads.js",
    ROOT / "onboarding/src/appbackend.js", ROOT / "onboarding/src/kindguess.js", ROOT / "onboarding/src/droparea.js",
    ROOT / "onboarding/src/appuploads.js", ROOT / "onboarding/src/appestimate.js", ROOT / "onboarding/src/prefill.js",
    ROOT / "onboarding/src/replacechoice.js", DESKTOP / "routes_angaben.py",
    *(ROOT / "onboarding" / name for name in (
        "archive.py", "basics_merge.py", "basics_read.py", "basics_slots.py", "convert.py", "cv_merge.py", "cv_read.py",
        "documents.py", "import_bundle.py", "import_documents.py", "known_tags.py", "markdown_files.py", "prefill.py",
        "prefill_estimate.py", "read_documents.py", "rejected.py", "text_diff.py", "validation.py", "values.py")),
    # The checks of the letter (#453): lebenslauf/anschreiben.py refuses in German with template and values, and
    # refusal_messages makes them messages of the letter editor, Inhalte als Text and Unterlagen erstellen.
    LEBENSLAUF / "anschreiben.py", BASE / "refusal_messages.py",
    # The checks of the photo crop and the headings (#455): fotoausschnitt.py and build.py refuse the same way, said
    # on the page Foto and wherever the app builds a CV.
    LEBENSLAUF / "fotoausschnitt.py", LEBENSLAUF / "build.py",
)
LEFTOVER = "Texte.t"
PYTHON_LEFTOVER = "T"
REQUIRED_FORMS = {"fr": ("sie", "du"), "en": ("sie",)}
FORMS = ("sie", "du", "lehrstelle")
PLACEHOLDER = re.compile(r"\{(\w+)\}")


@dataclasses.dataclass(frozen=True)
class Gap:
    path: str
    line: int
    text: str
    missing: tuple[str, ...]

    def __str__(self) -> str:
        return f"{self.path}:{self.line}: {self.text} [{','.join(self.missing)}]"


def _shown(path: pathlib.Path) -> str:
    resolved = path.resolve()
    return str(resolved.relative_to(BASE)) if resolved.is_relative_to(BASE) else str(path)


def _missing(item: language_sources.Item, catalog: translation_catalog.Catalog) -> tuple[str, ...]:
    if item.kind == "leftover":
        return (PYTHON_LEFTOVER if item.path.suffix == ".py" else LEFTOVER,)
    if item.kind == "set":
        return tuple(language for language in LANGUAGES if not catalog.form(item.text, language, "sie"))
    return tuple(language for language in LANGUAGES if not catalog.text(item.text, language))


def gaps(paths: Iterable[pathlib.Path], catalog: translation_catalog.Catalog) -> tuple[Gap, ...]:
    found = ((item, _missing(item, catalog)) for item in language_sources.items(paths))
    return tuple(Gap(_shown(item.path), item.line, SET_PREFIX + item.text if item.kind == "set" else item.text, missing)
                 for item, missing in found if missing)


def _placeholders(text: str) -> set[str]:
    return set(PLACEHOLDER.findall(text))


def _value_problems(key: str, where: str, value, german: str) -> Iterator[str]:
    if not isinstance(value, str) or not value.strip():
        yield f"{key}: {where} empty"
    elif _placeholders(value) != _placeholders(german):
        yield f"{key}: {where} placeholders {sorted(_placeholders(value))} instead of {sorted(_placeholders(german))}"


def _languages(key: str, entry) -> Iterator[str]:
    if not isinstance(entry, Mapping):
        yield f"{key}: expected an object with fr and en"
        return
    yield from (f"{key}: unknown language {language}" for language in entry if language not in LANGUAGES)
    yield from (f"{key}: {language} missing" for language in LANGUAGES if language not in entry)


def _text_problems(key: str, entry) -> Iterator[str]:
    yield from _languages(key, entry)
    if isinstance(entry, Mapping):
        for language in LANGUAGES:
            if language in entry:
                yield from _value_problems(key, language, entry[language], key)


def _german_form(german: Mapping[str, str], form: str) -> str:
    return next(german[name] for name in FALLBACK[form] if german.get(name))


def _form_problems(key: str, language: str, forms, german: Mapping[str, str]) -> Iterator[str]:
    if not isinstance(forms, Mapping):
        yield f"{key}: {language} expected the forms sie, du, lehrstelle"
        return
    required = REQUIRED_FORMS[language] + (("lehrstelle",) if "lehrstelle" in german else ())
    yield from (f"{key}: {language} unknown form {form}" for form in forms if form not in FORMS)
    yield from (f"{key}: {language} {form} missing" for form in required if form not in forms)
    for form in (form for form in FORMS if form in forms):
        yield from _value_problems(key, f"{language} {form}", forms[form], _german_form(german, form))


def _set_problems(key: str, entry, sets: Mapping[str, Mapping[str, str]]) -> Iterator[str]:
    german = sets.get(key[len(SET_PREFIX):])
    if german is None:
        yield f"{key}: not in texte.js"
        return
    yield from _languages(key, entry)
    if isinstance(entry, Mapping):
        for language in (language for language in LANGUAGES if language in entry):
            yield from _form_problems(key, language, entry[language], german)


def catalog_problems(catalog: translation_catalog.Catalog, sets: Mapping[str, Mapping[str, str]]) -> tuple[str, ...]:
    """fr and en present and not empty, the same placeholders as the German, text sets that texte.js has."""
    return tuple(problem for key, entry in catalog.entries.items()
                 for problem in (_set_problems(key, entry, sets) if key.startswith(SET_PREFIX)
                                 else _text_problems(key, entry)))


def orphans(catalog: translation_catalog.Catalog, items: Iterable[language_sources.Item],
            sets: Mapping[str, Mapping[str, str]]) -> tuple[str, ...]:
    """Plain entries no source shows; a text set is checked against texte.js in catalog_problems."""
    used = {item.text for item in items if item.kind != "set"}
    return tuple(key for key in catalog.entries if not key.startswith(SET_PREFIX) and key not in used)


def app_sources() -> tuple[pathlib.Path, ...]:
    """The pages, scripts and modules of bewerbungen, the routes the desktop app adds to them (#417), the folder
    check and system dialogs whose texts the setup routes pass on (#418), and the form and scripts Meine Angaben is
    built from (#431), with the modules behind its routes (#433), and the letter checks (#453) and the checks of
    the photo crop and the headings (#455) of lebenslauf."""
    patterns = ((BASE, "seiten/*.html"), (BASE, "seiten/*.js"), (BASE, "*.py"), (BASE, "ai/*.py"),
                (DESKTOP, "routes_*.py"), (DESKTOP, "setup.py"), (DESKTOP, "dialogs.py"),
                (ONBOARDING, "form.json"), (ONBOARDING, "src/*.js"), (ONBOARDING, "*.py"),
                (LEBENSLAUF, "anschreiben.py"), (LEBENSLAUF, "fotoausschnitt.py"), (LEBENSLAUF, "build.py"))
    return tuple(path for folder, pattern in patterns for path in sorted(folder.glob(pattern)))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m sprachen_pruefen", description="Fehlende Übersetzungen")
    parser.add_argument("dateien", nargs="*", type=pathlib.Path, help="Dateien (Standard: FERTIG)")
    parser.add_argument("--alle", action="store_true", help="jede Quelle der App")
    parser.add_argument("--katalog", type=pathlib.Path, default=translation_catalog.CATALOG_DIR, help="Ordner des Katalogs")
    args = parser.parse_args(argv)
    try:
        catalog = translation_catalog.load(args.katalog)
    except translation_catalog.CatalogError as error:
        print(f"Katalog: {error}", file=sys.stderr)
        return 2
    paths = app_sources() if args.alle else tuple(args.dateien) or FERTIG
    found = gaps(paths, catalog)
    for gap in found:
        print(gap)
    if found:
        print(f"{len(found)} Texte ohne Übersetzung", file=sys.stderr)
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
