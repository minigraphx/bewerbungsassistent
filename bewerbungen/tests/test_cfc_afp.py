"""Apprenticeship occupations with CFC or AFP (#450, G10, from the UI/UX ruling on #424).

French names with CFC or AFP count as occupations like German names with EFZ or EBA: where the person adds one, where
the AI suggests one, and in the French label and refusal. German says and accepts what it did. Names are examples of
Swiss basic trainings; the profile is the invented template.
"""
import pathlib
import shutil

import pytest

import search_plan
import translation_catalog
from ai import career
from test_app import post, server  # noqa: F401  (fixture)
from test_today_languages import no_preview, preview, store_language  # noqa: F401  (fixtures)

VORLAGEN = pathlib.Path(__file__).resolve().parents[2] / "vorlagen"
CFC = "Cuisinier/Cuisinière CFC"
AFP = "Employé/Employée en cuisine AFP"
WITHOUT = "Cuisinier/Cuisinière"
LABEL = "Eigenen Beruf aufnehmen (mit EFZ oder EBA, zum Beispiel Koch/Köchin EFZ)"
REFUSAL = "Das ist kein Beruf mit EFZ oder EBA."


@pytest.fixture
def apprentice(server):  # noqa: F811
    shutil.copy(VORLAGEN / "suchprofil-lehrstelle.md", server.kontext.daten / search_plan.PROFILE)
    return server


def catalog() -> translation_catalog.Catalog:
    return translation_catalog.load(translation_catalog.CATALOG_DIR)


@pytest.mark.parametrize("name", [CFC, AFP, "Koch/Köchin EFZ", "Küchenangestellter/Küchenangestellte EBA",
                                  "Fachfrau Betreuung EFZ, Fachrichtung Kinder"])
def test_an_occupation_with_cfc_afp_efz_or_eba_counts(name):
    assert career.is_profession(name)


@pytest.mark.parametrize("name", [WITHOUT, "Koch/Köchin", "Cuisinier CFCX", "CFC"])
def test_an_occupation_without_its_certificate_does_not_count(name):
    assert not career.is_profession(name)


def test_the_ai_may_suggest_an_occupation_with_cfc():
    texts = {"why": "Passt zu den Interessen.", "daily": "Kocht im Team.", "check": "Schnupperlehre machen."}
    answer = {"recommendations": [{"profession": CFC, **texts}, {"profession": WITHOUT, **texts}]}

    assert [item["profession"] for item in career._suggestions(answer)] == [CFC]


def test_the_french_label_and_refusal_name_cfc_and_afp():
    assert catalog().text(LABEL, "fr") == "Ajouter un métier (avec CFC ou AFP, par exemple Cuisinier/Cuisinière CFC)"
    assert catalog().text(REFUSAL, "fr") == "Ce n'est pas un métier avec CFC ou AFP."


@pytest.mark.parametrize("language, refusal", [("fr", "Ce n'est pas un métier avec CFC ou AFP."),
                                               ("en", "That is not an occupation with EFZ or EBA.")])
def test_in_french_and_english_cfc_and_afp_are_added_and_a_bare_name_is_refused(apprentice, preview, language, refusal):
    store_language(apprentice.kontext.daten, language)

    added = [post(apprentice, "/api/beruf/aufnehmen", {"beruf": name}) for name in (CFC, AFP)]
    status, answer = post(apprentice, "/api/beruf/aufnehmen", {"beruf": WITHOUT})

    assert [status for status, _ in added] == [200, 200]
    assert {CFC, AFP} <= set(added[-1][1]["berufe"])
    assert (status, answer["fehler"]) == (400, refusal)


def test_german_refuses_a_bare_name_as_before_and_its_texts_stay(apprentice, no_preview):
    status, answer = post(apprentice, "/api/beruf/aufnehmen", {"beruf": "Koch/Köchin"})

    assert (status, answer["fehler"]) == (400, REFUSAL)
    assert post(apprentice, "/api/beruf/aufnehmen", {"beruf": "Koch/Köchin EFZ"})[0] == 200


@pytest.mark.parametrize("name", ["Assistant socio-éducatif CFC, orientation enfants",
                                  "Fachfrau Betreuung EFZ, Fachrichtung Kinder"])
def test_a_specialisation_follows_its_certificate_in_its_own_language(name):
    assert career.is_profession(name)
