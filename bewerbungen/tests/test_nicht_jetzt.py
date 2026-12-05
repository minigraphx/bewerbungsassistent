"""«Nicht jetzt» sets a hit aside as «archiviert» (#483, G142, G143): the route moves a hit between Neu, Archiviert and
Verworfen, and archived hits never count for the AI's exclusion proposals or the dismissed words.

A hit moved from «Passt nicht» to «Nicht jetzt» leaves their counts; exclusions already adopted stay. What the page
says and sends is tested in tests/nicht_jetzt.test.cjs. All data here is invented.
"""
import json

import pytest
import yaml

import dismissed_words
import hits
import search_plan
from ai import exclusion_reasons
from test_ai_exclusions import DISMISSED, ai, job_search, overview  # noqa: F401  (ai and job_search are fixtures)
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_learn_exclusions import EXCLUDED, HITS, POSITIVE, ROUTE as WORDS, job_profile, write_hits
from test_routes_search import HIT, listing, search  # noqa: F401  (search is a fixture)

MOVE = "/api/suche/verwerfen"
ARCHIVED = "archiviert"


def stored_states(s) -> list[str]:
    return [hit["zustand"] for hit in yaml.safe_load((s.kontext.daten / "suche" / "treffer.yaml").read_text(encoding="utf-8"))]


def move(s, hit_id: str, target: str) -> dict:
    status, answer = post(s, MOVE, {"nach": target}, id=hit_id)
    assert status == 200, answer
    return answer


def test_archiviert_is_a_state_of_the_hits():
    assert hits.STATES == ("neu", "uebernommen", "verworfen", ARCHIVED)


def test_the_route_moves_a_hit_between_neu_archiviert_and_verworfen(search):  # noqa: F811
    post(search, "/api/suche/treffer", {"treffer": [HIT]})
    hit_id = listing(search)["treffer"][0]["id"]
    for target in (ARCHIVED, "verworfen", ARCHIVED, "neu", "verworfen", "neu"):
        assert move(search, hit_id, target)["zustand"] == target
        assert stored_states(search) == [target]
    move(search, hit_id, ARCHIVED)
    assert post(search, MOVE, {"zurueck": True}, id=hit_id)[1]["zustand"] == "neu", "Zurückholen as before"
    assert post(search, MOVE, {}, id=hit_id)[1]["zustand"] == "verworfen", "without a target it stays «Passt nicht»"


@pytest.mark.parametrize("target", ["uebernommen", "weg", "", None, 3])
def test_a_target_the_route_does_not_move_to_is_refused(search, target):  # noqa: F811
    post(search, "/api/suche/treffer", {"treffer": [HIT]})
    hit_id = listing(search)["treffer"][0]["id"]
    assert post(search, MOVE, {"nach": target}, id=hit_id)[0] == 400
    assert stored_states(search) == ["neu"]


def test_a_hit_in_the_applications_is_not_set_aside(search):  # noqa: F811
    post(search, "/api/suche/treffer", {"treffer": [HIT]})
    hit_id = listing(search)["treffer"][0]["id"]
    post(search, "/api/suche/uebernehmen", {}, id=hit_id)
    assert post(search, MOVE, {"nach": ARCHIVED}, id=hit_id)[0] == 400
    assert stored_states(search) == ["uebernommen"]


# Archived hits and the exclusions


def test_archived_hits_never_make_a_dismissed_word():
    archived = [{**hit, "zustand": ARCHIVED} if hit["zustand"] == "verworfen" else hit for hit in HITS]
    assert dismissed_words.proposals(archived, POSITIVE, EXCLUDED, {}) == []
    assert dismissed_words.with_word(archived, "Aussendienst") == ()


def test_archived_hits_never_go_to_the_ai_for_exclusion_reasons():
    archived = [{**hit, "zustand": ARCHIVED} for hit in DISMISSED]
    assert exclusion_reasons.dismissed(archived, ()) == []


def listed(s) -> list[dict]:
    return json.loads(get(s, WORDS)[2])["vorschlaege"]


def test_moving_a_hit_from_passt_nicht_to_nicht_jetzt_takes_it_out_of_the_dismissed_words(server):  # noqa: F811
    job_profile(server)
    write_hits(server, HITS)
    assert [p["verworfen"] for p in listed(server)] == [3]
    move(server, "t1", ARCHIVED)
    assert listed(server) == [], "two dismissed hits are not enough for a proposal"
    move(server, "t1", "verworfen")
    assert [p["ids"] for p in listed(server)] == [["t1", "t2", "t3"]]


def test_moving_a_hit_from_passt_nicht_to_nicht_jetzt_takes_it_out_of_the_ai_count(job_search, ai):  # noqa: F811
    assert overview(job_search)["anzahl"] == len(DISMISSED)
    move(job_search, DISMISSED[0]["id"], ARCHIVED)
    assert overview(job_search)["anzahl"] == len(DISMISSED) - 1
    assert ai.messages.calls == []


def test_an_exclusion_already_adopted_stays_when_its_hits_are_set_aside(server):  # noqa: F811
    path = job_profile(server)
    write_hits(server, HITS)
    assert post(server, f"{WORDS}/ausschliessen", {"wort": "Aussendienst"})[0] == 200
    for hit_id in ("t1", "t2", "t3"):
        move(server, hit_id, ARCHIVED)
    assert "Aussendienst" in search_plan.title_terms(path.read_text(encoding="utf-8"), "ausschluss")
