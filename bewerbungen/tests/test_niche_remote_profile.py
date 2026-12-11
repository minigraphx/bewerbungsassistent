"""The default for remote niche hits outside the region follows the profile's «Remote:» line (G153, #602, extends
G111 and G125): «Remote: ja» keeps them, «Remote: nein» screens them out, and without the line they stay as before. The
person's own choice on Suche einstellen («aussortieren» or «behalten») still wins. With «Remote: ja» the rating takes no
points off for the place of such a job. The profile is the invented template, as in test_niche_region.py.
"""
import json

import pytest

import hits  # noqa: F401  (before niche_region, which hits imports while it loads)
import niche_region
import search_frame
import search_plan
from ai import prompts, tasks
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_niche_region import TITLE, TODAY, hit, profile, store  # noqa: F401  (store is a fixture)
from test_routes_search import search  # noqa: F401  (search is a fixture)

REMOTE_LINE = "- Remote: ja\n"
NICHE_LINE = "- Nischen mit Remote ausserhalb der Region: {}\n"
REASON = "ausserhalb der Region, kein Remote"
REASON_OFF = "ausserhalb der Region"
REMOTE_AD = "Die Stelle ist 100 % remote."
REMOTE_LINES = {"ja": REMOTE_LINE, "nein": "- Remote: nein\n", "fehlt": ""}


def written(remote: str, chosen: str | None = None) -> str:
    """The template with this «Remote:» line, and the own choice directly under it."""
    base = profile()
    assert REMOTE_LINE in base
    return base.replace(REMOTE_LINE, REMOTE_LINES[remote] + (NICHE_LINE.format(chosen) if chosen else ""), 1)


def region_of(text: str) -> niche_region.Region:
    return niche_region.of_plan(search_plan.parse(text))


# Remote: ja, nein and missing, each with and without an own choice

@pytest.mark.parametrize(("remote", "chosen", "kept"), [
    ("ja", None, True), ("ja", "aussortieren", False), ("ja", "behalten", True),
    ("nein", None, False), ("nein", "aussortieren", False), ("nein", "behalten", True),
    ("fehlt", None, True), ("fehlt", "aussortieren", False), ("fehlt", "behalten", True)])
def test_the_profile_sets_the_default_and_an_own_choice_wins(remote, chosen, kept):
    text = written(remote, chosen)
    plan = search_plan.parse(text)

    assert plan.niche_remote_kept is kept
    assert plan.niche_remote.chosen is (None if chosen is None else chosen == "behalten")
    assert search_frame.values(text)[search_frame.NICHE_REMOTE] is kept
    assert region_of(text).remote_keeps is kept


@pytest.mark.parametrize(("value", "said"), [("ja", "ja"), ("Ja, gerne", "ja"), ("teilweise", "ja"), ("nein", "nein"),
                                             ("Nein, nur vor Ort", "nein"), ("no", "nein"), ("keine", "nein"),
                                             ("", "")])
def test_what_a_remote_line_says(value, said):
    assert search_plan.remote_said(value) == said


def test_with_remote_nein_a_remote_ad_outside_is_screened_out_with_the_reason_kein_remote(store):
    outside = []

    result = store.add([hit(1, "Lugano", text=REMOTE_AD)], [], TODAY, region=region_of(written("nein")),
                       on_outside=outside.append)

    assert (result["neu"], result["ausserhalb_region"]) == (0, 1) and len(outside) == 1
    assert region_of(written("nein")).reason == REASON
    assert region_of(written("ja", "aussortieren")).reason == REASON_OFF


@pytest.mark.parametrize("remote", ["ja", "fehlt"])
def test_where_the_profile_allows_remote_a_remote_ad_outside_stays(store, remote):
    assert store.add([hit(2, "Lugano", text=REMOTE_AD)], [], TODAY, region=region_of(written(remote)))["neu"] == 1


def test_the_fingerprint_says_remote_did_not_count_whatever_the_cause():
    by_profile, by_choice = region_of(written("nein")), region_of(written("ja", "aussortieren"))
    kept = region_of(written("ja"))

    assert niche_region.REMOTE_OFF in by_profile.fingerprint()
    assert by_profile.fingerprint() == by_choice.fingerprint()
    assert niche_region.REMOTE_OFF not in kept.fingerprint()
    assert region_of(written("nein", "behalten")).fingerprint() == kept.fingerprint()
    # a link kept out while remote did not count is asked again once it counts
    assert not kept.screened_by(by_profile.fingerprint())


def test_a_link_kept_out_by_remote_nein_is_counted_again_without_loading(store):
    region = region_of(written("nein"))
    store.add([hit(3, "Lugano", text=REMOTE_AD)], [], TODAY, region=region)

    again = store.screen([hit(3, "Lugano", title="Remote EdTech Lead")], (), 45, [], region=region)

    assert (again["holen"], again["gefiltert"]) == ([], [{"stelle": "Remote EdTech Lead", "grund": REASON}])


# Writing the switch

@pytest.mark.parametrize(("remote", "value", "line"), [
    ("ja", True, None), ("ja", False, "aussortieren"), ("fehlt", True, None), ("fehlt", False, "aussortieren"),
    ("nein", True, "behalten"), ("nein", False, "aussortieren")])
def test_the_switch_writes_its_line_only_where_it_is_an_own_choice(remote, value, line):
    text = search_frame.with_values(written(remote), {search_frame.NICHE_REMOTE: value})

    assert search_frame.raw_value(text, search_frame.NICHE_REMOTE) == (line or "")
    assert search_plan.parse(text).niche_remote_kept is value


@pytest.mark.parametrize("chosen", ["aussortieren", "behalten"])
def test_none_goes_back_to_the_profile(chosen):
    text = search_frame.with_values(written("nein", chosen), {search_frame.NICHE_REMOTE: None})

    assert search_frame.raw_value(text, search_frame.NICHE_REMOTE) == ""
    assert search_plan.parse(text).niche_remote == search_plan.NicheRemote(search_plan.REMOTE_NO, None)


def test_the_list_tells_the_page_the_profile_and_the_own_choice(search):  # noqa: F811
    path = search.kontext.daten / "suchprofil.md"
    path.write_text(written("nein", "aussortieren"), encoding="utf-8")
    region = json.loads(get(search, "/api/suche/liste")[2])["region"]
    assert (region["nischen_remote"], region["nischen_remote_profil"], region["nischen_remote_gewaehlt"]) == (False, "nein", True)

    status, _ = post(search, "/api/suche/rahmen", {"nischen_remote": None})
    region = json.loads(get(search, "/api/suche/liste")[2])["region"]

    assert status == 200
    assert (region["nischen_remote"], region["nischen_remote_profil"], region["nischen_remote_gewaehlt"]) == (False, "nein", False)


# The rating

def test_with_remote_ja_the_rating_takes_nothing_off_for_the_place_of_a_remote_job():
    allowed = tasks.Material({}, "", written("ja"), "", "")

    assert allowed.remote_allowed
    assert prompts.rate_instructions(False, "de", allowed.remote_allowed) == prompts.RATE_PACKAGE + prompts.REMOTE_ALLOWED
    assert prompts.rate_single(False, True) == prompts.RATE + prompts.REMOTE_ALLOWED
    assert "Remote: ja" in prompts.REMOTE_ALLOWED and "nichts ab" in prompts.REMOTE_ALLOWED


@pytest.mark.parametrize("remote", ["nein", "fehlt"])
def test_otherwise_the_rating_stays_as_it_was(remote):
    material = tasks.Material({}, "", written(remote), "", "")

    assert not material.remote_allowed
    assert prompts.rate_instructions(False, "de", material.remote_allowed) == prompts.RATE_PACKAGE
    assert prompts.rate_single(False, material.remote_allowed) == prompts.RATE


def test_an_apprenticeship_has_no_remote_line():
    assert prompts.rate_instructions(True, "de", True) == prompts.RATE_PACKAGE_APPRENTICESHIP
    assert prompts.rate_single(True, True) == prompts.RATE_APPRENTICESHIP
