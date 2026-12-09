"""The language of the documents per application (#438, G12): one choice for CV, letter and AI draft.

The suggestion follows the ad's language, detected on this computer; an application from before (#98) keeps its
variant's language until the person chooses; a change carries over into the letter and marks built PDFs as out of
date. Invented firms and ads only; every AI request goes to a simulated API.
"""
import datetime

import pytest
import yaml

import document_language
import letter_approval
import unterlagen
from register import Register
from sample_folder import BRIEF_ID
from varianten import Varianten
from test_ai_tasks import DRAFT, FakeClient
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_routes_ai import ki, use  # noqa: F401  (ki is a fixture)

NEW_ID = "muster-sa-analyste"
GERMAN_AD = ("Wir suchen für unser Team in Bern eine Sachbearbeiterin oder einen Sachbearbeiter. Sie sind für die "
             "Betreuung der Kunden zuständig und arbeiten mit dem Team an neuen Lösungen. Sie haben eine Ausbildung "
             "und bringen Erfahrung mit. Wir bieten Ihnen eine Stelle mit flexiblen Arbeitszeiten und einem "
             "modernen Arbeitsplatz. Ihre Bewerbung senden Sie bitte an die Personalabteilung.")
FRENCH_AD = ("Nous recherchons pour notre équipe à Lausanne une analyste ou un analyste. Vous êtes responsable du "
             "suivi des clients et vous travaillez avec les équipes sur des projets. Vous avez une formation dans "
             "le domaine et une expérience de quelques années. Nous offrons un poste avec des horaires flexibles "
             "et un cadre de travail moderne. Merci de nous envoyer votre dossier complet.")
ENGLISH_AD = ("We are looking for an analyst to join our team in Zurich. You will be responsible for the support "
              "of our customers and you will work with the teams on new projects. You have a degree in the field "
              "and some years of experience. We offer a position with flexible hours and a modern place to work. "
              "Please send your application to our office.")
ITALIAN_AD = ("Cerchiamo per il nostro team a Lugano una collaboratrice o un collaboratore. Sarà responsabile della "
              "cura dei clienti e lavorerà con il team su nuovi progetti. Ha una formazione nel settore e "
              "alcuni anni di esperienza. Offriamo un posto con orari flessibili e un ambiente di lavoro moderno. "
              "La preghiamo di inviare la sua candidatura alla nostra sede.")
SHORT_AD = "Analyst (80%) – Lausanne"
MIXED_AD = GERMAN_AD + " " + ENGLISH_AD
LETTER_IN_FRENCH = "Schreibe das Anschreiben auf Französisch"


# Detection on this computer


@pytest.mark.parametrize("text, language", [(GERMAN_AD, "de"), (FRENCH_AD, "fr"), (ENGLISH_AD, "en"),
                                            (ITALIAN_AD, "it")])
def test_the_ad_language_is_recognised_for_sure(text, language):
    assert document_language.detect(text) == language


@pytest.mark.parametrize("text", ["", SHORT_AD, MIXED_AD])
def test_a_short_or_mixed_ad_is_not_recognised(text):
    assert document_language.detect(text) is None


# The language an application has


def _offer(folder, *languages: str) -> None:
    (folder / "sprachen.yaml").write_text(yaml.safe_dump({"bewerbung": list(languages)}), encoding="utf-8")


def _new_entry(folder, ad: str = "", **fields) -> dict:
    entry = Register(folder).neu(firma="Muster SA", stelle="Analyste", id=NEW_ID, **fields)
    if ad:
        (folder / "bewerbungen" / NEW_ID).mkdir(parents=True, exist_ok=True)
        (folder / "bewerbungen" / NEW_ID / "stelle.md").write_text(ad, encoding="utf-8")
    return entry


def _state(folder, entry_id: str = NEW_ID) -> dict:
    return document_language.state(folder, Register(folder).hole(entry_id)).as_dict()


def test_a_new_application_suggests_the_ad_language_among_the_offered_ones(datenordner):
    _offer(datenordner, "de", "fr")
    _new_entry(datenordner, FRENCH_AD)
    state = _state(datenordner)
    assert (state["sprache"], state["gewaehlt"], state["inserat"]) == ("fr", False, "fr")
    assert state["angebot"] == ["de", "fr"]


def test_the_offered_languages_come_in_the_order_of_the_ruling(datenordner):
    _offer(datenordner, "en", "fr", "de")
    _new_entry(datenordner)
    assert _state(datenordner)["angebot"] == ["de", "fr", "en"]


def test_an_ad_language_not_offered_suggests_german(datenordner):
    _offer(datenordner, "de", "en")
    _new_entry(datenordner, FRENCH_AD)
    state = _state(datenordner)
    assert (state["sprache"], state["inserat"]) == ("de", "fr")


def test_without_german_the_first_offered_language_is_suggested(datenordner):
    _offer(datenordner, "en", "fr")
    _new_entry(datenordner, ITALIAN_AD)
    state = _state(datenordner)
    assert (state["sprache"], state["inserat"]) == ("fr", "it")


def test_a_stored_language_wins_over_the_ad(datenordner):
    _offer(datenordner, "de", "fr")
    _new_entry(datenordner, FRENCH_AD, sprache="de")
    state = _state(datenordner)
    assert (state["sprache"], state["gewaehlt"]) == ("de", True)


def test_an_old_application_keeps_its_variants_language(datenordner):
    _offer(datenordner, "de", "en")
    (datenordner / "bewerbungen" / BRIEF_ID / "stelle.md").write_text(ENGLISH_AD, encoding="utf-8")
    assert _state(datenordner, BRIEF_ID)["sprache"] == "de"
    Varianten(datenordner).speichere({**Varianten(datenordner).hole("daten"), "sprache": "en"})
    state = _state(datenordner, BRIEF_ID)
    assert (state["sprache"], state["gewaehlt"]) == ("en", False)


def test_a_language_without_any_field_of_the_person_counts_as_missing(datenordner):
    _offer(datenordner, "de", "fr", "en")
    _new_entry(datenordner)
    assert _state(datenordner)["fehlende_angaben"] == ["fr", "en"]
    cv = datenordner / "cv.yaml"
    cv.write_text(cv.read_text(encoding="utf-8").replace(
        "languages:\n", "languages:\n  - language: {de: Französisch, fr: Français}\n    fluency: Gut\n", 1),
        encoding="utf-8")
    assert _state(datenordner)["fehlende_angaben"] == ["en"]


def test_the_register_takes_only_a_language_the_documents_know(datenordner):
    register = Register(datenordner)
    assert register.speichere({**register.hole(BRIEF_ID), "sprache": "fr"})["sprache"] == "fr"
    with pytest.raises(ValueError, match="sprache"):
        register.speichere({**register.hole(BRIEF_ID), "sprache": "it"})


# Through the app


def _set_language(s, entry_id: str, language: str) -> dict:
    status, answer = post(s, "/api/bewerbung", {"id": entry_id, "sprache": language})
    assert status == 200, answer
    return answer


def _details(s, entry_id: str) -> dict:
    status, _, content = get(s, "/api/bewerbung", id=entry_id)
    assert status == 200
    return yaml.safe_load(content)


def test_the_page_gets_the_language_of_the_documents(server, datenordner):  # noqa: F811
    _offer(datenordner, "de", "fr")
    _new_entry(datenordner, FRENCH_AD)
    shown = _details(server, NEW_ID)["unterlagen_sprache"]
    assert (shown["sprache"], shown["gewaehlt"], shown["inserat"]) == ("fr", False, "fr")
    assert shown["anschreiben"] is None


def test_a_change_carries_over_into_the_draft_letter_and_lifts_its_approval(server, datenordner):  # noqa: F811
    entry = Register(datenordner).hole(BRIEF_ID)
    letter_approval.approve(datenordner, entry, datetime.date(2026, 10, 26))
    assert letter_approval.state(datenordner, entry)["freigegeben"]

    saved = _set_language(server, BRIEF_ID, "fr")

    assert saved["sprache"] == "fr"
    letter = yaml.safe_load(unterlagen.letter_source(datenordner, BRIEF_ID).read_text(encoding="utf-8"))
    assert letter["sprache"] == "fr"
    assert not letter_approval.state(datenordner, Register(datenordner).hole(BRIEF_ID))["freigegeben"]
    shown = _details(server, BRIEF_ID)["unterlagen_sprache"]
    assert (shown["sprache"], shown["gewaehlt"], shown["anschreiben"]) == ("fr", True, "fr")


def test_built_pdfs_are_out_of_date_after_a_change_and_current_after_the_next_build(server, datenordner):  # noqa: F811
    pdfs = unterlagen.pdf_pfade(datenordner, BRIEF_ID)
    for path in pdfs.values():
        path.write_bytes(b"%PDF-1.4\n")
    assert not _details(server, BRIEF_ID)["unterlagen_sprache"]["veraltet"]

    _set_language(server, BRIEF_ID, "en")
    assert _details(server, BRIEF_ID)["unterlagen_sprache"]["veraltet"]

    document_language.mark_built(datenordner, Register(datenordner).hole(BRIEF_ID))
    assert not _details(server, BRIEF_ID)["unterlagen_sprache"]["veraltet"]


def test_the_same_language_again_leaves_the_letter_alone(server, datenordner):  # noqa: F811
    path = unterlagen.letter_source(datenordner, BRIEF_ID)
    _set_language(server, BRIEF_ID, "fr")
    before = path.read_bytes()
    _set_language(server, BRIEF_ID, "fr")
    assert path.read_bytes() == before


def test_the_persons_own_letter_stays_as_it_is(server, datenordner):  # noqa: F811
    own = datenordner / "bewerbungen" / BRIEF_ID / unterlagen.OWN_LETTER
    own.write_bytes(b"%PDF-1.4\n")
    path = unterlagen.letter_source(datenordner, BRIEF_ID)
    before = path.read_bytes()
    _set_language(server, BRIEF_ID, "fr")
    assert path.read_bytes() == before
    assert _details(server, BRIEF_ID)["unterlagen_sprache"]["anschreiben"] is None


# The build and the AI draft follow the application


def _calls(monkeypatch) -> list[list[str]]:
    calls: list[list[str]] = []
    monkeypatch.setattr(unterlagen.lebenslauf_modul, "main", lambda arguments: calls.append(list(arguments)))
    return calls


def _language_of(arguments: list[str]) -> str | None:
    return arguments[arguments.index("--lang") + 1] if "--lang" in arguments else None


def test_the_cv_is_built_in_the_applications_language(datenordner, tmp_path, monkeypatch):
    calls = _calls(monkeypatch)
    entry = _new_entry(datenordner, variante="daten", sprache="fr")
    unterlagen.build_cv(datenordner, entry, tmp_path / "build")
    assert _language_of(calls[-1]) == "fr"


def test_the_whole_cv_is_built_in_the_applications_language_too(datenordner, tmp_path, monkeypatch):
    (datenordner / "varianten.yaml").unlink()
    calls = _calls(monkeypatch)
    entry = _new_entry(datenordner, sprache="en")
    unterlagen.build_cv(datenordner, entry, tmp_path / "build")
    assert _language_of(calls[-1]) == "en"


def test_an_old_application_builds_as_before(datenordner, tmp_path, monkeypatch):
    _offer(datenordner, "de", "fr")
    (datenordner / "bewerbungen" / BRIEF_ID / "stelle.md").write_text(FRENCH_AD, encoding="utf-8")
    calls = _calls(monkeypatch)
    unterlagen.build_cv(datenordner, Register(datenordner).hole(BRIEF_ID), tmp_path / "build")
    assert _language_of(calls[-1]) == "de"


def test_the_first_build_stores_the_suggestion(server, datenordner, monkeypatch):  # noqa: F811
    _offer(datenordner, "de", "fr")
    _new_entry(datenordner, FRENCH_AD, variante="daten")
    calls = _calls(monkeypatch)
    monkeypatch.setattr(unterlagen.anschreiben_modul, "main", lambda arguments: None)

    status, answer = post(server, "/api/unterlagen", {}, id=NEW_ID)

    assert status == 200, answer
    assert _language_of(calls[-1]) == "fr"
    assert Register(datenordner).hole(NEW_ID)["sprache"] == "fr"


def test_the_first_ai_draft_is_written_in_the_suggestion_and_stores_it(ki, monkeypatch):  # noqa: F811
    folder = ki.kontext.daten
    _offer(folder, "de", "fr")
    _new_entry(folder, FRENCH_AD)
    client = use(monkeypatch, FakeClient(reply={**DRAFT, "salutation": "Madame, Monsieur"}))

    status, answer = post(ki, "/api/ki/anschreiben", {}, id=NEW_ID)

    assert status == 200, answer
    assert LETTER_IN_FRENCH in client.messages.calls[-1]["messages"][0]["content"]
    assert Register(folder).hole(NEW_ID)["sprache"] == "fr"
    letter = yaml.safe_load(unterlagen.letter_source(folder, NEW_ID).read_text(encoding="utf-8"))
    assert letter["sprache"] == "fr"


def test_a_chosen_language_decides_the_ai_draft_over_the_letter(ki, monkeypatch):  # noqa: F811
    folder = ki.kontext.daten
    register = Register(folder)
    register.speichere({**register.hole(BRIEF_ID), "sprache": "fr"})
    client = use(monkeypatch, FakeClient(reply={**DRAFT, "salutation": "Madame, Monsieur"}))

    status, answer = post(ki, "/api/ki/anschreiben", {}, id=BRIEF_ID)

    assert status == 200, answer
    assert LETTER_IN_FRENCH in client.messages.calls[-1]["messages"][0]["content"]
