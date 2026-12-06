"""When a hit was decided (#492, G140): hits.py writes `entschieden_am` whenever a hit's `zustand` changes.

The day comes from the app's own clock (`Kontext.heute`), the same source the rest of hits.py is given. Zurückholen is a
change of state too, so it writes the day as well: the field always says when the hit last changed state, and the next
«Nicht jetzt» or «Passt nicht» writes its own day. How the tabs group and order by it is tested in
tests/entschieden_am.test.cjs. All data here is invented.
"""
import dataclasses
import datetime
import json

import yaml

import hits
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_routes_search import HIT, listing, search  # noqa: F401  (search is a fixture)

MOVE = "/api/suche/verwerfen"
DECIDED = "entschieden_am"
MONDAY = datetime.date(2026, 10, 26)  # the day of the test app (tests/test_app.py)


def stored(s) -> dict:
    return yaml.safe_load((s.kontext.daten / "suche" / "treffer.yaml").read_text(encoding="utf-8"))[0]


def on_day(s, day: datetime.date) -> None:
    s.kontext = dataclasses.replace(s.kontext, heute=lambda: day)


def new_hit(s) -> str:
    post(s, "/api/suche/treffer", {"treffer": [HIT]})
    return listing(s)["treffer"][0]["id"]


def move(s, hit_id: str, body: dict) -> dict:
    status, answer = post(s, MOVE, body, id=hit_id)
    assert status == 200, answer
    return answer


def test_a_new_hit_has_no_decision_day(search):  # noqa: F811
    new_hit(search)
    assert DECIDED not in stored(search)


def test_every_move_writes_the_day_of_the_app(search):  # noqa: F811
    hit_id = new_hit(search)
    moves = [({"nach": "archiviert"}, "archiviert"), ({"nach": "verworfen"}, "verworfen"), ({"nach": "archiviert"}, "archiviert"),
             ({"zurueck": True}, "neu"), ({"nach": "verworfen"}, "verworfen"), ({"nach": "neu"}, "neu"), ({}, "verworfen")]
    for offset, (body, state) in enumerate(moves):
        day = MONDAY + datetime.timedelta(days=offset)
        on_day(search, day)
        answer = move(search, hit_id, body)
        assert (answer["zustand"], answer[DECIDED]) == (state, day.isoformat()), body
        assert (stored(search)["zustand"], stored(search)[DECIDED]) == (state, day.isoformat()), body


def test_the_same_state_again_keeps_the_day(search):  # noqa: F811
    hit_id = new_hit(search)
    move(search, hit_id, {"nach": "archiviert"})
    on_day(search, MONDAY + datetime.timedelta(days=3))
    assert move(search, hit_id, {"nach": "archiviert"})[DECIDED] == MONDAY.isoformat()


def test_merken_writes_the_day_too(search):  # noqa: F811
    hit_id = new_hit(search)
    on_day(search, MONDAY + datetime.timedelta(days=2))
    assert post(search, "/api/suche/uebernehmen", {}, id=hit_id)[0] == 200
    assert (stored(search)["zustand"], stored(search)[DECIDED]) == ("uebernommen", "2026-10-28")


def test_hits_writes_the_day_from_its_clock_and_only_on_a_change_of_state(tmp_path):
    folder = tmp_path / "daten"
    days = iter([datetime.date(2026, 12, 4), datetime.date(2026, 12, 6)])
    store = hits.Hits(folder, today=lambda: next(days))
    store._write([{"id": "t1", "stelle": "Datenanalyst", "firma": "Muster AG", "zustand": "neu"}])
    assert store.update("t1", eigene_sterne=3).get(DECIDED) is None, "no change of state, no day"
    assert store.update("t1", zustand="archiviert")[DECIDED] == "2026-12-04"
    assert store.update("t1", zustand="verworfen")[DECIDED] == "2026-12-06"


def test_the_list_names_the_day_of_the_app(search):  # noqa: F811
    on_day(search, datetime.date(2026, 12, 6))
    assert json.loads(get(search, "/api/suche/liste")[2])["heute"] == "2026-12-06"
