"""Labels of a request to the AI stay as they are through the masking of personal values (#481). Invented values."""
import re
import secrets

import pytest

from ai import labels
from ai.pseudonym import Pseudonymizer, Secret

# Values a random part of four hex characters can spell: a postal code, a year of birth, a name, a phone number's end
PERSON = [Secret("POSTAL_CODE", "3000"), Secret("FOUND_BIRTH_YEAR", "1990"), Secret("NAME_FIRST", "Ebba", "name"),
          Secret("BIRTH_DATE", "01.05.1990", "date"), Secret("PHONE", "031 300 00 00", "phone")]


def test_a_label_is_one_word_of_prefix_number_and_random_part():
    assert re.fullmatch(r"T12_[0-9a-f]{4}", labels.new("T", 12))


@pytest.mark.parametrize("part", ["3000", "1990", "ebba", "0000"])
def test_a_label_whose_random_part_spells_a_personal_value_survives_the_masking(monkeypatch, part):
    monkeypatch.setattr(secrets, "token_hex", lambda nbytes: part)
    label = labels.new("T", 2)
    line = f"{label}: Titel: Data Engineer · Ort: Bern"
    assert Pseudonymizer(PERSON).mask(line) == line
    assert f'kennung="{label}"' in Pseudonymizer(PERSON).mask(f'<inserat kennung="{label}">')
