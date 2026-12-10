"""The French and English guide pages show the app in their language (#562).

Each picture of installation.<language>.md and eigenes-abo.<language>.md lies in docs/bilder/<language>/ under the
name of its German counterpart, for every picture the German page shows, taken the same way: as wide and as high
as the German picture, so the guide reads the same beside it, and without metadata. The German pictures stay where
they are.
"""
import pathlib
import re

import pytest

from test_guide_pictures import jpeg_size

ROOT = pathlib.Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
PICTURES = DOCS / "bilder"
PAGES = ("installation", "eigenes-abo")
LANGUAGES = ("fr", "en")
PICTURE = re.compile(r"!\[[^\]]*\]\(([^)\s]+)\)")
# UI/UX on #562: the frame follows the content where the text is longer or shorter; the width never differs.
# The French «Aussehen» is taller so its closing note shows whole; the English key card is shorter, so the frame
# ends at the card plus the German picture's bottom margin.
RULED_HEIGHTS = {("fr", "lebenslauf-aussehen.jpg"): 2540, ("en", "einstellungen-schluessel.jpg"): 1783}


def pictures(page: str, language: str | None = None) -> list[str]:
    name = f"{page}.md" if language is None else f"{page}.{language}.md"
    return PICTURE.findall((DOCS / name).read_text(encoding="utf-8"))


def in_language(page: str, language: str) -> list[str]:
    """The names of a translation's pictures, each required to lie in the folder of its language."""
    names = []
    for target in pictures(page, language):
        assert target.startswith(f"bilder/{language}/"), f"{page}.{language}.md: {target} is not in bilder/{language}/"
        names.append(target.removeprefix(f"bilder/{language}/"))
    return names


def segments(data: bytes) -> list[int]:
    """The markers of a JPG up to its image data."""
    markers, pos = [], 2
    while pos + 4 <= len(data) and data[pos] == 0xFF and data[pos + 1] != 0xDA:
        markers.append(data[pos + 1])
        pos += 2 + int.from_bytes(data[pos + 2:pos + 4], "big")
    return markers


TRANSLATIONS = [(page, language) for page in PAGES for language in LANGUAGES]


@pytest.mark.parametrize(("page", "language"), TRANSLATIONS)
def test_every_picture_of_a_translation_lies_in_its_language(page, language):
    names = in_language(page, language)

    assert names, f"{page}.{language}.md shows no picture"
    assert set(names) == {target.removeprefix("bilder/") for target in pictures(page)}
    missing = sorted({name for name in names if not (PICTURES / language / name).is_file()})
    assert missing == [], f"missing in docs/bilder/{language}: {missing}"


@pytest.mark.parametrize(("page", "language"), TRANSLATIONS)
def test_a_translated_picture_has_the_size_of_its_german_counterpart(page, language):
    sizes = {name: (jpeg_size((PICTURES / language / name).read_bytes()), jpeg_size((PICTURES / name).read_bytes()))
             for name in sorted(set(in_language(page, language)))}
    expected = {name: (german[0], RULED_HEIGHTS.get((language, name), german[1])) for name, (_, german) in sizes.items()}

    assert {name: own for name, (own, _) in sizes.items()} == expected


@pytest.mark.parametrize(("page", "language"), TRANSLATIONS)
def test_a_translated_picture_carries_no_metadata(page, language):
    carrying = sorted({name for name in in_language(page, language)
                       if any(0xE1 <= marker <= 0xEF or marker == 0xFE
                              for marker in segments((PICTURES / language / name).read_bytes()))})

    assert carrying == [], f"with metadata: {carrying}"


def test_the_checks_notice_a_german_picture_and_metadata(tmp_path, monkeypatch):
    monkeypatch.setattr(__import__(__name__), "DOCS", tmp_path)
    (tmp_path / "installation.en.md").write_text("![A](bilder/x.jpg)\n", encoding="utf-8")
    with pytest.raises(AssertionError, match="not in bilder/en/"):
        in_language("installation", "en")

    plain = b"\xff\xd8" + b"\xff\xe0\x00\x04ab" + b"\xff\xda\x00\x02"
    exif = b"\xff\xd8" + b"\xff\xe0\x00\x04ab" + b"\xff\xe1\x00\x04cd" + b"\xff\xda\x00\x02"
    assert segments(plain) == [0xE0]
    assert 0xE1 in segments(exif)
