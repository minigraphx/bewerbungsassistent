"""A portal's reason as a code in the run (#520, 0.4.0 design review M3); invented data only.

The extension reports `grund` beside `problem`. The app keeps the codes timeout and seite-geaendert as they are and
anything else only as the unknown code (coordinator, #2428), so no raw reason text is stored, and a portal with a code
alone still counts as a problem (G32).
"""
import datetime

import pytest

import own_sites
import search_plan
import search_window
from hits import Hits
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

FINISH = "/api/suche/abschluss"
UNKNOWN = "unbekannt"


def finished(s, portal: dict) -> dict:
    status, _ = post(s, FINISH, {"portale": {"jobs.ch": {"treffer": 0, "neu": 0, **portal}}})
    assert status == 200
    return listing(s)["letzte_suche"]["portale"]["jobs.ch"]


@pytest.mark.parametrize("code", ["timeout", "seite-geaendert", UNKNOWN])
def test_the_run_keeps_the_reason_code(search, code):  # noqa: F811
    assert finished(search, {"problem": "", "grund": code})["grund"] == code


@pytest.mark.parametrize("raw", ["ganz-neuer-grund", "Die Seite lädt nicht.", "Timeout beim Laden", "TIMEOUT", 42, ["timeout"], ""])
def test_a_reason_that_is_no_code_is_kept_only_as_the_unknown_code(search, raw):  # noqa: F811
    portal = finished(search, {"problem": "", "grund": raw})

    assert portal["grund"] == UNKNOWN
    assert "lädt" not in str(portal) and "Timeout" not in str(portal)


def test_a_portal_with_a_reason_code_alone_is_no_success(search):  # noqa: F811
    finished(search, {"problem": "", "grund": "timeout"})

    assert "jobs.ch" not in Hits(search.kontext.daten).last_success()


def test_a_portal_not_searched_with_a_reason_code_alone_says_when_it_catches_up():
    # #578: only a portal the run did not search says this in its line
    portals = {"job-room": {"treffer": 5, "neu": 2, "problem": ""},
               "jobs.ch": {"treffer": 0, "neu": 0, "problem": "", "grund": "timeout", "nicht_gesucht": True}}
    last = {"datum": "2026-11-09", "portale": portals, "erfolgreich_am": {"job-room": "2026-11-09", "jobs.ch": "2026-11-06"}}

    shown = search_window.display(search_plan.KIND_JOB, 21, ("job-room", "jobs.ch"), last, datetime.date(2026, 11, 10))

    assert shown["nachholen"] == {"jobs.ch": "Sobald die Suche dort wieder geht, holt sie die Inserate ab 06.11.2026 nach."}


@pytest.mark.parametrize(("sent", "kept"), [("timeout", "timeout"), ("seite-geaendert", "seite-geaendert"),
                                            ("Die Seite lädt nicht.", UNKNOWN)])
def test_a_further_site_keeps_only_the_reason_code(search, sent, kept):  # noqa: F811
    site = "beispielseite.ch"
    own_sites.save(Hits(search.kontext.daten), [f"https://www.{site}/suche?q={{begriff}}"])
    status, _ = post(search, FINISH, {"portale": {site: {"treffer": 0, "neu": 0, "problem": "", "grund": sent}}})
    assert status == 200

    portal = listing(search)["letzte_suche"]["portale"][site]
    assert portal["grund"] == kept and "lädt" not in str(portal)


def test_a_run_without_reason_code_stays_as_it_was(search):  # noqa: F811
    portal = finished(search, {"treffer": 2, "neu": 1, "problem": ""})

    assert "grund" not in portal
    assert "jobs.ch" in Hits(search.kontext.daten).last_success()
