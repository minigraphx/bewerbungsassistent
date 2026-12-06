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


# UI/UX ruling 6.12.2026 on #516: the paragraph and the picture after it, word for word
PARAGRAPH = (
    "**Eine Bewerbung löschen:** Eine Bewerbung, die Sie noch nicht verschickt haben, etwa einen doppelten Eintrag, "
    "löschen Sie auf **Bewerbungen** mit dem grauen × am Ende ihrer Zeile; in einem schmalen Fenster steht es oben "
    "rechts in ihrer Karte. Die Zeile fragt **Wirklich löschen?**: **Löschen** entfernt die Bewerbung, **Behalten** "
    "oder Esc lässt sie stehen. Danach steht an ihrer Stelle etwa **Gelöscht: Data Analyst, Fiktiv Versicherung AG.**, "
    "während 8 Sekunden mit **Rückgängig**, das sie mit ihren Dateien zurückholt; die Zahlen bei den Reitern stimmen "
    "sofort. Auf der Seite der Bewerbung steht dafür unter **Bewerbung beenden** der Link **Bewerbung löschen**. Eine "
    "verschickte Bewerbung hat kein × und lässt sich nicht löschen, bei der Stellensuche zählt sie als "
    "Arbeitsbemühung; mit **Zurückziehen** beenden Sie sie. Was gelöscht ist, bleibt unter **Entwürfe und "
    "Versionen**, und kam die Bewerbung von einem Treffer, steht dieser danach unter **Nicht jetzt**, ausser eine "
    "andere Bewerbung gehört zur selben Stelle.")
PICTURE = (
    "![Seite Bewerbungen, links die Seitenleiste, Reiter Alle mit vier Bewerbungen und den Spalten Stelle und Firma, "
    "Stand, Note, Nächster Schritt, Bis wann, Erfasst und Stand geändert. Bei jeder noch nicht verschickten Bewerbung "
    "steht am Ende der Zeile ein graues ×. Die zweite Zeile, ein doppelter Eintrag Netzplaner:in bei Beispiel Energie "
    "AG, ist rot hinterlegt und fragt Wirklich löschen? Sie verschwindet aus der Liste und den Zahlen und bleibt unter "
    "Entwürfe., rechts die Knöpfe Löschen und Behalten. Die Zeile mit Beworben oben und die mit Absage unten haben "
    "kein ×.](bilder/bewerbungen-loeschen.jpg)")


def test_the_paragraph_reads_as_ruled_and_the_picture_follows_it():
    text = GUIDE.read_text(encoding="utf-8")

    assert PARAGRAPH + "\n\n" + PICTURE + "\n" in text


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
