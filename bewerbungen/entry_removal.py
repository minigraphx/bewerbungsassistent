"""Which applications can be deleted, and where their hit goes then (#516, G148).

An application counts as sent once it has a date of applying, a recorded dispatch or an entry in the Job-Room, or a
stage that only comes after sending; such an application counts as a job search effort and stays. The same rule is in
`seiten/loeschen-logik.js`; `tests/sent_cases.json` keeps both alike.
"""
import datetime

from hits import DECIDED, comparable_link

SENT_STAGES = ("Beworben", "Gespräch", "Absage", "Zusage")
SET_ASIDE = "archiviert"  # «Nicht jetzt» (G142): no exclusion is learned from it, unlike «Passt nicht»


def is_sent(entry: dict) -> bool:
    return bool(entry.get("beworben_am") or entry.get("versand") or entry.get("rav_eingetragen_am")) \
        or entry.get("status") in SENT_STAGES


def _links(hit: dict) -> set[str]:
    found = (hit.get("link"), *(other.get("link") for other in hit.get("weitere") or [] if isinstance(other, dict)))
    return {comparable_link(link, any_fragment=True) for link in found if isinstance(link, str) and link}


def _job_key(hit: dict) -> str:
    return f"{hit.get('portal')}:{hit.get('portal_id')}"


def other_entry_for(hit: dict, removed_id: str, entries: list[dict], all_hits: list[dict]) -> str | None:
    """Another application for the same job: one with the same link, or one another hit with the same portal and
    portal_id, or a link in common, was taken into."""
    links = _links(hit)
    others = [entry for entry in entries if entry["id"] != removed_id]
    for entry in others:
        if entry.get("link") and comparable_link(entry["link"], any_fragment=True) in links:
            return entry["id"]
    known = {entry["id"] for entry in others}
    for other in all_hits:
        if other["id"] != hit["id"] and other.get("bewerbung_id") in known \
                and (_job_key(other) == _job_key(hit) or _links(other) & links):
            return other["bewerbung_id"]
    return None


def relinked(hit: dict, removed_id: str, entries: list[dict], all_hits: list[dict], today: datetime.date) -> dict:
    """The hit after its application is gone: linked to the other application for the job, else set aside under
    «Nicht jetzt» with today as the day of the decision, never back under «Neu»."""
    other = other_entry_for(hit, removed_id, entries, all_hits)
    if other is not None:
        return {**hit, "bewerbung_id": other}
    rest = {name: value for name, value in hit.items() if name != "bewerbung_id"}
    return {**rest, "zustand": SET_ASIDE, DECIDED: today.isoformat()}
