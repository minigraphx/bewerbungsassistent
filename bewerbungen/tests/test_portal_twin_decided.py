"""The same ad on another portal goes with a hit under «Nicht jetzt» or «Passt nicht» (#548, G140).

jobs.ch and jobscout24 publish one ad under one ad id (#517). When the person has set the ad aside or discarded it,
its copy on the other portal, or the copy of a twin in `weitere`, is no new hit and does not count as new: G140 says
the same ad never comes again. A different ad of the same job set aside still comes back under Neu with the day it
was set aside. Only invented companies and ids.
"""
import pytest

from test_app import post, server  # noqa: F401  (server is a fixture)
from test_portal_twin import OTHER_ID, hit, jobs_ch, jobscout24, room_hit, screen_and_send
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

DECISIONS = ["archiviert", "verworfen"]
TREFFER = "/api/suche/treffer"
COPIES = {"jobs.ch": lambda: hit("jobs.ch", jobs_ch()), "jobscout24": lambda: hit("jobscout24", jobscout24())}
ORDERS = [("jobscout24", "jobs.ch"), ("jobs.ch", "jobscout24")]


def sent_straight(s, ads: list[dict]) -> dict:
    status, answer = post(s, TREFFER, {"treffer": ads})
    assert status == 200, answer
    return answer


def decided(s, ad: dict, decision: str) -> dict:
    """`ad` sent, then moved to `decision`; the stored hit."""
    sent_straight(s, [ad])
    [found] = listing(s)["treffer"]
    assert post(s, "/api/suche/verwerfen", {"nach": decision}, id=found["id"])[0] == 200
    return found


def assert_gone_with(s, first: dict, decision: str, copy_link: str) -> None:
    """One hit, still in `decision`, with the copy's link among its own."""
    [only] = listing(s)["treffer"]
    assert (only["id"], only["zustand"]) == (first["id"], decision)
    assert copy_link in {only["link"], *(other["link"] for other in only.get("weitere", []))}


@pytest.mark.parametrize("decision", DECISIONS)
@pytest.mark.parametrize("order", ORDERS, ids=lambda order: " then ".join(order))
def test_sent_straight_the_copy_of_a_decided_ad_is_no_new_hit(search, decision, order):  # noqa: F811
    first, later = (COPIES[portal]() for portal in order)
    stored = decided(search, first, decision)

    answer = sent_straight(search, [later])

    assert answer["neu"] == 0
    assert_gone_with(search, stored, decision, later["link"])


@pytest.mark.parametrize("decision", DECISIONS)
@pytest.mark.parametrize("order", ORDERS, ids=lambda order: " then ".join(order))
def test_screened_and_sent_the_copy_of_a_decided_ad_is_no_new_hit(search, decision, order):  # noqa: F811
    first, later = (COPIES[portal]() for portal in order)
    stored = decided(search, first, decision)

    screened = screen_and_send(search, [later])

    assert screened["holen"] == []
    [only] = listing(search)["treffer"]
    assert (only["id"], only["zustand"]) == (stored["id"], decision)


@pytest.mark.parametrize("decision", DECISIONS)
def test_sent_straight_the_copy_of_a_twin_in_weitere_is_no_new_hit(search, decision):  # noqa: F811
    # The job-room hit carries its jobs.ch twin; jobscout24 then sends the same ad under the same id
    sent_straight(search, [room_hit(), hit("jobs.ch", jobs_ch())])
    [found] = listing(search)["treffer"]
    assert post(search, "/api/suche/verwerfen", {"nach": decision}, id=found["id"])[0] == 200
    later = hit("jobscout24", jobscout24())

    assert sent_straight(search, [later])["neu"] == 0
    assert_gone_with(search, found, decision, later["link"])


def test_another_ad_of_a_job_set_aside_still_comes_back_as_new(search):  # noqa: F811
    stored = decided(search, hit("jobscout24", jobscout24()), "archiviert")

    answer = sent_straight(search, [hit("jobs.ch", jobs_ch(OTHER_ID), OTHER_ID)])

    assert answer["neu"] == 1
    came_back = next(h for h in listing(search)["treffer"] if h["zustand"] == "neu")
    assert came_back["archiviert"]["id"] == stored["id"]


@pytest.mark.parametrize("decision", DECISIONS)
@pytest.mark.parametrize("order", ORDERS, ids=lambda order: " then ".join(order))
def test_the_copy_goes_with_its_ad_when_a_later_ad_of_the_job_is_set_aside(search, decision, order):  # noqa: F811
    # The job's latest decision is «Nicht jetzt» on another ad, one whose title differs enough to stay a hit of its
    # own; the copy still belongs to its own decided ad
    first, later = (COPIES[portal]() for portal in order)
    stored = decided(search, first, decision)
    other = hit("jobs.ch", jobs_ch(OTHER_ID), OTHER_ID, stelle="Senior Data Engineer (80-100%)")
    sent_straight(search, [other])
    other_id = next(h["id"] for h in listing(search)["treffer"] if h["link"] == other["link"])
    assert post(search, "/api/suche/verwerfen", {"nach": "archiviert"}, id=other_id)[0] == 200

    assert sent_straight(search, [later])["neu"] == 0
    hits_now = {h["id"]: h for h in listing(search)["treffer"]}
    assert set(hits_now) == {stored["id"], other_id}
    assert hits_now[stored["id"]]["zustand"] == decision
    assert later["link"] in {hits_now[stored["id"]]["link"], *(o["link"] for o in hits_now[stored["id"]].get("weitere", []))}
