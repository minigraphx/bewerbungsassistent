"""Links from the app into its docs, in the app language (#580).

The guide, the FAQ and the page on the own Claude subscription lie in docs/ as `<page>.md` in German, with
`<page>.fr.md` and `<page>.en.md` beside them. Pages and scripts name the German address; `localized` turns it into
the same place in French or English. An anchor is the GitHub slug of a heading, so it changes with the language:
ANCHORS holds each one the app uses, and tests/test_docs_links.py checks it against the headings of each file. The
website serves French and English only after the 0.4.0 publish, so the links go to GitHub.

This is the one source of the mapping: page_translation rewrites the links of a served page with it, and
/uebersetzung.js hands it to the scripts as `links` for Texte.link.
"""
import re
from types import MappingProxyType
from typing import Mapping

DOCS_URL = "https://github.com/minigraphx/bewerbungsassistent/blob/main/docs"
LANGUAGES = ("fr", "en")
# Each doc with French and English files: German heading slug -> the slug of the same heading per language.
ANCHORS: Mapping[str, Mapping[str, Mapping[str, str]]] = MappingProxyType({
    "installation": {
        "eigener-api-schlüssel-freiwillig": {"fr": "votre-propre-clé-api-facultatif", "en": "your-own-api-key-optional"},
    },
    "fragen": {
        "was-ersetzt-die-app": {"fr": "que-remplace-lapp-", "en": "what-does-the-app-replace"},
        "warum-ist-ictjobs-an-oder-aus": {"fr": "pourquoi-ictjobs-est-il-activé-ou-désactivé-",
                                          "en": "why-is-ictjobs-on-or-off"},
    },
    "eigenes-abo": {},
})
LINK = re.compile(rf"{re.escape(DOCS_URL)}/(?P<page>[\w-]+)\.md(?:#(?P<anchor>.+))?")


def localized(url: str, language: str) -> str:
    """`url` in `language`. German, other addresses and an anchor the table lacks stay as they are: the German
    heading is a better place to land than the top of a page in the wrong spot."""
    found = LINK.fullmatch(url)
    if language not in LANGUAGES or not found or found["page"] not in ANCHORS:
        return url
    page = f"{DOCS_URL}/{found['page']}.{language}.md"
    if found["anchor"] is None:
        return page
    anchor = ANCHORS[found["page"]].get(found["anchor"], {}).get(language)
    return f"{page}#{anchor}" if anchor else url


def table(language: str) -> dict[str, str]:
    """Every German address the table knows, page and anchors, with its address in `language`; empty in German."""
    if language not in LANGUAGES:
        return {}
    german = [f"{DOCS_URL}/{page}.md{suffix}" for page, anchors in ANCHORS.items()
              for suffix in ("", *(f"#{anchor}" for anchor in anchors))]
    return {url: localized(url, language) for url in german}
