"""Links into the docs in the app language (#580): the guide, the FAQ and the page on the own Claude subscription.

German stays on docs/<page>.md; French and English go to docs/<page>.fr.md and docs/<page>.en.md on GitHub, and an
anchor to the GitHub slug of the same heading there. The pages are translated the way the server serves them.
"""
import html
import pathlib
import re

import pytest

import docs_links
import page_translation
import translation_catalog

ROOT = pathlib.Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
PAGES = ROOT / "bewerbungen" / "seiten"
BASE = "https://github.com/minigraphx/bewerbungsassistent/blob/main/docs"
HREF = re.compile(r"""\shref=(["'])(.*?)\1""", re.S)
# A link into a German doc that has a French and an English file beside it.
GERMAN_DOC = re.compile(rf"^{re.escape(BASE)}/(installation|fragen|eigenes-abo)\.md(#|$)")
# Where the app links into a doc: a full address in a page or script, or a FAQ anchor handed to App.fragenLink.
DOC_ANCHOR = re.compile(r"""\b([\w-]+)\.md#([^"'\s`)>]+)""")
FAQ_CALL = re.compile(r"""fragenLink\(\s*"([^"]+)\"""")
EXPECTED = {
    "fr": {
        "einrichtung.html": [f"{BASE}/installation.fr.md"],
        "uebersicht.html": [f"{BASE}/installation.fr.md"],
        "einstellungen.html": [f"{BASE}/eigenes-abo.fr.md", f"{BASE}/installation.fr.md#votre-propre-clé-api-facultatif"],
    },
    "en": {
        "einrichtung.html": [f"{BASE}/installation.en.md"],
        "uebersicht.html": [f"{BASE}/installation.en.md"],
        "einstellungen.html": [f"{BASE}/eigenes-abo.en.md", f"{BASE}/installation.en.md#your-own-api-key-optional"],
    },
}
LABELS = {
    "fr": {"einrichtung.html": "Guide illustré", "uebersicht.html": "Ouvrir le guide illustré"},
    "en": {"einrichtung.html": "Illustrated guide", "uebersicht.html": "Open the illustrated guide"},
}


def hrefs(page: str) -> list[str]:
    return [html.unescape(found[2]) for found in HREF.finditer(page)]


def served(name: str, language: str) -> str:
    return page_translation.translate((PAGES / name).read_text(encoding="utf-8"), language)


def github_slug(heading: str) -> str:
    """The id GitHub gives a plain heading: lower case, punctuation dropped, each space a hyphen."""
    return re.sub(r"[^\w\- ]", "", heading.lower()).replace(" ", "-")


def slugs(page: str, language: str | None) -> set[str]:
    path = DOCS / (f"{page}.md" if language is None else f"{page}.{language}.md")
    text = re.sub(r"```.*?```", "", path.read_text(encoding="utf-8"), flags=re.S)
    return {github_slug(heading) for heading in re.findall(r"^#{1,6} (.+)$", text, re.M)}


def used_anchors() -> set[tuple[str, str]]:
    sources = [*PAGES.glob("*.html"), *PAGES.glob("*.js")]
    texts = [path.read_text(encoding="utf-8") for path in sources]
    return ({(found[1], found[2]) for text in texts for found in DOC_ANCHOR.finditer(text)}
            | {("fragen", anchor) for text in texts for anchor in FAQ_CALL.findall(text)})


@pytest.mark.parametrize("language", ["fr", "en"])
@pytest.mark.parametrize("name", sorted(EXPECTED["fr"]))
def test_a_served_page_links_the_doc_of_its_language(name, language):
    found = hrefs(served(name, language))

    assert [url for url in EXPECTED[language][name] if url not in found] == []
    assert [url for url in found if GERMAN_DOC.match(url)] == []


@pytest.mark.parametrize("language", ["fr", "en"])
def test_no_page_sends_a_french_or_english_reader_to_a_german_doc(language):
    left = {path.name: [url for url in hrefs(served(path.name, language)) if GERMAN_DOC.match(url)]
            for path in sorted(PAGES.glob("*.html"))}

    assert {name: urls for name, urls in left.items() if urls} == {}


@pytest.mark.parametrize("language", ["fr", "en"])
@pytest.mark.parametrize("name", sorted(LABELS["fr"]))
def test_the_guide_link_no_longer_says_the_guide_is_german(name, language):
    page = served(name, language)

    assert f">{LABELS[language][name]}</a>" in page
    assert "(en allemand)" not in page and "(in German)" not in page


def test_german_pages_keep_the_german_docs():
    page = (PAGES / "einstellungen.html").read_text(encoding="utf-8")

    assert served("einstellungen.html", "de") == page
    assert f"{BASE}/installation.md#eigener-api-schlüssel-freiwillig" in hrefs(page)
    assert f"{BASE}/eigenes-abo.md" in hrefs(page)


@pytest.mark.parametrize("language", ["fr", "en"])
def test_the_scripts_get_the_same_links_with_the_catalog(language):
    links = translation_catalog.current().for_page(language)["links"]

    assert links[f"{BASE}/fragen.md"] == f"{BASE}/fragen.{language}.md"
    assert links[f"{BASE}/eigenes-abo.md"] == f"{BASE}/eigenes-abo.{language}.md"
    assert links[f"{BASE}/fragen.md#was-ersetzt-die-app"] == docs_links.localized(
        f"{BASE}/fragen.md#was-ersetzt-die-app", language)
    assert all(docs_links.localized(german, language) == target for german, target in links.items())


def test_every_anchor_the_app_uses_has_a_french_and_an_english_one():
    used = used_anchors()

    assert ("fragen", "was-ersetzt-die-app") in used and ("installation", "eigener-api-schlüssel-freiwillig") in used
    assert sorted(anchor for anchor in used if anchor[1] not in docs_links.ANCHORS.get(anchor[0], {})) == []


@pytest.mark.parametrize("language", [None, "fr", "en"])
def test_every_anchor_in_the_table_is_a_heading_of_its_doc(language):
    wrong = [(page, german, translated.get(language, german))
             for page, anchors in docs_links.ANCHORS.items() for german, translated in anchors.items()
             if (german if language is None else translated[language]) not in slugs(page, language)]

    assert wrong == []


def test_an_anchor_the_table_does_not_know_stays_german_rather_than_wrong():
    url = f"{BASE}/fragen.md#gibt-es-nicht"

    assert docs_links.localized(url, "fr") == url
    assert docs_links.localized(f"{BASE}/fragen.md", "de") == f"{BASE}/fragen.md"
    assert docs_links.localized("https://bewerbungsbegleiter.ch/hilfe.html#kontakt", "en") == (
        "https://bewerbungsbegleiter.ch/hilfe.html#kontakt")
