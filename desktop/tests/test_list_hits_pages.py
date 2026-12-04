"""list_hits over MCP in pages, and with a filter for new hits without a rating (#477).

A list of 400 hits went to Claude whole, about 590 000 characters. The hits here are invented and sized like real ones.
"""
import json

import pytest

import mcp_tools

HITS = 450
# One answer stays under this; the whole list of 450 hits is far above it
ANSWER_BOUND = 100_000
STATES = ("neu", "neu", "uebernommen", "neu", "verworfen")


def invented_hit(number: int) -> dict:
    hit = {"id": f"jobs-ch-{number:04d}", "portal": "jobs.ch", "stelle": f"Sachbearbeiter:in Einkauf {number}", "firma": f"Muster {number} AG",
           "ort": "Musterstadt", "pensum": "80-100%", "link": f"https://www.jobs.ch/de/stellenangebote/detail/{number}/",
           "zustand": STATES[number % len(STATES)], "gefunden_am": "2026-12-01", "ohne_text": False, "text_fehlt": None, "nah": True,
           "abfragen": [{"begriff": "Einkauf", "ort": "Musterstadt", "seite": 1}], "hinweis": "Erfundener Hinweis. " * 30}
    if number % 4 == 0:
        hit["bewertung"] = {"note": 4.5, "zusammenfassung": "Erfundene Zusammenfassung. " * 20, "passt": ["SAP MM"], "haken": []}
    elif number % 7 == 0:
        hit["bewertung"] = {"zweiter_blick": "erfunden"}  # no note from rate_hit: still unrated
    if number % 6 == 0:
        hit[mcp_tools.OWN_STARS] = 3
    return hit


def unrated(hit: dict) -> bool:
    return hit["zustand"] == "neu" and (hit.get("bewertung") or {}).get("note") is None


class FakeApp:
    """Answers /api/suche/liste as the page Suche gets it."""

    def __init__(self):
        self.hits = [invented_hit(n) for n in range(HITS)]
        self.calls = []

    def send(self, method, path, body):
        self.calls.append((method, path))
        assert (method, path) == ("GET", "/api/suche/liste")
        return {"treffer": [dict(hit) for hit in self.hits], "hinweise": [], "art": "stelle", "portale": ["jobs.ch"], "letzte_suche": None,
                "paket": 10, "einstellungen": {"weitere_seiten": []}}


def run(app: FakeApp, **args) -> dict:
    return mcp_tools.BY_NAME["list_hits"].run(app.send, args)


def every_page(app: FakeApp, cursor: str | None = None, **args) -> list[dict]:
    pages = []
    while True:
        page = run(app, **args, **({"cursor": cursor} if cursor else {}))
        pages.append(page)
        cursor = page["weiter"]
        if cursor is None:
            return pages
        assert len(pages) <= HITS, "paging must end"


def test_without_arguments_one_page_of_at_most_50_with_the_count_and_the_way_on():
    app = FakeApp()
    answer = run(app)
    assert len(json.dumps(answer, ensure_ascii=False)) < ANSWER_BOUND, "small enough for Claude"
    assert len(answer["treffer"]) == 50
    assert [hit["id"] for hit in answer["treffer"]] == [hit["id"] for hit in app.hits[:50]]
    assert answer["gesamt"] == HITS
    assert answer["weiter"] == app.hits[49]["id"]
    assert "cursor" in answer["seiten_hinweis"]


def test_the_whole_list_is_far_above_the_bound():
    """The bound means something: today's answer of all hits would break it."""
    whole = {"treffer": [mcp_tools._hit_for_claude(hit) for hit in FakeApp().hits]}
    assert len(json.dumps(whole, ensure_ascii=False)) > 4 * ANSWER_BOUND


def test_paging_returns_every_hit_exactly_once():
    app = FakeApp()
    pages = every_page(app, seite_groesse=40)
    ids = [hit["id"] for page in pages for hit in page["treffer"]]
    assert len(ids) == len(set(ids)) == HITS
    assert ids == [hit["id"] for hit in app.hits]
    assert all(len(page["treffer"]) <= 40 for page in pages)
    assert all(len(json.dumps(page, ensure_ascii=False)) < ANSWER_BOUND for page in pages)


def test_the_filter_gives_only_new_hits_without_a_note_each_once():
    app = FakeApp()
    expected = [hit["id"] for hit in app.hits if unrated(hit)]
    assert 0 < len(expected) < HITS
    pages = every_page(app, nur_unbewertet=True)
    ids = [hit["id"] for page in pages for hit in page["treffer"]]
    assert ids == expected
    assert all(page["gesamt"] == len(expected) for page in pages)
    for page in pages:
        for hit in page["treffer"]:
            assert hit["zustand"] == "neu" and (hit.get("bewertung") or {}).get("note") is None


def test_rating_between_pages_skips_no_unrated_hit():
    app = FakeApp()
    expected = [hit["id"] for hit in app.hits if unrated(hit)]
    first = run(app, nur_unbewertet=True)
    for hit in app.hits:  # Claude rates the first page with rate_hit
        if hit["id"] in {listed["id"] for listed in first["treffer"]}:
            hit["bewertung"] = {"note": 3}
    rest = every_page(app, nur_unbewertet=True, cursor=first["weiter"])
    ids = [hit["id"] for hit in first["treffer"]] + [hit["id"] for page in rest for hit in page["treffer"]]
    assert ids == expected


def test_own_stars_stay_out_on_every_page():
    app = FakeApp()
    for page in every_page(app) + every_page(app, nur_unbewertet=True):
        assert all(mcp_tools.OWN_STARS not in hit for hit in page["treffer"])
    assert any(mcp_tools.OWN_STARS in hit for hit in app.hits)


def test_the_rest_of_the_answer_stays_and_the_settings_stay_out():
    answer = run(FakeApp(), seite_groesse=5)
    assert answer["art"] == "stelle" and answer["portale"] == ["jobs.ch"] and answer["paket"] == 10
    assert "einstellungen" not in answer


@pytest.mark.parametrize("args", [{"seite_groesse": 0}, {"seite_groesse": 101}, {"seite_groesse": "viele"}, {"seite_groesse": True},
                                  {"nur_unbewertet": "ja"}, {"cursor": "jobs-ch-gibt-es-nicht"}, {"cursor": 7}])
def test_wrong_arguments_are_refused(args):
    with pytest.raises(ValueError):
        run(FakeApp(), **args)


def test_the_tool_names_the_filter_for_rating_and_its_arguments():
    listing = mcp_tools.BY_NAME["list_hits"].listing()
    assert "nur_unbewertet" in listing["description"] and "rate_hit" in listing["description"]
    properties = listing["inputSchema"]["properties"]
    assert properties["nur_unbewertet"]["type"] == "boolean"
    assert properties["seite_groesse"] == {"type": "integer", "minimum": 1, "maximum": 100}
    assert properties["cursor"]["type"] == "string"
    assert listing["inputSchema"]["required"] == []
