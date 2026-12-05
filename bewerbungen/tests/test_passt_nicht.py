"""Hits that do not fit are shown under «Passt nicht» (#489, G143), and stay «verworfen» where they are stored.

Only what the person reads changes: the AI exclusions' refusal below three such hits names the tab in de, fr and en,
while the route, the stored state and the hash keep «verworfen». What the scripts say is tested in
tests/passt_nicht.test.cjs. All data here is invented.
"""
import yaml

import routes_ai_exclusions
import translation_catalog
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_routes_search import HIT, listing, search  # noqa: F401  (search is a fixture)

NBSP = chr(0xA0)
TOO_FEW = {
    "de": "Die KI schlägt erst ab {count} Stellen unter «Passt nicht» Ausschlüsse vor.",
    "fr": f"L'IA ne propose des exclusions qu'à partir de {{count}} offres dans «{NBSP}Ne convient pas{NBSP}».",
    "en": "The AI suggests exclusions only from {count} jobs under “Does not fit”.",
}


def test_the_refusal_below_three_hits_names_the_tab_word_for_word():
    catalog = translation_catalog.load(translation_catalog.CATALOG_DIR)
    assert routes_ai_exclusions.TOO_FEW == TOO_FEW["de"]
    assert {language: catalog.text(TOO_FEW["de"], language) for language in ("fr", "en")} == {
        "fr": TOO_FEW["fr"], "en": TOO_FEW["en"]}


def test_a_hit_that_does_not_fit_is_still_stored_as_verworfen(search):  # noqa: F811
    post(search, "/api/suche/treffer", {"treffer": [HIT]})
    hit_id = listing(search)["treffer"][0]["id"]
    assert post(search, "/api/suche/verwerfen", {}, id=hit_id)[0] == 200
    assert next(hit for hit in listing(search)["treffer"] if hit["id"] == hit_id)["zustand"] == "verworfen"
    stored = yaml.safe_load((search.kontext.daten / "suche" / "treffer.yaml").read_text(encoding="utf-8"))
    assert [hit["zustand"] for hit in stored] == ["verworfen"]
    assert "Passt nicht" not in (search.kontext.daten / "suche" / "treffer.yaml").read_text(encoding="utf-8")
