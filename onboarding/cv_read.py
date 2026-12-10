"""Read an existing cv.yaml back into the answers of the form (#160, G23): the inverse of convert.build_cv.

The page „Meine Angaben“ opens with these answers. Only what the form can show comes back; an entry without
anything the form shows does not come back at all. All of it stays in the file: cv_merge.py puts the answers back
without touching the rest. The keys below are the field ids of form.json (sections marked "cv"). Tags (G24) come
along on entries and on highlights; a highlight with tags is {text, tags}, as in the file. Projects, teaching, the free
texts of education and certificates and basics.url came with G25; a project group the form does not offer stays out.
Two-language values {de, en} (lebenslauf/README.md) come along on the fields marked "bilingual" in form.json and on
highlights (#167), trimmed and without an empty language; the page edits both languages and can add them (#181, G30).
A two-language value with no text in either language stays out, and in the file. Keywords and interests take two
languages too (#299): a keyword {de, en} comes as such, {name: {de, en}, level} as {text: {de, en}, level}, and an
interest whose name is {de, en} as its two languages.
Levels (#123, G20): a keyword {name, level} comes as {text, level} with the level 1–6 as text (A1–C2 read as 1–6), a
language brings its x-level; a level the form cannot show stays out, and the keyword comes as its name.
"""
import datetime
import logging
import pathlib
import re

import yaml

import validation
from validation import bilingual_value

log = logging.getLogger(__name__)

CV = "cv.yaml"
BIRTH = "geboren "  # convert._basics writes the birth date as the detail "geboren <date>"
TEXT_BASICS = ("name", "label", "email", "url", "phone")
FRENCH = "fr"
LOCATION = ("address", "postalCode", "city")
DATES = ("startDate", "endDate")
SECTIONS = {
    "work": ("position", "name", "location", *DATES, "x-display", "highlights", "tags"),
    "teaching": ("position", "name", "location", *DATES, "x-display", "highlights", "tags"),
    "projects": ("name", "description", "group", "tags"),
    "education": ("studyType", "area", "institution", *DATES, "text"),
    "certificates": ("name", "issuer", "date", "text", "tags"),
    "languages": ("language", "fluency", "x-level"),
    "skills": ("name", "keywords", "tags"),
}
INTERESTS = ("name",)
CEFR = {"A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5, "C2": 6}  # as lebenslauf/dossier_data.py reads them
MAX_LEVEL = 6
FORM = validation.load_form()
TAG = re.compile(FORM["formats"]["tag"]["pattern"])
# a bundle without these keys keeps them in the file, an empty value removes them (G25, the rule of tags in G24)
KEPT_SECTIONS = frozenset(s["id"] for s in FORM["sections"] if s.get("cv") and s.get("keepUnlessGiven"))
KEPT_BASICS = frozenset(f["id"] for s in FORM["sections"] if s["id"] == "person"
                        for f in s["fields"] if f.get("keepUnlessGiven"))
# per section the fields that take a two-language value (form.json marks them "bilingual")
BILINGUAL = {s["id"]: frozenset(f["id"] for f in s["fields"] if f.get("bilingual"))
             for s in FORM["sections"] if s.get("cv")}
# the interests of the form are the names of the entries of cv.yaml
INTEREST_BILINGUAL = frozenset({"name"}) if "interests" in BILINGUAL["interests"] else frozenset()
CHOICES = {"group": next(f["options"] for s in FORM["sections"] if s["id"] == "projects"
                         for f in s["fields"] if f["id"] == "group")}


def shown_text(value: object) -> str | None:
    """A value as the form shows it: text for scalars, "" for nothing, None where the form cannot show it."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return None
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, datetime.date):
        return value.isoformat()
    return None


def bilingual_line(item: object) -> dict | None:
    """A highlight in two languages as the page gets it: {de, en}, or {text: {de, en}, tags} with its tags."""
    if text := bilingual_value(item):
        return text
    if not isinstance(item, dict) or not (text := bilingual_value(item.get("text"))):
        return None
    tags = shown_tags(item.get("tags"))
    return {"text": text, "tags": tags} if tags else text


def field_text(key: str, value: object) -> str | None:
    """A field of an entry as the form shows it; a choice the form does not offer it cannot show."""
    text = shown_text(value)
    return None if key in CHOICES and text and text not in CHOICES[key] else text


def item_text(item: object) -> str | None:
    """A list line (highlight, keyword) as text, also from {text, tags}; None if blank or not text."""
    text = shown_text(item["text"]) if isinstance(item, dict) and "text" in item else line_text(item)
    return text or None


def line_text(item: object) -> str | None:
    """One line of a list of plain lines (keywords) as text; None if blank or not text."""
    return None if isinstance(item, (dict, list)) else shown_text(item) or None


def keyword_level(value: object) -> int | None:
    """A level the form can show, 1–6 (also written A1–C2); None for none or one it cannot show."""
    if isinstance(value, str):
        return CEFR.get(value.strip().upper())
    if isinstance(value, int) and not isinstance(value, bool) and 1 <= value <= MAX_LEVEL:
        return value
    return None


def keyword_shown(item: object) -> str | dict | None:
    """A keyword as the page shows it: its text, or {text, level} with the level as text; None if it cannot."""
    if not isinstance(item, dict) or "name" not in item:
        return item_text(item)
    name = line_text(item.get("name"))
    level = keyword_level(item.get("level"))
    return {"text": name, "level": str(level)} if name and level else name


def tag_text(item: object) -> str | None:
    """One tag as the form can show it; None if blank, not text, or holding a comma or a control character."""
    text = line_text(item)
    return text if text and TAG.fullmatch(text) else None


def shown_tags(value: object) -> list[str]:
    """The tags of a list the form can show; the others stay out (and stay in the file)."""
    return [t for t in map(tag_text, value) if t] if isinstance(value, list) else []


def highlight_shown(item: object) -> str | dict | None:
    """A highlight as the form shows it: its text, or {text, tags} when it has tags; None if it cannot."""
    text = item_text(item)
    tags = shown_tags(item.get("tags")) if isinstance(item, dict) else []
    return {"text": text, "tags": tags} if text and tags else text


def bilingual_keyword(item: object) -> dict | None:
    """A keyword in two languages as the page gets it: {de, en}, or {text: {de, en}, level} with a level it shows."""
    if text := bilingual_value(item):
        return text
    if not isinstance(item, dict) or not (text := bilingual_value(item.get("name"))):
        return None
    level = keyword_level(item.get("level"))
    return {"text": text, "level": str(level)} if level else text


LIST_SHOWN = {"highlights": highlight_shown, "keywords": keyword_shown, "tags": tag_text}


def entry_shown(entry: object, fields: tuple[str, ...], bilingual: frozenset[str] = frozenset()) -> dict | None:
    """What the form shows of an entry; None if it shows nothing of it. Fields named in bilingual bring their
    two-language values, and so do their highlights."""
    if not isinstance(entry, dict):
        return None
    shown = {}
    for key in fields:
        value = entry.get(key)
        if key in LIST_SHOWN:
            read = BILINGUAL_LINES[key] if key in BILINGUAL_LINES and key in bilingual else LIST_SHOWN[key]
            lines = [line for line in map(read, value) if line] if isinstance(value, list) else []
            if lines:
                shown[key] = lines
        elif text := field_text(key, value):
            shown[key] = text
        elif key in bilingual and (texts := bilingual_value(value)):
            shown[key] = texts
    return shown or None


def _with_bilingual_line(item: object) -> str | dict | None:
    return highlight_shown(item) or bilingual_line(item)


def _with_bilingual_keyword(item: object) -> str | dict | None:
    return keyword_shown(item) or bilingual_keyword(item)


BILINGUAL_LINES = {"highlights": _with_bilingual_line, "keywords": _with_bilingual_keyword}


def detail_places(details: list) -> tuple[int | None, int | None]:
    """Positions of the birth date and the nationality in basics.details, as the form reads them."""
    texts = [shown_text(d) if isinstance(d, str) else None for d in details]
    birth = next((i for i, t in enumerate(texts) if t and t.startswith(BIRTH)), None)
    nationality = next((i for i, t in enumerate(texts) if t and i != birth), None)
    return birth, nationality


def detail_values(details: object) -> tuple[str, str]:
    """Birth date and nationality from basics.details; empty where there is none."""
    if not isinstance(details, list):
        return "", ""
    birth, nationality = detail_places(details)
    return (details[birth].strip()[len(BIRTH):].strip() if birth is not None else "",
            details[nationality].strip() if nationality is not None else "")


def form_data(cv: dict) -> dict:
    """The answers of the CV sections of the form; every one of them, empty ones included."""
    basics = cv.get("basics") if isinstance(cv.get("basics"), dict) else {}
    entries = {key: _entries(cv.get(key), fields, BILINGUAL[key]) for key, fields in SECTIONS.items()}
    names = [item["name"] for item in _entries(cv.get("interests"), INTERESTS, INTEREST_BILINGUAL)]
    summary = entry_shown(basics, ("summary",), BILINGUAL["summary"]) or {}
    return {"person": _person(basics), "summary": summary, **entries,
            "interests": {"interests": names} if names else {}}


def _load(folder: pathlib.Path) -> dict | None:
    """The cv.yaml of a data folder as read; None without a readable one."""
    path = folder / CV
    if not path.is_file():
        return None
    try:
        cv = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, yaml.YAMLError) as error:
        log.warning("cv.yaml nicht lesbar: %s", error)
        return None
    return cv if isinstance(cv, dict) else None


def read_form_data(folder: pathlib.Path) -> dict | None:
    """The answers from the cv.yaml of a data folder; None without a readable one."""
    cv = _load(folder)
    return form_data(cv) if cv is not None else None


def holds_french(value: object) -> bool:
    """True if a two-language value anywhere in the CV holds a French text, one the page does not show included: the
    page then says that the French stays as it is (#564)."""
    if validation.is_bilingual(value):
        return bool(value.get(FRENCH, "").strip())
    if isinstance(value, dict):
        return any(holds_french(item) for item in value.values())
    if isinstance(value, list):
        return any(holds_french(item) for item in value)
    return False


def folder_holds_french(folder: pathlib.Path) -> bool:
    """Whether the cv.yaml of a data folder holds a French text; False without a readable one."""
    cv = _load(folder)
    return cv is not None and holds_french(cv)


def _person(basics: dict) -> dict:
    location = basics.get("location") if isinstance(basics.get("location"), dict) else {}
    birth, nationality = detail_values(basics.get("details"))
    profiles = basics.get("profiles") if isinstance(basics.get("profiles"), list) else []
    urls = [shown["url"] for shown in (entry_shown(p, ("url",)) for p in profiles) if shown]
    texts = entry_shown(basics, TEXT_BASICS, BILINGUAL["person"]) or {}
    places = entry_shown(location, LOCATION, BILINGUAL["person"]) or {}
    person = {**texts, **places, "birthDate": birth, "nationality": nationality, "profiles": urls}
    return {key: value for key, value in person.items() if value}


def _entries(value: object, fields: tuple[str, ...], bilingual: frozenset[str] = frozenset()) -> list[dict]:
    if not isinstance(value, list):
        return []
    return [shown for shown in (entry_shown(e, fields, bilingual) for e in value) if shown]
