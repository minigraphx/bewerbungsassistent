"""Notes under Keywords are not searched (#494, G110): only a short label with terms is a search group, a gender colon
belongs to its word, and Suche einstellen names the lines it does not search. Invented profiles only."""
import json
import pathlib

import pytest

import search_plan
import search_terms
import title_filter
from test_app import get, post, server  # noqa: F401  (server is a fixture)

VORLAGEN = pathlib.Path(__file__).resolve().parents[2] / "vorlagen"
CORE = "- Kernliste: Python, TypeScript"


def profile(*keyword_lines: str) -> str:
    lines = "\n".join(keyword_lines)
    return f"# Suchprofil\n\n## Keywords\n{lines}\n\n## Region\n- Wohnort: Bern\n- Kantone (job-room): BE\n"


def terms(*keyword_lines: str) -> tuple[str, ...]:
    return search_plan.job_terms(profile(*keyword_lines))


def unsearched(*keyword_lines: str) -> list[tuple[str, str]]:
    return [(entry["zeile"], str(entry["grund"])) for entry in search_plan.unsearched_lines(profile(*keyword_lines))]


# What the search reads


def test_a_line_with_a_note_name_is_not_searched():
    assert terms(CORE, "- gestrichen: Wort A, Wort B") == ("Python", "TypeScript")
    assert "Wort A, Wort B" not in search_plan.keyword_values(profile(CORE, "- gestrichen: Wort A, Wort B"))
    assert unsearched(CORE, "- gestrichen: Wort A, Wort B") == [("- gestrichen: Wort A, Wort B", "„gestrichen“ steht für eine Notiz")]


@pytest.mark.parametrize("label", ["Notiz", "notizen", "Hinweis", "Alt", "Später", "vielleicht später", "Note", "supprimés",
                                   "peut-être", "Removed", "TODO", "maybe later", "Nicht mehr suchen"])
def test_every_note_name_in_any_case_marks_a_note(label):
    assert terms(CORE, f"- {label}: Data Engineer") == ("Python", "TypeScript")


def test_a_gender_colon_belongs_to_its_word_so_the_line_has_no_label_and_is_not_split():
    line = "- Fachmann:frau Betriebsunterhalt"
    assert terms(CORE, line) == ("Python", "TypeScript")
    assert unsearched(CORE, line) == [(line, "ohne „: “ nach der Bezeichnung")]


def test_an_unknown_label_needs_a_space_after_its_colon():
    assert terms(CORE, "- Ergänzend:Data Engineer") == ("Python", "TypeScript")
    assert unsearched(CORE, "- Ergänzend:Data Engineer") == [("- Ergänzend:Data Engineer", "ohne „: “ nach der Bezeichnung")]


def test_known_labels_work_without_a_space_after_the_colon():
    assert terms("- Kernliste:Python, Java", "- Nischen (ohne Ort suchen):EdTech", "- Nur jobs.ch:Kursleiter") == (
        "Python", "Java", "Kursleiter")
    assert search_plan.parse(profile("- Kernliste:Python", "- Nischen:EdTech")).niche_keywords == ("EdTech",)


def test_a_gender_form_in_the_core_list_is_one_term_and_the_same_as_its_slash_form():
    text = profile("- Kernliste: Informatiker:in, Python")
    assert search_plan.job_terms(text) == ("Informatiker:in", "Python")
    for form in ("Informatiker:in", "Informatiker*in", "Informatiker_in", "Informatiker*innen", "Informatiker:innen"):
        assert search_plan.profession_words(form) == search_plan.profession_words("Informatiker/in"), form
    assert search_plan.profession_words("Fachmann:frau Betriebsunterhalt") == search_plan.profession_words(
        "Fachmann/frau Betriebsunterhalt")
    assert search_terms.is_searched(text, "Informatiker/in")


def test_the_portals_get_the_slash_form_while_the_profile_keeps_the_spelling():
    text = profile("- Kernliste: Informatiker:in, Python", "- Nur jobs.ch: Entwickler*in", "- Nischen (ohne Ort suchen): Data*Scientist_in")
    plan = search_plan.parse(text).as_dict()
    assert plan["stichworte"] == ["Informatiker/in", "Python", "Entwickler/in"]
    assert plan["nur_portale"] == {"Entwickler/in": ["jobs.ch"]}
    assert plan["nischen"] == ["Data*Scientist/in"]
    assert "Informatiker:in" in text


def test_the_title_filter_compares_a_gender_form_like_its_slash_form():
    assert title_filter.matches("Informatiker/in EFZ", "Informatiker:in")
    assert title_filter.matches("Informatiker:in EFZ", "Informatiker/in")
    assert title_filter.matches("Pflegefachmann*frau", "Pflegefachmann/frau") is False  # «*frau» is no gender form
    assert title_filter.matches("Pflegefachmann:frau 80 %", "Pflegefachmann/frau")


def test_a_free_group_is_still_searched():
    assert terms(CORE, "- Ergänzend: Data Engineer, E-Learning") == ("Python", "TypeScript", "Data Engineer", "E-Learning")
    assert unsearched(CORE, "- Ergänzend: Data Engineer, E-Learning") == []


def test_a_limit_line_is_unchanged():
    plan = search_plan.parse(profile(CORE, "- Nur jobs.ch: Kursleiter"))
    assert plan.keywords == ("Python", "TypeScript", "Kursleiter")
    assert plan.portal_limits == (("Kursleiter", ("jobs.ch",)),)


@pytest.mark.parametrize("line, reason", [
    ("- Gedanke: lieber enger suchen. Erst nach dem Sommer", "enthält Sätze"),
    ("- Gruppe: Data Engineer; Python", "enthält Sätze"),
    ("- Was ich noch suchen könnte: Data", "Bezeichnung länger als 4 Wörter"),
    ("- Erst. Dann: Data", "enthält Sätze"),
    ("- Ergänzend: Data Engineer, eine Stelle mit viel Kontakt zu Menschen", "ein Eintrag mit mehr als 6 Wörtern"),
    ("- Ergänzend: alles rund um Daten!", "enthält Sätze"),
])
def test_a_note_with_sentences_or_long_parts_is_not_searched(line, reason):
    assert terms(CORE, line) == ("Python", "TypeScript")
    assert unsearched(CORE, line) == [(line, reason)]


@pytest.mark.parametrize("line, found", [
    ("- Ergänzend: .NET, Node.js", (".NET", "Node.js")),
    ("- Mit Pflicht: Kursleiter (nur mit Informatik, ICT. Plattform)", ("Kursleiter",)),
    ("- Vier Wörter als Gruppe: Data", ("Data",)),
])
def test_dots_inside_words_and_brackets_keep_a_group(line, found):
    assert terms(CORE, line) == ("Python", "TypeScript", *found)


def test_lines_without_a_colon_and_lines_of_other_sections_are_never_listed():
    text = profile(CORE, "- nur eine Erinnerung ohne Doppelpunkt", "Freier Text darunter.")
    assert search_plan.unsearched_lines(text) == []


def test_removing_a_term_never_touches_a_note():
    text = profile("- Kernliste: Python, Data Engineer", "- gestrichen: Data Engineer, Java")
    after = search_terms.removed(text, "Data Engineer")
    assert "- gestrichen: Data Engineer, Java" in after
    assert "- Kernliste: Python" in after


def test_a_term_of_a_free_group_names_its_group():
    text = profile(CORE, "- Ergänzend: Data Engineer", "- Nur jobs.ch: Kursleiter", "- Nischen (ohne Ort suchen): EdTech")
    assert search_terms.group_captions(text) == {"Data Engineer": "Ergänzend"}


# Suche einstellen and the button


NOTE = "- später: Data Engineer, Projektleiter Digitalisierung"
LATER = "- später: Projektleiter Digitalisierung, Data Steward"
SENTENCES = "- Gedanke: lieber enger suchen. Erst nach dem Sommer"
NOTE_SHOWN = {"zeile": NOTE, "grund": "„später“ steht für eine Notiz", "uebernehmbar": True, "alle_gesucht": False}


def with_lines(server, *lines: str):  # noqa: F811
    """The profile of the template with `lines` right after its core list."""
    template = (VORLAGEN / "suchprofil.md").read_text(encoding="utf-8")
    core = next(line for line in template.split("\n") if line.startswith("- Kernliste:"))
    path = server.kontext.daten / search_plan.PROFILE
    path.write_text(template.replace(core, "\n".join([core, *lines])), encoding="utf-8")
    return server


@pytest.fixture
def with_note(server):  # noqa: F811
    return with_lines(server, NOTE, "- Ergänzend: Lernbegleiter")


def unsearched_shown(server) -> tuple[list[dict], list[dict]]:  # noqa: F811
    """`nicht_gesucht` as Suche einstellen and get_search_plan get it."""
    listed = json.loads(get(server, "/api/suche/liste")[2])["nicht_gesucht"]
    planned = json.loads(get(server, "/api/suche/plan")[2])["plan"]["nicht_gesucht"]
    return listed, planned


def test_the_list_names_the_unsearched_lines_and_the_free_groups(with_note):
    status, _, body = get(with_note, "/api/suche/liste")
    answer = json.loads(body)
    assert status == 200
    assert answer["nicht_gesucht"] == [NOTE_SHOWN]
    assert answer["begriff_gruppe"] == [{"begriff": "Lernbegleiter", "gruppe": "Ergänzend"}]
    assert "Projektleiter Digitalisierung" not in answer["gesuchte_berufe"]


def test_the_search_plan_for_claude_names_the_unsearched_lines(with_note):
    status, _, body = get(with_note, "/api/suche/plan")
    assert status == 200
    assert json.loads(body)["plan"]["nicht_gesucht"] == [NOTE_SHOWN]


# UI/UX ruling 6.12.2026: the button only where adopting adds a term, decided by the server for the page and Claude


def test_a_line_with_sentences_gets_no_button_and_cannot_be_adopted(server):  # noqa: F811
    with_lines(server, SENTENCES)
    path = server.kontext.daten / search_plan.PROFILE
    before = path.read_text(encoding="utf-8")
    expected = [{"zeile": SENTENCES, "grund": "enthält Sätze", "uebernehmbar": False, "alle_gesucht": False}]
    assert unsearched_shown(server) == (expected, expected)
    status, _ = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": SENTENCES})
    assert status == 400
    assert path.read_text(encoding="utf-8") == before


def test_after_adopting_a_line_it_is_all_searched_and_has_no_button(server):  # noqa: F811
    with_lines(server, LATER)
    before = [{"zeile": LATER, "grund": "„später“ steht für eine Notiz", "uebernehmbar": True, "alle_gesucht": False}]
    assert unsearched_shown(server) == (before, before)
    status, answer = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": LATER})
    assert status == 200 and answer["anzahl"] == 2
    after = [{**before[0], "uebernehmbar": False, "alle_gesucht": True}]
    assert unsearched_shown(server) == (after, after)


def test_a_line_whose_terms_all_fail_the_term_check_has_no_button(server):  # noqa: F811
    with_lines(server, "- alt: x, y")
    expected = [{"zeile": "- alt: x, y", "grund": "„alt“ steht für eine Notiz", "uebernehmbar": False, "alle_gesucht": False}]
    assert unsearched_shown(server) == (expected, expected)


def test_the_button_adds_the_terms_to_the_core_list_and_leaves_the_note_byte_for_byte(with_note):
    path = with_note.kontext.daten / search_plan.PROFILE
    before = path.read_text(encoding="utf-8")
    status, answer = post(with_note, "/api/beruf/notiz-uebernehmen", {"zeile": NOTE})
    after = path.read_text(encoding="utf-8")
    assert status == 200 and answer["anzahl"] == 1  # Data Engineer is in the core list already
    assert answer["berufe"][-2:] == ["Lernbegleiter", "Projektleiter Digitalisierung"]  # last, as shown (#539)
    lines = after.split("\n")
    assert NOTE in lines
    core = next(line for line in lines if line.startswith("- Kernliste:"))
    naming = [line for line in lines if "Projektleiter Digitalisierung" in line]
    # #539: with a free group the order is written once, so it names the new term last as well
    assert sorted(naming) == sorted([core, NOTE, "8. Projektleiter Digitalisierung"])
    assert before.replace(NOTE, "") != after.replace(NOTE, "")
    drafts = [d.beschreibung for d in with_note.kontext.ablage.liste(path)]
    assert len(drafts) == 2


def test_the_button_refuses_a_line_that_is_searched_or_missing(with_note):
    path = with_note.kontext.daten / search_plan.PROFILE
    before = path.read_text(encoding="utf-8")
    for line in ("- Ergänzend: Lernbegleiter", "- später: etwas anderes"):
        status, _ = post(with_note, "/api/beruf/notiz-uebernehmen", {"zeile": line})
        assert status == 400
    assert path.read_text(encoding="utf-8") == before


def test_the_button_says_when_the_list_is_full(with_note):
    path = with_note.kontext.daten / search_plan.PROFILE
    many = ", ".join(f"Begriff {n}" for n in range(search_plan.MAX_KEYWORDS))
    text = path.read_text(encoding="utf-8")
    core = next(line for line in text.split("\n") if line.startswith("- Kernliste:"))
    path.write_text(text.replace(core, f"- Kernliste: {many}"), encoding="utf-8")
    before = path.read_text(encoding="utf-8")
    status, answer = post(with_note, "/api/beruf/notiz-uebernehmen", {"zeile": NOTE})
    assert status == 400 and "mehr gehen hier nicht" in answer["fehler"]
    assert path.read_text(encoding="utf-8") == before


# UI/UX confirmation 6.12.2026: a gender form with a colon passes the own-term check, any other colon does not


GENDER_NOTE = "- Fachmann:frau Betriebsunterhalt"


def core_line(server) -> str:  # noqa: F811
    text = (server.kontext.daten / search_plan.PROFILE).read_text(encoding="utf-8")
    return next(line for line in text.split("\n") if line.startswith("- Kernliste:"))


def test_a_gender_form_note_gets_the_button_and_is_adopted_as_written(server):  # noqa: F811
    with_lines(server, GENDER_NOTE)
    before = [{"zeile": GENDER_NOTE, "grund": "ohne „: “ nach der Bezeichnung", "uebernehmbar": True, "alle_gesucht": False}]
    assert unsearched_shown(server) == (before, before)
    status, answer = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": GENDER_NOTE})
    assert status == 200 and answer["anzahl"] == 1
    assert core_line(server).endswith(", Fachmann:frau Betriebsunterhalt")
    after = [{**before[0], "uebernehmbar": False, "alle_gesucht": True}]
    assert unsearched_shown(server) == (after, after)


@pytest.mark.parametrize("term", ["Informatiker:in", "Pflegefachmann:frau", "Entwickler:innen Python", "Informatiker*in"])
def test_aufnehmen_takes_a_gender_form_in_the_persons_spelling(server, term):  # noqa: F811
    with_lines(server)
    status, answer = post(server, "/api/beruf/aufnehmen", {"beruf": term})
    assert status == 200, answer
    assert core_line(server).endswith(f", {term}")


@pytest.mark.parametrize("term", ["Data:Engineer", "Kernliste:Python", "Projektleiter: Digitalisierung", "Informatiker:intern"])
def test_aufnehmen_still_refuses_any_other_colon(server, term):  # noqa: F811
    with_lines(server)
    before = (server.kontext.daten / search_plan.PROFILE).read_text(encoding="utf-8")
    status, _ = post(server, "/api/beruf/aufnehmen", {"beruf": term})
    assert status == 400
    assert (server.kontext.daten / search_plan.PROFILE).read_text(encoding="utf-8") == before


# #543: the page names the list the adopted terms go to: the core list, the search directions, or the first group


def write_profile(server, text: str):  # noqa: F811
    (server.kontext.daten / search_plan.PROFILE).write_text(text, encoding="utf-8")
    return server


PLAIN_NOTE = "- später: Logistik"
DIRECTIONS_ONLY = ("# Suchprofil\n\n## Suchrichtungen\n1. Administration (Priorität 1)\n\n"
                   f"## Keywords\n{PLAIN_NOTE}\n\n## Region\n- Wohnort: Bern\n")
GROUP_ONLY = f"# Suchprofil\n\n## Keywords\n- Ergänzend: Empfang\n{PLAIN_NOTE}\n\n## Region\n- Wohnort: Bern\n"
LIMITS_ONLY = f"# Suchprofil\n\n## Keywords\n- Nur jobs.ch: Empfang\n{PLAIN_NOTE}\n\n## Region\n- Wohnort: Bern\n"


def note_target(server) -> dict:  # noqa: F811
    return json.loads(get(server, "/api/suche/liste")[2])["notizen_ziel"]


@pytest.mark.parametrize("text, target", [
    (profile(CORE, PLAIN_NOTE), {"art": "kernliste"}),
    (DIRECTIONS_ONLY, {"art": "suchrichtungen"}),
    (GROUP_ONLY, {"art": "gruppe", "gruppe": "Ergänzend"}),
    (LIMITS_ONLY, {"art": "kernliste"}),  # a «Nur» line takes no new term, so a core list is made
], ids=["core list", "directions only", "group only", "limits only"])
def test_the_list_names_where_adopted_terms_go(server, text, target):  # noqa: F811
    assert note_target(write_profile(server, text)) == target


def test_adopting_in_a_profile_with_only_directions_says_so_and_adds_a_direction(server):  # noqa: F811
    write_profile(server, DIRECTIONS_ONLY)
    status, answer = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": PLAIN_NOTE})
    text = (server.kontext.daten / search_plan.PROFILE).read_text(encoding="utf-8")
    assert status == 200 and answer["anzahl"] == 1 and answer["ziel"] == {"art": "suchrichtungen"}
    assert "2. Logistik\n" in text and "Kernliste" not in text


def test_adopting_in_a_profile_with_only_a_group_says_which_group(server):  # noqa: F811
    write_profile(server, GROUP_ONLY)
    status, answer = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": PLAIN_NOTE})
    text = (server.kontext.daten / search_plan.PROFILE).read_text(encoding="utf-8")
    assert status == 200 and answer["ziel"] == {"art": "gruppe", "gruppe": "Ergänzend"}
    assert "- Ergänzend: Empfang, Logistik\n" in text


def test_adopting_with_a_core_list_still_says_core_list(server):  # noqa: F811
    write_profile(server, profile(CORE, PLAIN_NOTE))
    status, answer = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": PLAIN_NOTE})
    assert status == 200 and answer["ziel"] == {"art": "kernliste"}


def test_adopting_as_directions_over_the_line_limit_says_so_and_adopts_nothing(server):  # noqa: F811
    # One line left; the lines repeat a term, so the line limit comes before the term limit, which is just as high
    used = "".join(f"{n}. Administration\n" for n in range(1, search_plan.MAX_DIRECTIONS))
    note = "- später: Logistik, Empfang"
    write_profile(server, f"# Suchprofil\n\n## Suchrichtungen\n{used}\n## Keywords\n{note}\n\n## Region\n- Wohnort: Bern\n")
    path = server.kontext.daten / search_plan.PROFILE
    before = path.read_text(encoding="utf-8")
    status, answer = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": note})
    assert status == 400
    assert answer["fehler"] == f"Die Suche hat schon {search_plan.MAX_DIRECTIONS} Suchrichtungen. Bitte zuerst eine entfernen."
    assert path.read_text(encoding="utf-8") == before


# #542: a line with a note name and a sentence after it is a line with sentences, like any other


NOTE_WITH_SENTENCES = "- Notiz: lieber enger suchen. Python ist zu breit"


@pytest.mark.parametrize("line", [NOTE_WITH_SENTENCES, "- später: Data Engineer; vielleicht", "- Idee: mehr Daten!"])
def test_a_line_with_a_note_name_and_sentences_says_it_has_sentences(line):
    assert unsearched(CORE, line) == [(line, "enthält Sätze")]


def test_a_line_with_a_note_name_and_only_terms_still_says_note():
    line = "- Notiz: Data Engineer, Python"
    assert unsearched(CORE, line) == [(line, "„Notiz“ steht für eine Notiz")]


@pytest.mark.parametrize("language, reason", [("fr", "contient des phrases"), ("en", "contains sentences")])
def test_the_reason_reads_in_the_app_language(language, reason):
    from translation_catalog import current
    note = search_plan.unsearched_lines(profile(CORE, NOTE_WITH_SENTENCES))[0]
    assert note["grund"].in_language(current(), language) == reason


def test_a_note_line_with_sentences_gets_no_button_and_cannot_be_adopted(server):  # noqa: F811
    with_lines(server, NOTE_WITH_SENTENCES)
    path = server.kontext.daten / search_plan.PROFILE
    before = path.read_text(encoding="utf-8")
    shown = {"zeile": NOTE_WITH_SENTENCES, "grund": "enthält Sätze", "uebernehmbar": False, "alle_gesucht": False}
    assert unsearched_shown(server) == ([shown], [shown])
    status, _ = post(server, "/api/beruf/notiz-uebernehmen", {"zeile": NOTE_WITH_SENTENCES})
    assert status == 400
    assert path.read_text(encoding="utf-8") == before
