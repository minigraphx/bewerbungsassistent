"""What Suche einstellen says about the «Nur» lines under Keywords (G105, #376); the limits themselves are read by
`search_plan`."""
import search_plan
from ui_message import T

UNKNOWN_LIMIT = ("Die Zeile „{label}: …“ nennt ein Portal, das die App nicht kennt. Die Begriffe darin sucht sie darum "
                 "auf allen Portalen.")
LIMIT_OFF = "„{term}“ sucht nur auf {portals}, und {portals} ist ausgeschaltet. Der Begriff läuft darum in keiner Suche."
LIMITS_OFF = ("„{term}“ sucht nur auf {portals}, und diese Portale sind ausgeschaltet. Der Begriff läuft darum in "
              "keiner Suche.")


def _named(portals: tuple[str, ...]) -> str:
    """By the names the page uses (#553), «Job-Room»; the entries keep the keys."""
    names = [search_plan.portal_name(portal) for portal in portals]
    return names[0] if len(names) == 1 else T("{namen} und {letzter}", namen=", ".join(names[:-1]), letzter=names[-1])


def notes(plan: search_plan.SearchPlan, switched_off: list[str] | None) -> dict:
    """Per limited term its portals, which of them are switched off and whether all are, and a notice for each line
    naming an unknown portal and each term that runs in no search."""
    on = search_plan.chosen(plan, switched_off).portals
    terms = [_limit_entry(term, portals, on) for term, portals in plan.portal_limits]
    off = [_all_off(entry["begriff"], tuple(entry["portale"])) for entry in terms if entry["aus"]]
    return {"begriffe": terms, "hinweise": [*(T(UNKNOWN_LIMIT, label=label) for label in plan.unknown_limits), *off]}


def _all_off(term: str, portals: tuple[str, ...]) -> T:
    """One portal or several: two catalog keys, so every language gets its singular."""
    if len(portals) == 1:
        return T(LIMIT_OFF, term=term, portals=_named(portals))
    return T(LIMITS_OFF, term=term, portals=_named(portals))


def _limit_entry(term: str, portals: tuple[str, ...], on: tuple[str, ...]) -> dict:
    off = [portal for portal in portals if portal not in on]
    return {"begriff": term, "portale": list(portals), "aus": len(off) == len(portals), "ausgeschaltet": off}
