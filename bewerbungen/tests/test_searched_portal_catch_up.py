"""#578: «Sobald die Suche dort wieder geht …» only for a portal that was not searched; invented runs only.

A portal that searched and then stopped early is no success either, so its next run reads back to its last success
anyway; the sentence would claim the search does not work there. A portal not searched at all (stored `nicht_gesucht`,
#558) keeps it, as the popup words it.
"""
import datetime

import pytest

import search_plan
import search_window

TODAY = datetime.date(2026, 11, 10)
PORTALS = ("job-room", "jobs.ch")
SUCCESS = {"job-room": "2026-11-09", "jobs.ch": "2026-11-06"}
CATCH_UP = "Sobald die Suche dort wieder geht, holt sie die Inserate ab 06.11.2026 nach."


def shown(portal: dict) -> dict:
    portals = {"job-room": {"treffer": 5, "neu": 2, "problem": ""}, "jobs.ch": {"treffer": 0, "neu": 0, "problem": "", **portal}}
    last = {"datum": "2026-11-09", "portale": portals, "erfolgreich_am": SUCCESS}
    return search_window.display(search_plan.KIND_JOB, 21, PORTALS, last, TODAY)


def catch_up(portal: dict) -> dict:
    return shown(portal)["nachholen"]


@pytest.mark.parametrize("portal", [
    {"treffer": 4, "neu": 1, "grund": "timeout"},
    {"treffer": 0, "grund": "seite-geaendert"},
    {"treffer": 7, "neu": 2, "notizen": [{"code": "status", "status": 500}]},
    {"treffer": 3, "notizen": [{"code": "beruf-unbekannt", "wert": "Beispielberuf"}]},
    {"treffer": 6, "neu": 2, "problem": "Das Guthaben reicht nicht."},
])
def test_a_portal_that_was_searched_promises_no_catch_up(portal):
    assert catch_up(portal) == {}


@pytest.mark.parametrize("portal", [
    {"grund": "timeout", "nicht_gesucht": True},
    {"notizen": [{"code": "abgebrochen"}], "nicht_gesucht": True},
])
def test_a_portal_that_was_not_searched_says_when_it_catches_up(portal):
    assert catch_up(portal) == {"jobs.ch": CATCH_UP}


def test_a_run_stored_without_the_mark_promises_no_catch_up():
    # #558: such a run shows its lines as warnings until the next run; the sentence would read as an error's
    assert catch_up({"grund": "timeout"}) == {}


@pytest.mark.parametrize("portal", [{"treffer": 4, "neu": 1, "grund": "timeout"}, {"grund": "timeout"},
                                    {"treffer": 7, "notizen": [{"code": "status", "status": 500}]}])
def test_a_warning_portal_says_its_catch_up_date_in_the_line_under_the_title(portal):
    # UI/UX ruling 10.12.2026: its own line no longer says from when, so the line under the title does
    assert shown(portal)["zeile"] == "jobs.ch holt ab 06.11.2026 nach."


def test_an_error_portal_says_its_catch_up_date_in_its_own_line_only():
    assert shown({"grund": "timeout", "nicht_gesucht": True})["zeile"] == ""
