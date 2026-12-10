"""«Merken» finds an application by the links of its reposts too (#549, G140).

An application that came again keeps each new ad as «Wieder ausgeschrieben am …» (`reposts`). A hit stored with
exactly such a link is that application's ad: «Merken» and «Alle ab Note … merken» tie the hit to it and make no
second application, open or closed, and a closed one keeps its stage. Only invented companies and ids.
"""
import pytest

import hits
import reposts
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_portal_twin import application_ids, hit, jobs_ch, jobscout24
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

REPOST_ID = "5490a1b2-0000-4000-8000-000000000549"
STAGES = ["Gemerkt", "Beworben", "Absage", "Verworfen"]


def application_with_repost(s, status: str) -> dict:
    """Saved from jobscout24 under its own link; the same job came again on jobs.ch under another id."""
    repost = {"datum": "2026-12-01", "portal": "jobs.ch", "link": jobs_ch(REPOST_ID)}
    return s.kontext.register().neu(firma="Muster Daten Schweiz AG", stelle="Datenspezialist:in", ort="Bern",
                                    portal="jobscout24", link=jobscout24(), status=status, **{reposts.KEY: [repost]})


def stored_repost_hit(s) -> dict:
    """The jobs.ch ad of the repost, stored as a new hit with a grade before the application noted it."""
    assert post(s, "/api/suche/treffer", {"treffer": [hit("jobs.ch", jobs_ch(REPOST_ID), REPOST_ID)]})[0] == 200
    [found] = listing(s)["treffer"]
    hits.Hits(s.kontext.daten).update(found["id"], bewertung={"note": 5, "zusammenfassung": "Passt"})
    return found


def assert_tied(s, found: dict, entry: dict, before: list[str]) -> None:
    [now] = listing(s)["treffer"]
    assert (now["zustand"], now.get("bewerbung_id")) == ("uebernommen", entry["id"])
    assert application_ids(s) == before, "no second application"
    assert s.kontext.register().hole(entry["id"])["status"] == entry["status"], "the application keeps its stage"


@pytest.mark.parametrize("status", STAGES)
def test_merken_of_a_hit_with_a_repost_link_ties_it_to_that_application(search, status):  # noqa: F811
    found = stored_repost_hit(search)
    entry = application_with_repost(search, status)
    before = application_ids(search)

    answer_status, taken = post(search, "/api/suche/uebernehmen", {}, id=found["id"])

    assert answer_status == 200 and taken["bewerbung_id"] == entry["id"]
    assert_tied(search, found, entry, before)


@pytest.mark.parametrize("status", STAGES)
def test_alle_ab_note_merken_ties_a_hit_with_a_repost_link_to_that_application(search, status):  # noqa: F811
    found = stored_repost_hit(search)
    entry = application_with_repost(search, status)
    before = application_ids(search)

    answer_status, answer = post(search, "/api/suche/ab-note", {"note": 4, "ids": [found["id"]]})

    assert answer_status == 200, answer
    assert_tied(search, found, entry, before)


def test_merken_of_a_hit_with_another_link_still_makes_an_application(search):  # noqa: F811
    application_with_repost(search, "Gemerkt")
    other = hit("jobs.ch", jobs_ch("5490a1b2-0000-4000-8000-000000000777"), "other-777",
                firma="Beispiel Treuhand AG", stelle="Buchhalter:in")
    assert post(search, "/api/suche/treffer", {"treffer": [other]})[0] == 200
    [found] = listing(search)["treffer"]
    before = application_ids(search)

    assert post(search, "/api/suche/uebernehmen", {}, id=found["id"])[0] == 200

    assert len(application_ids(search)) == len(before) + 1
