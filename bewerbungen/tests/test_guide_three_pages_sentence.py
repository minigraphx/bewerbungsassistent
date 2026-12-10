"""The German guide's sentence on taking back three pages has its verb (#559), as the French and English pages do."""
from pathlib import Path

GUIDE = Path(__file__).resolve().parents[2] / "docs" / "installation.md"
SENTENCE = "Mit **Zurücknehmen** bei **Drei Seiten erlaubt** gilt wieder die Grenze von zwei Seiten."


def test_the_sentence_on_taking_back_three_pages_starts_with_its_verb():
    text = GUIDE.read_text(encoding="utf-8")

    assert SENTENCE in text
    assert text.count("**Zurücknehmen** bei **Drei Seiten erlaubt** gilt") == 1, "the sentence is there once, with «Mit»"
