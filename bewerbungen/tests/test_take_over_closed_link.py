"""A hit listed as new whose ad is then saved and closed belongs to that application (#517, coordinator ruling 6.12.2026).

The hit comes first and is offered as new; then the same ad's application is saved and closed (Absage, Verworfen,
Zurückgezogen). «Merken» and «Alle ab Note … merken» on the hit tie it to that application, by its link or any link in
weitere, and add no second one; the application keeps its stage. Only invented companies and ids.
"""
import pytest

from hits import Hits
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

LINK = "https://www.jobscout24.ch/de/job/8765432/"
TWIN_LINK = "https://www.jobs.ch/de/stellenangebote/detail/fiktiv-8765/"
TEXT = "Wir suchen eine Person für Auswertungen und Datenmodelle. " * 6
HIT = {"portal": "jobscout24", "portal_id": "8765432", "stelle": "Datenanalyst:in (80-100%)", "firma": "Erfunden Zahlen AG",
       "ort": "Bern", "link": LINK, "alter_tage": 1, "text": TEXT}
CLOSED = ["Absage", "Verworfen", "Zurückgezogen"]
GRADE_ROUTE = "/api/suche/ab-note"


def listed_new(s) -> str:
    """The hit is sent and offered as new, before any application for its ad exists."""
    assert post(s, "/api/suche/treffer", {"treffer": [HIT]})[0] == 200
    [found] = listing(s)["treffer"]
    assert found["zustand"] == "neu"
    return found["id"]


def saved_and_closed(s, status: str, link: str = LINK) -> dict:
    """The same ad's application, saved afterwards (e.g. from the page or by Claude) and already closed."""
    return s.kontext.register().neu(firma="Erfunden Zahlen AG", stelle="Datenanalyst:in", firma_schluessel="erfunden-zahlen",
                                    portal="jobscout24", link=link, status=status)


def application_ids(s) -> list[str]:
    return [entry["id"] for entry in s.kontext.register().alle()]


def assert_tied_and_kept(s, hit_id: str, entry: dict, before: list[str]) -> None:
    """The hit belongs to the closed application, no second one exists, and the application keeps its stage."""
    assert application_ids(s) == before
    [found] = [h for h in listing(s)["treffer"] if h["id"] == hit_id]
    assert found.get("bewerbung_id") == entry["id"]
    assert s.kontext.register().hole(entry["id"])["status"] == entry["status"]


@pytest.mark.parametrize("status", CLOSED)
def test_merken_on_a_hit_whose_ad_was_saved_and_closed_since_adds_no_application(search, status):  # noqa: F811
    hit_id = listed_new(search)
    entry = saved_and_closed(search, status)
    before = application_ids(search)

    taken = post(search, "/api/suche/uebernehmen", {}, id=hit_id)[1]

    assert taken["bewerbung_id"] == entry["id"]
    assert_tied_and_kept(search, hit_id, entry, before)


@pytest.mark.parametrize("status", CLOSED)
def test_merken_finds_the_closed_application_by_a_link_in_weitere(search, status):  # noqa: F811
    hit_id = listed_new(search)
    Hits(search.kontext.daten).update(hit_id, weitere=[{"portal": "jobs.ch", "link": TWIN_LINK, "datum": "2026-12-01"}])
    entry = saved_and_closed(search, status, link=TWIN_LINK)
    before = application_ids(search)

    taken = post(search, "/api/suche/uebernehmen", {}, id=hit_id)[1]

    assert taken["bewerbung_id"] == entry["id"]
    assert_tied_and_kept(search, hit_id, entry, before)


def test_alle_ab_note_merken_on_a_hit_whose_ad_was_saved_and_closed_since_adds_no_application(search):  # noqa: F811
    hit_id = listed_new(search)
    Hits(search.kontext.daten).update(hit_id, bewertung={"note": 5, "zusammenfassung": "Passt gut"})
    entry = saved_and_closed(search, "Absage")
    before = application_ids(search)

    status, _ = post(search, GRADE_ROUTE, {"note": 4, "ids": [hit_id]})

    assert status == 200
    assert_tied_and_kept(search, hit_id, entry, before)
