"""In French and English the rating's points are in the app language, Swiss titles mostly German (#582).

A point that names no word of the title proposed only «Im Inserat» there. In fr and en the AI returns, per point, the
ad's own term in its language (`hook_terms`, stored as `haken_begriffe`); a title word of that term is proposed «Im
Titel», and the point counts as excluded once the term is. German keeps its prompt and its proposals as they were.
Invented hits only, and a simulated API: nothing goes to the real AI.
"""
import json

import pytest

import rating_exclusion
import routes_ai
import translation_catalog
from ai import prompts, tasks
from hits import Hits
from test_adopt_exclusion import POINTS_ROUTE, adopt, preview
from test_ai_tasks import PackageClient, daten, gateway_for, rating_entry  # noqa: F401  (daten is a fixture)
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_routes_search import HIT, listing, search  # noqa: F401  (search is a fixture)

FOREIGN = ("fr", "en")
TITLE = "Python Systemtechniker mit Pikettdienst"
POINTS = {
    "fr": ["Service de piquet toutes les quatre semaines", "Anglais un niveau en dessous de l'exigence"],
    "en": ["On-call duty every four weeks", "English one level below what is asked"],
}
TERMS = ["Pikettdienst", ""]


def choose_app_language(s, language: str) -> None:
    (s.kontext.daten / "sprachen.yaml").write_text(f"app: {language}\n", encoding="utf-8")


def rated_hit(s, points: list[str], terms: list[str] | None) -> str:
    assert post(s, "/api/suche/treffer", {"treffer": [{**HIT, "stelle": TITLE}]})[0] == 200
    hit_id = listing(s)["treffer"][0]["id"]
    rating = {"note": 4, "zusammenfassung": "Inventé", "passt": ["Python"], "haken": points}
    Hits(s.kontext.daten).update(hit_id, bewertung={**rating, "haken_begriffe": terms} if terms is not None else rating)
    return hit_id


def excluded(s, hit_id) -> list[bool]:
    status, _, content = get(s, POINTS_ROUTE, id=hit_id)
    assert status == 200
    return json.loads(content)["ausgeschlossen"]


# Proposal and marker


@pytest.mark.parametrize("language", FOREIGN)
def test_the_german_title_word_of_a_translated_point_is_proposed_for_the_title(search, language):  # noqa: F811
    choose_app_language(search, language)
    hit_id = rated_hit(search, POINTS[language], TERMS)

    status, answer = preview(search, hit_id, 0)

    assert status == 200
    assert (answer["art"], answer["wert"], answer["text"]) == ("titel_ausschluss", "Pikettdienst", POINTS[language][0])


@pytest.mark.parametrize("language", FOREIGN)
def test_a_translated_point_without_a_term_still_goes_to_the_exclusions_of_the_ad(search, language):  # noqa: F811
    choose_app_language(search, language)
    hit_id = rated_hit(search, POINTS[language], TERMS)

    answer = preview(search, hit_id, 1)[1]

    assert (answer["art"], answer["wert"]) == ("ausschluss", POINTS[language][1])


@pytest.mark.parametrize("language", FOREIGN)
def test_a_translated_point_counts_as_excluded_once_its_term_is(search, language):  # noqa: F811
    choose_app_language(search, language)
    hit_id = rated_hit(search, POINTS[language], TERMS)
    assert excluded(search, hit_id) == [False, False]

    assert adopt(search, hit_id, 0, "titel_ausschluss", "Pikettdienst")[0] == 200

    assert excluded(search, hit_id) == [True, False]


def test_a_term_that_is_no_title_word_proposes_nothing_for_the_title(search):  # noqa: F811
    choose_app_language(search, "fr")
    hit_id = rated_hit(search, POINTS["fr"], ["Bereitschaft", "Englisch"])

    assert preview(search, hit_id, 0)[1]["art"] == "ausschluss"
    assert preview(search, hit_id, 1)[1]["art"] == "ausschluss"


def test_terms_that_do_not_match_the_points_one_by_one_are_not_read(search):  # noqa: F811
    choose_app_language(search, "fr")
    hit_id = rated_hit(search, POINTS["fr"], ["Pikettdienst"])

    assert preview(search, hit_id, 0)[1]["art"] == "ausschluss"


def test_a_german_point_keeps_its_own_title_word_before_a_term(search):  # noqa: F811
    hit_id = rated_hit(search, ["Python nur am Rand, Pikettdienst alle vier Wochen"], ["Systemtechniker"])

    answer = preview(search, hit_id, 0)[1]

    assert (answer["art"], answer["wert"]) == ("titel_ausschluss", "Pikettdienst")


# What the AI is asked and what is stored


def hook_terms_in(schema: dict) -> bool:
    return "hook_terms" in json.dumps(schema)


@pytest.mark.parametrize("minor", [False, True])
def test_german_asks_for_the_rating_as_before(minor):
    schema = prompts.rate_package_schema(["T1_aaaa"], minor)

    assert schema == prompts.rate_package_schema(["T1_aaaa"], minor, "de")
    assert not hook_terms_in(schema) and not hook_terms_in(prompts.RATE_SCHEMA)
    assert prompts.rate_instructions(minor, "de") == (prompts.RATE_PACKAGE_APPRENTICESHIP if minor else prompts.RATE_PACKAGE)


@pytest.mark.parametrize("language", FOREIGN)
@pytest.mark.parametrize("minor", [False, True])
def test_french_and_english_ask_for_the_ads_own_term_of_each_point(language, minor):
    schema = prompts.rate_package_schema(["T1_aaaa"], minor, language)
    item = schema["properties"]["ratings"]["items"]

    assert item["properties"]["hook_terms"] == {"type": "array", "items": {"type": "string"}}
    assert "hook_terms" in item["required"]
    instructions = prompts.rate_instructions(minor, language)
    assert "hook_terms" in instructions and "Originalsprache" in instructions


PACKAGE_AD = ("Stelle: Python Systemtechniker mit Pikettdienst\nFirma: Muster GmbH\n\n"
              "Sie leisten Pikettdienst und arbeiten mit Python. Kontakt: Frau Petra Meier, petra.meier@beispiel.ch")


def rate_one(daten, language: str, hooks: list[str], terms: list):  # noqa: F811
    (daten / "sprachen.yaml").write_text(f"app: {language}\n", encoding="utf-8")
    client = PackageClient(lambda labels: [rating_entry(labels[0], 3, hooks=hooks, hook_terms=terms)])
    gateway, material = gateway_for(daten, client)
    return tasks.rate_package(gateway, material, [("job-a", PACKAGE_AD)])["ratings"]["job-a"], client


@pytest.mark.parametrize("language", FOREIGN)
def test_a_package_keeps_one_term_per_point_as_the_ad_writes_it(daten, language):  # noqa: F811
    rating, client = rate_one(daten, language, POINTS[language], ["pikettdienst", ""])

    assert rating["hook_terms"] == ["pikettdienst", ""]
    assert hook_terms_in(client.messages.calls[0])


@pytest.mark.parametrize("terms", [["Pikettdienst"], ["Pikettdienst", "", ""], ["Pikettdienst", 7], "Pikettdienst"])
def test_terms_that_do_not_match_the_points_one_by_one_are_all_ignored(daten, terms):  # noqa: F811
    rating, _ = rate_one(daten, "fr", POINTS["fr"], terms)

    assert "hook_terms" not in rating


@pytest.mark.parametrize("term", ["Bereitschaftsdienst", "Piket", "Pikettdienste", "service de piquet"])
def test_a_term_that_is_no_whole_word_of_the_ad_is_emptied(daten, term):  # noqa: F811
    rating, _ = rate_one(daten, "fr", POINTS["fr"], [term, "Python"])

    assert rating["hook_terms"] == ["", "Python"]


@pytest.mark.parametrize("term", ["Meier", "petra.meier@beispiel.ch", "{{NAME}}"])
def test_a_term_with_a_personal_value_is_dropped_after_the_reset(daten, term):  # noqa: F811
    rating, _ = rate_one(daten, "en", POINTS["en"], [term, "Pikettdienst"])

    assert rating["hook_terms"] == ["", "Pikettdienst"]


def test_a_german_package_asks_and_stores_no_terms(daten):  # noqa: F811
    rating, client = rate_one(daten, "de", ["Pikettdienst"], ["Pikettdienst"])

    assert "hook_terms" not in rating
    assert not hook_terms_in(client.messages.calls[0])
    # the template says «Remote: ja», so the rating has the remote line of G153, and nothing for the hook terms
    assert client.messages.calls[0]["system"][1]["text"] == prompts.RATE_PACKAGE + prompts.REMOTE_ALLOWED


# The case from the review of #562


FIELD_TITLE = "Aussendienstmitarbeiter:in"
FIELD_POINTS = {"fr": "Poste principalement en service externe, peu de bureau",
                "en": "Mostly field work, little time in the office"}
FIELD_TERM = "Aussendienst"
PLACE = {"fr": "Dans le titre", "en": "In the title"}


@pytest.mark.parametrize("language", FOREIGN)
def test_a_field_job_rated_in_french_or_english_proposes_its_german_title_word(search, monkeypatch, language):  # noqa: F811
    choose_app_language(search, language)
    client = PackageClient(lambda labels: [rating_entry(labels[0], 3, hooks=[FIELD_POINTS[language]],
                                                        hook_terms=[FIELD_TERM])])
    monkeypatch.setattr(routes_ai, "new_client", lambda: client)
    raw = {**HIT, "stelle": FIELD_TITLE, "text": "Sie sind zu 80 % im Aussendienst bei Kundinnen und Kunden."}
    assert post(search, "/api/suche/treffer", {"treffer": [raw]})[0] == 200
    hit_id = listing(search)["treffer"][0]["id"]

    status, rated = post(search, "/api/suche/bewerten", {}, id=hit_id)
    answer = preview(search, hit_id, 0)[1]

    assert status == 200
    assert (rated["bewertung"]["haken"], rated["bewertung"]["haken_begriffe"]) == ([FIELD_POINTS[language]], [FIELD_TERM])
    assert (answer["art"], answer["wert"], answer["text"]) == ("titel_ausschluss", FIELD_TERM, FIELD_POINTS[language])
    assert translation_catalog.current().text(rating_exclusion.PLACES[answer["art"]], language) == PLACE[language]


@pytest.mark.parametrize("language", FOREIGN)
def test_a_rating_without_terms_proposes_as_before(search, language):  # noqa: F811
    choose_app_language(search, language)
    hit_id = rated_hit(search, POINTS[language], None)

    assert [preview(search, hit_id, index)[1]["art"] for index in (0, 1)] == ["ausschluss", "ausschluss"]
    assert excluded(search, hit_id) == [False, False]
