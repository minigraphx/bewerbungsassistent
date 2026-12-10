"""A portal whose last search only left counted notes (#577); invented runs, today is Tuesday 10.11.2026.

Counted notes (run_notes.COUNTED, #556) count ads left for later or without text; no search of the portal failed.
Suche einstellen does not call such a portal a problem, a real failure stays one, and ads the run left for later
are still fetched by the next run.
"""
import datetime
import json

import pytest

import search_plan
import search_window
from hits import Hits
from test_app import get, post, server  # noqa: F401  (server is a fixture)

TODAY = datetime.date(2026, 11, 10)
JOBS = ("job-room", "jobs.ch")
NOTES = "notizen"
FAILED = [{"code": "status", "status": 503}]
LEFT_FOR_LATER = [{"code": "spaeter", "anzahl": 3}]
NOT_LOADED = [{"code": "nicht-geladen", "anzahl": 2}]


def run(portals: dict, success: dict, day: str = "2026-11-09") -> dict:
    return {"datum": day, "portale": portals, "erfolgreich_am": success}


def portal(notes: list) -> dict:
    return {"treffer": 5, "neu": 2, "problem": "", NOTES: notes}


def rows(last_run: dict) -> dict:
    shown = search_window.display(search_plan.KIND_JOB, 21, JOBS, last_run, TODAY)
    return {row["portal"]: row for row in shown["portale"]}


@pytest.mark.parametrize("notes", [LEFT_FOR_LATER, [{"code": "ohne-text", "anzahl": 1}], NOT_LOADED,
                                   [{"code": "spaeter", "anzahl": 3}, {"code": "ohne-text", "anzahl": 1}]])
def test_counted_notes_alone_are_no_problem_on_suche_einstellen(notes):
    last = run({"job-room": portal([]), "jobs.ch": portal(notes)}, {"job-room": "2026-11-09", "jobs.ch": "2026-11-06"})

    assert rows(last)["jobs.ch"]["problem"] is False


@pytest.mark.parametrize("failure", [{NOTES: [*LEFT_FOR_LATER, *FAILED]}, {NOTES: FAILED},
                                     {"grund": "timeout"}, {"problem": "Seite nicht geladen"}])
def test_a_real_failure_stays_a_problem_on_suche_einstellen(failure):
    last = run({"job-room": portal([]), "jobs.ch": {**portal([]), **failure}}, {"job-room": "2026-11-09"})

    assert rows(last)["jobs.ch"]["problem"] is True


def saved(tmp_path, *runs: tuple[str, dict]) -> dict:
    store = Hits(tmp_path)
    for day, portals in runs:
        store.save_run({"portale": portals}, datetime.date.fromisoformat(day))
    return store.last_run()


def test_ads_without_text_alone_count_as_a_success(tmp_path):
    saved(tmp_path, ("2026-11-09", {"jobs.ch": portal([{"code": "ohne-text", "anzahl": 1}])}))

    assert Hits(tmp_path).last_success() == {"jobs.ch": "2026-11-09"}


@pytest.mark.parametrize("notes", [LEFT_FOR_LATER, NOT_LOADED, [{"code": "ohne-text", "anzahl": 1}, *NOT_LOADED]])
def test_ads_left_for_later_keep_the_window(tmp_path, notes):
    saved(tmp_path, ("2026-11-06", {"jobs.ch": portal([])}), ("2026-11-09", {"jobs.ch": portal(notes)}))

    assert Hits(tmp_path).last_success() == {"jobs.ch": "2026-11-06"}


@pytest.mark.parametrize("notes", [LEFT_FOR_LATER, NOT_LOADED])
def test_a_first_run_that_only_left_ads_for_later_was_searched_today(tmp_path, notes):
    last = saved(tmp_path, ("2026-11-10", {"job-room": portal([]), "jobs.ch": portal(notes)}))

    row = rows(last)["jobs.ch"]

    assert (row["zuletzt"], row["ab"], row["problem"]) == ("heute", "21.10.2026", False)


def test_a_later_real_failure_is_a_problem_again(tmp_path):
    last = saved(tmp_path, ("2026-11-08", {"jobs.ch": portal(LEFT_FOR_LATER)}), ("2026-11-09", {"jobs.ch": portal(FAILED)}))

    row = rows(last)["jobs.ch"]

    assert (row["zuletzt"], row["problem"]) == ("am 08.11.2026", True)


def line(last_run: dict, portals=JOBS, window: int = 21) -> str:
    return search_window.display(search_plan.KIND_JOB, window, portals, last_run, TODAY)["zeile"]


def test_one_portal_that_left_ads_for_later_catches_up(tmp_path):
    last = saved(tmp_path, ("2026-11-06", {"job-room": portal([]), "jobs.ch": portal([])}),
                 ("2026-11-09", {"job-room": portal([]), "jobs.ch": portal(LEFT_FOR_LATER)}))

    assert line(last) == "jobs.ch holt ab 06.11.2026 nach."


def test_after_a_first_run_it_catches_up_the_whole_window_and_never_searches_for_the_first_time(tmp_path):
    last = saved(tmp_path, ("2026-11-09", {"job-room": portal([]), "jobs.ch": portal(NOT_LOADED)}))

    assert line(last) == "jobs.ch holt ab 21.10.2026 nach."


def test_it_catches_up_beside_a_really_new_portal(tmp_path):
    last = saved(tmp_path, ("2026-11-06", {"job-room": portal([]), "jobs.ch": portal([])}),
                 ("2026-11-09", {"job-room": portal([]), "jobs.ch": portal(LEFT_FOR_LATER)}))

    assert line(last, (*JOBS, "jobscout24")) == \
        "jobs.ch holt ab 06.11.2026 nach. jobscout24 sucht zum ersten Mal, die letzten 21 Tage."


def test_three_portals_that_left_ads_for_later_are_counted(tmp_path):
    four = ("job-room", "jobs.ch", "jobscout24", "ictjobs")
    first = {name: portal([]) for name in four}
    deferred = {"job-room": portal([]), **{name: portal(LEFT_FOR_LATER) for name in four[1:]}}
    last = saved(tmp_path, ("2026-11-06", first), ("2026-11-09", deferred))

    assert line(last, four) == "3 Portale holen nach, ab 06.11.2026."


@pytest.mark.parametrize("day", ["2026-11-09", "2026-11-10"])
def test_a_one_day_window_has_no_catch_up_and_no_first_search(tmp_path, day):
    last = saved(tmp_path, (day, {"job-room": portal([]), "jobs.ch": portal(LEFT_FOR_LATER)}))

    said = line(last, window=1)

    assert "nach." not in said and "zum ersten Mal" not in said


@pytest.mark.parametrize(("before", "starts"), [
    (None, ["19.10.2026", "20.10.2026", "21.10.2026"]),
    ("2026-11-06", ["06.11.2026"] * 3),
    ("2026-09-01", ["19.10.2026", "20.10.2026", "21.10.2026"]),
])
def test_runs_that_keep_leaving_ads_for_later_stay_within_the_window(tmp_path, before, starts):
    store = Hits(tmp_path)
    if before:
        store.save_run({"portale": {"jobs.ch": portal([])}}, datetime.date.fromisoformat(before))
    seen = []
    for today in (datetime.date(2026, 11, n) for n in (8, 9, 10)):
        store.save_run({"portale": {"jobs.ch": portal(LEFT_FOR_LATER)}}, today)
        days = search_plan.portal_days(21, ("jobs.ch",), store.last_success(), today)["jobs.ch"]
        assert days <= 21
        seen.append(search_window.swiss(today - datetime.timedelta(days=days - 1)))

    assert seen == starts


def profile(window: str) -> str:
    return f"# Suchprofil\n\n## Keywords\n\n- Kernliste: Python\n\n## Portale und Rhythmus\n\n- Zeitfenster: {window}\n"


@pytest.mark.parametrize("notes", [LEFT_FOR_LATER, NOT_LOADED])
def test_ads_left_for_later_are_still_fetched_by_the_next_run(server, notes):  # noqa: F811
    (server.kontext.daten / "suchprofil.md").write_text(profile("14 Tage"), encoding="utf-8")
    status, _ = post(server, "/api/suche/abschluss", {"portale": {"jobs.ch": portal(notes)}})
    assert status == 200

    plan = json.loads(get(server, "/api/suche/plan")[2])["plan"]
    left = {"portal": "jobs.ch", "portal_id": "w-7", "stelle": "Python Developer", "firma": "Beispiel AG",
            "link": "https://www.jobs.ch/de/stellenangebote/detail/w-7/", "alter_tage": 10}
    screened = post(server, "/api/suche/sichten", {"treffer": [left]})[1]

    assert plan["max_alter_tage_portale"]["jobs.ch"] == 14
    assert (screened["holen"], screened["gefiltert"]) == (["jobs.ch:w-7"], [])
    assert "jobs.ch" not in Hits(server.kontext.daten).last_success()
