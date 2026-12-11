"""Lokale Oberfläche des Bewerbungsbegleiters: Bewerbungen, Unterlagen prüfen, Versand erfassen,
Entwürfe und Versionen, Fotoausschnitt. Läuft nur auf 127.0.0.1.

  python app.py ../../bewerbungsassistent-daten
"""
import argparse
import logging
import pathlib
import sys
import webbrowser

import ai_settings
import routen_ablage
import routen_bewerbungen
import routen_foto
import routes_mark
import routen_inhalte
import routes_ai
import routes_dossier
import routes_backup
import routes_apply
import routes_certificates
import routes_career
import routes_chat
import routes_companies
import routes_cv_creation
import routes_own_files
import routes_own_key
import routes_rav
import routes_missing_ads
import routes_adopt_by_grade
import routes_adopt_exclusion
import routes_rate_all
import routes_page
import routes_page_limit
import routes_language_settings
import routes_cuts
import routes_decision_undo
import routes_delete
import routes_letter_edit
import routes_preferences
import routes_search
import routes_search_yield
import routes_sites
import routes_place_notices
import routes_term_pairs
import routes_terms
import routes_frame
import routes_dismissed_words
import routes_ai_exclusions
import routes_window
import pfade  # noqa: F401  (makes the module lebenslauf importable)
import build as lebenslauf_modul
from ablage import Ablage
from dateien import sichere_gitignore
from kontext import Kontext
from extension_access import ExtensionAccess
from server import Activity, Server
from versionen import waehle

SEITEN = {
    "/": "uebersicht.html",
    "/bewerbung": "bewerbung.html",
    "/entwuerfe": "entwuerfe.html",
    "/inhalte": "inhalte.html",
    "/inhalte.js": "inhalte.js",
    "/foto": "foto.html",
    "/dateien": "dateien.html",
    "/dateien.js": "dateien.js",
    "/dateien-logik.js": "dateien-logik.js",
    "/eigenes-anschreiben.js": "eigenes-anschreiben.js",
    "/firma-ausschliessen.js": "firma-ausschliessen.js",
    "/firmen-ausschluss.js": "firmen-ausschluss.js",
    "/dateien-ordner.js": "dateien-ordner.js",
    "/stil.css": "stil.css",
    "/app.js": "app.js",
    "/meldungen.js": "meldungen.js",
    "/dot-line.js": "dot-line.js",
    "/nobr.js": "nobr.js",
    "/table-cards.js": "table-cards.js",
    "/uebersicht.js": "uebersicht.js",
    "/uebersicht-logik.js": "uebersicht-logik.js",
    "/sidebar.js": "sidebar.js",
    "/sidebar-logic.js": "sidebar-logic.js",
    "/erweiterung-kopplung-logik.js": "erweiterung-kopplung-logik.js",
    "/erweiterung-kopplungen.js": "erweiterung-kopplungen.js",
    "/verbindungscode-logik.js": "verbindungscode-logik.js",
    "/verbindungscode.js": "verbindungscode.js",
    "/heute-logic.js": "heute-logic.js",
    "/danach-rows.js": "danach-rows.js",
    "/bewerbungen": "bewerbungen.html",
    "/bewerbungen.js": "bewerbungen.js",
    "/bewerbungen-logic.js": "bewerbungen-logic.js",
    "/bewerbungen-stand.js": "bewerbungen-stand.js",
    "/loeschen-logik.js": "loeschen-logik.js",
    "/bewerbungen-loeschen.js": "bewerbungen-loeschen.js",
    "/bewerbung-loeschen.js": "bewerbung-loeschen.js",
    "/loeschen.css": "loeschen.css",
    "/bewerbungen.css": "bewerbungen.css",
    "/unterlagen.css": "unterlagen.css",
    "/letter-editor.css": "letter-editor.css",
    "/letter-editor.js": "letter-editor.js",
    "/letter-editor-logik.js": "letter-editor-logik.js",
    "/lebenslauf-vorschau.css": "lebenslauf-vorschau.css",
    "/pass.js": "pass.js",
    "/bewerbung.js": "bewerbung.js",
    "/bewerbung-logik.js": "bewerbung-logik.js",
    "/bewerbung-texte.js": "bewerbung-texte.js",
    "/bewerbung-stand.js": "bewerbung-stand.js",
    "/naechste-bewerbung.js": "naechste-bewerbung.js",
    "/naechste-bewerbung-logik.js": "naechste-bewerbung-logik.js",
    "/stand-menu.js": "stand-menu.js",
    "/stand-menu-logik.js": "stand-menu-logik.js",
    "/unterlagen-sprache-logik.js": "unterlagen-sprache-logik.js",
    "/unterlagen-sprache.js": "unterlagen-sprache.js",
    "/stand-menu.css": "stand-menu.css",
    "/portal-status.js": "portal-status.js",
    "/jobroom-panel.js": "jobroom-panel.js",
    "/lebenslauf-anpassen.js": "lebenslauf-anpassen.js",
    "/lebenslauf-erstellen.js": "lebenslauf-erstellen.js",
    "/lebenslauf-erstellen-logik.js": "lebenslauf-erstellen-logik.js",
    "/lebenslauf-vorschau.js": "lebenslauf-vorschau.js",
    "/lebenslauf-vorschau-logik.js": "lebenslauf-vorschau-logik.js",
    "/unterlagen-wahl.js": "unterlagen-wahl.js",
    "/unterlagen-ergebnis.js": "unterlagen-ergebnis.js",
    "/unterlagen-schritt.js": "unterlagen-schritt.js",
    "/kuerzen-logik.js": "kuerzen-logik.js",
    "/kuerzen.js": "kuerzen.js",
    "/finding-row.js": "finding-row.js",
    "/dossier-texte.js": "dossier-texte.js",
    "/zeichen-logik.js": "zeichen-logik.js",
    "/zeichen.js": "zeichen.js",
    "/dossier-dialog-logik.js": "dossier-dialog-logik.js",
    "/dossier-dialog.js": "dossier-dialog.js",
    "/entwuerfe.js": "entwuerfe.js",
    "/entwuerfe-logik.js": "entwuerfe-logik.js",
    "/foto.js": "foto.js",
    "/ki.js": "ki.js",
    "/einwilligung.js": "einwilligung.js",
    "/einrichtung": "einrichtung.html",
    "/einrichtung.js": "einrichtung.js",
    "/einrichtung-logik.js": "einrichtung-logik.js",
    "/texte.js": "texte.js",
    "/treffer": "treffer.html",
    "/treffer.js": "treffer.js",
    "/treffer-logik.js": "treffer-logik.js",
    "/wieder-logik.js": "wieder-logik.js",
    "/treffer-wieder.js": "treffer-wieder.js",
    "/treffer-rueckgaengig.js": "treffer-rueckgaengig.js",
    "/treffer-zur-liste.js": "treffer-zur-liste.js",
    "/entschieden-logik.js": "entschieden-logik.js",
    "/bewerbung-wieder.js": "bewerbung-wieder.js",
    "/suchlauf-logik.js": "suchlauf-logik.js",
    "/suche-anzeige.js": "suche-anzeige.js",
    "/zeitfenster.js": "zeitfenster.js",
    "/suche-rahmen-logik.js": "suche-rahmen-logik.js",
    "/suche-rahmen.js": "suche-rahmen.js",
    "/verworfen-woerter-logik.js": "verworfen-woerter-logik.js",
    "/verworfen-woerter.js": "verworfen-woerter.js",
    "/ki-ausschluesse-logik.js": "ki-ausschluesse-logik.js",
    "/ki-ausschluesse.js": "ki-ausschluesse.js",
    "/suche-einstellen": "suche-einstellen.html",
    "/suche-einstellen.js": "suche-einstellen.js",
    "/titelfilter-logik.js": "titelfilter-logik.js",
    "/titelfilter-beispiele.js": "titelfilter-beispiele.js",
    "/weitere-seiten.js": "weitere-seiten.js",
    "/firmen": "firmen.html",
    "/firmen.js": "firmen.js",
    "/firmen-logik.js": "firmen-logik.js",
    "/kununu-pruefen.js": "kununu-pruefen.js",
    "/treffer-firma.js": "treffer-firma.js",
    "/firmen.css": "firmen.css",
    "/stellen.css": "stellen.css",
    "/merken-ab-note-logik.js": "merken-ab-note-logik.js",
    "/merken-ab-note.js": "merken-ab-note.js",
    "/haken-ausschluss-logik.js": "haken-ausschluss-logik.js",
    "/haken-ausschluss.js": "haken-ausschluss.js",
    "/stellen-reiter.js": "stellen-reiter.js",
    "/tab-row.js": "tab-row.js",
    "/heute.css": "heute.css",
    "/formular-logik.js": "formular-logik.js",
    "/beruf-vorschlag.js": "beruf-vorschlag.js",
    "/suchliste-logik.js": "suchliste-logik.js",
    "/suchliste.js": "suchliste.js",
    "/suche-ertrag-logik.js": "suche-ertrag-logik.js",
    "/suche-ertrag.js": "suche-ertrag.js",
    "/doppelt-gesucht.js": "doppelt-gesucht.js",
    "/nicht-gesucht-logik.js": "nicht-gesucht-logik.js",
    "/nicht-gesucht.js": "nicht-gesucht.js",
    "/orte-hinweise.js": "orte-hinweise.js",
    "/portal-wahl.js": "portal-wahl.js",
    "/suchbegriffe": "suchbegriffe.html",
    "/suchbegriffe.js": "suchbegriffe.js",
    "/suchbegriffe-logik.js": "suchbegriffe-logik.js",
    "/suchbegriffe-schalter.js": "suchbegriffe-schalter.js",
    "/suchbegriffe-gezaehlt.js": "suchbegriffe-gezaehlt.js",
    "/suchbegriffe-start.js": "suchbegriffe-start.js",
    "/suchbegriffe.css": "suchbegriffe.css",
    "/angaben": "angaben.html",
    "/einstellungen": "einstellungen.html",
    "/einstellungen.js": "einstellungen.js",
    "/einstellungen-logik.js": "einstellungen-logik.js",
    "/einstellungen.css": "einstellungen.css",
    "/ki-zugang.js": "ki-zugang.js",
    "/ki-fenster.js": "ki-fenster.js",
    "/claude-abo.js": "claude-abo.js",
    "/vorabversionen.js": "vorabversionen.js",
    "/app-entfernen-logik.js": "app-entfernen-logik.js",
    "/app-entfernen.js": "app-entfernen.js",
    "/seitengrenze.js": "seitengrenze.js",
    "/sprache-logik.js": "sprache-logik.js",
    "/sprachwahl.js": "sprachwahl.js",
    "/sprache.js": "sprache.js",
    "/browser-wahl.js": "browser-wahl.js",
    "/browser-wahl-logik.js": "browser-wahl-logik.js",
    "/ki-verwenden-logik.js": "ki-verwenden-logik.js",
    "/ki-verwenden.js": "ki-verwenden.js",
    "/ki-funktion-aus-logik.js": "ki-funktion-aus-logik.js",
    "/ki-funktion-aus.js": "ki-funktion-aus.js",
    # «Fragen an die KI» (MIN-376) is always there; whether it may ask the AI is the feature QUESTIONS (G134, #598)
    "/fragen": "fragen.html",
    "/fragen.js": "fragen.js",
    "/as-logo.svg": "as-logo.svg",
}
# DM Sans for stil.css and „Meine Angaben“ (MIN-369): the same files as the CV, served by the app, never from a CDN (CSP).
FONT_FILES = ("DMSans-400.ttf", "DMSans-400i.ttf", "DMSans-500.ttf", "DMSans-700.ttf")
SEITEN.update({f"/fonts/{name}": str(lebenslauf_modul.ROOT / "fonts" / name) for name in FONT_FILES})
GITIGNORE = [".entwuerfe/", ".build/", "bewerbungen/*/*.pdf", "bewerbungen/*/*.zip", "bewerbungen/*/an-formular/", "bewerbungen/*/zum-hochladen/", "dokumente/", ".ki/", "suche/", ".sicherung.yaml"]
log = logging.getLogger("bewerbungsbegleiter")


# Pages whose routes only the desktop part registers (desktop/start.py), by the route each page loads first.
# Without that route the page would load empty and fail on every save, so a note takes its place (#308).
DESKTOP_ONLY_PAGE = "nur-in-der-app.html"
DESKTOP_PAGES = {"/angaben": ("/api/angaben/stand", DESKTOP_ONLY_PAGE)}

QUESTIONS_LINK = '<li><a class="app-nav__link" href="/fragen" data-target="fragen">Fragen an die KI</a></li>'


def hidden_links(k: Kontext) -> tuple[str, ...]:
    """The menu shows «Fragen an die KI» only while that feature may use the AI (G134, #598)."""
    return () if ai_settings.enabled(k.daten, ai_settings.QUESTIONS) else (QUESTIONS_LINK,)


def erstelle_kontext(daten: pathlib.Path, build: pathlib.Path | None = None) -> Kontext:
    """State for one data folder; the desktop app swaps it when the person chooses another folder."""
    daten = daten.resolve()
    if not daten.is_dir():
        raise ValueError(f"Datenordner nicht gefunden: {daten}")  # kein UI-Text: the log of the start, setup checks first
    sichere_gitignore(daten, GITIGNORE)
    return Kontext(daten=daten, build=(build or daten / ".build").resolve(), ablage=Ablage(daten),
                   versionierung=waehle(daten))


def erstelle_server(daten: pathlib.Path, build: pathlib.Path | None = None, port: int = 0, kontext: Kontext | None = None,
                    extra_routes: tuple[dict, dict] = ({}, {}), body_limits: dict[str, int] | None = None,
                    activity: Activity | None = None, extension: ExtensionAccess | None = None) -> Server:
    """extra_routes: (GET, POST) of the desktop app, e.g. version and update (MIN-342).
    extension: pairing and access of the browser extension (#406); without it the server has no way in for it."""
    k = kontext or erstelle_kontext(daten, build)
    routen_get = {**routen_bewerbungen.GET, **routen_ablage.GET, **routen_foto.GET, **routen_inhalte.GET,
                  **routes_ai.GET, **routes_dossier.GET, **routes_mark.GET, **routes_chat.GET, **routes_own_key.GET, **routes_own_files.GET, **routes_cv_creation.GET, **routes_sites.GET, **routes_search.GET, **routes_search_yield.GET, **routes_term_pairs.GET, **routes_place_notices.GET,**routes_rate_all.GET, **routes_adopt_by_grade.GET, **routes_adopt_exclusion.GET,**routes_backup.GET, **routes_certificates.GET, **routes_apply.GET, **routes_rav.GET, **routes_career.GET, **routes_preferences.GET, **routes_page_limit.GET, **routes_language_settings.GET,**routes_companies.GET, **routes_terms.GET, **routes_window.GET, **routes_frame.GET, **routes_dismissed_words.GET, **routes_ai_exclusions.GET, **extra_routes[0]}
    routen_post = {**routen_bewerbungen.POST, **routes_delete.POST, **routes_decision_undo.POST, **routen_ablage.POST, **routen_foto.POST, **routen_inhalte.POST,
                   **routes_ai.POST, **routes_dossier.POST, **routes_mark.POST, **routes_chat.POST, **routes_own_key.POST, **routes_own_files.POST, **routes_cv_creation.POST, **routes_sites.POST, **routes_search.POST, **routes_term_pairs.POST, **routes_place_notices.POST,**routes_adopt_by_grade.POST, **routes_adopt_exclusion.POST,**routes_page.POST, **routes_missing_ads.POST, **routes_backup.POST, **routes_certificates.POST, **routes_apply.POST, **routes_rav.POST, **routes_career.POST, **routes_preferences.POST, **routes_page_limit.POST, **routes_language_settings.POST,**routes_cuts.POST, **routes_letter_edit.POST, **routes_companies.POST, **routes_terms.POST, **routes_window.POST, **routes_frame.POST, **routes_dismissed_words.POST, **routes_ai_exclusions.POST, **extra_routes[1]}
    limits = {**routes_own_files.BODY_LIMITS, **routen_foto.BODY_LIMITS, **routes_mark.BODY_LIMITS, **(body_limits or {})}
    return Server(k, routen_get, routen_post, SEITEN, port, limits, hidden_links=hidden_links, activity=activity,
                  stand_ins=DESKTOP_PAGES, extension=extension)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Lokale Oberfläche des Bewerbungsbegleiters")
    ap.add_argument("daten", help="Privater Datenordner (mit cv.yaml)")
    ap.add_argument("--build-dir", help="Ordner für Zwischenstände (Standard: <daten>/.build)")
    ap.add_argument("--port", type=int, default=0, help="Port (Standard: ein freier Port)")
    ap.add_argument("--kein-browser", action="store_true", help="Browser nicht automatisch öffnen")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    try:
        server = erstelle_server(pathlib.Path(args.daten), pathlib.Path(args.build_dir) if args.build_dir else None, args.port)
    except (ValueError, OSError) as fehler:
        sys.exit(f"Fehler: {fehler}")
    log.info("Bewerbungsbegleiter läuft auf %s (beenden mit Ctrl+C)", server.entry_url if args.kein_browser else server.url)
    if not args.kein_browser:
        webbrowser.open(server.entry_url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
