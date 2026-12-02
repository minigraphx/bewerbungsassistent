"""jobscout24 by canton (#462): the rebuilt site has no postcode search, so without a chosen region the plan gives it
the canton of each postcode it used before, each canton once, in one search per term; with regions, their cantons.

Postcodes are public ones from swisstopo's list; everything else is invented.
"""
import datetime

import hits
import search_plan
import search_stages

TERMS = "Kursplaner, Lernbegleiter, Datenpfleger, Ablagehelfer"


def profile(postcodes: str = "", regions: str = "") -> str:
    lines = "".join(line for line in (f"- PLZ (jobscout24): {postcodes}\n" if postcodes else "",
                                      f"- Regionen (jobscout24): {regions}\n" if regions else ""))
    return f"""# Suchprofil

## Region
- Kantone (job-room): BE
- Orte (jobs.ch): Nordstadt
{lines}
## Keywords
- Kernliste: {TERMS}
"""


def size(text: str, postal_code: str | None = None) -> dict:
    return search_stages.size(search_plan.parse(text, postal_code).as_dict())


def test_without_a_region_jobscout24_searches_the_canton_of_each_postcode_once():
    plan = search_plan.parse(profile("3600, 3011, 4500"))
    assert plan.jobscout24_cantons == ("BE", "SO")
    assert plan.as_dict()["kantone_jobscout24"] == ["BE", "SO"]
    assert size(profile("3600, 3011, 4500"))["pro_portal"]["jobscout24"] == 4, "one search per term"


def test_without_postcodes_of_its_own_the_postcode_from_meine_angaben_counts():
    assert search_plan.parse(profile(), "4500").jobscout24_cantons == ("SO",)
    assert search_plan.parse(profile("3600"), "4500").jobscout24_cantons == ("BE",)


def test_a_po_box_postcode_searches_the_canton_of_its_neighbours_without_a_hint():
    plan = search_plan.parse(profile("3000, 8000"))
    assert plan.jobscout24_cantons == ("BE", "ZH")
    assert not [hint for hint in plan.hints if hint.startswith("jobscout24:")]


def test_a_postcode_with_the_country_prefix_counts_in_the_postcode_line_and_in_meine_angaben():
    # #464
    plan = search_plan.parse(profile("CH-3600, CH 4500"))
    assert plan.jobscout24_cantons == ("BE", "SO")
    assert not [hint for hint in plan.hints if hint.startswith("jobscout24:")]
    assert search_plan.parse(profile(), "CH-4500").jobscout24_cantons == ("SO",)


def test_an_invented_postcode_is_named_even_where_its_neighbours_share_a_canton():
    # #464: 3094 is in no list; only postcodes ending in 00 take their neighbours' canton
    plan = search_plan.parse(profile("3600, 3094"))
    assert plan.jobscout24_cantons == ("BE",)
    assert [hint for hint in plan.hints if hint.startswith("jobscout24: Zur PLZ 3094 kennt die App keinen Kanton")]
    assert list(plan.jobscout24_problems) == [hint for hint in plan.hints if "3094" in hint]


def test_a_postcode_without_canton_is_named_and_not_searched_as_all_of_switzerland():
    plan = search_plan.parse(profile("3600, 9990"))
    assert plan.jobscout24_cantons == ("BE",)
    assert [hint for hint in plan.hints if "9990" in hint and hint.startswith("jobscout24:")]
    guide_example = "jobscout24: Zur PLZ 9999 kennt die App keinen Kanton und sucht darum nicht dort."
    assert any(hint.startswith(guide_example) for hint in search_plan.parse(profile("9999")).hints)
    alone = search_plan.parse(profile("9990"))
    assert alone.jobscout24_cantons == ()
    assert any("9990" in hint for hint in alone.hints)
    assert size(profile("9990"))["pro_portal"]["jobscout24"] == 0
    assert size(profile("9990").replace("- Kernliste", "- Nischen: Nische1\n- Kernliste"))["pro_portal"]["jobscout24"] == 0


def test_the_plan_gives_the_extension_each_unknown_postcode_as_a_problem_of_jobscout24():
    hint = next(h for h in search_plan.parse(profile("9990")).hints if h.startswith("jobscout24:"))
    assert search_plan.parse(profile("9990")).as_dict()["probleme_jobscout24"] == [hint]
    assert search_plan.parse(profile("3600, 9990")).as_dict()["probleme_jobscout24"] == [hint]
    assert search_plan.parse(profile("3600")).as_dict()["probleme_jobscout24"] == []
    assert search_plan.parse(profile("9990", "Region Bern (BE/FR/SO)")).as_dict()["probleme_jobscout24"] == []
    off = search_plan.chosen(search_plan.parse(profile("9990")), ["jobscout24"])
    assert off.as_dict()["probleme_jobscout24"] == []


def test_a_jobscout24_run_with_unknown_postcodes_is_no_success_so_the_window_stays(tmp_path):
    store = hits.Hits(tmp_path)
    day = datetime.date(2026, 11, 9)
    store.save_run({"portale": {"jobscout24": {"treffer": 0, "neu": 0, "problem": ""}}}, day)
    problem = str(search_plan.parse(profile("9990")).as_dict()["probleme_jobscout24"][0])  # back as JSON text
    store.save_run({"portale": {"jobscout24": {"treffer": 0, "neu": 0, "problem": problem}}}, day + datetime.timedelta(days=3))
    assert store.last_success() == {"jobscout24": day.isoformat()}


def test_the_hint_on_an_unknown_postcode_goes_when_jobscout24_is_off():
    plan = search_plan.chosen(search_plan.parse(profile("9990")), ["jobscout24"])
    assert not [hint for hint in plan.hints if "9990" in hint]


def test_with_regions_the_cantons_come_from_the_regions_and_the_postcodes_rest():
    plan = search_plan.parse(profile("9990", "Region Bern (BE/FR/SO), Mittelland (AG/BE/SO)"))
    assert plan.jobscout24_cantons == ("BE", "FR", "SO", "AG")
    assert not [hint for hint in plan.hints if "9990" in hint]
    assert search_plan.parse(profile("3600", "Region Bern (BE/FR/SO), Homeoffice / Remote")).jobscout24_cantons == ()


def test_a_canton_search_reads_the_pages_of_a_region_search():
    by_canton = search_stages.pages_per_portal(search_plan.parse(profile("3600")).as_dict())
    by_region = search_stages.pages_per_portal(search_plan.parse(profile(regions="Region Bern (BE/FR/SO)")).as_dict())
    assert by_canton["jobscout24"] == by_region["jobscout24"] == 4 * search_plan.MAX_REGION_PAGES


def test_without_postcode_and_region_jobscout24_still_searches_all_of_switzerland():
    plan = search_plan.parse(profile())
    assert plan.jobscout24_cantons == ()
    assert size(profile())["pro_portal"]["jobscout24"] == 4
