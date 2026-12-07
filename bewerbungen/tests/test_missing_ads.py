"""Missing ad texts at the start of the app (G37, G38, #275): what the extension may load, what it hands back,
and what the app names with reason and way. All data is invented."""
import json
import logging
import shutil

import pytest

import missing_ads
import routes_ai
import ui_texts
import unterlagen
from hits import ad_with_details
from test_ai_tasks import VORLAGEN
from test_app import get, post, server  # noqa: F401  (server is a fixture)

HOLEN, TEXTE = "/api/inserate/holen", "/api/inserate/texte"
HIT = {"portal": "jobs.ch", "portal_id": "abc-1", "stelle": "Python Developer", "firma": "Muster GmbH", "ort": "Bern",
       "link": "https://www.jobs.ch/de/stellenangebote/detail/abc-1/", "text": ""}
JOBROOM = "https://www.job-room.ch/job-search/0f1e2d3c-aaaa-bbbb-cccc-123456789abc"
LINKEDIN = "https://www.linkedin.com/jobs/view/123456"


@pytest.fixture
def k(server, monkeypatch):  # noqa: F811
    shutil.copy(VORLAGEN / "suchprofil.md", server.kontext.daten / "suchprofil.md")

    def no_ai(*args, **kwargs):
        raise AssertionError("nothing about missing ad texts goes to the AI")

    monkeypatch.setattr(routes_ai, "new_client", no_ai)
    return server


def saved(s, firma, link, status="Gemerkt", ad=None):
    entry = s.kontext.register().neu(firma=firma, stelle="Data Analyst", link=link, status=status)
    if ad is not None:
        folder = unterlagen.bewerbungsordner(s.kontext.daten, entry["id"])
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "stelle.md").write_text(ad, encoding="utf-8")
    return entry


def ad_of(s, entry_id):
    path = unterlagen.bewerbungsordner(s.kontext.daten, entry_id) / "stelle.md"
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def details(s, entry_id):
    return json.loads(get(s, "/api/bewerbung", id=entry_id)[2])


def test_only_the_head_of_an_ad_is_no_ad_text():
    head = ad_with_details({"stelle": "Data Analyst", "firma": "Muster AG", "link": JOBROOM}, "")
    assert missing_ads.has_ad(head) is False
    assert missing_ads.has_ad("") is False
    assert missing_ads.has_ad(ad_with_details({"stelle": "Data Analyst"}, "Wir suchen Verstärkung.")) is True
    assert missing_ads.has_ad("Stelle: Data Analyst\nWir suchen Verstärkung.") is True


def test_the_app_hands_out_jobs_without_text_on_portals_that_allow_loading(k):
    assert post(k, "/api/suche/treffer", {"treffer": [HIT, {**HIT, "portal_id": "abc-2", "link": HIT["link"] + "2", "text": "Da."}]})[0] == 200
    from_portal = saved(k, "Muster AG", JOBROOM)
    head_only = saved(k, "Beispiel GmbH", "https://www.jobscout24.ch/de/job/77/", status="Bewerben",
                      ad=ad_with_details({"stelle": "Data Analyst", "firma": "Beispiel GmbH"}, ""))
    saved(k, "Fantasie AG", LINKEDIN)
    saved(k, "Gesendet AG", "https://www.ictjobs.ch/job/9", status="Beworben")
    saved(k, "Mit Text AG", "https://www.ictjobs.ch/job/10", ad="Ein ganzes Inserat.")

    status, answer = post(k, HOLEN, {})

    assert status == 200
    handed = {(job["art"], job["portal"], job["portal_id"]) for job in answer["laden"]}
    assert handed == {("treffer", "jobs.ch", "abc-1"), ("bewerbung", "job-room", "0f1e2d3c-aaaa-bbbb-cccc-123456789abc"),
                      ("bewerbung", "jobscout24", "")}
    assert {job["id"] for job in answer["laden"] if job["art"] == "bewerbung"} == {from_portal["id"], head_only["id"]}
    assert post(k, HOLEN, {})[1]["laden"] == [], "once per start of the app"


def test_fetched_texts_land_in_the_hit_and_the_saved_job(k):
    post(k, "/api/suche/treffer", {"treffer": [HIT]})
    entry = saved(k, "Muster AG", JOBROOM)
    handed = post(k, HOLEN, {})[1]["laden"]
    hit_id = next(job["id"] for job in handed if job["art"] == "treffer")

    status, answer = post(k, TEXTE, {"texte": [{"art": "treffer", "id": hit_id, "text": "Python und SQL."},
                                               {"art": "bewerbung", "id": entry["id"], "text": "Daten auswerten."}]})

    assert (status, answer["gespeichert"]) == (200, 2)
    assert json.loads(get(k, "/api/suche/text", id=hit_id)[2])["text"] == "Python und SQL."
    listed = json.loads(get(k, "/api/suche/liste")[2])["treffer"][0]
    assert listed["ohne_text"] is False and listed.get("text_fehlt") is None
    ad = ad_of(k, entry["id"])
    assert ad.startswith("Stelle: Data Analyst\nFirma: Muster AG") and ad.endswith("Daten auswerten.")
    assert details(k, entry["id"])["text_fehlt"] is None, "the pass over saved jobs shows the fetched text (G38)"


def test_only_handed_out_jobs_take_a_text_and_a_text_never_replaces_one(k):
    entry = saved(k, "Muster AG", JOBROOM)
    other = saved(k, "Fantasie AG", LINKEDIN)
    post(k, HOLEN, {})

    answer = post(k, TEXTE, {"texte": [{"art": "bewerbung", "id": other["id"], "text": "Untergeschoben."}]})[1]
    assert answer["gespeichert"] == 0 and ad_of(k, other["id"]) == ""

    (unterlagen.bewerbungsordner(k.kontext.daten, entry["id"])).mkdir(parents=True, exist_ok=True)
    (unterlagen.bewerbungsordner(k.kontext.daten, entry["id"]) / "stelle.md").write_text("Von Hand eingefügt.", encoding="utf-8")
    assert post(k, TEXTE, {"texte": [{"art": "bewerbung", "id": entry["id"], "text": "Neu geladen."}]})[1]["gespeichert"] == 0
    assert ad_of(k, entry["id"]) == "Von Hand eingefügt."


@pytest.mark.parametrize("body", [{}, {"texte": "x"}, {"texte": [{"art": "rav", "id": "a", "text": ""}]},
                                  {"texte": [{"art": "treffer", "id": "a", "text": 3}]}])
def test_bad_bodies_are_refused(k, body):
    assert post(k, TEXTE, body)[0] == 400


def test_a_portal_that_forbids_automatic_loading_is_named_with_reason_and_way(k):
    entry = saved(k, "Fantasie AG", LINKEDIN)
    without_link = saved(k, "Ohne Link AG", "")

    named = details(k, entry["id"])["text_fehlt"]
    assert "linkedin.com" in named["grund"] and "automatisches Laden" in named["grund"]
    assert "Erweiterung speichern" in named["weg"] and "Stellentext" in named["weg"]
    assert "Link" in details(k, without_link["id"])["text_fehlt"]["grund"]


def test_the_pass_keeps_the_way_that_names_the_section_stellentext(k):
    # #527: only the application page says «below», for its own field; the pass on Heute has no field and shows `weg`
    # as the API gives it, so a saved job still points to the section „Stellentext“ there
    for link in (JOBROOM, LINKEDIN):
        entry = saved(k, f"Muster {len(link)} AG", link)
        assert details(k, entry["id"])["text_fehlt"]["weg"] == missing_ads.WAY_SAVED
    assert "unter „Stellentext“" in missing_ads.WAY_SAVED
    entry = saved(k, "Ohne Link AG", "")
    assert details(k, entry["id"])["text_fehlt"]["weg"] == missing_ads.WAY_NO_LINK
    assert "unter „Stellentext“" in missing_ads.WAY_NO_LINK


def test_what_did_not_load_is_named_with_the_reason(k):
    post(k, "/api/suche/treffer", {"treffer": [HIT]})
    entry = saved(k, "Muster AG", JOBROOM)
    pending = details(k, entry["id"])["text_fehlt"]
    assert "nächsten Start" in pending["grund"]
    handed = post(k, HOLEN, {})[1]["laden"]
    hit_id = next(job["id"] for job in handed if job["art"] == "treffer")

    post(k, TEXTE, {"texte": [{"art": "bewerbung", "id": entry["id"], "text": "", "fehler": "Antwort 429"},
                              {"art": "treffer", "id": hit_id, "text": ""}]})

    failed = details(k, entry["id"])["text_fehlt"]
    # #507: the pages word the status from its code; #527: the extension's own words never reach a page
    assert failed["status"] == 429 and failed["warnung"] is True
    assert "Antwort" not in json.dumps(failed, ensure_ascii=False) and "fehler" not in failed
    # the application page names a stored «job-room» as the app shows it (#507, UI/UX on v2)
    assert failed["portal"] == "Job-Room"
    assert failed["grund"] == RETRY_NOT_LOADED.format(portal="Job-Room")
    listed = json.loads(get(k, "/api/suche/liste")[2])["treffer"][0]
    assert listed["text_fehlt"]["grund"] == "Die Seite von jobs.ch zeigte keinen lesbaren Text."
    assert listed["text_fehlt"]["warnung"] is True
    assert "fehler" not in listed["text_fehlt"] and "status" not in listed["text_fehlt"]


RETRY = "Beim nächsten Start der App lädt die Erweiterung das Inserat nochmals."
RETRY_NOT_LOADED = "Das Inserat von {portal} liess sich nicht laden. " + RETRY
# Words the extension sends when a load fails (erweiterung/background.js, lib/missing-ads.js), and one it may send later
RAW_FAILURES = ("Anpassung für das Portal nicht geladen", "Keine Antwort aus dem Tab", "unbekannter Fehler",
                "TypeError: x is undefined", "Antwort 503 Service Unavailable")
SAVED_JOB = {"art": missing_ads.BEWERBUNG, "id": "muster-ag-planer", "portal": "job-room", "portal_id": "0f1e",
             "link": JOBROOM}
SENTENCES = {
    "timeout": {"de": "Die Seite von Job-Room hat zu lange nicht geantwortet. " + RETRY,
                "fr": "Le site de Job-Room a mis trop de temps à répondre. "
                      "Au prochain démarrage de l'app, l'extension recharge l'annonce.",
                "en": "Job-Room took too long to respond. The next time the app starts, the extension loads the ad again."},
    "other": {"de": RETRY_NOT_LOADED.format(portal="Job-Room"),
              "fr": "L'annonce de Job-Room n'a pas pu être chargée. "
                    "Au prochain démarrage de l'app, l'extension recharge l'annonce.",
              "en": "The ad from Job-Room could not be loaded. The next time the app starts, the extension loads the ad again."},
    "unreadable": {"de": "Die Seite von Job-Room zeigte keinen lesbaren Text.",
                   "fr": "La page de Job-Room n'affichait aucun texte lisible.",
                   "en": "The Job-Room page showed no readable text."},
}


@pytest.mark.parametrize("language", ["de", "fr", "en"])
def test_a_failed_load_is_a_warning_in_the_apps_words_never_the_extensions(language):
    """#527 (0.4.0 design review S8, UI/UX 7.12.2026): FAILED with the raw reason is retired; the raw failure goes to
    the log only. A timeout, any other failure and an unreadable page each have their sentence."""
    def said(failure):
        return ui_texts.translate_marked(missing_ads.note(SAVED_JOB, failure), language)

    assert said("Die Seite lädt nicht.")["grund"] == SENTENCES["timeout"][language]
    assert said("")["grund"] == SENTENCES["unreadable"][language]
    for raw in RAW_FAILURES[:-1]:
        note = said(raw)
        assert note["grund"] == SENTENCES["other"][language]
        assert note["warnung"] is True and "status" not in note
    for raw in RAW_FAILURES:
        assert raw not in json.dumps(said(raw), ensure_ascii=False), "the extension's words stay out of the page"
    assert said("Antwort 503 Service Unavailable")["status"] == 503, "a status keeps its code for the #507 sentence"
    assert "warnung" not in said(None), "a pending load is no warning"


def test_the_extensions_words_for_a_failed_load_go_to_the_log(k, caplog):
    entry = saved(k, "Muster AG", JOBROOM)
    post(k, HOLEN, {})
    with caplog.at_level(logging.INFO):
        post(k, TEXTE, {"texte": [{"art": "bewerbung", "id": entry["id"], "text": "", "fehler": "Keine Antwort aus dem Tab"}]})
    assert "Keine Antwort aus dem Tab" in caplog.text
    assert "Keine Antwort aus dem Tab" not in json.dumps(details(k, entry["id"]), ensure_ascii=False)


def test_what_did_not_load_is_handed_out_again_at_the_next_start_as_the_note_says(k):
    # #507: the note promises a new try at the next start; a start of the app is a new Kontext with an empty cache
    entry = saved(k, "Muster AG", JOBROOM)
    assert [job["id"] for job in post(k, HOLEN, {})[1]["laden"]] == [entry["id"]]
    post(k, TEXTE, {"texte": [{"art": "bewerbung", "id": entry["id"], "text": "", "fehler": "Antwort 429"}]})
    assert details(k, entry["id"])["text_fehlt"]["grund"].endswith(
        "Beim nächsten Start der App lädt die Erweiterung das Inserat nochmals.")
    assert post(k, HOLEN, {})[1]["laden"] == [], "not again in the same start"

    k.kontext.cache.clear()
    assert [job["id"] for job in post(k, HOLEN, {})[1]["laden"]] == [entry["id"]]


def test_a_jobscout24_ad_without_readable_text_is_kept_not_fetched_again_and_named_with_the_reason(k):
    # #462: the extension sends such an ad with an empty text, as its adapter reads the rebuilt detail page
    ad = {"portal": "jobscout24", "portal_id": "a1", "stelle": "Python Trainerin", "firma": "Muster AG", "ort": "Bern",
          "link": "https://www.jobscout24.ch/de/job/a1/"}
    assert post(k, "/api/suche/sichten", {"treffer": [ad]})[1]["holen"] == ["jobscout24:a1"]
    assert post(k, "/api/suche/treffer", {"treffer": [{**ad, "text": ""}]})[1]["neu"] == 1

    assert post(k, "/api/suche/sichten", {"treffer": [ad]})[1]["holen"] == [], "the next run does not fetch it again"
    handed = post(k, HOLEN, {})[1]["laden"]
    assert [(job["art"], job["portal"]) for job in handed] == [("treffer", "jobscout24")]
    post(k, TEXTE, {"texte": [{"art": "treffer", "id": handed[0]["id"], "text": ""}]})
    listed = json.loads(get(k, "/api/suche/liste")[2])["treffer"][0]
    assert listed["text_fehlt"]["grund"] == "Die Seite von jobscout24 zeigte keinen lesbaren Text."


def test_saving_the_page_fills_a_saved_job_that_has_only_the_head(k):
    entry = saved(k, "Muster AG", JOBROOM, ad=ad_with_details({"stelle": "Data Analyst", "firma": "Muster AG"}, ""))

    status, _ = post(k, "/api/seite/speichern", {"stelle": "Data Analyst", "firma": "Muster AG", "link": JOBROOM,
                                                  "text": "Das ganze Inserat."})

    assert status == 200
    assert ad_of(k, entry["id"]).endswith("Das ganze Inserat.")
