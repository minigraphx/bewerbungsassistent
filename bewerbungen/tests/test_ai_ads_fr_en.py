"""Contact people in French and English job ads are replaced like those in German ads (#603, G10).

All names, companies and addresses are invented. German ads are pinned in test_ai_personal_german_unchanged.py.
"""
import pytest

from ai import personal
from ai.pseudonym import Pseudonymizer

FRENCH_AD = ("Logisticien·ne à 80–100 %\nTransports Lefranc SA, 12 rue de la Gare, 75011 Paris\n"
             "Pour tout renseignement : MONSIEUR JEAN EXEMPLE, responsable logistique, ou Maître Paul Modèle.\n"
             "Vos supérieurs seront Mme Claire Exemple et Marc Modèle.\n"
             "Envoyez votre dossier à recrutement.exemple@exemple.example.\n")
ENGLISH_AD = ("Warehouse Lead, Northwind Freight Ltd, 12 Baker Street, London NW1 6XE\n"
              "For questions, contact Dr Jane Sample or MR JOHN SAMPLE. You will report to Mrs Anne Sample and Mark Model.\n"
              "Please apply through candidature.sample@sample.example.\n")


def contacts(text: str) -> set[str]:
    return {s.value for s in personal.secrets_found_in([text]) if s.kind == "name"}


def masked(text: str) -> str:
    return Pseudonymizer([]).extended(personal.secrets_found_in([text])).mask(text)


@pytest.mark.parametrize("text, names", [
    ("Contact : MONSIEUR JEAN EXEMPLE, directeur\n", ["JEAN EXEMPLE"]),
    ("Contact : MADAME CLAIRE EXEMPLE\n", ["CLAIRE EXEMPLE"]),
    ("Contact: MR JOHN SAMPLE, Head of HR\n", ["JOHN SAMPLE"]),
    ("Contact: MRS JANE SAMPLE\n", ["JANE SAMPLE"]),
    ("Renseignements auprès de Docteur Jean Exemple.\n", ["Jean Exemple"]),
    ("Renseignements auprès de la Docteure Claire Exemple.\n", ["Claire Exemple"]),
    ("Renseignements : Maître Jean Exemple, notaire.\n", ["Jean Exemple"]),
    ("For questions, contact Dr Jane Sample, the head of the lab.\n", ["Jane Sample"]),
    ("Questions? Dr. Jane Sample will be happy to help.\n", ["Jane Sample"]),
    ("Renseignements : Dr Jean Exemple, médecin-chef du service.\n", ["Jean Exemple"]),
    ("Vos supérieurs : Mme Claire Exemple et Marc Modèle.\n", ["Claire Exemple", "Marc Modèle"]),
    ("Contact : Madame Claire Exemple et Monsieur Jean Exemple.\n", ["Claire Exemple", "Jean Exemple"]),
    ("You will report to Mrs Anne Sample and Mark Model.\n", ["Anne Sample", "Mark Model"]),
    ("Contact Dr Jane Sample and John Sample for details.\n", ["Jane Sample", "John Sample"]),
])
def test_contact_names_in_french_and_english_ads(text, names):
    assert set(names) <= contacts(text)


@pytest.mark.parametrize("text", [
    "Monsieur le Directeur des ressources humaines\n", "Madame, Monsieur,\n", "MONSIEUR LE DIRECTEUR\n",
    "Mr President and the board\n", "Le Dr est une abréviation.\n",
    "Required: MS Office, MS Excel and MS Teams.\n", "Connaissances MS Office exigées.\n",
])
def test_titles_without_a_name_in_ads_stay(text):
    assert contacts(text) == set()


@pytest.mark.parametrize("email", ["rh.exemple@exemple.example", "emploi.exemple@exemple.example",
                                   "recrutement.exemple@exemple.example", "candidature.exemple@exemple.example",
                                   "postuler.exemple@exemple.example"])
def test_french_generic_mailboxes_in_ads_are_no_names(email):
    assert contacts(f"Envoyez votre dossier à {email}.") == set()


def test_a_french_ad_keeps_company_street_and_town_but_not_the_contacts():
    result = masked(FRENCH_AD)

    assert not any(name in result for name in ["JEAN", "EXEMPLE", "Paul", "Claire", "Exemple", "Marc", "Modèle"])
    assert "Transports Lefranc SA, 12 rue de la Gare, 75011 Paris" in result
    assert "recrutement.exemple@" not in result


def test_an_english_ad_keeps_company_street_and_town_but_not_the_contacts():
    result = masked(ENGLISH_AD)

    assert not any(name in result for name in ["Jane", "JOHN", "SAMPLE", "Anne", "Mark", "Model"])
    assert "Northwind Freight Ltd, 12 Baker Street, London NW1 6XE" in result


@pytest.mark.parametrize("ad", [FRENCH_AD, ENGLISH_AD])
def test_streets_and_postcodes_in_ads_stay_unmasked(ad):
    fields = {s.field for s in personal.secrets_found_in([ad])}

    assert not fields & {"FOUND_STREET", "FOUND_TOWN"}
