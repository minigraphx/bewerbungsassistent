"""The language of the documents per application (#438, G12; UI/UX ruling of 23.11.2026).

One language counts for the CV, the letter and the AI draft of an application: `sprache` in the register. Until the
person chooses, it is only a suggestion: the ad's language when it is recognised for sure and among the application
languages, else German, else the first application language. The suggestion is stored with the first AI draft or the
first build (`settle`). An application from before #438 (no `sprache`, but a letter or built PDFs already) keeps its
variant's language, so its builds stay as they were, until the person chooses.

The ad's language is detected here, from common words, never by the AI. A change carries over into a drafted letter
(`sprache` in anschreiben.yaml, which lifts its approval) and marks built PDFs as out of date until the next build.
"""
import collections
import dataclasses
import pathlib
import re

import yaml

import language_settings
import pfade  # noqa: F401  (makes the module lebenslauf importable)
import build as cv_build
import unterlagen
from dateien import im_ordner, schreibe_atomar
from varianten import Varianten

# The order of the buttons (UI/UX ruling of 23.11.2026)
ORDER = ("de", "fr", "en")
GERMAN = "de"
AD_FILE = "stelle.md"
# The language the PDFs of an application were last built in; an app-only mark beside them.
BUILT_FILE = "pdf-sprache.txt"
WORD = re.compile(r"[^\W\d_]+")
# Short words common in ads of each language and rare in the others; Italian only to say it is not offered.
MARKERS = {
    "de": frozenset("der die das und ist sind wir sie ihr ihre ihnen mit für von zu zur zum auf eine einen einem "
                    "einer den dem nicht sich als auch werden wird bei oder unsere unser suchen über nach".split()),
    "fr": frozenset("le les et est sont nous vous votre vos notre nos avec pour une du dans sur au aux qui que "
                    "pas cette ces être".split()),
    "en": frozenset("the and is are we you your our with for of to who that this will be as at from have".split()),
    "it": frozenset("il gli della delle degli del di è sono noi con per una che non nostro nostra nostri sua "
                    "nel nella alla".split()),
}
# Recognised for sure: enough common words, and the language at least three times as often as the next one.
MIN_HITS = 12
SURE_RATIO = 3


def detect(text: str) -> str | None:
    """The language of an ad, or None when it is short, mixed or none of the known ones."""
    counts = collections.Counter()
    for word in WORD.findall(text.lower()):
        for language, words in MARKERS.items():
            if word in words:
                counts[language] += 1
    ranked = counts.most_common(2)
    if not ranked or ranked[0][1] < MIN_HITS:
        return None
    runner_up = ranked[1][1] if len(ranked) > 1 else 0
    return ranked[0][0] if ranked[0][1] >= SURE_RATIO * runner_up else None


def offered(daten: pathlib.Path) -> tuple[str, ...]:
    """The person's application languages, in the order of the buttons."""
    chosen = language_settings.load(daten).applications
    return tuple(code for code in ORDER if code in chosen)


def ad_language(daten: pathlib.Path, entry_id: str) -> str | None:
    path = unterlagen.bewerbungsordner(daten, entry_id) / AD_FILE
    try:
        return detect(path.read_text(encoding="utf-8")) if path.is_file() else None
    except OSError:
        return None


def suggestion(languages: tuple[str, ...], ad: str | None) -> str:
    if ad in languages:
        return ad
    return GERMAN if GERMAN in languages or not languages else languages[0]


def _has_documents(daten: pathlib.Path, entry_id: str) -> bool:
    built = unterlagen.pdf_pfade(daten, entry_id).values()
    return unterlagen.letter_source(daten, entry_id).is_file() or any(path.is_file() for path in built)


def is_old(daten: pathlib.Path, entry: dict) -> bool:
    """From before #438: no language stored, but documents already, which must build as they did."""
    return not entry.get("sprache") and _has_documents(daten, entry["id"])


def _variant(daten: pathlib.Path, entry: dict) -> dict:
    try:
        return Varianten(daten).hole(entry["variante"]) if entry.get("variante") else {}
    except (KeyError, ValueError):
        return {}


def _legacy(daten: pathlib.Path, entry: dict) -> str:
    return str(_variant(daten, entry).get("sprache") or GERMAN)


def current(daten: pathlib.Path, entry: dict) -> tuple[str, bool]:
    """The language of the application's documents and whether the person chose it."""
    if entry.get("sprache"):
        return str(entry["sprache"]), True
    if is_old(daten, entry):
        return _legacy(daten, entry), False
    return suggestion(offered(daten), ad_language(daten, entry["id"])), False


def build_language(daten: pathlib.Path, entry: dict) -> str:
    return current(daten, entry)[0]


def settle(k, entry: dict) -> dict:
    """Store the suggestion on a new application, with drafts; called before its first AI draft or build. An old one
    and one with a language stay as they are. Never under `k.sperre`: `mit_entwurf` takes it."""
    if entry.get("sprache") or is_old(k.daten, entry):
        return entry
    language = current(k.daten, entry)[0]
    register = k.register()

    def write() -> dict:
        return register.speichere({**register.hole(entry["id"]), "sprache": language})

    return k.mit_entwurf(register.pfad, f"Bewerbung {entry['id']}: Unterlagen auf {language}", write)


# What the person's data holds


def _has_language(value, language: str) -> bool:
    if isinstance(value, dict):
        if cv_build.ist_mehrsprachig(value) and value.get(language):
            return True
        return any(_has_language(inner, language) for inner in value.values())
    if isinstance(value, list):
        return any(_has_language(inner, language) for inner in value)
    return False


def _read(path: pathlib.Path):
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8")) if path.is_file() else None
    except (OSError, yaml.YAMLError):
        return None


def missing_data(daten: pathlib.Path, entry: dict, languages: tuple[str, ...]) -> tuple[str, ...]:
    """The languages no field of cv.yaml or of the chosen tailoring has; plain texts count as German."""
    sources = [_read(daten / "cv.yaml")]
    variant = _variant(daten, entry)
    if variant.get("quelle"):
        try:
            sources.append(_read(im_ordner(daten, variant["quelle"])))
        except ValueError:
            pass
    return tuple(code for code in languages
                 if code != GERMAN and not any(_has_language(source, code) for source in sources))


# The letter and the built PDFs


def letter_language(daten: pathlib.Path, entry: dict) -> str | None:
    """The language of the drafted letter; None without one or when the person's own PDF counts."""
    if unterlagen.own_letter(daten, entry) is not None:
        return None
    letter = _read(unterlagen.letter_source(daten, entry["id"]))
    return str(letter.get("sprache") or GERMAN) if isinstance(letter, dict) else None


def _built_path(daten: pathlib.Path, entry_id: str) -> pathlib.Path:
    return unterlagen.bewerbungsordner(daten, entry_id) / BUILT_FILE


def _built_language(daten: pathlib.Path, entry_id: str) -> str | None:
    try:
        return _built_path(daten, entry_id).read_text(encoding="utf-8").strip() or None
    except OSError:
        return None


def _has_pdfs(daten: pathlib.Path, entry_id: str) -> bool:
    return any(path.is_file() for path in unterlagen.pdf_pfade(daten, entry_id).values())


def mark_built(daten: pathlib.Path, entry: dict) -> None:
    """After a build: the PDFs are in the application's language now."""
    path = _built_path(daten, entry["id"])
    path.parent.mkdir(parents=True, exist_ok=True)
    schreibe_atomar(path, (build_language(daten, entry) + "\n").encode("utf-8"))


def stale(daten: pathlib.Path, entry: dict) -> bool:
    built = _built_language(daten, entry["id"])
    return built is not None and _has_pdfs(daten, entry["id"]) and built != build_language(daten, entry)


def follow_change(k, before: dict, after: dict) -> None:
    """After the person changed the language: PDFs built so far are in the old one, and a drafted letter takes the
    new one at once (its labels and date), which changes its fingerprint and so lifts the approval."""
    old, new = build_language(k.daten, before), build_language(k.daten, after)
    if old == new:
        return
    if _has_pdfs(k.daten, after["id"]) and _built_language(k.daten, after["id"]) is None:
        schreibe_atomar(_built_path(k.daten, after["id"]), (old + "\n").encode("utf-8"))
    if letter_language(k.daten, after) in (None, new):
        return
    path = unterlagen.letter_source(k.daten, after["id"])

    def write() -> None:
        letter = _read(path)
        if isinstance(letter, dict):
            schreibe_atomar(path, yaml.safe_dump({**letter, "sprache": new}, allow_unicode=True,
                                                 sort_keys=False).encode("utf-8"))

    k.mit_entwurf(path, f"Anschreiben {after['id']} auf {new}", write)


@dataclasses.dataclass(frozen=True)
class State:
    language: str
    chosen: bool
    languages: tuple[str, ...]
    ad: str | None
    missing: tuple[str, ...]
    letter: str | None
    out_of_date: bool

    def as_dict(self) -> dict:
        return {"sprache": self.language, "gewaehlt": self.chosen, "angebot": list(self.languages),
                "inserat": self.ad, "fehlende_angaben": list(self.missing), "anschreiben": self.letter,
                "veraltet": self.out_of_date}


def state(daten: pathlib.Path, entry: dict) -> State:
    """What the page needs for the line in its header, the group and the message after a change."""
    language, chosen = current(daten, entry)
    languages = offered(daten)
    return State(language=language, chosen=chosen, languages=languages, ad=ad_language(daten, entry["id"]),
                 missing=missing_data(daten, entry, tuple(dict.fromkeys((*languages, language)))),
                 letter=letter_language(daten, entry), out_of_date=stale(daten, entry))
