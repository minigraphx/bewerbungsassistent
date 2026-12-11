"""The FAQ docs/fragen.md (#108): every statement the tests can reach matches the code, and the app links to it.

The website renders the same file with the GitHub slugs as heading ids, so an anchor the app uses must be the slug
of a heading. All personal values here are invented.
"""
import pathlib
import re

import pytest

import search_plan
from ai import personal, pseudonym
from ai.personal import secrets_from_cv
from ai.pseudonym import Pseudonymizer, PseudonymError

ROOT = pathlib.Path(__file__).resolve().parents[2]
FAQ = ROOT / "docs" / "fragen.md"
PAGES = ROOT / "bewerbungen" / "seiten"
FAQ_URL = "https://github.com/minigraphx/bewerbungsassistent/blob/main/docs/fragen.md"
ANCHOR_IN_CALL = re.compile(r"fragenLink\(\s*\"([^\"]+)\"")
ANCHOR_IN_URL = re.compile(r"docs/fragen\.md#([^\"'\s)>]+)")

PERSON = {"basics": {"name": "Léa Müller-Brändli", "email": "lea@example.ch", "phone": "079 123 45 67",
                     "url": "https://www.lea-beispiel.ch", "details": ["geboren am 3.3.1994"],
                     "location": {"address": "Musterweg 5", "postalCode": "3000", "city": "Bern"}}}
RECOGNIZED = ["Müller-Brändlis Lebenslauf", "Brändli Léa", "Müller Brändli", "Mueller-Braendli", "Lea Muller-Brandli",
              "0791234567", "+41 79 123 45 67", "+41 (0)79 123 45 67", "0041 79 123 45 67", "079.123.45.67", "079/123 45 67",
              "3.3.1994", "03.03.94", "1994-03-03", "3. März 1994", "3. Mär. 1994", "3 mars 1994", "3 March 1994",
              "March 3, 1994", "lea-beispiel.ch", "http://lea-beispiel.ch/"]
NOT_RECOGNIZED = ["Lele", "Müler", "03/03/1994", "März 1994", "Peter Meier"]
COMPUTING_TERMS = ["Software-Entwickler", "Data Engineer", "Informatiker"]
OTHER_TERMS = ["Administration", "Datenschutz", "Systemgastronomie", "Testfahrer"]


def faq() -> str:
    return FAQ.read_text(encoding="utf-8")


def headings() -> list[str]:
    return [line.lstrip("#").strip() for line in faq().splitlines() if re.match(r"#{1,6}\s", line)]


def github_slug(heading: str) -> str:
    """The id GitHub gives a plain heading: lower case, punctuation dropped, each space a hyphen."""
    return re.sub(r"[^\w\- ]", "", heading.lower()).replace(" ", "-")


def anchors_in(path: pathlib.Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    return ANCHOR_IN_CALL.findall(text) + ANCHOR_IN_URL.findall(text)


def person() -> Pseudonymizer:
    return Pseudonymizer(secrets_from_cv(PERSON))


def test_headings_are_plain_and_unique():
    found = headings()
    assert all(re.fullmatch(r"[\w ,?.-]+", heading) for heading in found), found
    assert len({github_slug(h) for h in found}) == len(found)


def test_the_app_links_the_faq_at_the_consent_and_where_to_search():
    assert ANCHOR_IN_CALL.search((PAGES / "einwilligung.js").read_text(encoding="utf-8"))
    assert ANCHOR_IN_CALL.search((PAGES / "portal-wahl.js").read_text(encoding="utf-8"))
    assert FAQ_URL in (PAGES / "app.js").read_text(encoding="utf-8")


def test_every_anchor_the_app_links_to_is_the_slug_of_a_heading():
    slugs = {github_slug(h) for h in headings()}
    used = {anchor for path in [*PAGES.glob("*.js"), *PAGES.glob("*.html")] for anchor in anchors_in(path)}
    assert used and used <= slugs, used - slugs


def test_the_table_of_contents_points_to_headings():
    slugs = {github_slug(h) for h in headings()}
    assert set(re.findall(r"\]\(#([^)]+)\)", faq())) <= slugs


@pytest.mark.parametrize("example", RECOGNIZED)
def test_every_spelling_named_as_recognized_is_replaced(example):
    assert f"«{example}»" in faq()
    masked = person().mask(example)
    assert "{{" in masked and not re.search(r"Müller|Brändli|Mueller|Muller|Braendli|Brandli|123|1994|beispiel", masked)


@pytest.mark.parametrize("example", NOT_RECOGNIZED)
def test_every_form_named_as_not_recognized_stays(example):
    assert f"«{example}»" in faq()
    assert person().mask(example) == example


def test_the_initial_stays_and_the_last_name_goes():
    assert "«L. Müller-Brändli»" in faq()
    assert person().mask("L. Müller-Brändli") == "L. {{NAME_LAST}}"


def test_short_name_parts_stay_alone_but_go_within_the_name():
    assert personal.MIN_TOKEN_CHARS == 3 and "unter drei Buchstaben" in faq() and "«Li»" in faq()
    masked = Pseudonymizer(secrets_from_cv({"basics": {"name": "Li Wang"}})).mask("Li Wang, Li")
    assert masked == "{{NAME}}, Li"


def test_postal_codes_that_look_like_years_stay():
    assert personal.YEAR_RANGE == range(1900, 2100) and "Postleitzahlen von 1900 bis 2099" in faq()
    looks_like_a_year = {"basics": {"name": "Anna Beispiel", "location": {"postalCode": "1950"}}}
    assert Pseudonymizer(secrets_from_cv(looks_like_a_year)).mask("1950 Sion") == "1950 Sion"
    assert person().mask("3000") == "{{POSTAL_CODE}}"


def test_the_last_check_stops_with_the_message_quoted_in_the_faq():
    with pytest.raises(PseudonymError) as stopped:
        person().check_clean("LeaMuellerBraendli schreibt an x@example.org")
    assert f"> {stopped.value}" in faq()


def test_the_last_check_finds_joined_values_from_ten_letters():
    assert pseudonym.MIN_FOLDED_CHARS == 10 and "mindestens zehn Buchstaben" in faq() and "«LeaMuellerBraendli»" in faq()
    with pytest.raises(PseudonymError):
        person().check_clean("LeaMuellerBraendli")


def test_names_in_an_ad_are_found_after_frau_or_herr_and_in_personal_mailboxes():
    ad = "Kontakt: Frau Petra Meier, petra.meier@firma.example, 031 123 45 67. Bewerbungen an jobs@firma.example."
    masked = person().extended(personal.secrets_found_in([ad])).mask(ad)
    assert "Petra" not in masked and "031" not in masked and "@" not in masked
    assert "«Frau Petra Meier»" in faq() and "info@, jobs@ oder recrutement@" in faq()
    assert {"info", "jobs", "recrutement"} <= personal.GENERIC_MAILBOXES


@pytest.mark.parametrize("named, text, value", [
    ("né le", "né le 3 mars 1994\n", "3 mars 1994"), ("date de naissance", "date de naissance : 3.3.1994\n", "3.3.1994"),
    ("born", "born 3 March 1994\n", "3 March 1994"), ("date of birth", "date of birth: March 3, 1994\n", "March 3, 1994"),
    ("état civil", "état civil : célibataire\n", "célibataire"), ("nationality", "nationality: Swiss\n", "Swiss"),
    ("12 rue de l'Exemple", "12 rue de l'Exemple\n", "12 rue de l'Exemple"),
    ("12 Baker Street", "12 Baker Street\n", "12 Baker Street"), ("F-74000 Annecy", "F-74000 Annecy\n", "F-74000 Annecy"),
    ("London NW1 6XE", "London NW1 6XE\n", "London NW1 6XE"),
    ("MONSIEUR JEAN EXEMPLE", "MONSIEUR JEAN EXEMPLE\n", "JEAN EXEMPLE"),
    ("Docteur", "Docteur Jean Exemple\n", "Jean Exemple"), ("Maître", "Maître Jean Exemple\n", "Jean Exemple"),
    ("Dr", "Dr Jane Sample, Head of Research\n", "Jane Sample"),
    ("Mme Claire Exemple et Jean Modèle", "Mme Claire Exemple et Jean Modèle\n", "Jean Modèle"),
])
def test_french_and_english_lines_of_own_documents_as_the_faq_says(named, text, value):
    """#457: each form the FAQ names for documents read from a file is found there."""
    assert f"«{named}»" in faq()
    assert value in {secret.value for secret in personal.secrets_in_own_documents([text])}


@pytest.mark.parametrize("named, ad, gone", [
    ("MONSIEUR JEAN EXEMPLE", "Contact : MONSIEUR JEAN EXEMPLE, directeur", "JEAN"),
    ("Docteur", "Renseignements auprès de Docteur Jean Exemple.", "Jean"),
    ("Maître", "Renseignements : Maître Jean Exemple, notaire.", "Jean"),
    ("Dr", "For questions, contact Dr Jane Sample, the head of the lab.", "Jane"),
    ("Mme Claire Exemple et Jean Modèle", "Vos supérieurs : Mme Claire Exemple et Jean Modèle.", "Modèle"),
])
def test_french_and_english_contacts_in_an_ad_as_the_faq_says(named, ad, gone):
    """#603: each form the FAQ names for the ad is replaced there; the work address stays."""
    assert f"«{named}»" in faq()
    assert gone not in person().extended(personal.secrets_found_in([ad])).mask(ad)


def test_street_and_town_in_an_ad_stay_as_the_faq_says():
    ad = "Transports Lefranc SA, 12 rue de la Gare, 75011 Paris. Contact : Mme Claire Exemple."
    assert "Strasse und Ort im Inserat bleiben stehen" in faq()
    assert "12 rue de la Gare, 75011 Paris" in person().extended(personal.secrets_found_in([ad])).mask(ad)


FAQ_TITLES = ["Frau", "Herr", "Madame", "Mademoiselle", "Monsieur", "Mme", "Mlle", "M.", "Mr", "Mrs", "Ms", "Mx", "Miss"]


@pytest.mark.parametrize("title", FAQ_TITLES)
def test_every_title_the_faq_names_is_followed_by_a_replaced_name(title):
    """#456: the FAQ lists the titles names are found after; each of them works, in an ad and as a recipient."""
    assert f"«{title}»" in faq()
    ad = f"Kontakt: {title} Claire Exemple, cheffe de projet"
    assert "Exemple" not in person().extended(personal.secrets_found_in([ad])).mask(ad)
    recipients = personal.secrets_from_application({}, {"empfaenger": [f"{title} Claire Exemple"]})
    assert "Exemple" in {secret.value for secret in recipients}


DOT_SENTENCE = ("Als Anrede gelten «Frau» und «Herr», auf Französisch «Madame», «Mademoiselle», «Monsieur», «Mme», "
                "«Mlle» und «M.», auf Englisch «Mr», «Mrs», «Ms», «Mx» und «Miss», die französischen und englischen "
                "Kurzformen auch mit Punkt wie «Mme.» oder «Mr.».")


@pytest.mark.parametrize("short_form", ["Mme.", "Mlle.", "Mr.", "Mrs.", "Ms.", "Mx."])
def test_the_short_forms_also_work_with_a_dot_as_the_faq_says(short_form):
    assert DOT_SENTENCE in faq()
    ad = f"Kontakt: {short_form} Claire Exemple, cheffe de projet"
    assert "Exemple" not in person().extended(personal.secrets_found_in([ad])).mask(ad)


@pytest.mark.parametrize("text", ["Madame, Monsieur,", "Monsieur le Directeur", "M. Sc."])
def test_salutations_without_a_name_and_degrees_stay_as_the_faq_says(text):
    assert f"«{text}»" in faq()
    assert person().extended(personal.secrets_found_in([text])).mask(text) == text


@pytest.mark.parametrize("term", COMPUTING_TERMS)
def test_terms_named_as_computing_switch_ictjobs_on(term):
    assert f"«{term}»" in faq()
    plan = search_plan.SearchPlan(keywords=(term,))
    assert "ictjobs" in search_plan.chosen(plan, None).portals


@pytest.mark.parametrize("term", OTHER_TERMS)
def test_terms_named_as_not_computing_leave_ictjobs_off(term):
    assert f"«{term}»" in faq()
    plan = search_plan.SearchPlan(keywords=(term,))
    assert "ictjobs" not in search_plan.chosen(plan, None).portals


def test_without_terms_ictjobs_is_on_and_a_choice_wins():
    assert "Ohne Suchbegriffe ist ictjobs an" in faq()
    assert "ictjobs" in search_plan.chosen(search_plan.SearchPlan(keywords=()), None).portals
    chosen = search_plan.chosen(search_plan.SearchPlan(keywords=("Informatiker",)), ["ictjobs"])
    assert "ictjobs" not in chosen.portals


def test_at_least_one_portal_stays_on_and_apprenticeships_have_no_ictjobs():
    assert "Mindestens ein Portal bleibt an" in faq()
    with pytest.raises(ValueError):
        search_plan.checked_choice(list(search_plan.PORTALS), search_plan.KIND_JOB)
    assert "ictjobs" not in search_plan.APPRENTICESHIP_PORTALS
    assert "LENA und yousty" in faq() and set(search_plan.APPRENTICESHIP_PORTALS) == {"LENA", "yousty"}


def test_schools_are_replaced_only_for_apprenticeships():
    cv = {"basics": {"name": "Anna Beispiel"}, "education": [{"institution": "Schulhaus Musterberg"}]}
    assert "Schulhaus Musterberg" not in Pseudonymizer(secrets_from_cv(cv, minor=True)).mask("Schulhaus Musterberg")
    assert Pseudonymizer(secrets_from_cv(cv)).mask("Schulhaus Musterberg") == "Schulhaus Musterberg"
    assert "auch die Namen deiner Schulen" in faq()


def test_initials_and_the_logo_file_name_are_replaced_as_the_faq_says():
    cv = {"basics": {"name": "Léa Müller", "x-monogramm": "LMB", "x-logo": "logos/lea-zeichen.svg"}}
    masked = Pseudonymizer(secrets_from_cv(cv)).mask("x-monogramm: LMB\nx-logo: logos/lea-zeichen.svg\nLMB-Team bleibt")
    assert masked == "x-monogramm: {{MONOGRAM}}\nx-logo: {{LOGO}}\nLMB-Team bleibt"
    assert ("die eigenen Initialen fürs Dossier aus dem Feld dafür (gleiche Buchstaben anderswo, etwa IT oder HR, "
            "bleiben stehen) und den Dateinamen Ihres Logos") in faq()


def test_the_folder_switch_names_the_settings_path_of_the_app():
    """The menu Mehr is gone since the redesign (#318); the path must be the one the settings page shows."""
    section = "Einstellungen", "Daten und Sicherung"
    link = "Einrichtung: Datenordner, Erweiterung und KI"
    settings = (PAGES / "einstellungen.html").read_text(encoding="utf-8")
    assert all(f">{step}<" in settings for step in (*section, link))
    assert "Mehr ›" not in faq()
    several = faq().split("## Können mehrere Personen die App nutzen?")[1].split("\n## ")[0]
    assert f"unter {' › '.join(section)} › {link} zum Ordner der anderen Person" in several
