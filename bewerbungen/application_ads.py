"""An ad the register knows by its link tells its twins which application they belong to (#517).

jobs.ch and jobscout24 publish one ad under one id, and job-room may carry the same job under a link of its own. A
stored hit that is still new and carries, in its link or in `weitere`, the ad of an application belongs to that
application, as «Merken» would have made it (`claimed`). When the screening meets such an ad, its twin takes the link;
with no twin stored yet, the ad is kept as a taken-over hit, so that a twin coming later joins it instead of being
offered as new (`screened`). Every application counts, closed ones too (Absage, Zusage, Verworfen, Zurückgezogen), as
G140 and `known_jobs.in_register` count every register entry as known: their twins are never offered as new, so
«Merken» never makes a second application for them, and the application keeps its stage, for nothing here writes it.
"""
import dataclasses
import datetime

import hits
import known_jobs
import reposts

NEW, TAKEN_OVER = "neu", "uebernommen"
APPLICATION = "bewerbung_id"


def links_of(entry: dict) -> set[str]:
    """The comparable links of an application's ads: its own link and those of its reposts."""
    return {hits.comparable_link(link, any_fragment=True) for link in (entry.get("link"), *reposts.links(entry)) if link}


def owners(register: list[dict]) -> dict[str, str]:
    """Comparable link → id of the application, open or closed, whose ad it is: its own link and those of its reposts."""
    return {link: entry["id"] for entry in register for link in links_of(entry)}


def _belonging(hit: dict, owner: str, today: datetime.date) -> dict:
    return hits.decision_dated(hit, {**hit, "zustand": TAKEN_OVER, APPLICATION: owner}, lambda: today)


def _owner_of(hit: dict, by_link: dict[str, str]) -> str | None:
    links = (hit["link"], *(other["link"] for other in hit.get("weitere", [])))
    return next((by_link[found] for found in (hits.comparable_link(link, any_fragment=True) for link in links)
                 if found in by_link), None)


def claimed(stored: list[dict], wanted: str, by_link: dict[str, str], today: datetime.date) -> list[dict]:
    """The stored hits with hit `wanted` belonging to its application, when it is new and carries one's ad."""
    def claim(hit: dict) -> dict:
        owner = _owner_of(hit, by_link) if hit["id"] == wanted and hit.get("zustand") == NEW else None
        return hit if owner is None else _belonging(hit, owner, today)
    return [claim(hit) for hit in stored]


def screened(seen: "known_jobs.Screening", hit: dict, by_link: dict[str, str],
             today: datetime.date) -> "known_jobs.Screening":
    """The screening after an ad it knows as an application's: its twin takes the link and belongs to the
    application while new; without a twin the ad is stored as taken over, unless a stored hit carries its link."""
    owner = by_link[hits.comparable_link(hit["link"], any_fragment=True)]
    twin = hits._find_twin(hit, seen.stored)
    if twin is None:
        if hits.comparable_link(hit["link"], any_fragment=True) in known_jobs.known_links([], seen.stored):
            return seen
        record = {name: value for name, value in hit.items() if name != "text"}
        entry = {"id": hits.hit_id(hit), **record, "gefunden_am": today.isoformat(), "zustand": NEW}
        return dataclasses.replace(seen, stored=[*seen.stored, _belonging(entry, owner, today)], changed=True)
    linked = hits._with_link(seen.stored, twin, hit, today) or seen.stored
    stored = claimed(linked, twin["id"], by_link, today)
    return seen if stored == seen.stored else dataclasses.replace(seen, stored=stored, changed=True)
