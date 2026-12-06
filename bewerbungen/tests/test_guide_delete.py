"""The guide explains deleting an unsent application (#516, G148), with the words the app shows."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
GUIDE = ROOT / "docs" / "installation.md"
PAGES = ROOT / "bewerbungen" / "seiten"
START = "**Eine Bewerbung löschen:**"
SOURCES = ("bewerbungen.html", "bewerbung.html", "bewerbungen-loeschen.js", "bewerbung-loeschen.js",
           "loeschen-logik.js", "treffer.html")
# The line the app builds from a text with the job and the company
EXAMPLES = {"Gelöscht: Data Analyst, Fiktiv Versicherung AG.": ("Gelöscht: {stelle}, {firma}.",)}


def _part() -> str:
    text = GUIDE.read_text(encoding="utf-8")
    assert START in text, f"{START} fehlt in docs/installation.md"
    return START + text.split(START, 1)[1].split("\n\n", 1)[0]


def test_the_guide_says_how_deleting_works():
    part = _part()

    for words in ("noch nicht verschickt", "**Wirklich löschen?**", "**Löschen**", "**Behalten**", "8 Sekunden",
                  "**Rückgängig**", "**Bewerbung beenden**", "**Bewerbung löschen**", "Arbeitsbemühung",
                  "**Zurückziehen**", "**Entwürfe und Versionen**", "**Nicht jetzt**"):
        assert words in part


def test_every_name_in_bold_is_shown_by_the_app():
    shown = "\n".join((PAGES / name).read_text(encoding="utf-8") for name in SOURCES)
    names = set(re.findall(r"\*\*([^*]+)\*\*", _part())) - {START.strip("*")}  # the guide's own lead-in

    missing = [name for name in names if not all(piece in shown for piece in EXAMPLES.get(name, (name,)))]

    assert missing == []
