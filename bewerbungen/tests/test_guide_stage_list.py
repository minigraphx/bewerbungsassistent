"""The guide explains changing the stage in the rows of Bewerbungen (#497), with the words the app shows."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
GUIDE = ROOT / "docs" / "installation.md"
PAGES = ROOT / "bewerbungen" / "seiten"
START = "**Den Stand in der Liste ändern:**"
SOURCES = ("bewerbungen.html", "bewerbungen.js", "bewerbungen-stand.js", "stand-menu.js", "stand-menu-logik.js",
           "texte.js", "uebersicht-logik.js")
# The caption the app builds from a text with the name of a tab
EXAMPLES = {"Jetzt unter „Abgeschlossen“": ("Jetzt unter „{ansicht}“", '"Abgeschlossen"')}


def _part() -> str:
    text = GUIDE.read_text(encoding="utf-8")
    assert START in text, f"{START} fehlt in docs/installation.md"
    return START + text.split(START, 1)[1].split("\n\n", 1)[0]


def test_the_guide_says_how_the_row_menu_works():
    part = _part()

    for words in ("**Bewerbungen**", "**Jetzt unter „Abgeschlossen“**", "die Zahlen bei den Reitern stimmen sofort",
                  "den Reiter, die Suche oder die Sortierung wechseln", "8 Sekunden", "**Rückgängig**",
                  "**Angehakte verwerfen**", "zwei Klicks"):
        assert words in part


def test_every_name_in_bold_is_shown_by_the_app():
    shown = "\n".join((PAGES / name).read_text(encoding="utf-8") for name in SOURCES)
    names = set(re.findall(r"\*\*([^*]+)\*\*", _part())) - {START.strip("*")}  # the guide's own lead-in

    missing = [name for name in names if not all(piece in shown for piece in EXAMPLES.get(name, (name,)))]

    assert missing == []
