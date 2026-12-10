"""Hits of the job search in the browser (MIN-339): checked, stored and offered to the person.

The extension sends what it found on the portals. Hits are kept apart from the register in
`suche/treffer.yaml`, ad texts in `suche/texte/`; the person rates them, takes them over into the register
or discards them. The register stays the only source for applications; this file only prevents that the
same hit comes again.
"""
import dataclasses
import datetime
import hashlib
import html
import pathlib
import re
import threading
import urllib.parse
from typing import Callable

import application_ads  # the same: it reads this module only when called
import known_jobs  # compares with this module's keys; it reads them only when called, so the import may go both ways
import niche_region  # the same: it reads is_near and QUERIES only when called
import reposts
import required_words
import run_notes
import title_filter
from dateien import lies_yaml, schreibe_atomar, schreibe_yaml
from preferences import SAVED_IN, SIE
from register import slug
from ui_message import T

FOLDER = "suche"
HITS_FILE = "treffer.yaml"
RUN_FILE = "letzte-suche.yaml"
LAST_SUCCESS = "erfolgreich_am"  # the window anchor (G32)
LAST_SEARCHED = "gesucht_am"  # the last run without a real failure, shown as «zuletzt» (#577)
SETTINGS_FILE = "einstellungen.yaml"
OWN_SITES = "weitere_seiten"
PORTALS_OFF = "portale_aus"
HIDDEN_TERMS = "begriffe_ausgeblendet"  # #210: the hint about a term the person hid, casefolded
MAX_HIDDEN_TERMS = 30
HIDDEN_WORDS = "woerter_ausgeblendet"  # #225: title words put aside with „Nicht jetzt“, casefolded, with their count then
KEPT_PAIRS = "paare_behalten"  # #377: pairs of «Doppelt gesucht» the person keeps, by their id
MAX_KEPT_PAIRS = 100
KEPT_PLACES = "orte_behalten"  # #380: jobs.ch places the person keeps although their canton is searched already
MAX_STARS = 5
# Refusals Stellen shows, T so that the server says them in the app language (#422)
NOT_FOUND = "Treffer {wanted} nicht gefunden"
STARS_RANGE = "Sterne: 0 bis {max}."
ORDER_CHOICES = "Sortierung: {orders}."
STATE_CHOICES = "zustand muss eines von {states} sein"
NOT_OF_PORTAL = "Link gehört nicht zu {portal}"
TEXTS = "texte"
DOMAINS = {"job-room": "job-room.ch", "jobs.ch": "jobs.ch", "jobscout24": "jobscout24.ch", "ictjobs": "ictjobs.ch",
           "LENA": "berufsberatung.ch", "yousty": "yousty.ch"}
# Say who clicked or which session it was, not which ad; they stay out of the register, and the AI gets no address at all.
TRACKING = {"refid", "trk", "trackingid", "ref", "src", "source", "gclid", "fbclid", "mc_cid", "mc_eid", "midtoken", "midsig",
            "lipi", "eid", "token", "otptoken", "sid", "sessionid", "session"}
ROUTE_FRAGMENT = ("/", "!/")
# #517: jobs.ch and jobscout24 publish one ad under the same id, /<lang>/<section>/detail/<id> and /<lang>/job/<id>
_AD_ID = r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"
SHARED_AD_PATHS = {"jobs.ch": re.compile(rf"/[a-z]{{2}}/[^/]+/detail/{_AD_ID}/?$"),
                   "jobscout24.ch": re.compile(rf"/[a-z]{{2}}/job/{_AD_ID}/?$")}
SHARED_AD_LINK = "jobs.ch/de/stellenangebote/detail/{id}"  # how a comparable link names such an ad
# «archiviert» is «Nicht jetzt» (#483, G142): a hit that fits, set aside; it never teaches the exclusions, «verworfen» does
STATES = ("neu", "uebernommen", "verworfen", "archiviert")
# #492: the day of the last change of state, also on Zurückholen; Nicht jetzt and Passt nicht list by it
DECIDED = "entschieden_am"
MAX_FIELD = 200
MAX_ID = 200
MAX_TEXT = 30_000
MAX_HITS_PER_CALL = 100
QUERIES = "abfragen"  # G103: which queries found a hit, each {portal, stichwort, ort}; hits from before have none
MAX_QUERIES_PER_HIT = 30
NO_POSITIVE_TERM = "kein Positivbegriff im Titel"
LEGAL_FORMS = {"ag", "gmbh", "sa", "sarl", "sagl", "ltd", "llc", "inc", "kg", "co", "se", "plc", "bv"}
TRIAL = "Schnupperlehre"
OWN_STARS = "eigene_sterne"  # the person's own rating of a hit (G22); never part of an AI request
ORDERS = ("note", "eigene", "datum")  # how the list of hits is sorted; the grade first, as before G22
CLOSED = {"Absage", "Verworfen", "Zurückgezogen"}
# G34: staffing agencies post jobs of other companies; the search profile can add more („## Vermittler“).
AGENCIES = ("Adecco", "Manpower", "Randstad", "Hays", "Michael Page", "Page Personnel", "Robert Half", "Kelly Services",
            "Gi Group", "Universal-Job", "Careerplus", "Coople", "Interiman", "Persona Service", "Yellowshark")
AGENCY_CLOSED = CLOSED | {"Zusage"}
AGENCY_TWIN = "Könnte dieselbe Stelle sein wie „{stelle}“ bei {firma} ({status}) {saved_in}."
TITLE_FILLERS = frozenset({"und", "mit", "für", "fuer", "der", "die", "das", "als", "im", "in", "zur", "zum", "von"})
MIN_TITLE_OVERLAP = 0.75  # share of the shorter title's words both titles have
_LOCK = threading.Lock()
MARKUP = re.compile(r"</?[a-zA-Z][^<>]*>")
POSTAL_CODE = re.compile(r"\b\d{4}\b")
POSTAL_AREA = 2


def plain_text(value):
    """Portals mark search terms with tags and send entities (job-room: <em>, &amp;). Anything but text stays as it is."""
    return " ".join(MARKUP.sub("", html.unescape(value)).split()) if isinstance(value, str) else value


def is_near(place: str, homes: tuple[str, ...], postal_codes: tuple[str, ...]) -> bool:
    """Is this the home or the same postal area (the first two digits)? There are no distances to work with."""
    if any(re.search(rf"\b{re.escape(home)}\b", place, re.IGNORECASE) for home in homes):
        return True
    areas = {code[:POSTAL_AREA] for code in postal_codes}
    return any(code[:POSTAL_AREA] in areas for code in POSTAL_CODE.findall(place))


def bounded_text(value, field: str, required: bool = False, limit: int = MAX_FIELD) -> str:
    if value is None:
        value = ""
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        raise ValueError(T("{feld} muss Text sein", feld=field))
    text = " ".join(str(value).split())[:limit]
    if required and not text:
        raise ValueError(T("{feld} fehlt", feld=field))
    return text


def without_tracking(query: str) -> list[tuple[str, str]]:
    pairs = urllib.parse.parse_qsl(query, keep_blank_values=True)
    return [(k, v) for k, v in pairs if k.lower() not in TRACKING and not k.lower().startswith("utm_")]


def shared_ad_id(host: str, path: str) -> str | None:
    """The ad id jobs.ch and jobscout24 share for one ad (#517), from a link's host without www and its path; else None."""
    found = SHARED_AD_PATHS.get(host)
    match = found.match(path.lower()) if found else None
    return match.group(1) if match else None


def comparable_link(link: str, any_fragment: bool = False) -> str:
    """The same ad under another scheme, with or without www, a slash or tracking values gives the same text.

    An ad of jobs.ch and jobscout24 gives the text of its jobs.ch link, in German and without a query: both portals
    publish one ad under one id (#517). `any_fragment` is for links the search builds: there „#schnupperlehre“ tells a
    trial from the apprenticeship."""
    parts = urllib.parse.urlsplit(link or "")
    fragment = parts.fragment if any_fragment or parts.fragment.startswith(ROUTE_FRAGMENT) else ""
    host = (parts.hostname or "").lower().removeprefix("www.")
    shared = shared_ad_id(host, parts.path)
    if shared:
        return f"{SHARED_AD_LINK.format(id=shared)}?#{fragment}"
    query = urllib.parse.urlencode(sorted(without_tracking(parts.query)))
    return f"{host}{parts.path.rstrip('/')}?{query}#{fragment}"


def is_trial(link: str, kind: str = "") -> bool:
    """A trial apprenticeship: yousty shows it on the apprenticeship's page, only „#schnupperlehre“ tells them apart."""
    return kind == TRIAL or urllib.parse.urlsplit(link or "").fragment == TRIAL.lower()


def portal_of(link: str) -> str | None:
    """The portal whose site the link is on, by name as the search stores it; None for any other site."""
    host = (urllib.parse.urlsplit(link or "").hostname or "").lower()
    return next((portal for portal, domain in DOMAINS.items() if host == domain or host.endswith("." + domain)), None)


def checked_link(value, portal: str) -> str:
    link = bounded_text(value, T("Link"), required=True, limit=1000)
    # Browsers read "\\" as "/" and take the host before "@" differently than urlsplit: refuse both.
    if any(c in link for c in "\\@ ") or any(ord(c) < 0x20 for c in link):
        raise ValueError(T(NOT_OF_PORTAL, portal=portal))
    parts = urllib.parse.urlsplit(link)
    host = (parts.hostname or "").lower()
    domain = DOMAINS.get(portal, portal)  # a site the person named has its host as its name (MIN-348)
    if parts.scheme != "https" or parts.netloc.lower() != host or not (host == domain or host.endswith("." + domain)):
        raise ValueError(T(NOT_OF_PORTAL, portal=portal))
    return link


def _age(value) -> int | None:
    if value in (None, ""):
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError("alter_tage muss eine Zahl sein")
    return value


def checked_query(raw) -> dict:
    """Keyword and place of one query as the extension names them (G103); the place is empty for a query without one."""
    if not isinstance(raw, dict):
        raise ValueError("Abfrage muss ein Objekt sein")
    return {"stichwort": bounded_text(raw.get("stichwort"), "stichwort", required=True),
            "ort": bounded_text(raw.get("ort"), "ort")}


def _queries_of(raw, portal: str) -> list[dict]:
    """The queries that found a hit, each once, with the portal; an older extension sends none."""
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValueError("abfragen muss eine Liste sein")
    found = [{"portal": portal, **checked_query(entry)} for entry in raw[:MAX_QUERIES_PER_HIT]]
    return [query for index, query in enumerate(found) if query not in found[:index]]


def _with_queries(stored: dict, hit: dict) -> dict:
    """The stored hit with the queries of `hit` it lacks: a twin from another portal adds its own (G103)."""
    known = stored.get(QUERIES, [])
    added = [query for query in hit.get(QUERIES, []) if query not in known]
    return {**stored, QUERIES: [*known, *added]} if added else stored


def validate(raw, own_portals: frozenset[str] = frozenset()) -> dict:
    """A hit as the extension sends it, checked and bounded; the text stays separate. `own_portals`: sites the
    person named, while they count (MIN-348)."""
    if not isinstance(raw, dict):
        raise ValueError("Treffer muss ein Objekt sein")
    portal = raw.get("portal")
    if portal not in DOMAINS and portal not in own_portals:
        raise ValueError(T("Unbekanntes Portal: {portal}", portal=repr(portal)))
    hit = {"portal": portal, "portal_id": bounded_text(raw.get("portal_id"), "portal_id", True, MAX_ID),
           "stelle": bounded_text(plain_text(raw.get("stelle")), "stelle", True),
           "firma": bounded_text(plain_text(raw.get("firma")), "firma") or "unbekannt",
           "ort": bounded_text(raw.get("ort"), "ort"), "pensum": bounded_text(raw.get("pensum"), "pensum"),
           "link": checked_link(raw.get("link"), portal), "alter_tage": _age(raw.get("alter_tage")),
           "art": bounded_text(raw.get("art"), "art"), "beruf": bounded_text(raw.get("beruf"), "beruf"),
           "lehrbeginn": bounded_text(raw.get("lehrbeginn"), "lehrbeginn"), QUERIES: _queries_of(raw.get(QUERIES), portal)}
    text = raw.get("text")
    if text is not None and not isinstance(text, str):
        raise ValueError("text muss Text sein")
    return {**{k: v for k, v in hit.items() if v not in ("", None, [])}, "text": (text or "").strip()[:MAX_TEXT]}


NOT_A_PLACE = frozenset({"schweiz", "suisse", "svizzera", "switzerland", "homeoffice", "home", "office", "remote", "und", "oder", "bei", "region", "raum",
                         "kanton", "bad", "sankt"})  # „Bern, Schweiz“ and „Zürich, Schweiz“ share a word, not a place
# With m or w: „D/F“ in a Swiss title means German and French.
_TITLE_GENDER = re.compile(r"\(?\b(?=[dfx/|\s]*[mw])[mwfdx](?:\s*[/|]\s*[mwfdx]){1,3}\b\)?", re.IGNORECASE)
_TITLE_ENDING = re.compile(r"\s*[/:*_]\s*-?in(?:nen)?\b")  # Entwickler/in, Entwickler:in, Ingenieur/-in
_TITLE_PENSUM = re.compile(r"(?:\bPensum\b\s*:?\s*)?\b\d{1,3}\s*(?:(?:-|–|—|bis)\s*\d{1,3}\s*)?%", re.IGNORECASE)


def key(hit: dict) -> str:
    return f"{hit['portal']}:{hit['portal_id']}"


def hit_id(hit: dict) -> str:
    digest = hashlib.sha256(key(hit).encode("utf-8")).hexdigest()[:12]
    return f"{slug(hit['portal'])}-{digest}"


def company_key(name: str) -> str:
    words = [w for w in slug(name or "").split("-") if w and w not in LEGAL_FORMS]
    return "-".join(words)


def companies_of(record: dict) -> set[str]:
    """The keys a register entry or hit goes by: its company name's and the stored key, which an older rule may have
    made differently (#517); empty ones left out."""
    return {key for key in (company_key(record.get("firma_schluessel") or ""), company_key(record.get("firma") or "")) if key}


def _title_key(title: str) -> str:
    """The title without what says nothing about the job. Only that: merging two jobs would lose one, a double hit costs a click."""
    cleaned = _TITLE_PENSUM.sub(" ", _TITLE_ENDING.sub("", _TITLE_GENDER.sub(" ", title)))
    return slug(cleaned) or slug(title)


def _title_pensum(title: str) -> str:
    found = _TITLE_PENSUM.search(_TITLE_GENDER.sub(" ", title))
    return "".join(re.findall(r"\d+", found.group())) if found else ""


def _job_key(hit: dict) -> str:
    """Company and job. The portals name a profession differently, so the search's own name for it counts first.

    A trial apprenticeship and an apprenticeship at one company are two offers.
    """
    return f"{company_key(hit['firma'])}|{_title_key(hit.get('beruf') or hit['stelle'])}|{hit.get('art') == TRIAL}"


def _places(ort: str) -> set[str]:
    return set(re.findall(r"[^\W\d_]{3,}", (ort or "").lower())) - NOT_A_PLACE


def _has_other_ad_of_portal(stored: dict, hit: dict) -> bool:
    """A link from this portal is already merged into the stored hit. The same link again stays known; another one is a second job."""
    merged = stored.get("weitere", [])
    return any(o["portal"] == hit["portal"] for o in merged) and all(o["link"] != hit["link"] for o in merged)


def _same_ad_elsewhere(hit: dict, stored: list[dict]) -> dict | None:
    """A stored hit of another portal whose link, or one in `weitere`, is this ad (#517)."""
    link = comparable_link(hit["link"], any_fragment=True)
    return next((other for other in stored if other["portal"] != hit["portal"]
                 and link in {comparable_link(known, any_fragment=True)
                              for known in (other["link"], *(o["link"] for o in other.get("weitere", [])))}), None)


def _find_twin(hit: dict, stored: list[dict]) -> dict | None:
    """The same job already stored from another portal: same company, title and place.

    Two ads on one portal are one job only when company, title, place and pensum are all the same (G109), and
    without a company name nothing is merged. The same ad on another portal is the twin whatever both call it (#517).
    """
    same_ad = _same_ad_elsewhere(hit, stored)
    if same_ad is not None:
        return same_ad
    company = company_key(hit["firma"])
    if not company or company == "unbekannt":
        return None
    job, places, pensum = _job_key(hit), _places(hit.get("ort", "")), _title_pensum(hit["stelle"])
    for other in stored:
        same_ad = known_jobs.is_same_ad(hit, other)
        if other["portal"] == hit["portal"] or same_ad:
            if same_ad:
                return other
            continue
        if _job_key(other) != job or _has_other_ad_of_portal(other, hit):
            continue
        other_pensum = _title_pensum(other["stelle"])
        if pensum and other_pensum and pensum != other_pensum:  # „Koch 50%“ and „Koch 100%“ can be two jobs
            continue
        other_places = _places(other.get("ort", ""))
        if not places or not other_places or places & other_places:
            return other
    return None


def twin_after(hit: dict, stored: list[dict], old: dict | None) -> dict | None:
    """The stored hit `hit` joins, after `old`, the job's hit set aside last, if any.

    The same ad from another portal joins its hit in any state: G140 says the same ad never comes again (#548). Another
    ad of a job set aside joins only an undecided hit, so that it can come back under Neu (#484)."""
    return _same_ad_elsewhere(hit, stored) or _find_twin(hit, stored if old is None else known_jobs.undecided(stored))


def _with_link(stored: list[dict], twin: dict, hit: dict, today: datetime.date) -> list[dict] | None:
    """The stored hits with the link of the other ad added to the twin; None when it is there already. An ad of the
    twin's own portal keeps its day, so the page can tell the ads apart (G109)."""
    others = twin.get("weitere", [])
    if twin["link"] == hit["link"] or any(o["link"] == hit["link"] for o in others):
        return None
    day = {"datum": known_jobs.ad_day(hit, today)} if hit["portal"] == twin["portal"] else {}
    merged = {**_with_queries(twin, hit), "weitere": [*others, {"portal": hit["portal"], "link": hit["link"], **day}]}
    return [merged if h is twin else h for h in stored]


def _title_reason(found: title_filter.Verdict) -> str:
    """Why the title filter keeps a title out, or ''; the term as the title shows it, without the marker."""
    if found.excluded_by:
        return f"Titel: {title_filter.bare(found.excluded_by[0])}"
    return NO_POSITIVE_TERM if found.without_term else ""


def _unrelated_again(hit: dict, required: required_words.Required, known: dict[str, list[str]]) -> str:
    """«ohne Pflichtbezug» for an ad screened out before for the same required words (G110), whose title names none
    of them still; it is not loaded again. Any other hit is left to the full text."""
    words = required.of_queries(hit.get(QUERIES, []))
    if not words or required_words.fits(words, hit["stelle"]):
        return ""
    return required_words.REASON if required_words.was_unrelated(known, comparable_link(hit["link"], any_fragment=True), words) else ""


def company_hint(hit: dict, register: list[dict]) -> str:
    company = company_key(hit["firma"])
    if not company or company == "unbekannt":
        return ""
    same = [b for b in register if b.get("status") not in CLOSED and company in companies_of(b)]
    return "; ".join(f"Bei {b['firma']} gibt es schon: {b['stelle']} ({b['status']})" for b in same[:2])


def _is_agency(company: str, agencies: tuple[str, ...]) -> bool:
    found = f"-{company_key(company)}-"
    return any(key and f"-{key}-" in found for key in map(company_key, agencies))


def _title_words(title: str) -> frozenset[str]:
    return frozenset(word for word in _title_key(title).split("-") if len(word) > 1 and word not in TITLE_FILLERS)


def _pensum_range(text: str) -> tuple[int, int] | None:
    found = _TITLE_PENSUM.search(text or "")
    numbers = [int(n) for n in re.findall(r"\d+", found.group())] if found else []
    return (min(numbers), max(numbers)) if numbers else None


def _same_pensum(hit: dict, entry: dict) -> bool:
    """Unknown on either side counts as the same; „80–100 %“ and „80 %“ overlap."""
    ours, theirs = _pensum_range(hit.get("pensum") or hit["stelle"]), _pensum_range(entry.get("pensum") or entry.get("stelle", ""))
    return ours is None or theirs is None or (ours[0] <= theirs[1] and theirs[0] <= ours[1])


def _close_title(title: str, other: str) -> bool:
    ours, theirs = _title_words(title), _title_words(other)
    shared = len(ours & theirs)
    return bool(shared) and shared / min(len(ours), len(theirs)) >= MIN_TITLE_OVERLAP


def agency_suspects(hit: dict, register: list[dict], agencies: tuple[str, ...]) -> list[dict]:
    """An agency hides the company: an open entry with a close title and the same pensum may be this job (G34)."""
    if not _is_agency(hit["firma"], (*AGENCIES, *agencies)):
        return []
    return [b for b in register if b.get("status") not in AGENCY_CLOSED and b.get("stelle")
            and _close_title(hit["stelle"], b["stelle"]) and _same_pensum(hit, b)]


def agency_hint(hit: dict, register: list[dict], agencies: tuple[str, ...], saved_in: str = SAVED_IN[SIE]) -> str:
    same = agency_suspects(hit, register, agencies)
    return " ".join(AGENCY_TWIN.format(stelle=b["stelle"], firma=b.get("firma") or "unbekannt", status=b.get("status") or "Gemerkt",
                                       saved_in=saved_in)
                    for b in same[:2])


def ad_with_details(hit: dict, body: str) -> str:
    """Details and text of an ad, as the AI rates it and as it goes into stelle.md."""
    labels = (("Stelle", "stelle"), ("Firma", "firma"), ("Ort", "ort"), ("Pensum", "pensum"),
              ("Lehrbeginn", "lehrbeginn"), ("Link", "link"))
    kind = [f"Art: {TRIAL}"] if hit.get("art") == TRIAL else []
    head = "\n".join(kind + [f"{label}: {hit[field]}" for label, field in labels if hit.get(field)])
    return f"{head}\n\n{body}" if body else head


SUSPECTED = "vielleicht_dieselbe"  # G109: the open entries a recruiter's ad may be, with the sentence of G34


def _new_entry(folder: pathlib.Path, hit: dict, register: list[dict], today: datetime.date,
               agencies: tuple[str, ...], saved_in: str) -> dict:
    """A hit as it is stored, with the links of the same ad the screening saw again and the hints for the page."""
    entry = {"id": hit_id(hit), **hit, "gefunden_am": today.isoformat(), "zustand": "neu"}
    same_ads = known_jobs.take_same_ads(folder, key(hit))
    agency = agency_hint(entry, register, agencies, saved_in)
    hint = company_hint(entry, register) or agency
    suspected = known_jobs.suspects(entry, register, agencies)
    return {**entry, **({"weitere": same_ads} if same_ads else {}), **({"hinweis": hint} if hint else {}),
            **({SUSPECTED: {"satz": agency, "bewerbungen": suspected}} if suspected and agency else {})}


def decision_dated(before: dict, after: dict, today: Callable[[], datetime.date]) -> dict:
    """`after` with today as its decision day when its state differs from `before` (#492); the clock is read only then.

    `entschieden_am` is the day the hit last changed state, Zurückholen to Neu included; a hit that never changed state has none.
    """
    if after.get("zustand") == before.get("zustand"):
        return after
    return {**after, DECIDED: today().isoformat()}


def _hidden_words(raw) -> dict[str, int]:
    """The file is data the person may have edited: only words with a count stay."""
    if not isinstance(raw, dict):
        return {}
    return {key: value for key, value in raw.items() if isinstance(key, str) and type(value) is int and value >= 0}


@dataclasses.dataclass(frozen=True)
class Hits:
    data_dir: pathlib.Path
    today: Callable[[], datetime.date] = datetime.date.today  # the day a decision is recorded with; the app passes its own

    @property
    def folder(self) -> pathlib.Path:
        return self.data_dir / FOLDER

    def all(self) -> list[dict]:
        found = lies_yaml(self.folder / HITS_FILE, [])
        if not isinstance(found, list):
            return []
        # Hits stored before titles were cleaned read clean too.
        return [{**h, "stelle": plain_text(h.get("stelle")), "firma": plain_text(h.get("firma"))}
                for h in found if isinstance(h, dict) and isinstance(h.get("id"), str)]

    def get(self, wanted: str) -> dict:
        for hit in self.all():
            if hit["id"] == wanted:
                return hit
        raise KeyError(T(NOT_FOUND, wanted=repr(wanted)))

    def _text_path(self, wanted: str) -> pathlib.Path:
        if not re.fullmatch(r"[a-z0-9-]+", wanted):
            raise KeyError(T(NOT_FOUND, wanted=repr(wanted)))
        return self.folder / TEXTS / f"{wanted}.txt"

    def text(self, wanted: str) -> str:
        path = self._text_path(wanted)
        return path.read_text(encoding="utf-8") if path.is_file() else ""

    def ad_text(self, wanted: str) -> str:
        """Details and text of the ad, as the AI rates it and as it goes into stelle.md."""
        return ad_with_details(self.get(wanted), self.text(wanted))

    def _write(self, all_hits: list[dict]) -> None:
        schreibe_yaml(self.folder / HITS_FILE, all_hits, "# Treffer der Stellensuche, geschrieben vom Bewerbungsbegleiter\n")

    def screen(self, listing: list, title_exclude: tuple[str, ...], max_age: int, register: list[dict],
               own_portals: frozenset[str] = frozenset(), near=lambda place: False,
               title_positive: tuple[str, ...] = (), max_age_by_portal: dict[str, int] | None = None,
               excluded: frozenset[str] = frozenset(), on_screened_out=lambda hit, reason: None,
               on_title_checked=lambda hit, found: None, agencies: tuple[str, ...] = (),
               record_reposts=lambda by_id: None, today: datetime.date | None = None,
               required: required_words.Required = required_words.NONE,
               region: niche_region.Region = niche_region.OFF) -> dict:
        """Which hits of a result list the extension should open for the full text, and which of them are near the home.

        The same job from another portal needs no text: its link goes to the stored hit right away. With positive
        terms (G31), a title needs one of them; the others are screened out before their text counts against the limit.
        `max_age_by_portal` shortens the window per portal after a successful run (G32). `excluded`: company keys
        the person no longer wants to see (#226); their hits are only counted. `on_screened_out` hears of each hit
        the title filter kept out, with its reason, so the queries behind it can count it (G103); `on_title_checked`
        of each title the filter looked at, with its verdict, for the example titles on Suche einstellen (G104).
        A job known by its content (G109, `known_jobs`) is no new hit either: a discarded hit keeps the new ad itself,
        a register entry gets it through `record_reposts` (entry id → reposts), called under the lock, so that the
        next screening sees it; `agencies` are the recruiters of the profile (G34). `required`: the required words of
        the terms (G110); an ad screened out for them before is counted with its reason and not loaded again. So is a
        niche hit that lay outside the same `region` before (G111).
        """
        fetch, nearby, filtered, known, left_out = [], [], [], 0, 0
        ages = max_age_by_portal or {}
        day = today or datetime.date.today()
        with _LOCK:
            unrelated = required_words.remembered(self.folder) if required.terms else {}
            outside = niche_region.remembered(self.folder, region)
            stored = self.all()
            known_keys = {key(h) for h in stored}
            seen = known_jobs.Screening(stored=stored, links=known_jobs.known_links(register, stored))
            owners = application_ads.owners(register)
            for raw in listing[:MAX_HITS_PER_CALL * 5]:
                try:
                    hit = validate(raw, own_portals)
                except ValueError:
                    continue
                if key(hit) in known_keys or comparable_link(hit["link"], any_fragment=True) in seen.links:
                    known += 1
                    if comparable_link(hit["link"], any_fragment=True) in owners and key(hit) not in known_keys:
                        seen = application_ads.screened(seen, hit, owners, day)  # its twin learns whose it is (#517)
                    continue
                if company_key(hit["firma"]) in excluded:
                    left_out += 1
                    continue
                after = known_jobs.recognized(hit, seen, register, agencies, day)
                if after is not None:
                    seen = after
                    continue
                found = title_filter.verdict(hit["stelle"], title_exclude, title_positive)
                if title_exclude or title_positive:
                    on_title_checked(hit, found)
                link = comparable_link(hit["link"], any_fragment=True)
                reason = (_title_reason(found) or _unrelated_again(hit, required, unrelated)
                          or niche_region.screened_again(region, hit, link, outside))
                if reason:
                    filtered.append({"stelle": hit["stelle"], "grund": reason})
                    on_screened_out(hit, reason)
                elif hit.get("alter_tage") is not None and hit["alter_tage"] > ages.get(hit["portal"], max_age):
                    days = ages.get(hit["portal"], max_age)
                    filtered.append({"stelle": hit["stelle"], "grund": f"älter als {days} {'Tag' if days == 1 else 'Tage'}"})
                elif key(hit) not in fetch:
                    fetch.append(key(hit))
                    seen = known_jobs.asking(seen, hit)
                    if near(hit.get("ort", "")):
                        nearby.append(key(hit))
            self._keep_screening(seen, record_reposts)
        return {"holen": fetch, "nah": nearby, "bekannt": known, "gefiltert": filtered, "zusammengefuehrt": seen.merged,
                "ausgeschlossen": left_out, reposts.KEY: seen.counts}

    def _keep_screening(self, seen: "known_jobs.Screening", record_reposts) -> None:
        """What a screening learned, written while the lock is held."""
        if seen.changed:
            self._write(seen.stored)
        if seen.waiting:
            known_jobs.note_same_ads(self.folder, list(seen.waiting))
        known_jobs.note_run(self.folder, seen.counts)
        if seen.reposts:
            record_reposts(seen.reposts)

    def close_known(self) -> dict[str, int]:
        """What the screenings of the run that ends now recognized as known jobs (G109), for the hint after it."""
        with _LOCK:
            return known_jobs.close_run(self.folder)

    def add(self, raw_hits: list, register: list[dict], today: datetime.date,
            own_portals: frozenset[str] = frozenset(), agencies: tuple[str, ...] = (),
            check=lambda title, text: "", saved_in: str = SAVED_IN[SIE], excluded: frozenset[str] = frozenset(),
            required: required_words.Required = required_words.NONE, on_unrelated=lambda hit: None,
            region: niche_region.Region = niche_region.OFF, on_outside=lambda hit: None) -> dict:
        """Store new hits; the same job from another portal only adds its link. `agencies`: more from the profile (G34).

        `check` is the pre-check by fixed rules (G33): its reason stays on the hit as `vorpruefung`, the hit stays too.
        A hit of an `excluded` company (#226) is not stored, even when the screening let it through. Nor is a hit that
        only terms with required words found when neither its title nor its text names one (G110): its link is
        remembered for the next screening, and `on_unrelated` hears of it so that its queries count it. A niche hit
        outside the `region` whose title and text name no remote work (G111) goes the same way through `on_outside`;
        a hit without a required word counts for that reason alone. A repost of a job set aside with «Nicht jetzt»
        never joins a hit under «Nicht jetzt» or «Passt nicht»: it comes back as a new hit (#484, `known_jobs.came_back`).
        """
        rejected, added, merged, unrelated, outside = [], set(), 0, [], []
        with _LOCK:
            stored = self.all()
            by_key = {key(h) for h in stored}
            owners = application_ads.owners(register)
            for raw in raw_hits[:MAX_HITS_PER_CALL]:
                try:
                    hit = validate(raw, own_portals)
                except ValueError as error:
                    rejected.append(str(error))
                    continue
                if key(hit) in by_key or company_key(hit["firma"]) in excluded:
                    continue
                old = known_jobs.set_aside(hit, stored, agencies)
                twin = twin_after(hit, stored, old)
                if twin is not None:
                    updated = _with_link(stored, twin, hit, today)
                    if updated is not None:
                        stored, merged = updated, merged + 1
                    stored = application_ads.claimed(stored, twin["id"], owners, today)  # an application's ad among them (#517)
                    continue
                text = hit.pop("text")
                words = required.of_queries(hit.get(QUERIES, []))
                if words and not required_words.fits(words, hit["stelle"], text):
                    unrelated.append((hit, words))
                    continue
                if not region.keeps(hit, text):
                    outside.append(hit)
                    continue
                entry = _new_entry(self.folder, hit, register, today, agencies, saved_in)
                if old is not None:
                    entry, stored = known_jobs.came_back(entry, old, hit, stored, today)
                reason = check(entry["stelle"], text) if text else ""
                if reason:
                    entry["vorpruefung"] = reason
                if text:
                    schreibe_atomar(self._text_path(entry["id"]), text.encode("utf-8"))
                stored.append(entry)
                by_key.add(key(hit))
                added.add(key(hit))
            self._write(stored)
            new = sum(1 for h in stored if key(h) in added and h["zustand"] == "neu")  # a later ad may tie one to an application
            required_words.remember(self.folder, [(comparable_link(hit["link"], any_fragment=True), words) for hit, words in unrelated])
            niche_region.remember(self.folder, region, [comparable_link(hit["link"], any_fragment=True) for hit in outside])
        for hit, _ in unrelated:
            on_unrelated(hit)
        for hit in outside:
            on_outside(hit)
        counts = {"neu": new, "zusammengefuehrt": merged, "abgelehnt": rejected}
        return {**counts, **({"ohne_pflichtbezug": len(unrelated)} if unrelated else {}),
                **({niche_region.COUNTED: len(outside)} if outside else {})}

    def update(self, wanted: str, **fields) -> dict:
        if "zustand" in fields and fields["zustand"] not in STATES:
            raise ValueError(T(STATE_CHOICES, states=", ".join(STATES)))
        with _LOCK:
            stored = self.all()
            for index, hit in enumerate(stored):
                if hit["id"] == wanted:
                    stored[index] = decision_dated(hit, {**hit, **fields}, self.today)
                    self._write(stored)
                    return stored[index]
        raise KeyError(T(NOT_FOUND, wanted=repr(wanted)))

    def fill_text(self, wanted: str, text: str, check=lambda title, text: "") -> bool:
        """The text of a new hit that had none (G37); a text that is there stays. `check`: the pre-check (G33)."""
        with _LOCK:
            hit = next((h for h in self.all() if h["id"] == wanted), None)
            if hit is None or hit.get("zustand") != "neu" or not text.strip() or self.text(wanted).strip():
                return False
            schreibe_atomar(self._text_path(wanted), text.encode("utf-8"))
        reason = check(hit["stelle"], text)
        if reason:
            self.update(wanted, vorpruefung=reason)
        return True

    def update_many(self, fields_by_id: dict[str, dict]) -> list[dict]:
        """One write for many hits; a hit that is gone by now is left out."""
        with _LOCK:
            stored = self.all()
            updated = [{**hit, **fields_by_id.get(hit["id"], {})} for hit in stored]
            self._write(updated)
        return [hit for hit in updated if hit["id"] in fields_by_id]

    def swap(self, changes: list[tuple[dict, dict]]) -> bool:
        """Each hit `before` becomes `after`, in one write and only while all are still stored as `before`; False and
        nothing written otherwise. Deleting an application and its «Rückgängig» move its hit so (#516)."""
        with _LOCK:
            stored = self.all()
            by_id = {hit["id"]: hit for hit in stored}
            if any(by_id.get(before["id"]) != before for before, _ in changes):
                return False
            replaced = {before["id"]: after for before, after in changes}
            if replaced:
                self._write([replaced.get(hit["id"], hit) for hit in stored])
        return True

    def settings(self) -> dict:
        raw = lies_yaml(self.folder / SETTINGS_FILE, {})
        raw = raw if isinstance(raw, dict) else {}
        stars = raw.get("beruf_sterne") if isinstance(raw.get("beruf_sterne"), dict) else {}
        clean = {str(k): v for k, v in stars.items() if type(v) is int and 1 <= v <= MAX_STARS}
        return {"auto_bewerten": raw.get("auto_bewerten") is not False, "zuschauen": raw.get("zuschauen") is True, "beruf_sterne": clean,
                "sortierung": raw.get("sortierung") if raw.get("sortierung") in ORDERS else ORDERS[0],
                OWN_SITES: raw.get(OWN_SITES) if isinstance(raw.get(OWN_SITES), list) else [],
                PORTALS_OFF: [p for p in raw[PORTALS_OFF] if isinstance(p, str)] if isinstance(raw.get(PORTALS_OFF), list) else None,
                HIDDEN_TERMS: [t for t in raw[HIDDEN_TERMS] if isinstance(t, str)] if isinstance(raw.get(HIDDEN_TERMS), list) else [],
                HIDDEN_WORDS: _hidden_words(raw.get(HIDDEN_WORDS)),
                KEPT_PAIRS: [p for p in raw[KEPT_PAIRS] if isinstance(p, str)] if isinstance(raw.get(KEPT_PAIRS), list) else [],
                KEPT_PLACES: [p for p in raw[KEPT_PLACES] if isinstance(p, str)] if isinstance(raw.get(KEPT_PLACES), list) else []}

    def _save_settings(self, settings: dict) -> dict:
        schreibe_yaml(self.folder / SETTINGS_FILE, settings)
        return settings

    def set_own_sites(self, addresses: list[str]) -> dict:
        with _LOCK:
            return self._save_settings({**self.settings(), OWN_SITES: addresses})

    def set_auto_rating(self, enabled: bool) -> dict:
        with _LOCK:
            return self._save_settings({**self.settings(), "auto_bewerten": enabled})

    def set_portals_off(self, portals: list[str]) -> dict:
        with _LOCK:
            return self._save_settings({**self.settings(), PORTALS_OFF: portals})

    def hide_term(self, term: str) -> dict:
        """No more hint about this term; it comes back for a term that is new or changed."""
        name = bounded_text(term, T("Begriff"), required=True).casefold()
        with _LOCK:
            current = self.settings()
            hidden = [t for t in current[HIDDEN_TERMS] if t != name][-(MAX_HIDDEN_TERMS - 1):]
            return self._save_settings({**current, HIDDEN_TERMS: [*hidden, name]})

    def hide_word(self, word: str, count: int) -> dict:
        """No proposal for this title word until more dismissed hits have it than now (#225)."""
        name = bounded_text(word, T("Wort"), required=True).casefold()
        with _LOCK:
            current = self.settings()
            others = [(key, value) for key, value in current[HIDDEN_WORDS].items() if key != name]
            return self._save_settings({**current, HIDDEN_WORDS: {**dict(others[-(MAX_HIDDEN_TERMS - 1):]), name: count}})

    def keep_pair(self, pair: str) -> dict:
        """«Beide behalten» (#377): the app does not ask about this pair again; the oldest goes beyond the limit."""
        with _LOCK:
            current = self.settings()
            others = [p for p in current[KEPT_PAIRS] if p != pair][-(MAX_KEPT_PAIRS - 1):]
            return self._save_settings({**current, KEPT_PAIRS: [*others, pair]})

    def keep_place(self, place: str) -> dict:
        """«Behalten» (#380): no notice for this jobs.ch place again; the oldest goes beyond the limit."""
        key = place.lower()
        with _LOCK:
            current = self.settings()
            others = [p for p in current[KEPT_PLACES] if p != key][-(MAX_KEPT_PAIRS - 1):]
            return self._save_settings({**current, KEPT_PLACES: [*others, key]})

    def set_watching(self, enabled: bool) -> dict:
        with _LOCK:
            return self._save_settings({**self.settings(), "zuschauen": enabled})

    def set_order(self, order: str) -> dict:
        if order not in ORDERS:
            raise ValueError(T(ORDER_CHOICES, orders=", ".join(ORDERS)))
        with _LOCK:
            return self._save_settings({**self.settings(), "sortierung": order})

    def set_own_stars(self, wanted: str, stars: int) -> dict:
        """The person's own rating of one hit, 1 to 5; 0 takes it away. The grade of the AI stays as it is."""
        if type(stars) is not int or not 0 <= stars <= MAX_STARS:
            raise ValueError(T(STARS_RANGE, max=MAX_STARS))
        with _LOCK:
            stored = self.all()
            hit = next((h for h in stored if h["id"] == wanted), None)
            if hit is None:
                raise KeyError(T(NOT_FOUND, wanted=repr(wanted)))
            rest = {key: value for key, value in hit.items() if key != OWN_STARS}
            changed = {**rest, OWN_STARS: stars} if stars else rest
            self._write([changed if h["id"] == wanted else h for h in stored])
            return changed

    def set_stars(self, profession: str, stars: int) -> dict:
        """The person's own rating of a profession, 1 to 5; 0 takes it away."""
        name = bounded_text(profession, T("Beruf"), required=True)
        if type(stars) is not int or not 0 <= stars <= MAX_STARS:
            raise ValueError(T(STARS_RANGE, max=MAX_STARS))
        with _LOCK:
            current = self.settings()
            others = {k: v for k, v in current["beruf_sterne"].items() if k != name}
            return self._save_settings({**current, "beruf_sterne": {**others, **({name: stars} if stars else {})}})

    def save_run(self, summary: dict, today: datetime.date) -> dict:
        """The run as the page shows it; each portal whose search worked also counts as its last search (#577) and,
        unless it left ads behind for the next run, as its last success, the start of its next window (G32).

        A failure is a problem text, a reason code alone (`grund`, #520) or a note that counts nothing (#547, #556).
        Ads left for later were never stored, so such a portal keeps its window until a run takes them all (#577).
        """
        worked = {name: portal for name, portal in summary.get("portale", {}).items()
                  if not run_notes.search_failed(portal)}
        searched = dict.fromkeys(worked, today.isoformat())
        succeeded = {name: today.isoformat() for name, portal in worked.items() if not run_notes.left_ads_behind(portal)}
        run = {"datum": today.isoformat(), **summary, LAST_SUCCESS: {**self.last_success(), **succeeded},
               LAST_SEARCHED: {**self._dates(LAST_SEARCHED), **searched}}
        schreibe_yaml(self.folder / RUN_FILE, run)
        return run

    def last_success(self) -> dict[str, str]:
        """Portal → date of its last run without a problem that left no ads behind."""
        return self._dates(LAST_SUCCESS)

    def _dates(self, field: str) -> dict[str, str]:
        found = (self.last_run() or {}).get(field)
        return {str(k): str(v) for k, v in found.items()} if isinstance(found, dict) else {}

    def last_run(self) -> dict | None:
        run = lies_yaml(self.folder / RUN_FILE, None)
        return run if isinstance(run, dict) else None
