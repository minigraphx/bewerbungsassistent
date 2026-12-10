"""Whether a portal of a run was searched at all (#558); invented data only.

The popup calls a portal not searched when it has a problem, no hit and no search that ran to its end (`abfragen`
empty), and never one set aside (erweiterung/lib/progress.js levelOf, #528). The app stores that as `nicht_gesucht`,
so the page Stellen colours the line as the popup does; an older extension that sends no `abfragen` gets no mark.
"""
import pytest

from test_app import post, server  # noqa: F401  (server is a fixture)
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

FINISH = "/api/suche/abschluss"
FLAG = "nicht_gesucht"
QUERY = {"stichwort": "Begriff1", "ort": "", "treffer": 0}


def stored(s, portal: dict) -> dict:
    status, _ = post(s, FINISH, {"portale": {"jobs.ch": {"treffer": 0, "neu": 0, "problem": "", **portal}}})
    assert status == 200
    return listing(s)["letzte_suche"]["portale"]["jobs.ch"]


@pytest.mark.parametrize("portal", [
    {"grund": "timeout", "abfragen": []},
    {"notizen": [{"code": "abgebrochen"}], "abfragen": []},
    {"problem": "Die Seite lädt nicht.", "abfragen": []},
], ids=["reason", "cancelled", "problem-text"])
def test_a_portal_stopped_before_any_search_ended_is_marked_not_searched(search, portal):  # noqa: F811
    assert stored(search, portal)[FLAG] is True


@pytest.mark.parametrize("portal", [
    {"treffer": 4, "neu": 1, "grund": "timeout", "abfragen": []},
    {"grund": "timeout", "abfragen": [QUERY]},
    {"ausgesetzt": True, "notizen": [{"code": "ausgesetzt"}], "abfragen": []},
    {"grund": "timeout"},
    {"abfragen": []},
    {"treffer": 5, "neu": 2, "abfragen": [QUERY]},
], ids=["hits-before-stop", "a-search-ended", "set-aside", "older-extension", "no-problem", "normal-run"])
def test_a_portal_that_searched_set_aside_or_from_an_older_extension_carries_no_mark(search, portal):  # noqa: F811
    assert FLAG not in stored(search, portal)


def test_the_mark_goes_by_the_list_sent_not_by_the_counts(search):  # noqa: F811
    # the same stop with no hit: an empty list says nothing ran to its end, no list says nothing at all
    assert stored(search, {"grund": "timeout", "abfragen": []})[FLAG] is True
    assert FLAG not in stored(search, {"grund": "timeout"})
