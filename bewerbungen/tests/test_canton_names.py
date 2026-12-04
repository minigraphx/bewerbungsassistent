"""Canton names in French and English (#449, G10, from the UI/UX ruling on #424).

A fixed table of the 26 cantons per language: fr the official French names, en the names English uses. Only what the
person reads changes: the search profile keeps its codes and every German text stays as it was. All data is invented.
"""
import copy
import pickle

import canton_names
import place_cantons
import place_notices
import search_plan
import translation_catalog
from test_search_settings_languages import PROFILE, profile_of, started  # noqa: F401  (fixture)
from test_today_languages import no_preview, preview, request, store_language  # noqa: F401  (fixtures)


def test_every_canton_has_a_french_and_an_english_name():
    for language in ("fr", "en"):
        names = canton_names.NAMES[language]
        assert sorted(names) == sorted(search_plan.CANTONS), language
        assert all(name.strip() == name and name for name in names.values()), language
    fr, en = canton_names.NAMES["fr"], canton_names.NAMES["en"]
    assert [fr[code] for code in ("AG", "BE", "GR", "ZH", "GE")] == ["Argovie", "Berne", "Grisons", "Zurich", "Genève"]
    assert [en[code] for code in ("AG", "BE", "GR", "ZH", "GE")] == ["Aargau", "Bern", "Graubünden", "Zurich", "Geneva"]
    assert canton_names.NAMES["de"] == place_cantons.CANTON_NAMES, "German stays the table the app had"


def test_meine_angaben_shows_the_same_names_as_the_table():
    catalog = translation_catalog.load(translation_catalog.CATALOG_DIR)
    for code, german in place_cantons.CANTON_NAMES.items():
        for language in ("fr", "en"):
            assert catalog.text(german, language) == canton_names.NAMES[language][code], (code, language)


def test_a_canton_name_says_itself_in_each_language_and_stays_german_as_text():
    catalog = translation_catalog.load(translation_catalog.CATALOG_DIR)
    name = canton_names.name("GE")

    assert name == "Genf"
    assert [name.in_language(catalog, language) for language in ("de", "fr", "en")] == ["Genf", "Genève", "Geneva"]
    for kept in (copy.copy(name), copy.deepcopy(name), pickle.loads(pickle.dumps(name))):
        assert kept.in_language(catalog, "fr") == "Genève"


def test_the_place_notice_names_the_canton_in_the_app_language_and_in_german_as_before():
    catalog = translation_catalog.load(translation_catalog.CATALOG_DIR)
    [notice] = place_notices.notices(PROFILE, None, [], [])["orte"]
    removal = place_notices.removal(PROFILE, "Baden", None, [])

    assert notice["text"].startswith("Aarau und Baden liegen beide im Kanton Aargau. ")
    assert removal.done.startswith("Baden entfernt. jobs.ch sucht weiter im ganzen Kanton Aargau, ")
    assert notice["text"].in_language(catalog, "fr").startswith("Aarau et Baden se trouvent dans le même canton, Argovie. ")
    assert removal.done.in_language(catalog, "fr").startswith("Baden retiré. jobs.ch cherche toujours dans tout le canton (Argovie), ")
    assert removal.done.in_language(catalog, "en").startswith("Baden removed. jobs.ch keeps searching the whole canton of Aargau, ")


def test_a_french_page_shows_argovie_while_the_saved_profile_keeps_its_canton(started, preview):
    server, folder = started
    store_language(folder, "fr")
    before = profile_of(folder)

    status, frame = request(server, "GET", "/api/suche/rahmen")
    [notice] = request(server, "GET", "/api/suche/orte-hinweise")[1]["orte"]

    assert status == 200
    assert frame["kantone_namen"]["AG"] == "Argovie" and frame["kantone_namen"]["GE"] == "Genève"
    assert frame["alle_kantone"] == list(search_plan.CANTONS) and frame["werte"]["kantone"] == ["AG"]
    assert "Argovie" in notice["text"] and "Aargau" not in notice["text"]
    assert profile_of(folder) == before and "- Kantone (job-room): AG\n" in before


def test_an_english_page_names_the_cantons_as_english_does(started, preview):
    server, folder = started
    store_language(folder, "en")

    frame = request(server, "GET", "/api/suche/rahmen")[1]

    assert frame["kantone_namen"]["ZH"] == "Zurich" and frame["kantone_namen"]["TI"] == "Ticino"


def test_in_german_the_canton_boxes_show_the_codes_as_before(started, no_preview):
    server, _ = started

    frame = request(server, "GET", "/api/suche/rahmen")[1]
    [notice] = request(server, "GET", "/api/suche/orte-hinweise")[1]["orte"]

    assert frame["kantone_namen"] == {}, "no names: the boxes keep their codes"
    assert "im Kanton Aargau" in notice["text"]
