"""Step 2 «Entscheiden» of the guide says what «Rückgängig» does after a decision on Stellen (#588, #597) and what
«↑ Zur Liste» does in a narrow window (#586), in de, fr and en, with the words the app shows in each language."""
import pathlib

import pytest

import translation_catalog

ROOT = pathlib.Path(__file__).resolve().parents[2]
CATALOG = translation_catalog.current()
GUIDES = {"de": "installation.md", "fr": "installation.fr.md", "en": "installation.en.md"}
STEP = {"de": "2. **Entscheiden**", "fr": "2. **Décider**", "en": "2. **Decide**"}
# What the app answers after «Rückgängig», #588 (treffer-logik.js), said in the guide's own words
REMOVED = "Die dafür angelegte Bewerbung ist entfernt."
STAYS = "Die Bewerbung hat sich inzwischen geändert und bleibt darum unter Bewerbungen."
SAID = {"de": ("bis Sie weitermachen", "dorthin zurück, wo er war", "solange damit nichts anderes geschah",
               "sonst bleibt die Bewerbung, und die Meldung sagt das", "Im schmalen Fenster"),
        "fr": ("jusqu'à ce que vous passiez à autre chose", "là où il était", "tant que rien d'autre n'a été fait",
               "sinon la candidature reste, et le message le dit", "Dans une fenêtre étroite"),
        "en": ("until you move on", "back where it was", "as long as nothing else has been done with it",
               "otherwise the application stays, and the message says so", "In a narrow window")}


def shown(german: str, language: str) -> str:
    """The words the app shows for a catalog text in this language."""
    if language == "de":
        return german
    found = CATALOG.text(german, language)
    assert found, f"{german!r} has no {language} in the catalog"
    return found


def step_two(language: str) -> str:
    lines = (ROOT / "docs" / GUIDES[language]).read_text(encoding="utf-8").split("\n")
    [line] = [line for line in lines if line.startswith(STEP[language])]
    return line


@pytest.mark.parametrize("language", GUIDES)
def test_step_two_names_undo_and_the_decisions_as_the_app_shows_them(language):
    step = step_two(language)

    for german in ("Rückgängig", "Merken", "Nicht jetzt", "Passt nicht"):
        assert f"**{shown(german, language)}**" in step
    assert f"**↑ {shown('Zur Liste', language)}**" in step


@pytest.mark.parametrize("language", GUIDES)
def test_step_two_says_where_the_hit_goes_and_when_the_application_stays(language):
    step = step_two(language)

    assert [words for words in SAID[language] if words not in step] == []
    for sentence in (REMOVED, STAYS):  # the guide's words rest on the answers #588 gives, in every language
        shown(sentence, language)


@pytest.mark.parametrize("language", ["fr", "en"])
def test_the_translated_data_folder_explains_the_settings_of_the_ai(language):
    # the German line comes with #436, whose test_guide_data_folder asks for it; the translations follow here
    text = (ROOT / "docs" / GUIDES[language]).read_text(encoding="utf-8")

    assert "\n- `ki-einstellungen.yaml` – " in text
