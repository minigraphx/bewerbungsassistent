"""Where a line `- Bezeichnung: Wert` splits, and what makes a line under Keywords a note (#494).

The separator is the first colon followed by a space, a tab or the end of the line. A colon inside a word belongs to
it: „Informatiker:in“ is a gender form (`gender_forms`), „Kernliste:Python“ a label the app knows, so its colon
separates without a space; outside Keywords every label works like that, as before.

Under Keywords people also keep notes: „- gestrichen: Wort A, Wort B“. `search_plan.keyword_lines` holds the rule
that tells them from a search group; this module has its parts: the note names, the form checks and their reasons.
"""
import dataclasses
import re

import gender_forms
from ui_message import T

CORE_LABEL = "kernliste"
NICHE_LABEL = "nischen"
# G105: «- Nur jobs.ch, job-room: Kursleiter» under Keywords; older apps read it as one more searched group.
LIMIT_LABEL = re.compile(r"^nur\b\s*(.*)$", re.IGNORECASE)
CORE, NICHE, LIMIT, GROUP, NOTE = "core", "niche", "limit", "group", "note"
MAX_LABEL_WORDS = 4
MAX_LABEL_CHARS = 40
MAX_ENTRY_WORDS = 6
# A label whose first word is one of these marks a note, in any case (de, fr, en).
NOTE_NAMES = frozenset({
    "notiz", "notizen", "hinweis", "bemerkung", "gestrichen", "entfernt", "gelöscht", "verworfen", "alt", "früher",
    "nicht", "idee", "ideen", "später", "vielleicht", "prüfen",
    "note", "notes", "remarque", "supprimé", "supprimés", "retiré", "retirés", "ancien", "anciens", "idée", "idées",
    "plus", "peut-être",
    "removed", "deleted", "dropped", "old", "former", "not", "idea", "ideas", "later", "maybe", "todo",
})
NOTE_NAME = "„{label}“ steht für eine Notiz"
SENTENCES = T("enthält Sätze")
LONG_LABEL = T("Bezeichnung länger als 4 Wörter")
LONG_ENTRY = T("ein Eintrag mit mehr als 6 Wörtern")
NO_SEPARATOR = T("ohne „: “ nach der Bezeichnung")
_BULLET = re.compile(r"-\s+")
_SPACED_COLON = re.compile(r":(?=\s|$)")
_LABEL_SENTENCE = re.compile(r"[.;!?]")
_VALUE_SENTENCE = re.compile(r";|[.!?](?=\s|$)")
_BRACKETS = re.compile(r"\s*\([^()]*\)")


@dataclasses.dataclass(frozen=True)
class KeywordLine:
    """One bullet with a colon under Keywords; `position` counts the lines given, `reason` says why it is a note."""
    position: int
    text: str
    label: str
    value: str
    kind: str
    reason: T | None = None


def is_known(label: str) -> bool:
    """A label of Keywords the app reads by name: the core list, the niches, a «Nur» line."""
    key = label.strip().lower()
    return key.startswith((CORE_LABEL, NICHE_LABEL)) or LIMIT_LABEL.match(key) is not None


def label_end(body: str, strict: bool = False) -> int | None:
    """Where the separating colon stands in the text after „- “; None without one.

    `strict` is for Keywords: there a colon without a space separates only after a label the app knows."""
    first = next((found.start() for found in re.finditer(":", body)
                  if not gender_forms.is_form_colon(body, found.start())), None)
    if first is None:
        return None
    if is_known(body[:first]):
        return first
    spaced = _SPACED_COLON.search(body)
    if spaced is not None:
        return spaced.start()
    return None if strict else first


class LinePattern:
    """A pattern for a bullet `- Label: value` with the label already found, so `match` gives a real re.Match whose
    groups callers read as before."""

    def __init__(self, template: str, strict: bool = False) -> None:
        self.template = template
        self.strict = strict

    def match(self, line: str) -> re.Match | None:
        bullet = _BULLET.match(line)
        end = label_end(line[bullet.end():], self.strict) if bullet else None
        if not end:
            return None
        label = line[bullet.end():bullet.end() + end]
        return re.match(self.template.format(label=re.escape(label)), line)


PAIR = LinePattern(r"^-\s+({label}):\s*(.*)$")
KEYWORD_PAIR = LinePattern(r"^-\s+({label}):\s*(.*)$", strict=True)
GROUP_LINE = LinePattern(r"^(-\s+{label}:\s*)(.*)$")


def kind_of(label: str) -> str:
    key = label.strip().lower()
    if key.startswith(CORE_LABEL):
        return CORE
    if key.startswith(NICHE_LABEL):
        return NICHE
    return LIMIT if LIMIT_LABEL.match(key) else GROUP


def note_reason(label: str, value: str, terms: list[str]) -> T | None:
    """Why a free line under Keywords is a note and no search group, or None if it is a group."""
    words = label.split()
    # Sentences first (#542): a note name before them would offer to adopt the sentence as one search term.
    if _LABEL_SENTENCE.search(label) or _VALUE_SENTENCE.search(_BRACKETS.sub("", value)):
        return SENTENCES
    if words and words[0].casefold() in NOTE_NAMES:
        return T(NOTE_NAME, label=label)
    if len(words) > MAX_LABEL_WORDS or len(label) > MAX_LABEL_CHARS:
        return LONG_LABEL
    if any(len(term.split()) > MAX_ENTRY_WORDS for term in terms):
        return LONG_ENTRY
    return None


def is_bullet_with_colon(line: str) -> bool:
    """A bullet that holds a colon but no separator, such as „- Fachmann:frau Betriebsunterhalt“: a note too."""
    return _BULLET.match(line) is not None and ":" in line
