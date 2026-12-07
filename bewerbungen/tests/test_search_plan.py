"""Search plan for the browser extension (MIN-339): read from suchprofil.md, with fallbacks for short profiles."""
import json
import pathlib

import pytest

import search_plan

VORLAGEN = pathlib.Path(__file__).resolve().parents[2] / "vorlagen"

GENERATED = """# Suchprofil

Aus der Einstiegsvorlage. Wird vom Skill `jobsuche` gelesen; ergänzen in der App oder von Hand.

## Person
- Name: Erika Beispiel

## Suchrichtungen
1. Sachbearbeiterin Buchhaltung
2. Kaufmännische Angestellte (Priorität 2)
- Ausschluss: Verkauf

## Region
- Wohnort: Thun
- Pendelgrenze: 45 Minuten
- Kantone (job-room): BE, LU
- Remote: teilweise

## Titelfilter
- Ausschluss: Praktikum, Lehrstelle
"""


def test_template_profile_gives_all_portal_queries():
    plan = search_plan.parse((VORLAGEN / "suchprofil.md").read_text(encoding="utf-8"))
    assert plan.keywords == ("Python", "TypeScript", "Softwareentwickler", "Data Engineer", "E-Learning", "Kursleiter")
    assert plan.niche_keywords == ("EdTech", "Remote Python")
    assert plan.cantons == ("BE", "SO")
    assert plan.places == ("Bern", "Solothurn")
    assert plan.postal_codes == ("3011", "4500")
    assert plan.regions == ("grossraum-bern", "solothurn")
    assert plan.title_exclude == ("Praktikum", "Lehrstelle", "Werkstudent", "PhD", "Sales (ganzes Wort)", "Head of")
    assert plan.portals == ("job-room", "jobs.ch", "jobscout24", "ictjobs")


def test_generated_profile_falls_back_to_directions_home_and_cantons():
    plan = search_plan.parse(GENERATED, postal_code="3600")
    assert plan.keywords == ("Sachbearbeiterin Buchhaltung", "Kaufmännische Angestellte")
    assert plan.places == ("Thun",)
    assert plan.postal_codes == ("3600",)
    assert plan.regions == ("grossraum-bern", "zentralschweiz")
    assert plan.title_exclude == ("Praktikum", "Lehrstelle")


def test_portal_set_to_aus_is_skipped_and_mit_nutzer_still_runs():
    text = GENERATED + "\n## Portale und Rhythmus\n| Portal | Modus |\n|---|---|\n| jobs.ch | aus |\n| ictjobs | mit Nutzer |\n"
    assert search_plan.parse(text, postal_code="3600").portals == ("job-room", "jobscout24", "ictjobs")


def test_missing_postal_code_searches_jobscout24_everywhere_and_says_where_to_add_it():
    plan = search_plan.parse(GENERATED)
    assert "jobscout24" in plan.portals
    hint = next(h for h in plan.hints if "jobscout24" in h)
    assert dict(plan.hint_targets)[hint] == "person.postalCode"


NO_REGION = GENERATED.replace("- Kantone (job-room): BE, LU\n", "")


def test_without_cantons_every_portal_searches_all_of_switzerland():
    plan = search_plan.parse(NO_REGION, postal_code="3600")
    assert plan.portals == search_plan.PORTALS and plan.nationwide and plan.as_dict()["schweizweit"] is True
    assert plan.cantons == () and plan.places == ("Thun",) and plan.postal_codes == ("3600",)


def test_without_cantons_one_note_leads_to_the_field_and_no_portal_is_blamed():
    plan = search_plan.parse(NO_REGION)
    assert len(plan.hints) == 1 and "ganzen Schweiz" in plan.hints[0]
    assert dict(plan.hint_targets)[plan.hints[0]] == "searchJob.cantons"
    assert plan.as_dict()["hinweis_ziele"] == {plan.hints[0]: "searchJob.cantons"}


def test_cantons_mean_no_search_all_over_switzerland():
    plan = search_plan.parse(GENERATED, postal_code="3600")
    assert not plan.nationwide and plan.hints == ()


def test_named_places_mean_no_search_all_over_switzerland():
    assert not search_plan.parse(NO_REGION.replace("- Wohnort: Thun\n", "- Wohnort: Thun\n- Orte: Bern\n")).nationwide


def test_portals_that_search_everywhere_without_cantons_say_so_when_only_places_are_named():
    plan = search_plan.parse(NO_REGION.replace("- Wohnort: Thun\n", "- Wohnort: Thun\n- Orte: Bern\n"), postal_code="3600")
    named = {portal: hint for portal in ("job-room", "ictjobs") for hint in plan.hints
             if hint.startswith(search_plan.portal_name(portal))}
    assert set(named) == {"job-room", "ictjobs"} and all("ganzen Schweiz" in hint for hint in named.values())
    assert {dict(plan.hint_targets)[hint] for hint in named.values()} == {"searchJob.cantons"}


def test_a_hint_names_job_room_as_the_app_does_not_by_its_key():
    """#524: the hint stands on Stellen, so job-room reads «Job-Room» there, as everywhere the person looks."""
    hints = search_plan.parse(NO_REGION.replace("- Wohnort: Thun\n", "- Wohnort: Thun\n- Orte: Bern\n"), postal_code="3600").hints
    assert [hint for hint in hints if hint.startswith("Job-Room: Ohne Kantone")]
    assert not [hint for hint in hints if "job-room" in hint]


def test_the_plan_limits_the_texts_per_portal():
    assert search_plan.parse(GENERATED).as_dict()["max_texte"] == search_plan.MAX_TEXTS


def _with_terms(*terms: str) -> search_plan.SearchPlan:
    return search_plan.SearchPlan(keywords=terms, portals=search_plan.PORTALS)


@pytest.mark.parametrize("terms", [("Koch",), ("Schreiner EFZ", "Maler"), ("Pflegefachperson",)])
def test_without_a_link_to_computing_ictjobs_starts_switched_off(terms):
    assert "ictjobs" not in search_plan.chosen(_with_terms(*terms), None).portals


@pytest.mark.parametrize("terms", [("Software Engineer",), ("Informatiker EFZ",), ("IT Support",), ("Data Analyst",),
                                   ("Python",), ("ICT-Fachmann",), ("Applikationsentwickler",), ("Product Owner",), ("Scrum Master",),
                                   ("Business Analyst",), ("Helpdesk",), ("Software Tester",), ("Testingenieur",), ("UX Designer",), ("Mediamatiker EFZ",)])
def test_with_a_link_to_computing_ictjobs_stays_on(terms):
    assert "ictjobs" in search_plan.chosen(_with_terms(*terms), None).portals


def test_the_default_for_a_specialist_portal_never_leaves_a_search_without_portals():
    plan = search_plan.SearchPlan(keywords=("Koch",), portals=("ictjobs",))
    assert search_plan.chosen(plan, None).portals == ("ictjobs",)


def test_the_choice_of_the_person_counts_more_than_any_default():
    assert search_plan.chosen(_with_terms("Koch"), []).portals == search_plan.PORTALS
    assert search_plan.chosen(_with_terms("Python"), ["jobs.ch"]).portals == ("job-room", "jobscout24", "ictjobs")


def test_a_portal_off_in_the_profile_stays_off_until_the_person_chooses():
    plan = search_plan.SearchPlan(keywords=("Python",), portals=("job-room",))
    assert search_plan.chosen(plan, None).portals == ("job-room",)
    assert "jobs.ch" in search_plan.chosen(plan, []).portals


def test_a_portal_that_is_off_gives_no_hint():
    plan = search_plan.parse(NO_REGION.replace("- Wohnort: Thun\n", "- Wohnort: Thun\n- Orte: Bern\n"), postal_code="3600")
    current = search_plan.chosen(plan, ["ictjobs"])
    assert not any(hint.startswith("ictjobs") for hint in current.hints)
    assert not any(hint.startswith("ictjobs") for hint, _ in current.hint_targets)
    assert any(hint.startswith(search_plan.portal_name("job-room")) for hint in current.hints)


def test_job_room_switched_off_gives_no_hint_though_the_hint_names_it_job_room():
    """#524: the hint says «Job-Room», the person switches off job-room; the hint goes with the portal."""
    plan = search_plan.parse(NO_REGION.replace("- Wohnort: Thun\n", "- Wohnort: Thun\n- Orte: Bern\n"), postal_code="3600")
    current = search_plan.chosen(plan, ["job-room"])
    assert not any(hint.startswith("Job-Room") for hint in current.hints)
    assert not any(hint.startswith("Job-Room") for hint, _ in current.hint_targets)


def test_apprenticeships_choose_among_their_own_portals():
    plan = search_plan.SearchPlan(keywords=("Koch EFZ",), kind=search_plan.KIND_APPRENTICESHIP, portals=search_plan.APPRENTICESHIP_PORTALS)
    assert search_plan.chosen(plan, ["yousty", "jobs.ch"]).portals == ("LENA",)


def test_the_portals_on_offer_are_named_for_the_person():
    plan = _with_terms("Koch")
    offer = search_plan.portal_choice(plan, None)
    assert [item["name"] for item in offer] == list(search_plan.PORTALS)
    assert {item["name"]: item["an"] for item in offer}["ictjobs"] is False
    assert all(item["hinweis"] for item in offer)


def test_the_portals_on_offer_carry_the_name_the_app_shows():
    """#524: Suche einstellen › Portale names job-room as the app does; the key stays what is stored."""
    offer = {item["name"]: item["anzeige"] for item in search_plan.portal_choice(_with_terms("Koch"), None)}
    assert offer["job-room"] == "Job-Room"
    assert offer["jobs.ch"] == "jobs.ch"


@pytest.mark.parametrize("terms", [("Administration",), ("Datenschutz",), ("Systemgastronomie",), ("Testfahrer",),
                                   ("Sachbearbeiterin Personaladministration",)])
def test_words_that_only_start_like_computing_do_not_switch_ictjobs_on(terms):
    assert "ictjobs" not in search_plan.chosen(_with_terms(*terms), None).portals


@pytest.mark.parametrize("terms", [("Systemadministrator",), ("Systemtechniker",), ("Datenbankentwickler",),
                                   ("Datenanalyst",), ("Tester",), ("Testautomation",)])
def test_computing_words_still_switch_ictjobs_on(terms):
    assert "ictjobs" in search_plan.chosen(_with_terms(*terms), None).portals


def _ictjobs(plan, off):
    return next(item for item in search_plan.portal_choice(plan, off) if item["name"] == "ictjobs")


def test_ictjobs_says_it_is_off_by_itself_when_no_term_sounds_like_computing():
    item = _ictjobs(_with_terms("Koch", "Maler"), None)
    assert item["an"] is False and item["grund"] == "aus" and "begriff" not in item


def test_ictjobs_names_the_term_that_switched_it_on():
    item = _ictjobs(_with_terms("Koch", "Software Engineer"), None)
    assert item["an"] is True and item["grund"] == "passt" and item["begriff"] == "Software Engineer"


@pytest.mark.parametrize("off, on", [([], True), (["ictjobs"], False)])
def test_ictjobs_says_the_person_chose(off, on):
    item = _ictjobs(_with_terms("Koch"), off)
    assert item["an"] is on and item["grund"] == "gewaehlt"


def test_ictjobs_is_on_until_there_are_terms():
    item = _ictjobs(search_plan.SearchPlan(keywords=(), portals=search_plan.PORTALS), None)
    assert item["an"] is True and item["grund"] == "keine"


def test_only_ictjobs_carries_a_reason():
    assert all("grund" not in item for item in search_plan.portal_choice(_with_terms("Koch"), None) if item["name"] != "ictjobs")


@pytest.mark.parametrize("off", [list(search_plan.PORTALS), ["unbekannt"], "jobs.ch", [1], None])
def test_a_bad_choice_is_refused(off):
    with pytest.raises(ValueError):
        search_plan.checked_choice(off, search_plan.KIND_JOB)


def test_one_portal_must_stay():
    assert search_plan.checked_choice(["jobs.ch", "jobs.ch"], search_plan.KIND_JOB) == ["jobs.ch"]
    assert search_plan.checked_choice(["LENA"], search_plan.KIND_APPRENTICESHIP) == ["LENA"]


def test_a_missing_home_of_an_apprenticeship_names_the_field():
    profile = apprenticeship_template()
    text = "\n".join(line for line in profile.splitlines() if not line.startswith(("- Wohnort", "- Kantone")))
    with pytest.raises(search_plan.ProfileGap) as gap:
        search_plan.parse(text)
    assert gap.value.field == "searchApprenticeship.home"


def test_profile_without_keywords_or_directions_is_refused():
    with pytest.raises(ValueError, match="schlägt die KI Begriffe vor"):
        search_plan.parse("# Suchprofil\n\n## Region\n- Wohnort: Bern\n")


def apprenticeship_template() -> str:
    return (VORLAGEN / "suchprofil-lehrstelle.md").read_text(encoding="utf-8")


def test_apprenticeship_profile_searches_lena_and_yousty_for_the_professions():
    plan = search_plan.parse(apprenticeship_template())
    assert plan.kind == search_plan.KIND_APPRENTICESHIP
    assert plan.portals == ("LENA", "yousty")
    assert plan.keywords == ("Fachfrau Gesundheit EFZ", "Fachfrau Betreuung EFZ, Fachrichtung Kinder",
                             "Assistentin Gesundheit und Soziales EBA")
    assert plan.places == ("Bern",)
    assert plan.cantons == ("BE",)
    assert plan.radius_km == 25
    assert plan.start_years == (2027,)
    assert plan.hints == ()


def test_job_profile_is_of_kind_job():
    assert search_plan.parse(GENERATED, postal_code="3600").kind == search_plan.KIND_JOB


@pytest.mark.parametrize("line, years", [("August 2027", (2027,)), ("2027 oder 2028", (2027, 2028)),
                                         ("noch offen", ()), ("2028, 2027, 2028", (2027, 2028))])
def test_start_of_apprenticeship_gives_the_years(line, years):
    text = apprenticeship_template().replace("- August 2027", f"- {line}")
    assert search_plan.parse(text).start_years == years


def test_radius_comes_from_the_profile_within_limits():
    text = apprenticeship_template().replace("- Kantone: BE", "- Kantone: BE\n- Umkreis: 10 km")
    assert search_plan.parse(text).radius_km == 10
    too_far = text.replace("10 km", "9000 km")
    assert search_plan.parse(too_far).radius_km == search_plan.MAX_RADIUS_KM
    unreadable = text.replace("10 km", "nicht so weit")
    assert search_plan.parse(unreadable).radius_km == search_plan.DEFAULT_RADIUS_KM


def test_remark_in_brackets_goes_but_a_specialisation_stays():
    text = apprenticeship_template().replace("Fachfrau Gesundheit EFZ (Priorität 1)", "Fachfrau Betreuung (Kinder) EFZ")
    assert search_plan.parse(text).keywords[0] == "Fachfrau Betreuung (Kinder) EFZ"


def test_apprenticeship_without_home_searches_the_cantons():
    plan = search_plan.parse(apprenticeship_template().replace("- Wohnort: Bern\n", ""))
    assert plan.places == ()
    assert plan.cantons == ("BE",)
    assert plan.portals == ("LENA", "yousty")


def test_apprenticeship_without_region_is_refused():
    text = apprenticeship_template().replace("- Wohnort: Bern\n", "").replace("- Kantone: BE\n", "")
    with pytest.raises(ValueError, match="Wohnort"):
        search_plan.parse(text)


def test_apprenticeship_without_professions_is_refused():
    text = apprenticeship_template()
    start, end = text.index("1. Fachfrau Gesundheit"), text.index("## Region")
    with pytest.raises(ValueError, match="Berufe"):
        search_plan.parse(text[:start] + text[end:])


def test_several_cantons_next_to_a_home_are_named_in_a_hint():
    plan = search_plan.parse(apprenticeship_template().replace("- Kantone: BE", "- Kantone: BE, LU"))
    assert plan.places == ("Bern",)
    assert any("BE, LU" in hint and "25 km" in hint for hint in plan.hints)


def test_portal_set_to_aus_also_works_for_apprenticeships():
    text = apprenticeship_template() + "\n## Portale und Rhythmus\n| Portal | Modus |\n|---|---|\n| yousty | aus |\n"
    assert search_plan.parse(text).portals == ("LENA",)


def test_as_dict_of_an_apprenticeship_plan():
    data = search_plan.parse(apprenticeship_template()).as_dict()
    assert data["art"] == "lehrstelle"
    assert data["umkreis_km"] == 25
    assert data["lehrbeginn_jahre"] == [2027]
    assert data["max_seiten"] == search_plan.MAX_APPRENTICESHIP_PAGES
    assert data["stichworte"][0] == "Fachfrau Gesundheit EFZ"


def test_values_are_trimmed_and_deduplicated_and_every_one_is_searched():
    text = "# Suchprofil\n\n## Keywords\n- Kernliste: Python, python , " + ", ".join(f"K{i}" for i in range(40)) + "\n"
    plan = search_plan.parse(text)
    assert plan.keywords[0] == "Python"
    assert "python" not in plan.keywords
    assert len(plan.keywords) == 41, "G43: no fixed maximum of terms"


def test_unknown_canton_codes_are_ignored():
    text = GENERATED.replace("BE, LU", "BE, XX, be")
    assert search_plan.parse(text, postal_code="3600").cantons == ("BE",)


def test_as_dict_is_what_the_extension_receives():
    data = search_plan.parse(GENERATED, postal_code="3600").as_dict()
    assert data["stichworte"] == ["Sachbearbeiterin Buchhaltung", "Kaufmännische Angestellte"]
    assert data["max_seiten"] == search_plan.MAX_PAGES
    assert data["max_abfragen"] == search_plan.MAX_QUERIES
    assert data["max_alter_tage"] == search_plan.MAX_AGE_DAYS
    assert set(data) >= {"portale", "kantone", "orte", "plz", "regionen", "nischen", "hinweise"}


def test_for_folder_reads_profile_and_postal_code_from_cv(tmp_path):
    (tmp_path / "suchprofil.md").write_text(GENERATED, encoding="utf-8")
    (tmp_path / "cv.yaml").write_text("basics:\n  location:\n    postalCode: '3600'\n", encoding="utf-8")
    assert search_plan.for_folder(tmp_path).postal_codes == ("3600",)


def test_for_folder_without_profile_says_to_finish_meine_angaben(tmp_path):
    with pytest.raises(ValueError, match="Meine Angaben abschliessen"):
        search_plan.for_folder(tmp_path)


def test_kind_of_folder_needs_no_complete_profile(tmp_path):
    assert search_plan.kind_of_folder(tmp_path) == search_plan.KIND_JOB
    (tmp_path / "suchprofil.md").write_text("## Lehrbeginn\n- 2027\n", encoding="utf-8")
    assert search_plan.kind_of_folder(tmp_path) == search_plan.KIND_APPRENTICESHIP


@pytest.mark.parametrize("line, offers", [
    ("- Lehrstellen", ("lehrstelle",)),
    ("- Schnupperlehren", ("schnupperlehre",)),
    ("- Lehrstellen und Schnupperlehren", ("lehrstelle", "schnupperlehre")),
    ("- beides", ("lehrstelle", "schnupperlehre")),
])
def test_the_profile_says_what_is_searched(line, offers):
    text = apprenticeship_template().replace("## Lehrbeginn", f"## Gesucht\n{line}\n\n## Lehrbeginn", 1)

    plan = search_plan.parse(text)

    assert plan.offers == offers
    assert plan.as_dict()["angebote"] == list(offers)


def test_a_profile_without_the_wish_searches_apprenticeships():
    assert search_plan.parse(apprenticeship_template().replace("## Gesucht", "## Anderes")).offers == ("lehrstelle",)


def test_past_trial_apprenticeships_in_the_profile_are_no_wish():
    text = apprenticeship_template().replace("## Gesucht", "## Anderes")
    assert "## Schnupperlehren" in text

    assert search_plan.parse(text).offers == ("lehrstelle",)


def test_a_job_profile_has_no_offers():
    assert search_plan.parse(GENERATED, postal_code="3600").as_dict()["angebote"] == []


@pytest.mark.parametrize("choice, offers", [("schnupperlehre", ("schnupperlehre",)), ("beides", ("lehrstelle", "schnupperlehre")),
                                            ("lehrstelle", ("lehrstelle",))])
def test_changing_the_wish_keeps_the_rest_of_the_profile(choice, offers):
    once = search_plan.with_offers(apprenticeship_template(), choice)
    twice = search_plan.with_offers(once, choice)

    assert twice == once and once.count("## Gesucht") == 1
    assert search_plan.parse(once).offers == offers
    assert search_plan.parse(once).keywords == search_plan.parse(apprenticeship_template()).keywords
    assert "## Eignungstests" in once and "Multicheck" in once


def test_changing_the_wish_replaces_the_old_one():
    first = search_plan.with_offers(apprenticeship_template(), "beides")

    assert search_plan.parse(search_plan.with_offers(first, "schnupperlehre")).offers == ("schnupperlehre",)


def test_an_unknown_wish_is_refused():
    with pytest.raises(ValueError):
        search_plan.with_offers(apprenticeship_template(), "ferienjob")


def test_a_job_profile_cannot_get_the_wish():
    with pytest.raises(ValueError):
        search_plan.with_offers(GENERATED, "beides")


def test_the_wish_at_the_end_of_a_file_without_a_line_break_is_replaced():
    text = apprenticeship_template().split("## Gesucht")[1].split("\n", 2)[2] + "\n## Gesucht\n- beides"
    changed = search_plan.with_offers(text, "schnupperlehre")

    assert changed.count("## Gesucht") == 1 and search_plan.parse(changed).offers == ("schnupperlehre",)


def test_a_similar_heading_stays():
    text = "## Gesuchte Stellen\n- A\n\n" + apprenticeship_template()

    assert "## Gesuchte Stellen\n- A" in search_plan.with_offers(text, "beides")


def test_the_form_names_exactly_the_cantons_the_search_knows():
    form = json.loads((VORLAGEN.parent / "onboarding" / "form.json").read_text(encoding="utf-8"))
    assert {canton["code"] for canton in form["cantons"]} == set(search_plan.CANTONS)
    assert set(search_plan.ICTJOBS_REGIONS) == set(search_plan.CANTONS)
