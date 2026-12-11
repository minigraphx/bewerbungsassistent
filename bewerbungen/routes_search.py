"""Routes of the job search in the browser (MIN-339).

The extension reaches them through the app's Native Messaging host: it fetches the search plan, lets the
app screen a result list (`sichten`), sends the full hits and finally a summary per portal. The page
„Suche“ lists the hits; rating goes through the AI gateway in packages (MIN-372), taking over writes register and stelle.md
with drafts (Entwürfe).
"""
import threading

import ai_settings
import application_ads
import excluded_companies
import missing_ads
import niche_region
import own_sites
import portal_limit_notes
import precheck
import preferences
import query_log
import required_words
import routes_ai
import search_plan
import search_stages
import unterlagen
from ai import connection, second_look, tasks
from ai.errors import AnswerError
from dateien import schreibe_atomar
from reposts import KEY as REPOSTS
import routes_career
import routes_decision_undo
import routes_missing_ads
import routes_window
import run_notes
from hits import CLOSED, PORTALS_OFF, QUERIES, STATE_CHOICES, SUSPECTED, TRIAL, Hits, bounded_text, company_key, comparable_link, is_near
from hits import key as hit_key
from query_log import QueryLog
from server import json_antwort, pflicht
from ui_texts import T

MAX_PROBLEM = 600
# Why a portal's run ended early (#520): the pages word each code; anything else is kept only as the unknown code
REASON = "grund"
REASON_CODES = ("timeout", "seite-geaendert")
UNKNOWN_REASON = "unbekannt"
MAX_RATED_PER_RUN = 30  # one search must not use up the budget; the page says how many are left
_TAKE_OVER = threading.Lock()
BAD_RATING = T("Die KI hat diesen Treffer nicht bewertet. Bitte nochmals versuchen.")
BAD_OWN_RATING = T("Die Bewertung braucht eine Note von 1 bis 6 und eine Zusammenfassung.")
MIN_OWN_GRADE, MAX_OWN_GRADE = 1, 6
OWN_CLAUDE = "Claude (eigenes Abo)"
BLOCKED_WITHOUT_PROFILE = T("Zuerst Meine Angaben abschliessen.")
NO_TEXT = T("Für diesen Treffer fehlt der Text des Inserats. Bitte das Inserat öffnen und die Stelle von Hand erfassen.")
REPOSTS_NOTED = "Wieder ausgeschriebene Stellen vermerkt"
LIST_EXPECTED = "{field} erwartet (Liste)"
# Where /api/suche/verwerfen moves a hit (#483): back to Neu, «Nicht jetzt» or «Passt nicht»
MOVES = ("neu", "archiviert", "verworfen")


def _hits(k) -> Hits:
    return Hits(k.daten, today=k.heute)


def _already_saved(k) -> str:
    return preferences.ALREADY_SAVED[preferences.load(k.daten).address]


def _list(body, field: str = "treffer") -> list:
    value = body.get(field) if isinstance(body, dict) else None
    if not isinstance(value, list):
        raise ValueError(T(LIST_EXPECTED, field=field))
    return value


def _portal_days(store: Hits, current: search_plan.SearchPlan, today) -> dict[str, int]:
    """The days each portal searches (G32); older extensions read only max_alter_tage, the window."""
    return search_plan.portal_days(current.max_age_days, search_plan.ALL_PORTALS, store.last_success(), today)


def plan(k, parameter, body):
    store = _hits(k)
    current = search_plan.chosen(search_plan.for_folder(k.daten), store.settings()[PORTALS_OFF])
    days = _portal_days(store, current, k.heute())
    data = current.as_dict()
    # The form of address of the setup (MIN-369): the popup of the extension speaks like the app.
    return json_antwort({"plan": {**data, **search_stages.for_extension(data), "max_alter_tage_portale": days,
                                  "anrede": preferences.load(k.daten).address, "zuschauen": store.settings()["zuschauen"],
                                  "eigener_schluessel": connection.has_own_key(), "weitere_seiten": own_sites.active(store),
                                  "nicht_gesucht": _unsearched(k)}})


def _unsearched(k) -> list[dict]:
    """The lines under Keywords the search takes for notes (#494), so Claude does not search them either."""
    return routes_career.unsearched_notes((k.daten / search_plan.PROFILE).read_text(encoding="utf-8"))


def _agencies(k) -> tuple[str, ...]:
    profile = k.daten / search_plan.PROFILE
    return search_plan.agencies_in(profile.read_text(encoding="utf-8")) if profile.is_file() else ()


def _record_reposts(k, by_id: dict[str, list[dict]]) -> None:
    """Known jobs advertised again (G109) on their entries; a change of the data folder, so with drafts."""
    register = k.register()
    k.mit_entwurf(register.pfad, REPOSTS_NOTED, lambda: register.add_reposts(by_id))


def _note_screened(log: QueryLog, hit: dict, reason: str) -> None:
    """The title filter's screen-outs, those without a required word (G110) and niche hits outside the region (G111)
    are counted apart."""
    if reason == required_words.REASON:
        log.note_unrelated(hit.get(QUERIES, []), hit["stelle"])
    elif reason in niche_region.REASONS:  # G125: with the remote switch off or on
        log.note_outside(hit.get(QUERIES, []), hit.get("ort", ""))
    else:
        log.note_screened(hit.get(QUERIES, []), hit["stelle"], reason)


def screen(k, parameter, body):
    current = search_plan.for_folder(k.daten)
    store = _hits(k)
    screened_out, checked = [], []
    result = store.screen(_list(body), current.title_exclude, current.max_age_days, k.register().alle(),
                          own_sites.active_portals(store),
                          near=lambda place: is_near(str(place), current.places, current.postal_codes),
                          title_positive=current.title_positive,
                          max_age_by_portal=_portal_days(store, current, k.heute()),
                          excluded=excluded_companies.keys(k.daten),
                          on_screened_out=lambda hit, reason: screened_out.append((hit, reason)),
                          on_title_checked=lambda hit, found: checked.append((hit_key(hit), hit["stelle"], found)),
                          agencies=_agencies(k), record_reposts=lambda by_id: _record_reposts(k, by_id), today=k.heute(),
                          required=required_words.of_folder(k.daten), region=niche_region.of_plan(current))
    log = QueryLog(k.daten)
    for hit, reason in screened_out:
        _note_screened(log, hit, reason)
    log.note_titles(checked)
    return json_antwort(result)


def receive(k, parameter, body):
    store = _hits(k)
    person = precheck.for_folder(k.daten)
    log = QueryLog(k.daten)
    return json_antwort(store.add(_list(body), k.register().alle(), k.heute(), own_sites.active_portals(store), _agencies(k),
                                  check=lambda title, text: precheck.check(title, text, person),
                                  saved_in=preferences.load(k.daten).saved_in, excluded=excluded_companies.keys(k.daten),
                                  required=required_words.of_folder(k.daten),
                                  on_unrelated=lambda hit: log.note_unrelated(hit.get(QUERIES, []), hit["stelle"]),
                                  region=niche_region.of_folder(k.daten),
                                  on_outside=lambda hit: log.note_outside(hit.get(QUERIES, []), hit.get("ort", ""))))


def _portal_summary(raw) -> dict:
    if not isinstance(raw, dict):
        raise ValueError(T("Zusammenfassung pro Portal erwartet"))
    counts = {name: raw.get(name) for name in ("treffer", "neu")}
    if any(isinstance(v, bool) or not isinstance(v, int) or v < 0 for v in counts.values()):
        raise ValueError(T("treffer und neu müssen Zahlen sein"))
    problem = raw.get("problem") or ""
    if not isinstance(problem, str):
        raise ValueError(T("problem muss Text sein"))
    reason = {REASON: raw[REASON] if raw[REASON] in REASON_CODES else UNKNOWN_REASON} if REASON in raw else {}
    # #547: what the run noted, as codes; an older extension sends none
    notes = raw.get(run_notes.KEY, [])
    if not isinstance(notes, list):
        raise ValueError(T("notizen muss eine Liste sein"))
    kept = run_notes.checked(notes)
    # #558: Stellen colours a portal that was not searched as an error, as the popup does; the rest is a warning
    unsearched = {run_notes.NOT_SEARCHED: True} if run_notes.not_searched(raw) else {}
    return {**counts, "problem": " ".join(problem.split())[:MAX_PROBLEM], **reason, **({run_notes.KEY: kept} if kept else {}),
            **unsearched}


def finish(k, parameter, body):
    portals = body.get("portale") if isinstance(body, dict) else None
    store = _hits(k)
    # The plan named its sites at the start: the list or the key may have changed since, the rest of the run still counts.
    known = {*search_plan.ALL_PORTALS, *(site["portal"] for site in own_sites.configured(store))}
    kept = {name: value for name, value in portals.items() if name in known} if isinstance(portals, dict) else {}
    if not isinstance(portals, dict) or (portals and not kept):
        raise ValueError(T("portale erwartet"))
    summaries = {name: _portal_summary(v) for name, v in kept.items()}
    # G103: an older extension names no queries; the further sites search by address, not by query
    queries = {name: query_log.checked_queries(v[QUERIES]) for name, v in kept.items()
               if name in search_plan.ALL_PORTALS and QUERIES in v}
    QueryLog(k.daten).close_run(queries, k.heute())
    known = store.close_known()  # G109: the hint after the run says how many ads the app knew already
    return json_antwort(store.save_run({"portale": summaries, **({REPOSTS: known} if known else {})}, k.heute()))


def _page_kind(k) -> str:
    """The kind the page Suche is worded and offers portals for: the setup's choice, else what the profile says."""
    return preferences.load(k.daten).sought


def overview(k, parameter, body):
    store = _hits(k)
    kind = _page_kind(k)
    portals = search_plan.APPRENTICESHIP_PORTALS if kind == search_plan.KIND_APPRENTICESHIP else search_plan.PORTALS
    offers: tuple[str, ...] = ()
    targets: dict[str, str] = {}
    homes: tuple[str, ...] = ()
    postal_codes: tuple[str, ...] = ()
    region = None
    size = None  # G43: how big the next run is, so that the page announces a long one
    limits = {"begriffe": [], "hinweise": []}  # G105: the portals a term is limited to, for Suche einstellen
    off = store.settings()[PORTALS_OFF]
    choice = search_plan.portal_choice(search_plan.SearchPlan(keywords=(), kind=kind, portals=portals), off)
    try:
        if (k.daten / search_plan.PROFILE).is_file() and search_plan.kind_of_folder(k.daten) != kind:
            # an apprenticeship profile gets „## Lehrbeginn“ only with a start; until then the choice words the page
            raise ValueError(search_plan.NOTHING_OF_KIND[kind])
        profile = search_plan.for_folder(k.daten)
        current = search_plan.chosen(profile, off)
        choice = search_plan.portal_choice(profile, off)
        hints, portals, offers = list(current.hints), current.portals, current.offers
        targets, homes, postal_codes = dict(current.hint_targets), current.places, current.postal_codes
        region = _region(current)
        size = search_stages.size(current.as_dict())
        limits = portal_limit_notes.notes(profile, off)
    except search_plan.ProfileGap as gap:
        # args[0] keeps the message a T, so it reaches the page in the app language (#422)
        hints, targets = [gap.args[0]], {gap.args[0]: gap.field}
    except ValueError as error:
        hints = [error.args[0] if error.args else str(error)]
    # #220: without a profile nothing can be searched; the page says so right under „Jetzt suchen“, not in the list
    blocked = "" if (k.daten / search_plan.PROFILE).is_file() else BLOCKED_WITHOUT_PROFILE
    hints = [h for h in hints if h != search_plan.NO_PROFILE]
    # The field of each hint by its place in the list (#422): the hints reach the page translated, the keys stay German.
    fields = [targets.get(h) for h in hints]
    # Hits of an excluded company stay stored but leave the list (#226); taking the company back shows them again.
    found = sorted(excluded_companies.shown(store.all(), excluded_companies.keys(k.daten)),
                   key=lambda h: h.get("gefunden_am", ""), reverse=True)
    stages = _register_stages(k)
    return json_antwort({"treffer": [_listed(k, store, with_suspects(with_stage(hit, stages), stages), homes, postal_codes)
                                     for hit in found],
                         "hinweis_ziele": targets, "hinweis_felder": fields,
                         "angebote": list(offers), **routes_career.searched_now(k),
                         "letzte_suche": store.last_run(), "hinweise": hints, "art": kind, "portale": list(portals), "portale_wahl": choice,
                         "einstellungen": store.settings(), "paket": tasks.PACKAGE_SIZE, "grenze": MAX_RATED_PER_RUN,
                         "region": region, "sperrgrund": blocked, "zeitraum": routes_window.display_for(k), "umfang": size,
                         "begriff_portale": limits["begriffe"], "portal_hinweise": limits["hinweise"],
                         "begriff_pflicht": _required_of_terms(k), "portal_namen": search_plan.PORTAL_NAMES,
                         "heute": k.heute().isoformat()})  # #492: the weeks of Nicht jetzt and Passt nicht count from the app's day


def _required_of_terms(k) -> list[dict]:
    """G110: the required words of each listed term that has some, named as the list names the term."""
    required = required_words.of_folder(k.daten)
    names = routes_career.searched_now(k)["gesuchte_berufe"]
    return [{"begriff": name, "woerter": list(required.of_term(name))} for name in names if required.of_term(name)]


def _listed(k, store: Hits, hit: dict, homes: tuple[str, ...], postal_codes: tuple[str, ...]) -> dict:
    """A hit as the page lists it; without its text, with the reason and the way to get it (G37)."""
    missing = not store.text(hit["id"]).strip()
    note = routes_missing_ads.note_for_hit(k, hit) if missing and hit.get("zustand") == "neu" else None
    return {**hit, "ohne_text": missing, "text_fehlt": note, "nah": is_near(str(hit.get("ort", "")), homes, postal_codes)}


def _register_stages(k) -> dict[str, str | None]:
    """The stage of each application by id, read for the hits taken over (#373)."""
    return {entry["id"]: entry.get("status") for entry in k.register().alle() if isinstance(entry.get("id"), str)}


def with_stage(hit: dict, stages: dict[str, str | None]) -> dict:
    """A hit taken over carries the stage of its application as `stand`, None once the application is gone (#373).
    Only the answer carries it: the register stays the one place of the stage, treffer.yaml never gets it."""
    if hit.get("zustand") != "uebernommen" or not hit.get("bewerbung_id"):
        return hit
    return {**hit, "stand": stages.get(hit["bewerbung_id"])}


def with_suspects(hit: dict, stages: dict[str, str | None]) -> dict:
    """A recruiter's hit points only to entries that are still there (G109); without one the suggestion goes."""
    suspected = hit.get(SUSPECTED)
    if not isinstance(suspected, dict):
        return hit
    left = [entry for entry in suspected.get("bewerbungen") or [] if isinstance(entry, dict) and entry.get("id") in stages]
    rest = {name: value for name, value in hit.items() if name != SUSPECTED}
    return {**rest, SUSPECTED: {**suspected, "bewerbungen": left}} if left else rest


def _region(profile: search_plan.SearchPlan) -> dict:
    """Where the search looks, for the one line that sums up the settings (#220)."""
    return {"kantone": list(profile.cantons), "orte": list(profile.places), "umkreis_km": profile.radius_km,
            # G111, G125: the card says what niches keep, and whether a remote mention counts
            "schweizweit": profile.nationwide, "nischen": len(profile.niche_keywords), "nischen_remote": profile.niche_remote_kept,
            # G153: what the profile's «Remote:» says and whether the switch is the person's own choice, for its hint
            "nischen_remote_profil": profile.niche_remote.remote,
            "nischen_remote_gewaehlt": profile.niche_remote.chosen is not None}


def text(k, parameter, body):
    store = _hits(k)
    wanted = pflicht(parameter, "id")
    store.get(wanted)
    return json_antwort({"text": store.text(wanted)})


def rating_fields(result: dict, share_usd: float | None, model: str | None) -> dict:
    fields = {"note": result["grade"], "zusammenfassung": result["summary"], "passt": result["fits"],
              "haken": result["hooks"], "neue_luecken": result["new_gaps"], "auffaellig": result["suspicious_lines"],
              "modell": model, "kosten_usd": share_usd}
    if result["uncertain"]:
        fields = {**fields, "unsicher": result["uncertain"]}
    if "hook_terms" in result:  # fr and en only, one per hook (#582)
        fields = {**fields, "haken_begriffe": result["hook_terms"]}
    return {**fields, "beruf_note": result["profession_grade"]} if "profession_grade" in result else fields


def _second_look_fields(look: second_look.Look, share_usd: float | None, model: str | None) -> dict:
    cost = None if share_usd is None and look.cost_usd is None else (share_usd or 0) + (look.cost_usd or 0)
    return {**rating_fields(look.rating, cost, model),
            "nachpruefung": {"im_paket": look.first_grade, "noten": list(look.grades)}}


def _rate_ads(k, store: Hits, ads: list[tuple[str, str]]) -> dict:
    """One AI call and its results stored, the cost shared among the hits that got a rating. Good grades are then
    looked at again; they are stored first, so an aborted second look loses nothing."""
    def package():
        gateway, material = routes_ai.ai_gateway(k, ai_settings.RATING)
        return gateway, material, tasks.rate_package(gateway, material, ads)

    gateway, material, result = routes_ai.run_ai(package)
    ratings, model = result["ratings"], result["model"]
    share = result["cost_usd"] / len(ratings) if ratings and result["cost_usd"] is not None else None
    stored = store.update_many({ad_id: {"bewertung": rating_fields(rating, share, model)} for ad_id, rating in ratings.items()})
    good = {ad_id: rating for ad_id, rating in ratings.items() if second_look.deserved(rating)}
    looks = second_look.look_again(gateway, material, ads, good)
    looked = store.update_many({ad_id: {"bewertung": _second_look_fields(look, share, model)} for ad_id, look in looks.items()})
    final = {hit["id"]: hit for hit in [*stored, *looked]}
    extra = sum(look.cost_usd or 0 for look in looks.values())
    cost = None if result["cost_usd"] is None and not extra else (result["cost_usd"] or 0) + extra
    return {"bewertet": list(final.values()), "offen": result["missing"], "kosten_usd": cost}


def rate(k, parameter, body):
    ai_settings.require(k.daten, ai_settings.RATING)
    store = _hits(k)
    hit = store.get(pflicht(parameter, "id"))
    if not store.text(hit["id"]).strip():
        raise ValueError(NO_TEXT)
    result = _rate_ads(k, store, [(hit["id"], store.ad_text(hit["id"]))])
    if not result["bewertet"]:
        raise ValueError(BAD_RATING)
    return json_antwort(result["bewertet"][0])


def _strings(body: dict, name: str) -> list[str]:
    value = body.get(name, [])
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValueError(BAD_OWN_RATING)
    return [bounded_text(item, "Bewertung", limit=500) for item in value]


def own_rating(k, parameter, body):
    """The rating of Claude on the person's own subscription (MIN-377): stored as it came, no AI call and no cost here."""
    grade = body.get("note") if isinstance(body, dict) else None
    if type(grade) not in (int, float) or not MIN_OWN_GRADE <= grade <= MAX_OWN_GRADE or grade * 2 != int(grade * 2):  # the register takes half steps
        raise ValueError(BAD_OWN_RATING)
    fields = {"note": grade, "zusammenfassung": bounded_text(body.get("zusammenfassung"), "Bewertung", required=True, limit=2000),
              **{name: _strings(body, name) for name in ("passt", "haken", "neue_luecken", "auffaellig")},
              "modell": OWN_CLAUDE, "kosten_usd": None}
    uncertain = bounded_text(body.get("unsicher"), "Bewertung", limit=500)
    store = _hits(k)
    store.get(pflicht(parameter, "id"))
    return json_antwort(store.update(pflicht(parameter, "id"), bewertung={**fields, "unsicher": uncertain} if uncertain else fields))


def _package_ids(body) -> list[str]:
    ids = _list(body, "ids")
    if not 1 <= len(ids) <= tasks.PACKAGE_SIZE or not all(isinstance(i, str) for i in ids) or len(set(ids)) != len(ids):
        raise ValueError(T("ids: 1 bis {anzahl} verschiedene Treffer erwartet", anzahl=tasks.PACKAGE_SIZE))
    return ids


def rate_package(k, parameter, body):
    """Up to ten hits in one call. Hits without an answer stay unrated; an answer that cannot be used at all is no
    error for the others, the page tries those hits one by one. Connection, access and budget errors stop the run."""
    ai_settings.require(k.daten, ai_settings.RATING)
    store = _hits(k)
    ids = _package_ids(body)
    for wanted in ids:
        store.get(wanted)
    without_text = [wanted for wanted in ids if not store.text(wanted).strip()]
    ads = [(wanted, store.ad_text(wanted)) for wanted in ids if wanted not in without_text]
    if not ads:
        return json_antwort({"bewertet": [], "offen": [], "ohne_text": without_text, "kosten_usd": None})
    try:
        result = _rate_ads(k, store, ads)
    except ValueError as error:
        cause = error.__cause__
        if not isinstance(cause, AnswerError):
            raise
        return json_antwort({"bewertet": [], "offen": [ad for ad, _ in ads], "ohne_text": without_text,
                             "kosten_usd": cause.cost_usd, "meldung": error.args[0] if error.args else str(error)})
    return json_antwort({**result, "ohne_text": without_text})


def settings(k, parameter, body):
    if isinstance(body, dict) and "sortierung" in body:
        return json_antwort(_hits(k).set_order(body["sortierung"]))
    if isinstance(body, dict) and PORTALS_OFF in body:
        wanted = search_plan.checked_choice(body[PORTALS_OFF], _page_kind(k))
        return json_antwort(_hits(k).set_portals_off(wanted))
    if isinstance(body, dict) and isinstance(body.get("zuschauen"), bool):
        return json_antwort(_hits(k).set_watching(body["zuschauen"]))
    if not isinstance(body, dict) or not isinstance(body.get("auto_bewerten"), bool):
        raise ValueError(T("auto_bewerten oder zuschauen erwartet (ja oder nein)"))
    return json_antwort(_hits(k).set_auto_rating(body["auto_bewerten"]))


def stars(k, parameter, body):
    if not isinstance(body, dict):
        raise ValueError(T("beruf und sterne erwartet"))
    return json_antwort(_hits(k).set_stars(body.get("beruf"), body.get("sterne")))


def own_stars(k, parameter, body):
    """Own stars of one hit (G22): only from the page, the extension and Claude cannot reach this route."""
    if not isinstance(body, dict):
        raise ValueError(T("sterne erwartet"))
    return json_antwort(with_stage(_hits(k).set_own_stars(pflicht(parameter, "id"), body.get("sterne")), _register_stages(k)))


def note_for(hit: dict) -> str:
    rating = hit.get("bewertung") or {}
    parts = [rating.get("zusammenfassung", "")]
    if rating.get("haken"):
        parts.append("Haken: " + "; ".join(rating["haken"]))
    if rating.get("unsicher"):
        parts.append(f"Note unsicher: {rating['unsicher']}")
    if hit.get("lehrbeginn"):
        parts.append(f"Lehrbeginn: {hit['lehrbeginn']}")
    if hit.get("hinweis"):
        parts.append(hit["hinweis"])
    return " ".join(p for p in parts if p)


def _saved_with_link(register: list[dict], hit: dict) -> dict | None:
    """The entry for the same ad, e.g. saved by the skill jobsuche under a shorter title (#197), an open one first.

    A closed entry counts too (#517, G140): the ad stays known, so the hit is tied to it and the entry keeps its stage.
    The links of an entry's reposts are its ads as well (#549), as in `application_ads.owners`.
    """
    links = {comparable_link(link, any_fragment=True) for link in (hit["link"], *(o["link"] for o in hit.get("weitere", [])))}
    same = [entry for entry in register if links & application_ads.links_of(entry)]
    return next((entry for entry in same if entry.get("status") not in CLOSED), next(iter(same), None))


def _fill_in_ad(k, store: Hits, hit: dict, entry: dict) -> dict:
    """The hit belongs to an entry already: it only brings the ad text that is missing there."""
    taken = store.update(hit["id"], zustand="uebernommen", bewerbung_id=entry["id"])
    path = unterlagen.bewerbungsordner(k.daten, entry["id"]) / "stelle.md"
    if not missing_ads.has_ad(path.read_text(encoding="utf-8") if path.is_file() else ""):
        ad = store.ad_text(hit["id"])
        k.mit_entwurf(path, f"Stellentext {entry['firma']}", lambda: schreibe_atomar(path, ad.encode("utf-8")))
    return taken


def take_over(k, parameter, body):
    store, wanted = _hits(k), pflicht(parameter, "id")
    before = store.get(wanted)
    known = set(_register_stages(k))
    taken = with_stage(take_over_hit(k, store, wanted), _register_stages(k))
    # #588: «Rückgängig» on the page; the other ways of Merken (Claude, «Alle ab Note») offer none
    return json_antwort({**taken, routes_decision_undo.UNDO_KEY: routes_decision_undo.remember_take_over(k, before, store, known)})


def take_over_hit(k, store: Hits, wanted: str, may_take=lambda hit: True) -> dict | None:
    """Register entry and stelle.md; the hit is marked right after the entry, so a retry never adds a second one.
    `may_take` is asked under the lock, so a hit that changed in between stays; then the answer is None."""
    with _TAKE_OVER:
        hit = store.get(wanted)
        if not may_take(hit):
            return None
        if hit.get("zustand") == "uebernommen":
            raise ValueError(_already_saved(k))
        register = k.register()
        saved = _saved_with_link(register.alle(), hit)
        if saved is not None:
            return _fill_in_ad(k, store, hit, saved)
        portals = ", ".join(dict.fromkeys([hit["portal"], *(o["portal"] for o in hit.get("weitere", []))]))
        fields = {"firma_schluessel": company_key(hit["firma"]), "ort": hit.get("ort"), "pensum": hit.get("pensum"),
                  "portal": portals, "link": hit["link"], "status": "Gemerkt", "notiz": note_for(hit),
                  "passung": (hit.get("bewertung") or {}).get("note")}
        trial = hit.get("art") == TRIAL
        if trial:
            fields = {**fields, "art": TRIAL}
        title = f"{TRIAL} {hit['stelle']}" if trial else hit["stelle"]
        entry = k.mit_entwurf(register.pfad, f"Treffer {hit['firma']} – {title} übernommen",
                              lambda: register.neu(firma=hit["firma"], stelle=title,
                                                   **{key: v for key, v in fields.items() if v not in (None, "")}))
        taken = store.update(hit["id"], zustand="uebernommen", bewerbung_id=entry["id"])
    ad = store.ad_text(hit["id"])
    path = unterlagen.bewerbungsordner(k.daten, entry["id"]) / "stelle.md"
    k.mit_entwurf(path, f"Stellentext {entry['firma']}", lambda: schreibe_atomar(path, ad.encode("utf-8")))
    return taken


def choose_offers(k, parameter, body):
    """The wish from the page goes into the search profile: it stays the only place that says what is searched."""
    choice = body.get("wahl") if isinstance(body, dict) else None
    path = k.daten / search_plan.PROFILE
    if not path.is_file():
        raise ValueError(search_plan.NO_PROFILE)
    # Read under the lock of the draft: another change in between must not be overwritten.
    k.mit_entwurf(path, "Gesucht im Suchprofil geändert",
                  lambda: schreibe_atomar(path, search_plan.with_offers(path.read_text(encoding="utf-8"), choice).encode("utf-8")))
    return json_antwort({"angebote": list(search_plan.for_folder(k.daten).offers)})


def _move_target(body) -> str:
    """`nach` names the state; without it, `zurueck` brings a hit back and anything else says «Passt nicht», as before #483."""
    body = body if isinstance(body, dict) else {}
    if "nach" not in body:
        return "neu" if body.get("zurueck") is True else "verworfen"
    if body["nach"] not in MOVES:
        raise ValueError(T(STATE_CHOICES, states=", ".join(MOVES)))
    return body["nach"]


def discard(k, parameter, body):
    target = _move_target(body)
    store, wanted = _hits(k), pflicht(parameter, "id")
    before = store.get(wanted)
    if before.get("zustand") == "uebernommen":  # it could be taken over a second time
        raise ValueError(_already_saved(k))
    after = store.update(wanted, zustand=target)
    return json_antwort({**after, routes_decision_undo.UNDO_KEY: routes_decision_undo.remember_move(k, before, after)})


GET = {"/api/suche/plan": plan, "/api/suche/liste": overview, "/api/suche/text": text}
POST = {"/api/suche/sichten": screen, "/api/suche/treffer": receive, "/api/suche/abschluss": finish,
        "/api/suche/bewerten": rate, "/api/suche/bewerten-paket": rate_package, "/api/suche/bewertung": own_rating, "/api/suche/einstellungen": settings,
        "/api/suche/beruf-sterne": stars, "/api/suche/sterne": own_stars, "/api/suche/angebot": choose_offers, "/api/suche/uebernehmen": take_over, "/api/suche/verwerfen": discard}
