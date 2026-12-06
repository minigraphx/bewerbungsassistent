"""The guide explains changing the stage at the top of an application (#486), with the words the app shows."""
import pathlib
import re

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
GUIDE = ROOT / "docs" / "installation.md"
PAGES = ROOT / "bewerbungen" / "seiten"
START = "**Den Stand ändern:**"
PICTURE = "bilder/bewerbung-stand.jpg"
SOURCES = ("bewerbung.html", "bewerbung.js", "bewerbung-texte.js", "bewerbung-stand.js", "stand-menu.js",
           "stand-menu-logik.js", "texte.js", "uebersicht-logik.js", "app.js", "stil.css")
# Examples the app builds from a text with a value: the closed line and the Job-Room line
EXAMPLES = {"Abgeschlossen: Absage am 06.12.2026.": ("Abgeschlossen: Absage am {datum}.",),
            "Job-Room: eingetragen am 06.12.2026": ("Job-Room: eingetragen am {datum}",)}


def _part() -> str:
    text = GUIDE.read_text(encoding="utf-8")
    assert START in text, f"{START} fehlt in docs/installation.md"
    return START + text.split(START, 1)[1].split(PICTURE, 1)[0]


def test_the_guide_says_how_the_stage_menu_works():
    part = _part()

    for words in ("Pfeiltasten", "Esc", "ohne dass die Seite neu lädt", "zwei Klicks", "**Wieder aufnehmen**",
                  "**Wie war das Gespräch?**", "8 Sekunden", "**Job-Room: noch nicht eingetragen**",
                  "**Als eingetragen markieren**", "neben dem Stand **Rückgängig**"):
        assert words in part
    assert "▾" not in part, "the caret is a drawn chevron now, not a character"
    assert "**Eintragen**" not in part, "the header button says what it does (#518)"


def test_every_name_in_bold_is_shown_by_the_app():
    shown = "\n".join((PAGES / name).read_text(encoding="utf-8") for name in SOURCES)
    names = set(re.findall(r"\*\*([^*]+)\*\*", _part())) - {START.strip("*")}  # the guide's own lead-in

    missing = [name for name in names if not all(piece in shown for piece in EXAMPLES.get(name, (name,)))]

    assert missing == []


def test_the_picture_is_there_without_metadata():
    with Image.open(GUIDE.parent / PICTURE) as picture:
        assert picture.format == "JPEG"
        assert dict(picture.getexif()) == {}
        assert "icc_profile" not in picture.info and "exif" not in picture.info
