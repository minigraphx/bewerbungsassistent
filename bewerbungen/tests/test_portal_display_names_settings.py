"""Suche einstellen names a portal as the app does elsewhere (#553, #524, #513 map): «Job-Room», never the key «job-room».

The portal restriction of a term, the AI's suggestions, the pairs searched twice and their «Nur» lines show the display
name in de, fr and en; a quoted «Nur» line keeps its German word, only its portals are mapped (UI/UX ruling M3), and an
unknown portal stays as written (M2). What is stored, sent and matched keeps the keys (M1). Invented terms and places only.
"""
import json

import pytest

import hits
import portal_limit_notes
import search_plan
import term_changes
import term_moves
import term_pairs
import translation_catalog
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_routes_search import search  # noqa: F401  (search is a fixture)
from ui_message import T

NBSP = chr(0xA0)
REGION = "## Region\n- Kantone (job-room): AG\n- Orte (jobs.ch): Aarau\n- PLZ (jobscout24): 5000\n\n"
LIMITED = f"# Suchprofil\n\n{REGION}## Keywords\n- Kernliste: Kursleiter, Lernbegleiter\n- Nur jobs.ch, job-room: Kursleiter\n"
STORED_LINE = "- Nur jobs.ch, job-room: Kursleiter\n"
OFF = ["ictjobs"]


@pytest.fixture(scope="module")
def catalog():
    return translation_catalog.load(translation_catalog.CATALOG_DIR)


def said(value, catalog, language: str) -> str:
    return value.in_language(catalog, language) if isinstance(value, T) else value


def in_all(value, catalog) -> dict:
    return {language: said(value, catalog, language) for language in ("de", "fr", "en")}


def test_the_sentence_and_word_of_an_ai_limit_name_job_room(catalog):
    limit = term_changes.Change(term_changes.KEYWORDS, (), (), "", "portals", moved="Datenpfleger", portals=("job-room", "jobs.ch"))

    assert in_all(term_changes.sentence(limit), catalog) == {
        "de": "„Datenpfleger“ nur auf Job-Room, jobs.ch suchen",
        "fr": f"Ne chercher «{NBSP}Datenpfleger{NBSP}» que sur Job-Room, jobs.ch",
        "en": "Search “Datenpfleger” only on Job-Room, jobs.ch"}
    assert in_all(term_moves.word(term_moves.PORTALS, ("jobs.ch", "job-room")), catalog) == {
        "de": "nur jobs.ch, Job-Room", "fr": "seulement jobs.ch, Job-Room", "en": "only jobs.ch, Job-Room"}


def test_an_ai_limit_is_written_to_the_profile_with_the_keys():
    text = f"# Suchprofil\n\n{REGION}## Keywords\n- Kernliste: Kursleiter, Datenpfleger\n"
    written = term_moves.moved(text, term_moves.PORTALS, "Datenpfleger", ("jobs.ch", "job-room"))

    assert "- Nur jobs.ch, job-room: Datenpfleger\n" in written
    assert "Job-Room" not in written


def test_the_hint_for_a_term_whose_portal_is_off_names_job_room(catalog):
    plan = search_plan.parse(f"{REGION}## Keywords\n- Kernliste: Kursplaner\n- Nur job-room: Lernbegleiter\n")

    notes = portal_limit_notes.notes(plan, ["job-room"])

    assert notes["begriffe"] == [{"begriff": "Lernbegleiter", "portale": ["job-room"], "aus": True,
                                  "ausgeschaltet": ["job-room"]}], "the entries keep the keys"
    assert in_all(notes["hinweise"][0], catalog) == {
        "de": "„Lernbegleiter“ sucht nur auf Job-Room, und Job-Room ist ausgeschaltet. Der Begriff läuft darum in keiner Suche.",
        "fr": f"«{NBSP}Lernbegleiter{NBSP}» n'est recherché que sur Job-Room, et Job-Room est désactivé. Le terme ne figure "
              "donc dans aucune recherche.",
        "en": "“Lernbegleiter” is searched only on Job-Room, and Job-Room is switched off. So the term runs in no search."}


def test_a_line_with_an_unknown_portal_is_quoted_as_the_person_wrote_it(catalog):
    plan = search_plan.parse(f"{REGION}## Keywords\n- Kernliste: Kursplaner\n- Nur job-room, beispieljobs: Lernbegleiter\n")

    [hint] = portal_limit_notes.notes(plan, [])["hinweise"]

    assert "„Nur job-room, beispieljobs: …“" in said(hint, catalog, "de")


def test_a_pair_with_a_limit_line_names_it_with_job_room_and_keeps_the_german_nur(catalog):
    [pair] = term_pairs.pairs(LIMITED, None, OFF, (), [])

    assert said(pair["text"], catalog, "de") == (
        "„Kursleiter“ steht zweimal: in der Kernliste und in der Zeile „Nur jobs.ch, Job-Room“. Weil er auch in der "
        "Kernliste steht, sucht die App ihn auf allen Portalen, nicht nur auf jobs.ch und Job-Room. In der Kernliste "
        "kostet er 1 Suche pro Suchlauf, in der Zeile „Nur jobs.ch, Job-Room“ keine zusätzliche.")
    french = said(pair["text"], catalog, "fr")
    assert f"dans la ligne «{NBSP}Nur jobs.ch, Job-Room{NBSP}»" in french and "job-room" not in french
    english = said(pair["text"], catalog, "en")
    assert "in the line “Nur jobs.ch, Job-Room”" in english and "job-room" not in english
    limit_option = pair["optionen"][1]
    assert in_all(limit_option["knopf"], catalog) == {
        "de": "Aus der Zeile „Nur jobs.ch, Job-Room“ entfernen",
        "fr": f"Retirer de la ligne «{NBSP}Nur jobs.ch, Job-Room{NBSP}»",
        "en": "Remove from the line “Nur jobs.ch, Job-Room”"}
    assert said(limit_option["name"], catalog, "de") == "Aus der Zeile „Nur jobs.ch, Job-Room“ entfernen: „Kursleiter“"


def test_removing_from_the_limit_line_writes_it_with_the_keys_and_says_job_room(search):  # noqa: F811
    daten = search.kontext.daten
    path = daten / search_plan.PROFILE
    path.write_text(LIMITED.replace(STORED_LINE, STORED_LINE.replace("Kursleiter", "Kursleiter, Lernatelier")), encoding="utf-8")
    hits.Hits(daten).set_portals_off(OFF)
    status, _, content = get(search, "/api/suche/doppelt")
    assert status == 200
    [pair] = json.loads(content)["paare"]

    status, answer = post(search, "/api/suche/doppelt/entfernen", {"paar": pair["id"], "seite": pair["optionen"][1]["seite"]})

    assert status == 200
    assert answer["text"].startswith("„Kursleiter“ aus der Zeile „Nur jobs.ch, Job-Room“ entfernt.")
    assert answer["zeile"] == "nur jobs.ch, job-room#0", "undo finds the line by its stored label"
    assert "- Nur jobs.ch, job-room: Lernatelier\n" in path.read_text(encoding="utf-8")


def test_the_yield_and_the_frame_hand_the_page_the_names_of_the_portals(search):  # noqa: F811
    (search.kontext.daten / search_plan.PROFILE).write_text(LIMITED, encoding="utf-8")
    for route in ("/api/suche/ertrag", "/api/suche/rahmen", "/api/suche/liste"):
        status, _, content = get(search, route)
        assert status == 200, route
        assert json.loads(content)["portal_namen"] == {"job-room": "Job-Room"}, route
