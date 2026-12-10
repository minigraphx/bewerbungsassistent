"""Meine Angaben says when details also exist in French (#564): the state of the page names whether any value in
cv.yaml holds a French text, also one the page does not show, so the page can say that the French stays as it is.
All data is invented.
"""
import pytest
import yaml

import cv_read
from test_angaben import call, started, valid_bundle  # noqa: F401  (fixture)

WITHOUT_FRENCH = {"basics": {"name": "Erika Beispiel", "label": {"de": "Entwicklerin", "en": "Developer"}},
                  "work": [{"name": "Beispiel AG", "position": "Entwicklerin", "highlights": ["Tests geschrieben"]}]}


def with_french(where: str) -> dict:
    """The CV without French, with one French text at `where`."""
    cv = yaml.safe_load(yaml.safe_dump(WITHOUT_FRENCH))
    if where == "label":
        cv["basics"]["label"]["fr"] = "Développeuse"
    elif where == "highlight":
        cv["work"][0]["highlights"] = [{"text": {"de": "Tests geschrieben", "fr": "Tests écrits"}, "tags": ["qa"]}]
    elif where == "not shown":  # a field the page has no input for
        cv["work"][0]["description"] = {"de": "Kleine Firma", "fr": "Petite entreprise"}
    elif where == "french alone":
        cv["work"][0]["position"] = {"fr": "Développeuse"}
    return cv


@pytest.mark.parametrize("where", ["label", "highlight", "not shown", "french alone"])
def test_a_french_text_anywhere_in_the_cv_counts(where):
    assert cv_read.holds_french(with_french(where)) is True


@pytest.mark.parametrize("cv", [
    WITHOUT_FRENCH,
    {"basics": {"label": {"de": "Entwicklerin", "en": "Developer", "fr": "  "}}},  # an empty French holds nothing
    {"basics": {"name": "fr"}, "work": [{"fr": ["eine Liste"], "position": "Entwicklerin"}]},  # no two-language value
    None, [], "Text",
])
def test_without_a_french_text_the_cv_holds_none(cv):
    assert cv_read.holds_french(cv) is False


def write(folder, cv) -> None:
    (folder / "cv.yaml").write_text(yaml.safe_dump(cv, allow_unicode=True), encoding="utf-8")


def test_the_state_of_the_page_says_whether_the_cv_holds_french(started):
    server, folder, _ = started
    assert call(server, "/api/angaben/stand")[1]["franzoesisch"] is False  # no cv.yaml yet

    write(folder, WITHOUT_FRENCH)
    assert call(server, "/api/angaben/stand")[1]["franzoesisch"] is False

    write(folder, with_french("not shown"))
    assert call(server, "/api/angaben/stand")[1]["franzoesisch"] is True

    (folder / "cv.yaml").write_text("basics: [unclosed", encoding="utf-8")
    assert call(server, "/api/angaben/stand")[1]["franzoesisch"] is False



def test_once_the_person_empties_the_last_french_value_the_state_says_so(started):
    """Since #563 emptying German and English drops the French too: after that take-over no French is left."""
    server, folder, _ = started
    write(folder, {"basics": {"name": "Erika Beispiel", "label": {"de": "Entwicklerin", "en": "Developer", "fr": "Développeuse"}}})
    assert call(server, "/api/angaben/stand")[1]["franzoesisch"] is True

    bundle = valid_bundle()
    person = {**bundle["data"]["person"], "label": {"de": "", "en": " ", "fr": "Développeuse"}}
    status, answer = call(server, "/api/angaben/uebernehmen",
                          {"bundle": {**bundle, "data": {**bundle["data"], "person": person}}, "ersetzen": True})
    assert status == 200, answer

    assert "Développeuse" not in (folder / "cv.yaml").read_text(encoding="utf-8")
    assert call(server, "/api/angaben/stand")[1]["franzoesisch"] is False
