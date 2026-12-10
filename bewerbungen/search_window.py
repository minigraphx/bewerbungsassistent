"""What the page Stellen suchen says about the search window (#208, option A of docs/design/suchzeitraum.md, G32).

Normally the next search starts on the day of the last one, so the page names only the last search. A second line
comes when that is not so: on the first search, when portals catch up and when the pause was longer than the window.
A portal with a problem says it in its problem line. Runs store only a date, so the texts name days, never a time.
Apprenticeship portals and further sites search without a date: they never show one.
"""
import datetime

import run_notes
import search_plan
from ui_message import T

# The sentences are T (#422): German as before, said in the app language by the server.
FIRST = "Die erste Suche nimmt Inserate der letzten {days} Tage."
GAP = "Die nächste Suche nimmt nur die letzten {days} Tage, ab {start}."
NEW_ONE = "{names} sucht zum ersten Mal, die letzten {days} Tage."
NEW_MANY = "{names} suchen zum ersten Mal, die letzten {days} Tage."
AFTER_PROBLEM = "Sobald die Suche dort wieder geht, holt sie die Inserate ab {start} nach."
AFTER_PROBLEM_WINDOW = "Sobald die Suche dort wieder geht, holt sie die Inserate der letzten {days} Tage nach."
# A window of one day: own keys, so that every language can say it in the singular (#448, #506)
FIRST_ONE_DAY = "Die erste Suche nimmt Inserate des letzten Tages."
GAP_ONE_DAY = "Die nächste Suche nimmt nur den letzten Tag, ab {start}."
NEW_ONE_ONE_DAY = "{names} sucht zum ersten Mal, den letzten Tag."
NEW_MANY_ONE_DAY = "{names} suchen zum ersten Mal, den letzten Tag."
AFTER_PROBLEM_ONE_DAY = "Sobald die Suche dort wieder geht, holt sie die Inserate des letzten Tages nach."
TODAY = "heute"
YESTERDAY = "gestern"
ON_DAY = "am {datum}"
TWO_NAMES = "{namen} und {letzter}"
MANY_CATCH_UP = "{anzahl} Portale holen nach, ab {datum}."
ONE_CATCHES_UP = "{namen} holt ab {datum} nach."
SOME_CATCH_UP = "{namen} holen ab {datum} nach."
TWO_CATCH_UP = "{erstes} holt ab {datum} nach, {zweites} ab {datum2}."
BOTH = "{nachholen} {neu}"  # two sentences in a row: no words of its own, each part keeps its language
MANY = 3  # from three portals on, one number instead of names


def _date(value: object) -> datetime.date | None:
    try:
        return datetime.date.fromisoformat(str(value))
    except ValueError:
        return None


def swiss(day: datetime.date) -> str:
    return day.strftime("%d.%m.%Y")


def when(value: object, today: datetime.date) -> str:
    """„heute“, „gestern“ or „am 24.10.2026“; "" for a date that cannot be read."""
    day = _date(value)
    if day is None:
        return ""
    past = (today - day).days
    if past == 0:
        return T(TODAY)
    if past == 1:
        return T(YESTERDAY)
    return T(ON_DAY, datum=swiss(day))


def _names(names: list[str]) -> str:
    return T(TWO_NAMES, namen=", ".join(names[:-1]), letzter=names[-1]) if len(names) > 1 else names[0]


def catching_up(late: dict[str, datetime.date]) -> str:
    """The sentence for portals that start before the last search, in the order of the portals."""
    if not late:
        return ""
    if len(late) >= MANY:
        return T(MANY_CATCH_UP, anzahl=len(late), datum=swiss(min(late.values())))
    names, days = list(late), list(late.values())
    if len(late) == 1:
        return T(ONE_CATCHES_UP, namen=_names(names), datum=swiss(days[0]))
    if days[0] == days[1]:
        return T(SOME_CATCH_UP, namen=_names(names), datum=swiss(days[0]))
    return T(TWO_CATCH_UP, erstes=names[0], datum=swiss(days[0]), zweites=names[1], datum2=swiss(days[1]))


def _problems(last_run: dict) -> set[str]:
    portals = last_run.get("portale") if isinstance(last_run.get("portale"), dict) else {}
    # a reason code alone (#520) is a problem too, and so are notes alone (#547), but not counted notes alone (#577)
    return {name for name, portal in portals.items() if isinstance(portal, dict) and run_notes.search_failed(portal)}


def _not_searched(last_run: dict) -> set[str]:
    """Portals the run stored as not searched (#558): their line is an error, every other problem line a warning."""
    portals = last_run.get("portale") if isinstance(last_run.get("portale"), dict) else {}
    return {name for name, portal in portals.items()
            if isinstance(portal, dict) and portal.get(run_notes.NOT_SEARCHED) is True}


def _starts(window: int, portals: tuple[str, ...], success: dict, today: datetime.date) -> dict[str, datetime.date]:
    days = search_plan.portal_days(window, portals, success, today)
    return {portal: today - datetime.timedelta(days=days[portal] - 1) for portal in portals}


def _second_line(window: int, last_day: datetime.date, starts: dict, searched: dict, problems: set, errors: set,
                 today: datetime.date) -> tuple[str, bool]:
    """`searched`: the portals that searched before, even when they left ads for the next run (#577)."""
    window_start = today - datetime.timedelta(days=window - 1)
    if window_start > last_day:
        closes = (today - last_day).days + 1 <= search_plan.MAX_WINDOW_DAYS
        start = swiss(window_start)
        gap = T(GAP_ONE_DAY, start=start) if window == 1 else T(GAP, days=window, start=start)
        return gap, window < search_plan.MAX_WINDOW_DAYS and closes
    fresh = [portal for portal in starts if portal not in searched and portal not in problems]
    # #578: a portal that searched and stopped early says no date in its warning line, so this line says it
    late = {portal: start for portal, start in starts.items()
            if start < last_day and ((portal in searched and portal not in problems) or portal in problems - errors)}
    new = _first_time(fresh, window) if fresh else ""
    behind = catching_up(late)
    return (T(BOTH, nachholen=behind, neu=new) if behind and new else behind or new), False


def _first_time(fresh: list[str], window: int) -> str:
    names = _names(fresh)
    if len(fresh) == 1:
        return T(NEW_ONE_ONE_DAY, names=names) if window == 1 else T(NEW_ONE, names=names, days=window)
    return T(NEW_MANY_ONE_DAY, names=names) if window == 1 else T(NEW_MANY, names=names, days=window)


def _after_problem(portal: str, starts: dict, success: dict, window: int) -> str:
    """Its last success, or the whole window when that lies further back or there was none."""
    last = _date(success.get(portal))
    if last is None or last < starts[portal]:
        return T(AFTER_PROBLEM_ONE_DAY) if window == 1 else T(AFTER_PROBLEM_WINDOW, days=window)
    return T(AFTER_PROBLEM, start=swiss(starts[portal]))


def _portal_rows(starts: dict, searched: dict, problems: set, today: datetime.date) -> list[dict]:
    return [{"portal": portal, "zuletzt": when(searched.get(portal), today), "ab": swiss(start), "problem": portal in problems}
            for portal, start in starts.items()]


def _dates(last_run: dict | None, field: str) -> dict[str, str]:
    found = (last_run or {}).get(field)
    return {str(k): str(v) for k, v in found.items() if _date(v)} if isinstance(found, dict) else {}


def _success(last_run: dict | None) -> dict[str, str]:
    return _dates(last_run, "erfolgreich_am")


def _searched(last_run: dict | None, success: dict[str, str]) -> dict[str, str]:
    """Portal → day of its last run without a failure (#577); a run stored before that has only its successes."""
    stored = _dates(last_run, "gesucht_am")
    return {**success, **{portal: day for portal, day in stored.items() if day >= success.get(portal, day)}}


def display(kind: str, window: int, portals: tuple[str, ...], last_run: dict | None, today: datetime.date) -> dict:
    """{zeitfenster, letzte, zeile, zeitfenster_aendern, nachholen: {portal: sentence}, portale: [rows for the settings]}."""
    shown = {"zeitfenster": window, "letzte": "", "zeile": "", "zeitfenster_aendern": False, "nachholen": {}, "portale": []}
    dated = tuple(portal for portal in portals if portal in search_plan.PORTALS)
    if kind == search_plan.KIND_APPRENTICESHIP or not dated:
        return shown
    last_run = last_run if isinstance(last_run, dict) else None
    success = _success(last_run)
    searched = _searched(last_run, success)
    starts = _starts(window, dated, success, today)
    problems = _problems(last_run or {}) & set(dated)
    shown = {**shown, "portale": _portal_rows(starts, searched, problems, today)}
    last_day = _date((last_run or {}).get("datum"))
    if last_run is None or last_day is None or last_day > today:
        first = T(FIRST_ONE_DAY) if window == 1 else T(FIRST, days=window)
        return {**shown, "zeile": first if last_run is None else ""}
    errors = _not_searched(last_run) & problems
    line, change = _second_line(window, last_day, starts, searched, problems, errors, today)
    # #556: the catch-up sentence only where a search failed; counted notes alone leave ads for later, nothing failed.
    # #578: and only on an error line; a portal that searched catches up anyway, and an older run has no mark
    failed = {name for name, portal in (last_run.get("portale") or {}).items()
              if isinstance(portal, dict) and run_notes.search_failed(portal)}
    behind = {portal: _after_problem(portal, starts, success, window) for portal in dated if portal in errors & failed}
    return {**shown, "letzte": when(last_day.isoformat(), today), "zeile": line, "zeitfenster_aendern": change,
            "nachholen": behind}
