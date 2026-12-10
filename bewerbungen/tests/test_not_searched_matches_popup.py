"""The app's «not searched» and the popup's error level stay one rule (#558); invented data only.

The popup colours a portal's line from the extension's summary (erweiterung/lib/progress.js levelOf, #528); the app
stores `nicht_gesucht` from the same summary (run_notes.not_searched), and Stellen makes only those lines errors. node
gives the popup's levels for the same summaries, so a change to one rule alone fails here.
"""
import json
import subprocess
from pathlib import Path

import run_notes

PROGRESS = Path(__file__).resolve().parents[2] / "erweiterung" / "lib" / "progress.js"
QUERY = {"stichwort": "Begriff1", "ort": "", "treffer": 2}
CASES = {
    "reason-before-any-search": {"treffer": 0, "neu": 0, "problem": "", "grund": "timeout", "abfragen": []},
    "cancelled-before-any-search": {"treffer": 0, "neu": 0, "problem": "", "notizen": [{"code": "abgebrochen"}], "abfragen": []},
    "problem-text-before-any-search": {"treffer": 0, "neu": 0, "problem": "Die Seite lädt nicht.", "abfragen": []},
    "hits-then-stop": {"treffer": 4, "neu": 1, "problem": "", "grund": "timeout", "abfragen": []},
    "a-search-ended-then-stop": {"treffer": 0, "neu": 0, "problem": "", "grund": "timeout", "abfragen": [QUERY]},
    "set-aside": {"treffer": 0, "neu": 0, "problem": "", "ausgesetzt": True, "notizen": [{"code": "ausgesetzt"}], "abfragen": []},
    "older-extension": {"treffer": 0, "neu": 0, "problem": "", "grund": "timeout"},
    "counted-notes": {"treffer": 12, "neu": 3, "problem": "", "notizen": [{"code": "spaeter", "anzahl": 3}], "abfragen": [QUERY]},
    "empty-notes": {"treffer": 0, "neu": 0, "problem": "", "notizen": [], "abfragen": []},
    "normal-run": {"treffer": 5, "neu": 2, "problem": "", "notizen": [], "abfragen": [QUERY]},
}


def popup_levels() -> dict:
    script = ("const { describeRun } = await import(process.argv[1]); const cases = JSON.parse(process.argv[2]); "
              "const run = describeRun({ zustand: 'fertig', ergebnis: { portale: cases } }, 'de'); "
              "process.stdout.write(JSON.stringify(Object.fromEntries(Object.keys(cases).map((name, i) => "
              "[name, run.portals[i].level]))));")
    result = subprocess.run(["node", "--input-type=module", "-e", script, PROGRESS.as_uri(), json.dumps(CASES)],
                            capture_output=True, text=True, timeout=60, check=True)
    return json.loads(result.stdout)


def test_the_popup_names_each_case():
    assert set(popup_levels()) == set(CASES)


def test_a_portal_is_an_error_in_the_popup_exactly_when_the_app_marks_it_not_searched():
    popup = popup_levels()
    app = {name: run_notes.not_searched(summary) for name, summary in CASES.items()}

    assert {name: level == "fehler" for name, level in popup.items()} == app
    assert sum(app.values()) == 3, "the cases cover both sides"
