"""jobs.ch and jobscout24 publish one ad under one ad id (#517): the same id on both portals is one job.

Only invented companies and ids.
"""
import datetime

import pytest

import apply
import hits
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_routes_page import rated  # noqa: F401  (rated is a fixture)
from test_routes_search import listing, search  # noqa: F401  (search is a fixture)

TODAY = datetime.date(2026, 12, 6)
AD_ID = "5170a1b2-0000-4000-8000-000000000517"
OTHER_ID = "5170a1b2-0000-4000-8000-000000000999"
TEXT = "Wir suchen eine Person für Datenpipelines und Modelle. " * 6


def jobs_ch(ad_id: str = AD_ID, language: str = "de/stellenangebote") -> str:
    return f"https://www.jobs.ch/{language}/detail/{ad_id}/"


def jobscout24(ad_id: str = AD_ID) -> str:
    return f"https://www.jobscout24.ch/de/job/{ad_id}/"


def hit(portal: str, link: str, portal_id: str = AD_ID, **fields) -> dict:
    base = {"portal": portal, "portal_id": portal_id, "stelle": "Data Engineer (80-100%)", "firma": "Muster Daten AG",
            "ort": "Bern", "link": link, "alter_tage": 1, "text": TEXT}
    return {**base, **fields}


def sent_application(status: str = "Beworben", **fields) -> dict:
    """Sent from jobscout24, under a title and a company name the other portal writes differently."""
    base = {"id": "muster-daten-datenspezialist", "firma": "Muster Daten Schweiz AG", "firma_schluessel": "muster-daten-schweiz",
            "stelle": "Datenspezialist:in", "ort": "Bern", "portal": "jobscout24", "link": jobscout24(), "status": status}
    return {**base, **fields}


@pytest.mark.parametrize("link", [jobs_ch(), jobs_ch().rstrip("/"), jobs_ch(language="fr/offres-emplois"),
                                  jobs_ch() + "?utm_source=alert"])
def test_a_jobs_ch_and_a_jobscout24_link_with_one_ad_id_compare_the_same(link):
    assert hits.comparable_link(link, any_fragment=True) == hits.comparable_link(jobscout24(), any_fragment=True)
    assert hits.comparable_link(link) == hits.comparable_link(jobscout24())


def test_another_ad_id_stays_another_ad():
    assert hits.comparable_link(jobs_ch(OTHER_ID)) != hits.comparable_link(jobscout24())
    assert hits.comparable_link("https://www.jobs.ch/de/stellenangebote/") != hits.comparable_link("https://www.jobscout24.ch/de/job/")


def test_the_screening_knows_the_jobs_ch_ad_of_a_jobscout24_application(tmp_path):
    screened = hits.Hits(tmp_path).screen([hit("jobs.ch", jobs_ch())], (), 45, [sent_application()], today=TODAY)

    assert (screened["holen"], screened["bekannt"]) == ([], 1)


def test_the_screening_fetches_a_jobs_ch_ad_with_another_id(tmp_path):
    other = hit("jobs.ch", jobs_ch(OTHER_ID), OTHER_ID, stelle="Buchhalter:in", firma="Beispiel Treuhand AG")

    screened = hits.Hits(tmp_path).screen([other], (), 45, [sent_application()], today=TODAY)

    assert screened["holen"] == [f"jobs.ch:{OTHER_ID}"]


def test_the_jobs_ch_ad_joins_the_stored_jobscout24_hit_whatever_its_name(tmp_path):
    store = hits.Hits(tmp_path)
    store.add([hit("jobscout24", jobscout24(), firma="Muster Daten Schweiz AG", stelle="Datenspezialist:in")], [], TODAY)

    result = store.add([hit("jobs.ch", jobs_ch())], [], TODAY)

    assert (result["neu"], result["zusammengefuehrt"]) == (0, 1)
    [job] = store.all()
    assert [other["link"] for other in job["weitere"]] == [jobs_ch()]


def test_another_id_on_the_other_portal_stays_a_hit_of_its_own(tmp_path):
    store = hits.Hits(tmp_path)
    store.add([hit("jobscout24", jobscout24(), firma="Muster Daten Schweiz AG", stelle="Datenspezialist:in")], [], TODAY)

    assert store.add([hit("jobs.ch", jobs_ch(OTHER_ID), OTHER_ID)], [], TODAY)["neu"] == 1


def saved_from_jobscout24(s) -> dict:
    fields = {k: v for k, v in sent_application().items() if k not in ("id", "firma", "stelle")}
    return s.kontext.register().neu(firma="Muster Daten Schweiz AG", stelle="Datenspezialist:in", **fields)


def job_room_hit_with_jobs_ch_twin(s) -> str:
    """A hit from job-room whose twin from jobs.ch went into `weitere`, as in the case of #517."""
    room = hit("job-room", "https://www.job-room.ch/job-search/5170aaaa-0000-4000-8000-000000000001", "room-517")
    assert post(s, "/api/suche/treffer", {"treffer": [room, hit("jobs.ch", jobs_ch())]})[0] == 200
    [found] = listing(s)["treffer"]
    assert [other["link"] for other in found["weitere"]] == [jobs_ch()]
    return found["id"]


def application_ids(s) -> list[str]:
    return [b["id"] for b in s.kontext.register().alle()]


def test_merken_never_adds_a_second_application_for_the_same_ad(search):  # noqa: F811
    entry = saved_from_jobscout24(search)
    before = application_ids(search)
    hit_id = job_room_hit_with_jobs_ch_twin(search)

    status, taken = post(search, "/api/suche/uebernehmen", {}, id=hit_id)

    assert status == 200 and taken["bewerbung_id"] == entry["id"]
    assert application_ids(search) == before


def test_saving_from_a_grade_on_never_adds_a_second_application_for_the_same_ad(search):  # noqa: F811
    entry = saved_from_jobscout24(search)
    before = application_ids(search)
    hit_id = job_room_hit_with_jobs_ch_twin(search)
    hits.Hits(search.kontext.daten).update(hit_id, bewertung={"note": 5, "zusammenfassung": "Passt"})

    status, answer = post(search, "/api/suche/ab-note", {"note": 4, "ids": [hit_id]})

    assert status == 200 and answer["gemerkt"] == [hit_id]
    assert application_ids(search) == before
    assert hits.Hits(search.kontext.daten).get(hit_id)["bewerbung_id"] == entry["id"]


def test_the_page_of_the_jobs_ch_ad_finds_the_jobscout24_application(rated):  # noqa: F811
    s, _ = rated
    entry = saved_from_jobscout24(s)
    page = {"stelle": "Data Engineer (80-100%)", "firma": "Muster Daten AG", "ort": "Bern", "link": jobs_ch(), "text": TEXT}

    answer = post(s, "/api/seite/pruefen", page)[1]

    assert answer["vorhanden"]["id"] == entry["id"]


def test_a_stored_key_that_differs_from_the_company_name_still_counts_as_that_company():
    # An older entry keeps the key of an older rule; the same company written another way shares it
    older = sent_application(id="alt", firma="Muster Daten AG", firma_schluessel="muster-daten", status="Beworben")
    newer = sent_application(id="neu", firma="Muster Daten Schweiz AG", firma_schluessel="muster-daten", status="Gemerkt")

    found = apply.duplicates([older, newer], [newer])

    assert [(twice["id"], twice["stelle"]) for twice in found] == [("neu", older["stelle"])]


def test_another_company_with_another_key_is_no_duplicate():
    older = sent_application(id="alt", firma="Beispiel Treuhand AG", firma_schluessel="beispiel-treuhand", status="Beworben")
    newer = sent_application(id="neu", firma="Muster Daten Schweiz AG", firma_schluessel="muster-daten-schweiz", status="Gemerkt")

    assert apply.duplicates([older, newer], [newer]) == []
