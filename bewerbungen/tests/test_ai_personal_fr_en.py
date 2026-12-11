"""French and English personal lines in the person's own data are found like German ones (#457, G10).

All names, streets and dates are invented. German results are pinned in test_ai_personal_german_unchanged.py.
"""
import pytest

from ai import personal
from ai.personal import secrets_from_cv
from ai.pseudonym import Pseudonymizer, parse_date


def found_in_documents(text: str) -> set[str]:
    return {secret.value for secret in personal.secrets_in_own_documents([text])}


@pytest.mark.parametrize("text, value", [
    ("Née le 3 mars 1990 à Exempleville\n", "3 mars 1990"),
    ("né le 12 juillet 1988\n", "12 juillet 1988"),
    ("Date de naissance : 03.03.1990\n", "03.03.1990"),
    ("Date de naissance\n1er février 1990\n", "1er février 1990"),
    ("date de naissance : 3 févr. 1990\n", "3 févr. 1990"),
    ("Born 3 March 1990 in Sampletown\n", "3 March 1990"),
    ("Born on 3rd March 1990\n", "3rd March 1990"),
    ("Date of birth: March 3, 1990\n", "March 3, 1990"),
    ("Date of Birth: Sept. 14, 1990\n", "Sept. 14, 1990"),
    ("DOB: 03/03/1990\n", "03/03/1990"),
])
def test_birth_dates_after_french_and_english_labels(text, value):
    assert value in found_in_documents(text)


@pytest.mark.parametrize("text, value", [
    ("Lieu d'origine : Exempleville\n", "Exempleville"),
    ("Lieu d’origine: Exempleville VD\n", "Exempleville VD"),
    ("État civil : célibataire\n", "célibataire"),
    ("Etat civil: mariée\n", "mariée"),
    ("Nationalité : suisse\n", "suisse"),
    ("Nationality: Swiss\n", "Swiss"),
    ("Citizenship: Swiss and Sampleland\n", "Swiss and Sampleland"),
    ("Marital status: single\n", "single"),
])
def test_origin_and_status_lines(text, value):
    assert value in found_in_documents(text)


@pytest.mark.parametrize("text, value", [
    ("12 rue de l'Exemple\n", "12 rue de l'Exemple"),
    ("12, avenue des Exemples, 75011 Paris\n", "12, avenue des Exemples"),
    ("4 bis chemin des Exemples\n", "4 bis chemin des Exemples"),
    ("Ch. des Exemples 4\n", "Ch. des Exemples 4"),
    ("Av. de la Gare 5, 1000 Lausanne\n", "Av. de la Gare 5"),
    ("Boulevard de l'Exemple 7\n", "Boulevard de l'Exemple 7"),
    ("Bd de l'Exemple 11\n", "Bd de l'Exemple 11"),
    ("Place du Marché 3\n", "Place du Marché 3"),
    ("Quai de l'Exemple 2\n", "Quai de l'Exemple 2"),
    ("Impasse des Fleurs 9\n", "Impasse des Fleurs 9"),
    ("Allée des Exemples 1\n", "Allée des Exemples 1"),
    ("12 Baker Street\n", "12 Baker Street"),
    ("12 Sample Road, Sampletown\n", "12 Sample Road"),
    ("7 Sample Rd\n", "7 Sample Rd"),
    ("4 Sample Lane\n", "4 Sample Lane"),
    ("9 Sample St.\n", "9 Sample St."),
    ("21 Old Sample Avenue\n", "21 Old Sample Avenue"),
])
def test_french_and_english_streets(text, value):
    assert value in found_in_documents(text)


@pytest.mark.parametrize("text, value", [
    ("F-74000 Annecy\n", "F-74000 Annecy"),
    ("FR 74000 Annecy-le-Vieux\n", "FR 74000 Annecy-le-Vieux"),
    ("12 rue de l'Exemple\n75011 Paris\n", "75011 Paris"),
    ("12, avenue des Exemples, 75011 Paris\n", "75011 Paris"),
    ("12 Baker Street\nLondon NW1 6XE\n", "London NW1 6XE"),
    ("SW1A 1AA\n", "SW1A 1AA"),
])
def test_french_and_english_postcode_lines(text, value):
    assert value in found_in_documents(text)


@pytest.mark.parametrize("text", [
    "2019 Exemple SA, Lausanne\n", "Depuis 2019, développeuse chez Exemple SA\n", "Années 1990 à 2000\n",
    "3 places de parc\n", "Since 2019 at Sample Ltd, London\n", "12 years in logistics\n", "50000 téléchargements\n",
    "Langues : français C2, anglais C1\n",
])
def test_cv_stations_in_french_and_english_stay_readable(text):
    assert personal.secrets_in_own_documents([text]) == []


@pytest.mark.parametrize("text, parsed", [
    ("3 mars 1990", (3, 3, 1990)), ("3 février 1990", (3, 2, 1990)), ("3 fevrier 1990", (3, 2, 1990)),
    ("1er juillet 1990", (1, 7, 1990)), ("3 juin 1990", (3, 6, 1990)), ("3 juil. 1990", (3, 7, 1990)),
    ("3 août 1990", (3, 8, 1990)), ("3 déc. 1990", (3, 12, 1990)), ("3 mai 1990", (3, 5, 1990)),
    ("March 3, 1990", (3, 3, 1990)), ("3 March 1990", (3, 3, 1990)), ("3rd March 1990", (3, 3, 1990)),
    ("Sept. 14, 1990", (14, 9, 1990)), ("May 1, 1990", (1, 5, 1990)), ("1 Oct 1990", (1, 10, 1990)),
])
def test_dates_with_french_and_english_month_names(text, parsed):
    assert parse_date(text) == parsed


@pytest.mark.parametrize("detail", [
    "Née le 3 mars 1990", "Date de naissance : 03.03.1990", "Born 3 March 1990", "Date of birth: March 3, 1990",
])
@pytest.mark.parametrize("written", [
    "3 mars 1990", "03.03.1990", "1990-03-03", "3 March 1990", "March 3, 1990", "3rd March 1990", "3. März 1990",
])
def test_birth_date_from_the_cv_is_masked_in_every_language(detail, written):
    p = Pseudonymizer(secrets_from_cv({"basics": {"name": "Claire Exemple", "details": [detail]}}))

    masked = p.mask(f"Date de naissance {written}, début 2027")

    assert "{{BIRTH_DATE}}" in masked and "1990" not in masked and "2027" in masked


def test_first_of_the_month_in_french_is_masked():
    p = Pseudonymizer(secrets_from_cv({"basics": {"name": "Claire Exemple", "details": ["Née le 1er avril 1990"]}}))

    assert p.mask("née le 1er avril 1990 et le 1 April 1990") == "née le {{BIRTH_DATE}} et le {{BIRTH_DATE}}"


@pytest.mark.parametrize("email", ["recrutement.exemple@example.fr", "emploi.exemple@example.fr",
                                   "candidature.exemple@example.fr", "candidatures.exemple@example.fr",
                                   "postuler.exemple@example.fr", "rh.exemple@example.fr"])
def test_french_generic_mailboxes_are_no_names(email):
    secrets = personal.secrets_found_in([f"Contact : {email}"])

    assert [s.field for s in secrets] == ["FOUND_EMAIL"]


@pytest.mark.parametrize("blocks, names", [
    ("- Référence : Jean Exemple, Exemple SA\n", ["Jean Exemple"]),
    ("- Référence: Jean Exemple et Claire Exemple, Exemple SA\n", ["Jean Exemple", "Claire Exemple"]),
    ("- Reference: John Sample, Sample Ltd\n", ["John Sample"]),
    ("- Reference: John Sample and Jane Sample, Sample Ltd\n", ["John Sample", "Jane Sample"]),
])
def test_reference_lines_in_french_and_english_building_blocks(blocks, names):
    values = {s.value for s in personal.secrets_from_building_blocks(blocks)}

    assert blocks[blocks.index(":") + 1:].strip() in values
    assert set(names) <= values


def test_several_references_in_the_cv_joined_by_et_or_and():
    cv = {"basics": {"name": "Claire Exemple"},
          "references": [{"name": "Jean Exemple et Marie Modèle"}, {"name": "John Sample and Jane Sample"}]}

    values = {s.value for s in secrets_from_cv(cv)}

    assert {"Jean Exemple", "Marie Modèle", "John Sample", "Jane Sample"} <= values


def people_in_documents(text: str) -> set[str]:
    return {s.value for s in personal.secrets_in_own_documents([text]) if s.kind == "name"}


@pytest.mark.parametrize("text, names", [
    ("MONSIEUR JEAN EXEMPLE\nDirecteur\n", ["JEAN EXEMPLE"]),
    ("MADAME CLAIRE EXEMPLE, responsable RH\n", ["CLAIRE EXEMPLE"]),
    ("MR JOHN SAMPLE\nHead of Logistics\n", ["JOHN SAMPLE"]),
    ("Dr Jane Sample, Head of Research\n", ["Jane Sample"]),
    ("Signed: Dr. Jane Sample\n", ["Jane Sample"]),
    ("Docteur Jean Exemple, médecin-chef\n", ["Jean Exemple"]),
    ("Docteure Claire Exemple\n", ["Claire Exemple"]),
    ("Maître Jean Exemple, avocat\n", ["Jean Exemple"]),
    ("Madame Claire Exemple et Monsieur Jean Exemple certifient que\n", ["Claire Exemple", "Jean Exemple"]),
    ("Mme Claire Exemple et Jean Modèle, ses supérieurs\n", ["Claire Exemple", "Jean Modèle"]),
    ("Mr John Sample and Jane Sample, her supervisors\n", ["John Sample", "Jane Sample"]),
    ("Dr Jane Sample and John Sample\n", ["Jane Sample", "John Sample"]),
])
def test_other_people_with_french_and_english_titles_in_own_documents(text, names):
    assert set(names) <= people_in_documents(text)


@pytest.mark.parametrize("text", [
    "Monsieur le Directeur, Madame la Présidente\n", "Mr President and members\n", "MONSIEUR LE DIRECTEUR\n",
    "Madame et Monsieur\n",
])
def test_functions_after_a_title_are_no_people(text):
    assert people_in_documents(text) == set()


def test_a_french_personal_mailbox_still_gives_the_name():
    values = {s.value for s in personal.secrets_found_in(["claire.exemple@example.fr"])}

    assert {"Claire", "Exemple"} <= values
