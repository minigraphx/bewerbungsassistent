"""A repost of a job set aside comes back (#484, G140): the latest decision about a job counts.

The search swallows a repost of a known job only when the latest decision for it is «verworfen» («Passt nicht»). When
it is «archiviert» («Nicht jetzt»), a repost with a new link comes back under Neu as a new hit, rated like any other,
and carries `archiviert` {id, datum, note} and the person's own stars; the old hit stays under «Nicht jetzt» and notes
the repost. The same link never comes back. What the page shows is tested in tests/zurueckgestellt_wieder.test.cjs.
All data here is invented.
"""
import dataclasses
import datetime

import hits
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_known_jobs_routes import ad, run
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

DAY = datetime.date(2026, 10, 26)  # the day of the test app (tests/test_app.py)
SET_ASIDE_ON = datetime.date(2026, 10, 19)
RATING = {"note": 4.5, "zusammenfassung": "Passt gut.", "passt": ["Python"], "haken": [], "neue_luecken": [], "auffaellig": []}


def on_day(s, day: datetime.date) -> None:
    s.kontext = dataclasses.replace(s.kontext, heute=lambda: day)


def by_state(s, state: str) -> list[dict]:
    return [hit for hit in listing(s)["treffer"] if hit["zustand"] == state]


def move(s, hit_id: str, target: str) -> None:
    status, answer = post(s, "/api/suche/verwerfen", {"nach": target}, id=hit_id)
    assert status == 200, answer


def set_aside(s, number: str = "1") -> dict:
    """A rated hit with three own stars, set aside a week before the day of the app."""
    on_day(s, SET_ASIDE_ON)
    run(s, [ad(number)])
    [first] = listing(s)["treffer"]
    assert post(s, "/api/suche/bewertung", RATING, id=first["id"])[0] == 200
    assert post(s, "/api/suche/sterne", {"sterne": 3}, id=first["id"])[0] == 200
    move(s, first["id"], "archiviert")
    on_day(s, DAY)
    return first


def test_archived_then_reposted_comes_back_under_neu_with_the_old_hit_named(search):  # noqa: F811
    old = set_aside(search)
    screened = run(search, [ad("5")])
    assert screened["holen"] == ["jobs.ch:kw-5"], "the repost is a new hit: its text is fetched and rated like any other"
    [new] = by_state(search, "neu")
    assert new["link"] == ad("5")["link"]
    assert new["archiviert"] == {"id": old["id"], "datum": SET_ASIDE_ON.isoformat(), "note": 4.5}
    assert new["eigene_sterne"] == 3, "the person's own stars come along"
    assert "bewertung" not in new, "the AI rates the new ad afresh"
    [kept] = by_state(search, "archiviert")
    assert kept["id"] == old["id"] and kept["link"] == ad("1")["link"], "the old hit stays under «Nicht jetzt»"
    assert kept["wieder_ausgeschrieben"] == [{"datum": DAY.isoformat(), "portal": "jobs.ch", "link": ad("5")["link"]}]
    assert "weitere" not in kept, "the repost is not merged into the old hit"
    assert listing(search)["letzte_suche"].get("wieder_ausgeschrieben") is None, "nothing was swallowed"


def test_the_same_link_never_comes_back(search):  # noqa: F811
    set_aside(search)
    run(search, [ad("5")])
    again = run(search, [ad("5")])
    assert (again["holen"], again["bekannt"]) == ([], 1)
    assert len(by_state(search, "neu")) == 1
    assert run(search, [ad("1")])["bekannt"] == 1, "nor does the link of the old hit"


def test_discarded_then_reposted_stays_swallowed(search):  # noqa: F811
    on_day(search, SET_ASIDE_ON)
    run(search, [ad("1")])
    [first] = listing(search)["treffer"]
    move(search, first["id"], "verworfen")
    on_day(search, DAY)
    assert run(search, [ad("5")])["holen"] == []
    assert by_state(search, "neu") == []
    [stored] = listing(search)["treffer"]
    assert stored["zustand"] == "verworfen" and stored["wieder_ausgeschrieben"][0]["link"] == ad("5")["link"]


def test_archived_then_the_repost_discarded_then_reposted_again_stays_swallowed(search):  # noqa: F811
    set_aside(search)
    run(search, [ad("5")])
    [came_back] = by_state(search, "neu")
    move(search, came_back["id"], "verworfen")
    screened = run(search, [ad("6")])
    assert screened["holen"] == [], "the latest decision is «Passt nicht»"
    assert by_state(search, "neu") == []
    [discarded] = by_state(search, "verworfen")
    assert discarded["wieder_ausgeschrieben"] == [{"datum": DAY.isoformat(), "portal": "jobs.ch", "link": ad("6")["link"]}]
    assert listing(search)["letzte_suche"]["wieder_ausgeschrieben"] == {"bewerbungen": 0, "verworfen": 1}


def test_a_job_set_aside_again_after_it_came_back_comes_back_again(search):  # noqa: F811
    set_aside(search)
    run(search, [ad("5")])
    [came_back] = by_state(search, "neu")
    move(search, came_back["id"], "archiviert")
    assert run(search, [ad("6")])["holen"] == ["jobs.ch:kw-6"]
    [new] = by_state(search, "neu")
    assert new["archiviert"]["id"] == came_back["id"], "it names the hit decided last"


# The latest decision by its day, on the store itself


def stored_hit(number: str, state: str, day: str) -> dict:
    return {**ad(number), "id": f"kw-{number}", "zustand": state, "gefunden_am": "2026-10-01", hits.DECIDED: day}


def screen(tmp_path, stored: list[dict]) -> dict:
    store = hits.Hits(tmp_path)
    store._write(stored)
    return store.screen([ad("9")], (), 45, [], today=DAY)


def test_set_aside_after_a_discard_comes_back(tmp_path):
    later = screen(tmp_path, [stored_hit("1", "verworfen", "2026-10-01"), stored_hit("2", "archiviert", "2026-10-20")])
    assert later["holen"] == ["jobs.ch:kw-9"]


def test_discarded_after_a_set_aside_stays_swallowed(tmp_path):
    assert screen(tmp_path / "a", [stored_hit("1", "verworfen", "2026-10-21"), stored_hit("2", "archiviert", "2026-10-20")])["holen"] == []
    same_day = [stored_hit("1", "archiviert", "2026-10-20"), stored_hit("2", "verworfen", "2026-10-20")]
    assert screen(tmp_path / "b", same_day)["holen"] == [], "on the same day the later one in the file counts"


def test_a_decision_without_a_day_counts_as_the_oldest(tmp_path):
    undated = {k: v for k, v in stored_hit("1", "verworfen", "").items() if k != hits.DECIDED}
    assert screen(tmp_path, [stored_hit("2", "archiviert", "2026-10-20"), undated])["holen"] == ["jobs.ch:kw-9"]
