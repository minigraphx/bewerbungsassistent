"""A closed application's ad ties its twins as an open one does (#517, coordinator ruling 6.12.2026, as G140).

The flow of the extension against a jobscout24 application set to Absage, Zusage, Verworfen or Zurückgezogen: the
job-room hit and its jobs.ch twin belong to it, are never offered as new, «Merken» and «Alle ab Note … merken» add no
second application, and the application keeps its stage. Only invented companies and ids.
"""
import pytest

from test_app import post, server  # noqa: F401  (server is a fixture)
from test_portal_twin import (application_ids, assert_one_job_with_the_application, hit, jobs_ch, room_hit,
                              screen_and_send, sent_application)
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

CLOSED = ["Absage", "Zusage", "Verworfen", "Zurückgezogen"]
ORDERS = [("job-room", "jobs.ch"), ("jobs.ch", "job-room")]


def closed_from_jobscout24(s, status: str) -> dict:
    fields = {k: v for k, v in sent_application(status).items() if k not in ("id", "firma", "stelle")}
    return s.kontext.register().neu(firma="Muster Daten Schweiz AG", stelle="Datenspezialist:in", **fields)


def ads(order: tuple[str, str]) -> list[dict]:
    both = {"job-room": room_hit(), "jobs.ch": hit("jobs.ch", jobs_ch())}
    return [both[portal] for portal in order]


def assert_tied_and_kept(s, entry: dict, before: list[str]) -> None:
    """One job with the closed application, listed with its stage, and the application still in that stage."""
    assert {h.get("stand") for h in listing(s)["treffer"]} == {entry["status"]}
    assert_one_job_with_the_application(s, entry, before)
    assert s.kontext.register().hole(entry["id"])["status"] == entry["status"]


@pytest.mark.parametrize("status", CLOSED)
@pytest.mark.parametrize("order", ORDERS)
def test_screened_one_after_the_other_the_twin_of_a_closed_application_ad_is_no_new_job(search, status, order):  # noqa: F811
    entry = closed_from_jobscout24(search, status)
    before = application_ids(search)
    first, second = ads(order)

    screen_and_send(search, [first])
    screen_and_send(search, [second])

    assert_tied_and_kept(search, entry, before)


@pytest.mark.parametrize("status", CLOSED)
@pytest.mark.parametrize("order", ORDERS)
def test_screened_together_the_twin_of_a_closed_application_ad_is_no_new_job(search, status, order):  # noqa: F811
    entry = closed_from_jobscout24(search, status)
    before = application_ids(search)

    screen_and_send(search, ads(order))

    assert_tied_and_kept(search, entry, before)


@pytest.mark.parametrize("status", CLOSED)
@pytest.mark.parametrize("order", ORDERS)
def test_sent_straight_the_twin_of_a_closed_application_ad_is_no_new_job(search, status, order):  # noqa: F811
    entry = closed_from_jobscout24(search, status)
    before = application_ids(search)

    assert post(search, "/api/suche/treffer", {"treffer": ads(order)})[0] == 200

    assert_tied_and_kept(search, entry, before)
