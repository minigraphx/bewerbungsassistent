"""A stopped portal's run summary on the app side (#555); invented data only.

When a portal stops after some of its searches found hits, the extension (erweiterung/lib/search.js) reports the hits
found and taken so far beside the stop reason, and marks `nicht_uebernommen` when it took none over. That mark only
words the popup's line; the app stores the counts and the reason and leaves the mark out. The Stellen portal line
shows no counts, as before (coordinator, 10.12.2026).
"""
import pytest

from test_app import post, server  # noqa: F401  (server is a fixture)
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

FINISH = "/api/suche/abschluss"
POPUP_ONLY = "nicht_uebernommen"


def stored(s, portal: dict) -> dict:
    status, _ = post(s, FINISH, {"portale": {"job-room": portal}})
    assert status == 200
    return listing(s)["letzte_suche"]["portale"]["job-room"]


@pytest.mark.parametrize(("sent", "kept"), [
    ({"treffer": 12, "neu": 0, "problem": "", "grund": "timeout", POPUP_ONLY: True},
     {"treffer": 12, "neu": 0, "problem": "", "grund": "timeout"}),
    ({"treffer": 12, "neu": 3, "problem": "", "grund": "timeout"},
     {"treffer": 12, "neu": 3, "problem": "", "grund": "timeout"}),
], ids=["nothing-taken-over", "some-taken-over"])
def test_a_stopped_portal_keeps_its_counts_and_leaves_out_the_popup_mark(search, sent, kept):  # noqa: F811
    assert stored(search, sent) == kept


def test_a_portal_that_found_nothing_before_its_stop_keeps_zero(search):  # noqa: F811
    assert stored(search, {"treffer": 0, "neu": 0, "problem": "", "grund": "timeout"}) == \
        {"treffer": 0, "neu": 0, "problem": "", "grund": "timeout"}
