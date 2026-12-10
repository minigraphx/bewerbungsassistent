"""A portal's run notes as codes (#547); invented data only.

The extension reports what happened in a run as `notizen`, a list of codes with values, instead of German text in
`problem`. The app keeps known codes with their checked values and anything else only as the unknown code, so no
raw text of the extension is stored, and a portal with notes alone still counts as a problem (G32).
"""
import datetime

import pytest

import run_notes
import search_plan
import search_window
from hits import Hits
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

FINISH = "/api/suche/abschluss"
NOTES = "notizen"


def finished(s, portal: dict) -> dict:
    status, _ = post(s, FINISH, {"portale": {"jobs.ch": {"treffer": 0, "neu": 0, "problem": "", **portal}}})
    assert status == 200
    return listing(s)["letzte_suche"]["portale"]["jobs.ch"]


@pytest.mark.parametrize("note", [
    {"code": "abgebrochen"}, {"code": "rueckfall"}, {"code": "unbekannt"}, {"code": "aeltere-app"},
    {"code": "beruf-unbekannt", "wert": "Beruf7"}, {"code": "ort-unbekannt", "wert": "Nordstadt"},
    {"code": "status", "status": 503}, {"code": "spaeter", "anzahl": 3}, {"code": "ohne-text", "anzahl": 1},
    {"code": "nicht-geladen", "anzahl": 2}, {"code": "ausgesetzt"}, {"code": "seite-spaeter", "anzahl": 4},
    {"code": "ausgelassen", "anzahl": 2, "hoechstens": 10}, {"code": "nichts-gefunden"}, {"code": "ohne-begriffe"},
    {"code": "zugriff-fehlt"}, {"code": "anmeldung"}, {"code": "pruefung"},
    {"code": "weiterleitung", "host": "anmelden.example"},
])
def test_the_run_keeps_each_known_note_with_its_values(search, note):  # noqa: F811
    assert finished(search, {NOTES: [note]})[NOTES] == [note]


@pytest.mark.parametrize("raw", [{"code": "Zeitüberschreitung beim Laden"}, {"code": 7}, "Die Seite lädt nicht.", {}])
def test_a_note_that_is_no_code_is_kept_only_as_the_unknown_code(search, raw):  # noqa: F811
    portal = finished(search, {NOTES: [raw]})

    assert portal[NOTES] == [{"code": "unbekannt"}]
    assert "lädt" not in str(portal) and "Zeit" not in str(portal)


def test_values_that_are_not_what_the_code_needs_are_left_out(search):  # noqa: F811
    notes = [{"code": "status", "status": "503"}, {"code": "spaeter", "anzahl": -1, "fremd": "x"},
             {"code": "beruf-unbekannt", "wert": "B" * 500}, {"code": "anmeldung", "anzahl": True}]

    kept = finished(search, {NOTES: notes})[NOTES]

    assert kept[0] == {"code": "status"} and kept[1] == {"code": "spaeter"} and kept[3] == {"code": "anmeldung"}
    assert kept[2]["code"] == "beruf-unbekannt" and len(kept[2]["wert"]) <= 100


def test_the_notes_of_a_run_are_bounded(search):  # noqa: F811
    notes = [{"code": "beruf-unbekannt", "wert": f"Beruf{n}"} for n in range(200)]

    assert len(finished(search, {NOTES: notes})[NOTES]) <= 30


def test_notes_that_are_no_list_are_refused(search):  # noqa: F811
    status, _ = post(search, FINISH, {"portale": {"jobs.ch": {"treffer": 0, "neu": 0, "problem": "", NOTES: "Suche abgebrochen."}}})

    assert status == 400


def test_a_portal_with_notes_alone_is_no_success(search):  # noqa: F811
    finished(search, {NOTES: [{"code": "abgebrochen"}]})

    assert "jobs.ch" not in Hits(search.kontext.daten).last_success()


def test_a_portal_not_searched_with_notes_alone_says_when_it_catches_up():
    # #578: only a portal the run did not search says this in its line
    portals = {"job-room": {"treffer": 5, "neu": 2, "problem": ""},
               "jobs.ch": {"treffer": 0, "neu": 0, "problem": "", NOTES: [{"code": "unbekannt"}], "nicht_gesucht": True}}
    last = {"datum": "2026-11-09", "portale": portals, "erfolgreich_am": {"job-room": "2026-11-09", "jobs.ch": "2026-11-06"}}

    shown = search_window.display(search_plan.KIND_JOB, 21, ("job-room", "jobs.ch"), last, datetime.date(2026, 11, 10))

    assert shown["nachholen"] == {"jobs.ch": "Sobald die Suche dort wieder geht, holt sie die Inserate ab 06.11.2026 nach."}


def test_a_run_without_notes_stays_as_it_was(search):  # noqa: F811
    portal = finished(search, {"treffer": 2, "neu": 1, NOTES: []})

    assert NOTES not in portal
    assert "jobs.ch" in Hits(search.kontext.daten).last_success()


@pytest.mark.parametrize("notes", [[{"code": "spaeter", "anzahl": 3}], [{"code": "ohne-text", "anzahl": 1}],
                                   [{"code": "nicht-geladen", "anzahl": 2}, {"code": "seite-spaeter", "anzahl": 4}],
                                   [{"code": "ausgelassen", "anzahl": 2, "hoechstens": 10}]])
def test_counted_notes_alone_promise_no_catch_up(notes):
    # #556: no search failed, so «Sobald die Suche dort wieder geht …» would claim a failure that did not happen
    portals = {"job-room": {"treffer": 5, "neu": 2, "problem": "", NOTES: notes},
               "jobs.ch": {"treffer": 0, "neu": 0, "problem": "", NOTES: [*notes, {"code": "status", "status": 503}],
                           "nicht_gesucht": True}}
    last = {"datum": "2026-11-09", "portale": portals, "erfolgreich_am": {"job-room": "2026-11-06", "jobs.ch": "2026-11-06"}}

    shown = search_window.display(search_plan.KIND_JOB, 21, ("job-room", "jobs.ch"), last, datetime.date(2026, 11, 10))

    assert shown["nachholen"] == {"jobs.ch": "Sobald die Suche dort wieder geht, holt sie die Inserate ab 06.11.2026 nach."}


def test_counted_notes_are_codes_the_app_keeps():
    assert set(run_notes.COUNTED) <= set(run_notes.CODES)
