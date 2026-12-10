"""The guide pages in French and English (#100, G13) keep the shape of their German source.

The website maps a German heading to its counterpart by position, so every translation has the same headings at every
level in the same order (the summaries of <details> count as headings), the same pictures with translated alt texts and
the same links. A link to a heading points at the heading in the same position of the page in the same language, and
a link to Microsoft's help at the page in that language. A picture shows the app in the page's language (#562): it lies
in bilder/<language>/ under the name of its German counterpart.
"""
import pathlib
import re

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
PAGES = ("installation", "fragen", "eigenes-abo")
LANGUAGES = ("fr", "en")
# Microsoft's help pages exist per language; each page links the one in its own (UI/UX ruling on #100)
MICROSOFT_LOCALES = {None: "de-de", "fr": "fr-ch", "en": "en-gb"}
MICROSOFT = re.compile(r"^https://support\.microsoft\.com/(?P<locale>[a-z]{2}-[a-z]{2})/")
ALLOWED_HTML = re.compile(r"^(<details>|<summary>[^<>]+</summary>|</details>)$")
# A heading, a summary, a picture (with the link around it, if any) or a link, in the order they stand
PART = re.compile(r"^(?P<level>#{1,6}) (?P<heading>.+)$"
                  r"|^<summary>(?P<summary>[^<>]+)</summary>$"
                  r"|!\[(?P<alt>[^\]]*)\]\((?P<picture>[^)\s]+)\)"
                  r"|(?<!!)\[(?:[^\[\]]|!\[[^\]]*\]\([^)]*\))*\]\((?P<link>[^)\s]+)\)", re.M)


def source(page, language=None):
    return DOCS / (f"{page}.md" if language is None else f"{page}.{language}.md")


def without_code(text):
    return re.sub(r"`[^`\n]*`", "", re.sub(r"```.*?```", "", text, flags=re.S))


def heading_id(heading):
    # The website derives ids from the text: lowercase, punctuation dropped, spaces to '-', letters with accents kept.
    return re.sub(r"\s", "-", re.sub(r"[^\w\s-]", "", heading.strip().lower()))


def headings(page, language=None):
    """Every heading of a page in order, with its id; a summary has none and only counts for the order."""
    text = without_code(source(page, language).read_text(encoding="utf-8"))
    return [(f"h{len(m['level'])}", heading_id(m["heading"])) if m["heading"] else ("summary", None)
            for m in PART.finditer(text) if m["heading"] or m["summary"]]


def link_target(target, page, language):
    """A link as it should compare across languages: a heading by its position, a page by its name, the rest as is."""
    microsoft = MICROSOFT.match(target)
    if microsoft and microsoft["locale"] == MICROSOFT_LOCALES[language]:
        return ("url", MICROSOFT.sub("https://support.microsoft.com/{locale}/", target))
    match = re.fullmatch(r"(?:(?P<page>[\w-]+?)(?:\.(?P<language>fr|en))?\.md)?(?:#(?P<anchor>.+))?", target)
    if not match or not (match["page"] or match["anchor"]):
        return ("url", target)
    linked = match["page"] or page
    if match["page"] and linked not in PAGES:
        return ("url", target)
    if match["language"] != (language if match["page"] else match["language"]):
        return ("wrong language", target)
    if match["anchor"] is None:
        return ("page", linked)
    ids = [anchor for kind, anchor in headings(linked, language) if kind != "summary"]
    return ("heading", linked, ids.index(match["anchor"]) if match["anchor"] in ids else f"missing #{match['anchor']}")


def picture_target(target, language):
    """A translation's picture as its German counterpart, if it lies in the folder of its language; else as is."""
    if language is None:
        return target
    match = re.fullmatch(r"bilder/(?P<language>fr|en)/(?P<name>[^/]+)", target)
    return f"bilder/{match['name']}" if match and match["language"] == language else ("not in its language", target)


def shape(page, language=None):
    """The page as the website needs it to match: heading levels, pictures and links in order, alt texts apart."""
    text = without_code(source(page, language).read_text(encoding="utf-8"))
    parts, alts = [], []
    for m in PART.finditer(text):
        if m["heading"]:
            parts.append(f"h{len(m['level'])}")
        elif m["summary"]:
            parts.append("summary")
        elif m["picture"]:
            parts.append(("picture", picture_target(m["picture"], language)))
            alts.append(m["alt"].strip())
        else:
            parts.append(("link", link_target(m["link"], page, language)))
    return parts, alts


TRANSLATIONS = [(page, language) for page in PAGES for language in LANGUAGES]


@pytest.mark.parametrize(("page", "language"), TRANSLATIONS)
def test_a_translation_has_the_headings_pictures_and_links_of_its_german_page(page, language):
    assert source(page, language).is_file(), f"docs/{page}.{language}.md fehlt"
    german, _ = shape(page)
    translated, _ = shape(page, language)

    assert translated == german


@pytest.mark.parametrize(("page", "language"), TRANSLATIONS)
def test_every_picture_of_a_translation_has_its_own_alt_text(page, language):
    _, german = shape(page)
    _, translated = shape(page, language)

    assert len(translated) == len(german)
    assert [n for n, (alt, original) in enumerate(zip(translated, german)) if not alt or alt == original] == []


@pytest.mark.parametrize(("page", "language"), TRANSLATIONS)
def test_a_translation_uses_only_the_html_the_website_accepts(page, language):
    text = source(page, language).read_text(encoding="utf-8")
    lines = text.split("\n")
    tags = [line for line in without_code(text).split("\n") if re.search(r"</?[A-Za-z!]", line)]
    summaries_without_blank = [n for n, line in enumerate(lines) if line.startswith("<summary>") and lines[n + 1] != ""]

    assert [line for line in tags if not ALLOWED_HTML.match(line)] == []
    assert summaries_without_blank == [] and text.count("<details>") == text.count("</details>")


def test_the_shape_notices_a_missing_heading_picture_alt_text_or_link(tmp_path, monkeypatch):
    german = "# A\n\n## B\n\n![Bild](bilder/x.jpg) [Mehr](#b) [Web](https://example.invalid/)\n"
    monkeypatch.setattr(__import__(__name__), "DOCS", tmp_path)
    (tmp_path / "fragen.md").write_text(german, encoding="utf-8")
    broken = {
        "heading": "# A\n\n![Picture](bilder/x.jpg) [More](#b) [Web](https://example.invalid/)\n",
        "picture": "# A\n\n## B\n\n[More](#b) [Web](https://example.invalid/)\n",
        "link": "# A\n\n## B\n\n![Picture](bilder/x.jpg) [Web](https://example.invalid/)\n",
        "anchor": "# A\n\n## Bee\n\n![Picture](bilder/en/x.jpg) [More](#b) [Web](https://example.invalid/)\n",
        "german picture": "# A\n\n## B\n\n![Picture](bilder/x.jpg) [More](#b) [Web](https://example.invalid/)\n",
        "other language": "# A\n\n## B\n\n![Picture](bilder/fr/x.jpg) [More](#b) [Web](https://example.invalid/)\n",
    }
    for kind, text in broken.items():
        (tmp_path / "fragen.en.md").write_text(text, encoding="utf-8")
        assert shape("fragen", "en")[0] != shape("fragen")[0], kind

    english = german.replace("bilder/x.jpg", "bilder/en/x.jpg")
    microsoft = "[Hilfe](https://support.microsoft.com/de-de/windows/x)\n"
    (tmp_path / "fragen.md").write_text(german + microsoft, encoding="utf-8")
    (tmp_path / "fragen.en.md").write_text(english + microsoft, encoding="utf-8")
    assert shape("fragen", "en")[0] != shape("fragen")[0], "microsoft in German"
    (tmp_path / "fragen.en.md").write_text(english + microsoft.replace("de-de", "en-gb"), encoding="utf-8")
    assert shape("fragen", "en")[0] == shape("fragen")[0]

    (tmp_path / "fragen.md").write_text(german, encoding="utf-8")
    (tmp_path / "fragen.en.md").write_text(english, encoding="utf-8")
    assert shape("fragen", "en")[0] == shape("fragen")[0]
    assert shape("fragen", "en")[1] == shape("fragen")[1]  # the alt text test refuses this one
