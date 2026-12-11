"""What the browser extension searches for (MIN-339): keywords and places per portal, from suchprofil.md.

The profile is Markdown for people and the skill `jobsuche`. Read here are the lines `- Label: value` in the
sections Region, Keywords and Titelfilter, and the table in „Portale und Rhythmus“. A profile from the
einstieg template only has place of residence and cantons; the rest is derived from them. A line „- Nur jobs.ch: …“
under Keywords limits its terms to those portals (G105); without one every term runs on every portal (G68).

An apprenticeship profile (section „Lehrbeginn“, MIN-365) searches other portals: its professions take the place
of the keywords, around the place of residence or else in the cantons. Section „Gesucht“ says whether apprenticeships,
trial apprenticeships or both (MIN-373); „Schnupperlehren“ in such a profile lists those already done, not a wish.
"""
import dataclasses
import datetime
import pathlib
import re

import yaml

import form_limits
import jobscout24_regions
import line_labels
import postcode_cantons
import title_filter
from gender_forms import slashed
from line_labels import CORE_LABEL, LIMIT_LABEL, NICHE_LABEL  # noqa: F401  (read through this module)
from ui_message import T  # not ui_texts: language_settings reads this module through precheck

PORTALS =("job-room", "jobs.ch", "jobscout24", "ictjobs")
APPRENTICESHIP_PORTALS = ("LENA", "yousty")
ALL_PORTALS = PORTALS + APPRENTICESHIP_PORTALS
PORTAL_HINTS = {"job-room": T("Stellen der RAV, alle Berufe"), "jobs.ch": T("alle Berufe"), "jobscout24": T("alle Berufe"),
                "ictjobs": T("nur Informatik"), "LENA": T("offizielle Lehrstellen der Kantone"),
                "yousty": T("Lehrstellen und Schnupperlehren")}
# How a sentence names a portal (#507), and since #524 the rows and links of Stellen and the portal boxes on Suche
# einstellen; only names that differ from the key. The key stays where people type it, in the Suchprofil (#514).
PORTAL_NAMES = {"job-room": "Job-Room"}


def portal_name(portal: str) -> str:
    return PORTAL_NAMES.get(portal, portal)


def shown_limit_label(label: str) -> str:
    """A «Nur» line's label as a page shows it (#553): each portal with a name of its own by that name, in the order
    written; the word «Nur» and every other name as written. Matching and writing keep the label itself."""
    if not limit_portals(label):
        return label
    match = LIMIT_LABEL.match(label)
    known = {portal.casefold(): portal for portal in PORTALS}
    names = [name.strip() for name in match.group(1).split(",")]
    shown = [PORTAL_NAMES.get(known[name.casefold()], name) for name in names]
    return label[:match.start(1)] + ", ".join(shown)
SPECIALIST_PORTAL = "ictjobs"
# Word starts alone match too much (#107): Administration, Datenschutz, Systemgastronomie, Testfahrer.
COMPUTING = re.compile(r"informati|software|entwickl|developer|programm|devops|cloud|netzwerk|cyber|security"
                       r"|\bsystems?\b|system(?:admin|techni|ingenieur|engineer|spezialist|integrat|architekt|betreu)"
                       r"|\badmin\b|(?:sys|system|netzwerk|datenbank|server)admin"
                       r"|\bit\b|\bict\b|\bki\b|\bai\b|data|daten(?:bank|analy|ingenieur|wissenschaft|management|architekt)"
                       r"|digital|applikation|web|frontend|backend|fullstack"
                       r"|engineer|python|java|typescript|sql|linux|sap|product owner|scrum|business analy|helpdesk|service desk"
                       r"|\btest(?:er|ing|ingenieur|automat|analy|manag|engineer)?\b|\btest(?:ingenieur|automat|analy|manag)"
                       r"|\bux\b|\bui\b|mediamatik", re.IGNORECASE)
NO_PORTAL_LEFT = T("Mindestens ein Portal muss gewählt bleiben, sonst findet die Suche nichts.")
BAD_CHOICE = T("Diese Auswahl der Portale geht nicht.")
KIND_JOB = "stelle"
KIND_APPRENTICESHIP = "lehrstelle"
CANTONS = ("AG", "AI", "AR", "BE", "BL", "BS", "FR", "GE", "GL", "GR", "JU", "LU", "NE", "NW", "OW", "SG", "SH",
           "SO", "SZ", "TG", "TI", "UR", "VD", "VS", "ZG", "ZH")
# Regions of ictjobs (filter fltr_location) per canton
ICTJOBS_REGIONS = {
    "ZH": "grossraum-zuerich", "BE": "grossraum-bern", "BS": "grossraum-basel", "BL": "grossraum-basel",
    "AG": "aargau", "SO": "solothurn", "LU": "zentralschweiz", "ZG": "zentralschweiz", "SZ": "zentralschweiz",
    "OW": "zentralschweiz", "NW": "zentralschweiz", "UR": "zentralschweiz", "SG": "nord-ostschweiz-fl",
    "TG": "nord-ostschweiz-fl", "AR": "nord-ostschweiz-fl", "AI": "nord-ostschweiz-fl", "SH": "nord-ostschweiz-fl",
    "GL": "nord-ostschweiz-fl", "GR": "graubuenden", "VS": "wallis", "GE": "westschweiz", "VD": "westschweiz",
    "NE": "westschweiz", "JU": "westschweiz", "FR": "westschweiz", "TI": "tessin",
}
# G43: the search reads every term and place of the profile; these two only bound what the person adds in the app.
MAX_KEYWORDS = 15
MAX_TITLE_TERMS = 30  # a term review proposes no more; the search reads every term the lines hold (#302)
MAX_LISTED = 100  # title filters and exclusions read from the profile
MAX_PLACES = 6
MAX_PAGES = 3  # per keyword and place, as in the skill
# G107: one jobscout24 search per term covers what several postcodes did; three pages lost a quarter of their ads (#380).
# Since #462 a search in the cantons of the postcodes is as wide and reads as many pages.
MAX_REGION_PAGES = 10
# Extensions from before the stages (G43) stop after this many searches per portal instead of running all at once;
# newer ones run every search in stages (search_stages.py).
MAX_QUERIES = 30
MAX_TEXTS = 150  # new ads per portal and run: a search all over Switzerland can find thousands; the rest comes next run
MAX_AGE_DAYS = 21  # G32: the window by default; the profile can set it („Zeitfenster“ under „Portale und Rhythmus“)
MIN_WINDOW_DAYS = 1
MAX_WINDOW_DAYS = 60
BAD_WINDOW = ("Zeitfenster „{value}“ geht nicht: erlaubt sind {low} bis {high} Tage. Gesucht werden die letzten "
              "{days} Tage.")
MAX_VALUE = 80
# As Meine Angaben takes them (#310, #316): official names with a specialisation are long, and a direction is one line
# of the form that may hold several terms. Its count is the form's too, which takes as many as the search does.
_PROFESSIONS = form_limits.of(form_limits.APPRENTICESHIP_SECTION, "professions")
_DIRECTIONS = form_limits.of(form_limits.JOB_SECTION, "directions")
MAX_PROFESSION_NAME = _PROFESSIONS.chars
MAX_PROFESSIONS = _PROFESSIONS.lines
MAX_DIRECTION = _DIRECTIONS.chars
MAX_DIRECTIONS = _DIRECTIONS.lines
MAX_APPRENTICESHIP_PAGES = 20  # the lists are short pages, and only the search area is asked for
DEFAULT_RADIUS_KM = 25
MIN_RADIUS_KM = 5
MAX_RADIUS_KM = 100
APPRENTICESHIP_MARK = "## Lehrbeginn"
AGENCIES_SECTION = "## Vermittler"
# Messages for the person are T (#422): German as before, said in the app language by the server.
NO_PROFESSION = T("In deiner Suche steht noch kein Beruf. Unter „Welcher Beruf passt zu dir?“ schlägt dir die KI Berufe vor.")
NO_TERMS = T("In der Suche steht noch nichts. Auf der Seite der Suche schlägt die KI Begriffe vor.")
UNKNOWN_JOBSCOUT24_REGION = ("Regionen (jobscout24): „{region}“ kennt jobscout24 nicht. Die App sucht dort ohne diese "
                             "Region.")
# #462: starts with the portal, so the hint goes when jobscout24 is off (`chosen`)
UNKNOWN_JOBSCOUT24_POSTCODE = ("jobscout24: Zur PLZ {postcode} kennt die App keinen Kanton und sucht darum nicht dort. "
                               "Mit einer anderen PLZ desselben Orts oder mit einer Region für jobscout24 geht es.")
REGIONS_LABEL = "regionen"
JOBSCOUT24 = "jobscout24"
# G125, G153: whether a remote mention keeps a niche hit outside the region (G111). «aussortieren» and «behalten» are
# the person's own choice on Suche einstellen; without either, the profile's «Remote:» line decides
NICHE_REMOTE_LABEL = "Nischen mit Remote ausserhalb der Region"
NICHE_REMOTE_SCREEN_OUT = "aussortieren"
NICHE_REMOTE_KEEP = "behalten"
REMOTE_LABEL = "remote"
REMOTE_YES, REMOTE_NO, REMOTE_UNSAID = "ja", "nein", ""
# A «Remote:» value that starts with one of these excludes remote work; any other value allows it
REMOTE_NO_WORDS = ("nein", "no", "non", "kein", "keine")
NO_PROFILE = T("Es gibt noch kein Suchprofil. Zuerst Meine Angaben abschliessen.")
NOTHING_OF_KIND = {KIND_APPRENTICESHIP: NO_PROFESSION, KIND_JOB: NO_TERMS}
OFFERS_SECTION = "## Gesucht"
PROFESSIONS_SECTION = "## Berufe (mit Priorität)"
PROFESSIONS_KEY = PROFESSIONS_SECTION[3:].lower()
# G87: the order set on Suche einstellen, its own section so that the lines the terms come from stay as written.
ORDER_SECTION = "## Reihenfolge der Suche"
ORDER_KEY = ORDER_SECTION[3:].lower()
FILLER_WORDS = frozenset({"fachrichtung", "schwerpunkt", "und", "mit", "im", "der", "die", "das"})
OFFER_APPRENTICESHIP = "lehrstelle"
OFFER_TRIAL = "schnupperlehre"
CHOICE_BOTH = "beides"
# What the page can choose: the offers it stands for and the words in the profile, the same as in the form.
OFFER_CHOICES = {
    OFFER_APPRENTICESHIP: ((OFFER_APPRENTICESHIP,), "Lehrstellen"),
    OFFER_TRIAL: ((OFFER_TRIAL,), "Schnupperlehren"),
    CHOICE_BOTH: ((OFFER_APPRENTICESHIP, OFFER_TRIAL), "Lehrstellen und Schnupperlehren"),
}
PROFILE = "suchprofil.md"
DIRECTION = re.compile(r"^\d+\.\s+(.+)$")
PAIR = line_labels.PAIR  # #494: a colon inside a word, as in „Informatiker:in“, separates nothing
MODE_OFF = "aus"
FIELD_CANTONS = "searchJob.cantons"
FIELD_HOME = "searchJob.home"
FIELD_POSTAL_CODE = "person.postalCode"
FIELD_APPRENTICESHIP_HOME = "searchApprenticeship.home"
NATIONWIDE_NOTE = T("Gesucht wird in der ganzen Schweiz, Stellen nahe dem Wohnort stehen zuerst. Eingrenzen: Kantone wählen.")
# A portal that searches all of Switzerland for want of a place; one text per missing value, so each language words it.
GAP_CANTONS = "{portal}: Ohne Kantone sucht dieses Portal in der ganzen Schweiz. Kantone ergänzen."
GAP_HOME = "{portal}: Ohne Wohnort sucht dieses Portal in der ganzen Schweiz. Wohnort ergänzen."
GAP_POSTAL_CODE = "{portal}: Ohne PLZ sucht dieses Portal in der ganzen Schweiz. PLZ ergänzen."
NO_PLACE = "Im Suchprofil fehlt der Wohnort oder ein Kanton (Abschnitt „Region“)."
RADIUS_ONLY = "Gesucht wird im Umkreis von {radius} km um {ort}. Die Kantone {kantone} werden nicht einzeln durchsucht."
REMARK = re.compile(r"\s*\([^()]*\b(?:priorität|ersatz|falls|wenn|notfalls)\b[^()]*\)\s*$", re.IGNORECASE)
DIRECTION_REMARK = re.compile(r"\s*\(.*$")  # a search direction ends at its first bracket, unlike a profession
# A remark such as „Biel (kleine Gemeinden liefern 0 Treffer)“ is no part of the value; portals and the title filter
# match whole terms, so „Java/.NET“ means two. A gender form such as „Sachbearbeiter/in“ stays one term.
BRACKETS = re.compile(r"\s*\([^()]*\)")
ENTRY_COMMA = re.compile(r",(?![^()]*\))")
# G110: «Berufsbildner (nur mit Informatik, ICT)» names the words a hit of that term needs; no part of its name.
REQUIRED_REMARK = re.compile(r"\s*\(\s*nur\s+mit\s+([^()]*)\)", re.IGNORECASE)
SLASH = re.compile(r"\s*/(?!-?(?:in|innen|frau|mann|euse|r)\b)\s*", re.IGNORECASE)
YEAR = re.compile(r"\b20\d\d\b")
NUMBER = re.compile(r"\d+")


class ProfileGap(ValueError):
    """Something the search needs is missing; `field` is where „Meine Angaben“ asks for it."""

    def __init__(self, message: str, field: str) -> None:
        super().__init__(message)
        self.field = field


@dataclasses.dataclass(frozen=True)
class NicheRemote:
    """G125, G153: whether a remote mention keeps a niche hit outside the region, and why."""
    remote: str = REMOTE_UNSAID  # what «Remote:» says: REMOTE_YES, REMOTE_NO or REMOTE_UNSAID
    chosen: bool | None = None  # the person's own choice on Suche einstellen; None without one

    @property
    def default(self) -> bool:
        """What the profile alone says: only «Remote: nein» drops them, as before G153 nothing did."""
        return self.remote != REMOTE_NO

    @property
    def kept(self) -> bool:
        return self.default if self.chosen is None else self.chosen


@dataclasses.dataclass(frozen=True)
class SearchPlan:
    keywords: tuple[str, ...]
    niche_keywords: tuple[str, ...] = ()
    cantons: tuple[str, ...] = ()
    places: tuple[str, ...] = ()
    postal_codes: tuple[str, ...] = ()
    regions: tuple[str, ...] = ()
    title_exclude: tuple[str, ...] = ()
    title_positive: tuple[str, ...] = ()  # G31: a title needs one of these, if there are any
    portals: tuple[str, ...] = PORTALS
    hints: tuple[str, ...] = ()
    kind: str = KIND_JOB
    radius_km: int = DEFAULT_RADIUS_KM
    start_years: tuple[int, ...] = ()
    offers: tuple[str, ...] = ()
    nationwide: bool = False
    hint_targets: tuple[tuple[str, str], ...] = ()  # hint → field in „Meine Angaben“
    max_age_days: int = MAX_AGE_DAYS
    portal_limits: tuple[tuple[str, tuple[str, ...]], ...] = ()  # G105: term → the only portals it runs on
    unknown_limits: tuple[str, ...] = ()  # labels of «Nur» lines that name a portal the app does not know
    jobscout24_regions: tuple[str, ...] = ()  # G107: ids of jobscout24's regions; with any, its postcodes rest
    jobscout24_cantons: tuple[str, ...] = ()  # #462: what jobscout24 searches, from its regions or else its postcodes
    # #462: the postcodes it cannot search; the extension reports them, so the run is no success and keeps its window
    jobscout24_problems: tuple[str, ...] = ()
    niche_remote: NicheRemote = NicheRemote()  # G125, G153

    @property
    def niche_remote_kept(self) -> bool:
        return self.niche_remote.kept

    def runs_on(self, term: str, portal: str) -> bool:
        return portal in dict(self.portal_limits).get(term, (portal,))

    def as_dict(self) -> dict:
        pages = MAX_APPRENTICESHIP_PAGES if self.kind == KIND_APPRENTICESHIP else MAX_PAGES
        # the portals know gender forms with a slash only; the profile keeps the person's spelling (#494)
        return {"art": self.kind, "portale": list(self.portals), "stichworte": list(map(slashed, self.keywords)),
                "nischen": list(map(slashed, self.niche_keywords)), "kantone": list(self.cantons), "orte": list(self.places),
                "plz": list(self.postal_codes), "regionen": list(self.regions),
                "titel_ausschluss": list(self.title_exclude), "umkreis_km": self.radius_km,
                "lehrbeginn_jahre": list(self.start_years), "angebote": list(self.offers), "max_seiten": pages, "max_abfragen": MAX_QUERIES,
                "max_alter_tage": self.max_age_days, "max_texte": MAX_TEXTS, "hinweise": list(self.hints), "schweizweit": self.nationwide,
                "hinweis_ziele": dict(self.hint_targets),
                "nur_portale": {slashed(term): list(portals) for term, portals in self.portal_limits},
                "regionen_jobscout24": [{"id": id_, "name": jobscout24_regions.NAMES[id_]} for id_ in self.jobscout24_regions],
                "kantone_jobscout24": list(self.jobscout24_cantons), "max_seiten_regionen": MAX_REGION_PAGES,
                "probleme_jobscout24": list(self.jobscout24_problems)}


def _portals_of_kind(kind: str) -> tuple[str, ...]:
    return APPRENTICESHIP_PORTALS if kind == KIND_APPRENTICESHIP else PORTALS


def _off(plan: SearchPlan, switched_off: list[str] | None) -> frozenset[str]:
    """The choice of the person; until there is one, the profile, and a specialist portal only if it can fit."""
    if switched_off is not None:
        return frozenset(switched_off)
    unfit = plan.keywords and _computing_term(plan) is None
    from_profile = frozenset(p for p in _portals_of_kind(plan.kind) if p not in plan.portals)
    others_left = any(p not in from_profile and p != SPECIALIST_PORTAL for p in _portals_of_kind(plan.kind))
    return from_profile | {SPECIALIST_PORTAL} if unfit and others_left else from_profile


def chosen(plan: SearchPlan, switched_off: list[str] | None) -> SearchPlan:
    """The plan with the portals the person wants (MIN-388); nothing about a portal that is off."""
    off = _off(plan, switched_off)
    # a hint starts with the portal as the app names it (#524), «Job-Room: …»
    named_off = off | {portal_name(portal) for portal in off}
    targets = tuple(pair for pair in plan.hint_targets if pair[0].split(":")[0].strip() not in named_off)
    return dataclasses.replace(plan, portals=tuple(p for p in _portals_of_kind(plan.kind) if p not in off),
                               hints=tuple(h for h in plan.hints if h.split(":")[0].strip() not in named_off),
                               hint_targets=targets,
                               jobscout24_problems=() if JOBSCOUT24 in off else plan.jobscout24_problems)


def _computing_term(plan: SearchPlan) -> str | None:
    """A term that fits ictjobs and may run there: one limited to other portals (G105) does not count."""
    terms = (*plan.keywords, *plan.niche_keywords)
    return next((term for term in terms if plan.runs_on(term, SPECIALIST_PORTAL) and COMPUTING.search(term)), None)


def _specialist_reason(plan: SearchPlan, switched_off: list[str] | None, on: bool) -> dict:
    """Why ictjobs is on or off (#107): chosen by the person, no terms yet, a term that fits, or none fits."""
    if switched_off is not None:
        return {"grund": "gewaehlt"}
    if SPECIALIST_PORTAL not in plan.portals:
        return {}  # off in the profile itself; the box says enough
    if not plan.keywords:
        return {"grund": "keine"}
    term = _computing_term(plan)
    if term:
        return {"grund": "passt", "begriff": term}
    return {} if on else {"grund": "aus"}  # on although nothing fits: the only portal left


def portal_choice(plan: SearchPlan, switched_off: list[str] | None) -> list[dict]:
    off = _off(plan, switched_off)
    choice = []
    for name in _portals_of_kind(plan.kind):
        item = {"name": name, "anzeige": portal_name(name), "hinweis": PORTAL_HINTS[name], "an": name not in off}
        reason = _specialist_reason(plan, switched_off, item["an"]) if name == SPECIALIST_PORTAL else {}
        choice.append({**item, **reason})
    return choice


def checked_choice(switched_off, kind: str) -> list[str]:
    """What may be stored as the portals that are off; ValueError with a message for the person if not."""
    if not isinstance(switched_off, list) or any(p not in ALL_PORTALS for p in switched_off):
        raise ValueError(BAD_CHOICE)
    if all(p in switched_off for p in _portals_of_kind(kind)):
        raise ValueError(NO_PORTAL_LEFT)
    return list(dict.fromkeys(switched_off))


def _sections(text: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current = None
    for line in text.splitlines():
        if line.startswith("## "):
            current = line[3:].strip().lower()
            sections[current] = []
        elif current is not None and line.strip():
            sections[current].append(line.strip())
    return sections


def _pairs(lines: list[str]) -> dict[str, str]:
    found = {}
    for line in lines:
        match = PAIR.match(line)
        if match:
            found.setdefault(match.group(1).strip().lower(), match.group(2).strip())
    return found


def _value(pairs: dict[str, str], *prefixes: str) -> str:
    return next((v for label, v in pairs.items() for p in prefixes if label.startswith(p)), "")


def _clean(raw: str, chars: int = MAX_VALUE) -> str:
    return " ".join(raw.replace("`", "").split())[:chars]


def _items(text: str, limit: int | None, chars: int = MAX_VALUE) -> tuple[str, ...]:
    """Comma-separated values: trimmed, without duplicates (ignoring case), bounded in length and, given a limit, in number."""
    seen, result = set(), []
    for raw in text.split(","):
        value = _clean(raw, chars)
        if value and value.lower() not in seen:
            seen.add(value.lower())
            result.append(value)
    return tuple(result[:limit])


def _gender_pair(left: str, right: str) -> bool:
    """„Koch/Köchin EFZ“ or „Fachfrau/Fachmann“: the words at the slash are one word in two forms."""
    last, first = left.lower().split()[-1:], right.lower().split()[:1]
    return bool(last and first) and _neutral_word(last[0]) == _neutral_word(first[0])


def _slash_terms(value: str) -> list[str]:
    terms: list[str] = []
    for piece in SLASH.split(value):
        if terms and _gender_pair(terms[-1], piece):
            terms = [*terms[:-1], f"{terms[-1]}/{piece}"]
        else:
            terms = [*terms, piece]
    return terms


def split_terms(text: str) -> list[str]:
    """The single terms of a value: without remarks in brackets, split on commas and on slashes."""
    return [part for value in BRACKETS.sub("", text).split(",") for part in _slash_terms(value)]


def _terms(text: str, limit: int | None) -> tuple[str, ...]:
    return _items(",".join(split_terms(text)), limit)


def _title_alternatives(text: str) -> list[tuple[str, bool]]:
    """Each term of a title filter value with whether it matches only as a whole word: «(ganzes Wort)» on an entry
    holds for every alternative of its slash group (G104). A comma inside a remark in brackets splits nothing."""
    return [(part, title_filter.marked(entry)) for entry in ENTRY_COMMA.split(text)
            for part in _slash_terms(BRACKETS.sub("", entry))]


def _title_terms(text: str, limit: int | None) -> tuple[str, ...]:
    """Like `_terms`, the marker kept on each term it holds for, after the length bound so it is never cut."""
    seen, result = set(), []
    for part, whole in _title_alternatives(text):
        value = " ".join(part.replace("`", "").split())[:MAX_VALUE]
        term = title_filter.with_marker(value) if value and whole else value
        if term and term.casefold() not in seen:
            seen.add(term.casefold())
            result.append(term)
    return tuple(result[:limit])


def _directions(lines: list[str], limit: int | None = MAX_KEYWORDS) -> tuple[str, ...]:
    """Numbered search directions without the remark in brackets, e.g. „(Priorität 2, …)“."""
    names = [DIRECTION.match(line).group(1) for line in lines if DIRECTION.match(line)]
    return _items(",".join(DIRECTION_REMARK.sub("", name) for name in names), limit, MAX_DIRECTION)


def _modes(lines: list[str]) -> dict[str, str]:
    modes = {}
    for line in lines:
        cells = [c.strip().lower() for c in line.strip("|").split("|")]
        if len(cells) >= 2:
            modes[cells[0]] = cells[1]
    return modes


def _regions(cantons: tuple[str, ...]) -> tuple[str, ...]:
    return tuple(dict.fromkeys(ICTJOBS_REGIONS[c] for c in cantons if c in ICTJOBS_REGIONS))


def _professions(sections: dict[str, list[str]]) -> tuple[str, ...]:
    """Numbered professions without the remark at the end, in the order of their list; a specialisation in brackets stays.

    The list is the priority the rating reads, so moving a profession moves its line (G87) and no saved order applies."""
    lines = sections.get(PROFESSIONS_KEY, [])
    names = (" ".join(REMARK.sub("", m.group(1)).split())[:MAX_PROFESSION_NAME] for m in map(DIRECTION.match, lines) if m)
    return tuple(dict.fromkeys(name for name in names if name))[:MAX_PROFESSIONS]


def _in_order(terms: tuple[str, ...], sections: dict[str, list[str]]) -> tuple[str, ...]:
    """Terms from unnumbered lines: the ones the saved order names first, in that order; the others after them as the
    profile lists them (G87).

    Without the section nothing moves, so an older profile searches as before; a name the order has but the profile
    no longer has counts for nothing."""
    order = [profession_words(m.group(1)) for m in map(DIRECTION.match, sections.get(ORDER_KEY, [])) if m]
    rank = {words: place for place, words in reversed(list(enumerate(order)))}  # a name listed twice keeps its first place
    ranked = sorted((term for term in terms if profession_words(term) in rank), key=lambda term: rank[profession_words(term)])
    return (*ranked, *(term for term in terms if profession_words(term) not in rank))


def _neutral_word(word: str) -> str:
    """One word of a profession without its gender form, as the extension compares them (portals/common.js)."""
    word = re.sub(r"euse$", "eur", "koch" if word == "köchin" else word)
    return re.sub(r"(er|ent|ant|ist|eur|or)in$", r"\1", re.sub(r"(frau|mann)$", "", word))


def profession_forms(name: str) -> tuple[str, ...]:
    """The forms of a name such as „Bäckerin-Konditorin EFZ / Bäcker-Konditor EFZ“; only „ / “ with spaces separates them."""
    return tuple(form.strip() for form in re.split(r"\s+/\s+", name) if form.strip())


def profession_words(name: str) -> frozenset[str]:
    """What makes two names the same profession on the portals: „Fachfrau/Fachmann Gesundheit EFZ“ and „Fachfrau Gesundheit EFZ“.

    A name in two forms counts by its first, as portals/common.js does; a remark with required words is no part of it.
    """
    forms = profession_forms(REQUIRED_REMARK.sub("", slashed(name)))  # „Informatiker:in“ as „Informatiker/in“ (#494)
    plain = re.sub(r"/-?(?:innen|in|frau|mann|euse|r)\b", "", forms[0].lower() if forms else "")
    words = ("-".join(map(_neutral_word, word.split("-"))) for word in re.split(r"[\s,;()/]+", plain) if word and word not in FILLER_WORDS)
    return frozenset(word for word in words if word.replace("-", ""))


def professions_in(text: str) -> tuple[str, ...]:
    return _professions(_sections(text))


def _radius(value: str) -> int:
    number = NUMBER.search(value)
    return min(MAX_RADIUS_KM, max(MIN_RADIUS_KM, int(number.group()))) if number else DEFAULT_RADIUS_KM


def _offers(lines: list[str]) -> tuple[str, ...]:
    """What the section „Gesucht“ asks for; without a clear wish, apprenticeships."""
    wish = " ".join(lines).lower()
    trial, apprenticeship = "schnupper" in wish, "lehrstelle" in wish
    if "beid" in wish or (trial and apprenticeship):
        return OFFER_CHOICES[CHOICE_BOTH][0]
    return (OFFER_TRIAL,) if trial else (OFFER_APPRENTICESHIP,)


def with_offers(text: str, choice: str) -> str:
    """The profile text with this wish in section „Gesucht“; everything else stays as it is."""
    if choice not in OFFER_CHOICES:
        raise ValueError(T("Bitte Lehrstellen, Schnupperlehren oder beides wählen."))
    if APPRENTICESHIP_MARK not in text:
        raise ValueError(T("Schnupperlehren gibt es nur bei der Lehrstellensuche."))
    section = f"{OFFERS_SECTION}\n- {OFFER_CHOICES[choice][1]}\n\n"
    without = re.sub(rf"^{OFFERS_SECTION}[ \t]*(?:\n|\Z)(?:(?!## ).*\n?)*", "", text, flags=re.MULTILINE)
    return without.replace(APPRENTICESHIP_MARK, section + APPRENTICESHIP_MARK, 1)


def _parse_apprenticeship(sections: dict[str, list[str]]) -> SearchPlan:
    professions = _professions(sections)
    if not professions:
        raise ValueError(NO_PROFESSION)
    region = _pairs(sections.get("region", []))
    cantons = tuple(c for c in dict.fromkeys(_items(_value(region, "kantone"), len(CANTONS))) if c in CANTONS)
    places = _items(_value(region, "wohnort"), 1)
    if not places and not cantons:
        raise ProfileGap(T(NO_PLACE), FIELD_APPRENTICESHIP_HOME)
    radius = _radius(_value(region, "umkreis"))
    years = sorted({int(y) for line in sections.get("lehrbeginn", []) for y in YEAR.findall(line)})
    hints = ()
    if places and len(cantons) > 1:
        hints = (T(RADIUS_ONLY, radius=radius, ort=places[0], kantone=", ".join(cantons)),)
    modes = _modes(sections.get("portale und rhythmus", []))
    return SearchPlan(keywords=professions, cantons=cantons, places=places, hints=hints, kind=KIND_APPRENTICESHIP,
                      portals=tuple(p for p in APPRENTICESHIP_PORTALS if modes.get(p.lower()) != MODE_OFF),
                      radius_km=radius, start_years=tuple(years), offers=_offers(sections.get("gesucht", [])))


def with_profession(text: str, name: str) -> str:
    """The profile text with this profession at the end of its list; everything else stays as it is."""
    if APPRENTICESHIP_MARK not in text:
        raise ValueError(T("Berufe aufnehmen gibt es nur bei der Lehrstellensuche."))
    known = professions_in(text)
    if profession_words(name) in map(profession_words, known):
        return text
    if len(known) >= MAX_PROFESSIONS:
        raise ValueError(T("Deine Suche hat schon {anzahl} Berufe, mehr sucht sie nicht. Entferne zuerst einen.",
                           anzahl=MAX_PROFESSIONS))
    line = f"{len(known) + 1}. {' '.join(name.split())}"
    return with_section_line(text, PROFESSIONS_SECTION, line, APPRENTICESHIP_MARK)


def section_bounds(lines: list[str], key: str) -> tuple[int | None, int]:
    """Where the section with this key starts, and where the next one does."""
    start = next((i for i, row in enumerate(lines) if row.startswith("## ") and row[3:].strip().lower() == key), None)
    if start is None:
        return None, len(lines)
    return start, next((i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")), len(lines))


def section_lines(text: str, title: str) -> list[str]:
    """The filled lines of a section as they are written."""
    lines = text.split("\n")
    start, end = section_bounds(lines, title[3:].strip().lower())
    return [] if start is None else [row for row in lines[start + 1:end] if row.strip()]


def with_section_line(text: str, title: str, line: str, before: str) -> str:
    """Adds the line after the last filled line of the section, so that it stays last; a missing section comes before `before`."""
    lines = text.split("\n")
    start, end = section_bounds(lines, title[3:].strip().lower())
    if start is None:
        section = [title, line, ""]
        place = next((i for i, row in enumerate(lines) if row.strip() == before), None)
        if place is None:
            return f"{text.rstrip()}\n\n{title}\n{line}\n"
        return "\n".join([*lines[:place], *section, *lines[place:]])
    last = max((i for i in range(start, end) if lines[i].strip()), default=start)
    return "\n".join([*lines[:last + 1], line, *lines[last + 1:]])


def _listed_terms(sections: dict[str, list[str]]) -> tuple[str, ...]:
    """The first core list, then every other named line under Keywords but the niches (#174); else the search directions.

    Terms from Keywords in the saved order, if the profile has one (G87); numbered directions carry their order."""
    lines = sections.get("keywords", [])
    others = [value for _, value in _group_pairs(lines)]
    terms = _terms(",".join([_value(_pairs(lines), CORE_LABEL), *others]), None)
    return _in_order(terms, sections) if terms else _directions(sections.get("suchrichtungen", []), None)


def _group_pairs(lines: list[str]) -> list[tuple[str, str]]:
    """The searched named lines under Keywords but the core list and the niches, in order, as (label, value): of a
    label its first line (#174), but every «Nur» line, since several may name the same portals (G105). Notes count
    for nothing (#494)."""
    found, seen = [], frozenset()
    for entry in keyword_lines(lines):
        key = entry.label.lower()
        if entry.kind == line_labels.LIMIT or (entry.kind == line_labels.GROUP and key not in seen):
            found = [*found, (entry.label, entry.value)]
        seen = seen | ({key} if entry.kind == line_labels.GROUP else set())
    return found


def keyword_values(text: str) -> tuple[str, ...]:
    """The values of every line under Keywords that the search reads, the niches included, as written (G110)."""
    lines = _sections(text).get("keywords", [])
    pairs = _pairs(lines)
    return tuple(value for value in (_value(pairs, CORE_LABEL), *(v for _, v in _group_pairs(lines)),
                                     _value(pairs, NICHE_LABEL)) if value)


def limit_portals(label: str) -> tuple[str, ...] | None:
    """The portals a «Nur» line names, written as in the table of portals in any case; None for another line, and
    () when one name is no portal the app knows, so the whole line limits nothing."""
    match = LIMIT_LABEL.match(label)
    if match is None:
        return None
    known = {portal.casefold(): portal for portal in PORTALS}
    named = [name.strip().casefold() for name in match.group(1).split(",")]
    return () if any(name not in known for name in named) else tuple(dict.fromkeys(known[name] for name in named))


def _term_keys(value: str) -> frozenset[str]:
    """The terms of a value as `_items` tells them apart."""
    return frozenset(_clean(term).lower() for term in split_terms(value) if _clean(term))


def _portal_limits(lines: list[str], keywords: tuple[str, ...]) -> tuple[tuple[tuple[str, tuple[str, ...]], ...], tuple[str, ...]]:
    """Per term the portals its «Nur» lines name (G105), and the labels of lines that name an unknown portal.

    A term that a line without a limit also lists runs everywhere (G68), like a term of an unknown line."""
    groups = [(label, value, limit_portals(label)) for label, value in _group_pairs(lines)]
    everywhere = _term_keys(_value(_pairs(lines), CORE_LABEL)).union(
        *(_term_keys(value) for _, value, portals in groups if not portals))
    limited: dict[str, tuple[str, ...]] = {}
    for _, value, portals in groups:
        if not portals:
            continue
        for key in _term_keys(value) - everywhere:
            limited = {**limited, key: tuple(dict.fromkeys((*limited.get(key, ()), *portals)))}
    unknown = tuple(dict.fromkeys(label for label, _, portals in groups if portals == ()))
    return tuple((term, limited[term.lower()]) for term in keywords if term.lower() in limited), unknown


def keyword_lines(lines: list[str]) -> tuple[line_labels.KeywordLine, ...]:
    """The one rule for the bullets with a colon under Keywords (#494): the core list, the niches and «Nur» lines by
    their label; any other named line is a search group only with a short label that names no note and short terms
    without sentences, else a note the search, the counts and Doppelt gesucht leave alone, like a line whose colon
    separates nothing. `position` is the place in `lines`, blank ones counted."""
    found: list[line_labels.KeywordLine] = []
    for position, line in enumerate(row.strip() for row in lines):
        match = line_labels.KEYWORD_PAIR.match(line)
        if match is None:
            if line_labels.is_bullet_with_colon(line):
                found.append(line_labels.KeywordLine(position, line, "", "", line_labels.NOTE, line_labels.NO_SEPARATOR))
            continue
        label, value = match[1].strip(), match[2].strip()
        kind = line_labels.kind_of(label)
        reason = line_labels.note_reason(label, value, split_terms(value)) if kind == line_labels.GROUP else None
        found.append(line_labels.KeywordLine(position, line, label, value, line_labels.NOTE if reason else kind, reason))
    return tuple(found)


def unsearched_lines(text: str) -> list[dict]:
    """The notes under Keywords with why the search skips them, for Suche einstellen and get_search_plan (#494)."""
    if APPRENTICESHIP_MARK in text:
        return []
    notes = keyword_lines(_sections(text).get("keywords", []))
    return [{"zeile": note.text, "grund": note.reason} for note in notes if note.kind == line_labels.NOTE]


def job_terms(text: str) -> tuple[str, ...]:
    """Every term the search reads (G43), also beyond what the app lets the person add."""
    return _listed_terms(_sections(text))


def listed_job_terms(text: str) -> tuple[str, ...]:
    """Every term the profile lists, so that a change can say how far over the limit of adding it would go."""
    return _listed_terms(_sections(text))


def title_terms(text: str, label: str) -> tuple[str, ...]:
    """The terms of one title filter line (G31), „positiv“ or „ausschluss“, as the search reads them; a term that
    matches only as a whole word ends in «(ganzes Wort)» (G104)."""
    return _title_terms(_value(_pairs(_sections(text).get("titelfilter", [])), label), MAX_LISTED)


def _job_hints(nationwide: bool, portals: tuple[str, ...], cantons: tuple[str, ...], regions: tuple[str, ...],
               places: tuple[str, ...], postal_codes: tuple[str, ...]) -> tuple[tuple[str, str], ...]:
    """What the person may want to add, each with the field to add it in. No portal is skipped for a missing place."""
    if nationwide:
        return ((NATIONWIDE_NOTE, FIELD_CANTONS),)
    gaps = (("job-room", cantons, FIELD_CANTONS), ("jobs.ch", places, FIELD_HOME),
            ("jobscout24", postal_codes, FIELD_POSTAL_CODE), ("ictjobs", regions, FIELD_CANTONS))
    return tuple((_gap_hint(portal, field), field) for portal, known, field in gaps if portal in portals and not known)


def _gap_hint(portal: str, field: str) -> str:
    """The hint stands on Stellen, so it names the portal as the app does (#524), «Job-Room»."""
    name = portal_name(portal)
    if field == FIELD_HOME:
        return T(GAP_HOME, portal=name)
    if field == FIELD_POSTAL_CODE:
        return T(GAP_POSTAL_CODE, portal=name)
    return T(GAP_CANTONS, portal=name)


def is_jobscout24_regions(label: str) -> bool:
    """«Regionen (jobscout24)» (G107); every other label starting with «Regionen» is ictjobs' line."""
    folded = label.strip().lower()
    return folded.startswith(REGIONS_LABEL) and JOBSCOUT24 in folded


def is_ictjobs_regions(label: str) -> bool:
    return label.strip().lower().startswith(REGIONS_LABEL) and not is_jobscout24_regions(label)


def _value_where(pairs: dict[str, str], wanted) -> str:
    return next((value for label, value in pairs.items() if wanted(label)), "")


def _own_places(region: dict[str, str]) -> dict[str, tuple[str, ...]]:
    """Where a portal searches instead of Wohnort and Kantone, one line each (Orte, PLZ, Regionen); empty without.

    Every place of a line counts (G43); MAX_PLACES only bounds what Suche einstellen writes."""
    return {"jobs.ch": _terms(_value(region, "orte"), None),
            "jobscout24": _items(_value(region, "plz"), None),
            "ictjobs": _items(_value_where(region, is_ictjobs_regions), None)}


def own_places(text: str) -> dict[str, tuple[str, ...]]:
    """What a job profile's own place lines make each portal search, exactly as `parse` reads them (#301)."""
    return _own_places(_pairs(_sections(text).get("region", [])))


def _jobscout24_entries(region: dict[str, str]) -> tuple[str, ...]:
    return _items(_value_where(region, is_jobscout24_regions), None)


def jobscout24_region_entries(text: str) -> tuple[str, ...]:
    """The entries of «Regionen (jobscout24)» as written, known to jobscout24 or not (G107)."""
    return _jobscout24_entries(_pairs(_sections(text).get("region", [])))


def parse(text: str, postal_code: str | None = None) -> SearchPlan:
    """The search plan from the profile text; postal_code (from cv.yaml) stands in for missing PLZ."""
    sections = _sections(text)
    if APPRENTICESHIP_MARK in text:
        return _parse_apprenticeship(sections)
    region = _pairs(sections.get("region", []))
    words = _pairs(sections.get("keywords", []))
    titles = _pairs(sections.get("titelfilter", []))
    keywords = _listed_terms(sections)
    if not keywords:
        raise ValueError(NO_TERMS)
    niches = _terms(_value(words, NICHE_LABEL), None)
    cantons = tuple(c for c in dict.fromkeys(_items(_value(region, "kantone"), len(CANTONS))) if c in CANTONS)
    own = _own_places(region)
    places = own["jobs.ch"] or _terms(_value(region, "wohnort"), 1)
    postal_codes = own["jobscout24"] or _items(postal_code or "", 1)
    regions = own["ictjobs"] or _regions(cantons)
    jobscout24_ids, unknown_regions = jobscout24_regions.ids(_jobscout24_entries(region))
    modes = _modes(sections.get("portale und rhythmus", []))
    portals = tuple(portal for portal in PORTALS if modes.get(portal) != MODE_OFF)
    nationwide = not cantons and not any(_value(region, name) for name in ("orte", "plz", REGIONS_LABEL))
    targets = _job_hints(nationwide, portals, cantons, regions, places, postal_codes or jobscout24_ids)
    window, window_hint = _window(_value(_pairs(sections.get("portale und rhythmus", [])), "zeitfenster"))
    limits, unknown_limits = _portal_limits(sections.get("keywords", []), keywords)
    jobscout24_cantons, unknown_postcodes = _jobscout24_cantons(jobscout24_ids, postal_codes)
    unplaced = tuple(T(UNKNOWN_JOBSCOUT24_POSTCODE, postcode=code) for code in unknown_postcodes)
    region_hints = (*(T(UNKNOWN_JOBSCOUT24_REGION, region=entry) for entry in unknown_regions), *unplaced)
    return SearchPlan(keywords=keywords, niche_keywords=niches, portal_limits=limits, unknown_limits=unknown_limits,
                      cantons=cantons, places=places, postal_codes=postal_codes, regions=regions,
                      jobscout24_regions=jobscout24_ids, jobscout24_cantons=jobscout24_cantons,
                      jobscout24_problems=unplaced,
                      title_exclude=_title_terms(_value(titles, "ausschluss"), MAX_LISTED),
                      title_positive=_title_terms(_value(titles, "positiv"), MAX_LISTED), portals=portals,
                      hints=(*window_hint, *region_hints, *(hint for hint, _ in targets)), nationwide=nationwide,
                      hint_targets=targets, max_age_days=window, niche_remote=niche_remote(region))


def _jobscout24_cantons(region_ids: tuple[str, ...],
                        postal_codes: tuple[str, ...]) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """#462: the cantons jobscout24 searches and the postcodes without one; with regions, theirs and the postcodes rest."""
    if region_ids:
        return jobscout24_regions.cantons(region_ids), ()
    return postcode_cantons.cantons_for(postal_codes)


def remote_said(value: str) -> str:
    """What a «Remote:» value says (G153): nothing, yes, or no when it starts with a word such as «nein»."""
    words = re.findall(r"\w+", (value or "").casefold())
    if not words:
        return REMOTE_UNSAID
    return REMOTE_NO if words[0] in REMOTE_NO_WORDS else REMOTE_YES


def niche_remote(region: dict[str, str]) -> NicheRemote:
    """G125, G153: the own choice from its line, «aussortieren» or «behalten»; any other value is none, and then
    «Remote:» decides."""
    line = region.get(NICHE_REMOTE_LABEL.lower(), "").strip().casefold()
    chosen = {NICHE_REMOTE_SCREEN_OUT: False, NICHE_REMOTE_KEEP: True}.get(line)
    return NicheRemote(remote_said(region.get(REMOTE_LABEL, "")), chosen)


def niche_remote_kept(region: dict[str, str]) -> bool:
    return niche_remote(region).kept


def niche_remote_of(text: str) -> NicheRemote:
    """The same from a profile's text, also one the search cannot run yet (Suche einstellen, writing the switch)."""
    return niche_remote(_pairs(_sections(text).get("region", [])))


def window_days(value: str) -> int | None:
    """The days of a window such as „14 Tage“, or None if the search cannot take it (G32); Meine Angaben reads it so too."""
    number = NUMBER.fullmatch(re.sub(r"\s*tage?$", "", value.strip(), flags=re.IGNORECASE))
    days = int(number.group()) if number else 0
    return days if MIN_WINDOW_DAYS <= days <= MAX_WINDOW_DAYS else None


def _window(value: str) -> tuple[int, tuple[str, ...]]:
    """The days the search looks back, with a hint when the profile asks for something it cannot do (G32)."""
    if not value:
        return MAX_AGE_DAYS, ()
    days = window_days(value)
    if days is not None:
        return days, ()
    return MAX_AGE_DAYS, (T(BAD_WINDOW, value=value, low=MIN_WINDOW_DAYS, high=MAX_WINDOW_DAYS, days=MAX_AGE_DAYS),)


def portal_days(window: int, portals: tuple[str, ...], last_success: dict, today: datetime.date) -> dict[str, int]:
    """Per portal the days since its last successful run, the day of that run included, never more than the window.

    A date in the future (a clock that was wrong, a copied data folder) says nothing about what was searched: full window."""
    def days(portal: str) -> int:
        try:
            since = (today - datetime.date.fromisoformat(str(last_success.get(portal)))).days
        except ValueError:
            return window
        return window if since < 0 else min(window, max(MIN_WINDOW_DAYS, since + 1))
    return {portal: days(portal) for portal in portals}


def agencies_in(text: str) -> tuple[str, ...]:
    """Staffing agencies the profile adds to the known ones (G34), section „Vermittler“."""
    values = [match[2] for match in map(PAIR.match, section_lines(text, AGENCIES_SECTION)) if match]
    return tuple(dict.fromkeys(name.strip() for value in values for name in value.split(",") if name.strip()))


def cv_postal_code(data_dir: pathlib.Path) -> str | None:
    """The postal code of cv.yaml, which stands in for missing PLZ, as `for_folder` reads it."""
    try:
        cv = yaml.safe_load((data_dir / "cv.yaml").read_text(encoding="utf-8")) or {}
    except (OSError, yaml.YAMLError):
        return None
    location = (cv.get("basics") or {}).get("location") if isinstance(cv, dict) else None
    code = location.get("postalCode") if isinstance(location, dict) else None
    return str(code) if code else None


def kind_of_folder(data_dir: pathlib.Path) -> str:
    """The kind of search, also for a profile that cannot be searched with yet: pages use it for their wording."""
    path = data_dir / PROFILE
    if path.is_file() and APPRENTICESHIP_MARK in path.read_text(encoding="utf-8"):
        return KIND_APPRENTICESHIP
    return KIND_JOB


def for_folder(data_dir: pathlib.Path) -> SearchPlan:
    path = data_dir / PROFILE
    if not path.is_file():
        raise ValueError(NO_PROFILE)
    return parse(path.read_text(encoding="utf-8"), cv_postal_code(data_dir))


def frame(text: str) -> dict:
    """What the page Suche einstellen shows beside the terms (#263): workload, what an ad must not be, title filters."""
    sections = _sections(text)
    directions = _pairs(sections.get("suchrichtungen", []))
    return {"pensum": _value(_pairs(sections.get("rahmen", [])), "pensum")[:MAX_VALUE],
            "ausschluss": list(_items(_value(directions, "ausschluss"), MAX_LISTED)),
            "titel_ausschluss": list(title_terms(text, "ausschluss")),
            "titel_positiv": list(title_terms(text, "positiv"))}
