"""French and English patterns leave German results as they were (#457, G10).

personal_german_results.json was written from ai/personal.py before #457 for the invented documents in
personal_german_corpus.json; every German result must stay exactly the same, in the same order.
"""
import json
import pathlib

import yaml

import build
from ai import personal
from ai.pseudonym import Pseudonymizer, parse_date

HERE = pathlib.Path(__file__).parent
CORPUS = json.loads((HERE / "personal_german_corpus.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((HERE / "personal_german_results.json").read_text(encoding="utf-8"))
SAMPLE_CV = yaml.safe_load((build.ROOT / "data" / "beispiel.yaml").read_text(encoding="utf-8"))


def listed(secrets: list) -> list[list[str]]:
    return [[s.field, s.value, s.kind] for s in secrets]


def results(corpus: dict) -> dict:
    """Everything personal.py finds in the corpus, and how the CV details mask one German text."""
    documents = corpus["documents"]
    cvs = [{"basics": {"name": "Lea Muster", "details": details}} for details in corpus["details"]]
    return {
        "own_documents": [listed(personal.secrets_in_own_documents([text])) for text in documents],
        "found_in": [listed(personal.secrets_found_in([text])) for text in documents],
        "from_cv": [listed(personal.secrets_from_cv(cv)) for cv in cvs],
        "sample_cv": listed(personal.secrets_from_cv(SAMPLE_CV)),
        "references": listed(personal.secrets_from_cv(
            {"basics": {"name": "Lea Muster"}, "references": [{"name": name} for name in corpus["references"]]})),
        "masked": [Pseudonymizer(personal.secrets_from_cv(cv)).mask(corpus["masked_text"]) for cv in cvs],
        "building_blocks": listed(personal.secrets_from_building_blocks(corpus["building_blocks"])),
        "dates": [list(parsed) if (parsed := parse_date(text)) else None for text in corpus["dates"]],
    }


def test_german_documents_give_the_same_results_as_before():
    actual = results(CORPUS)

    for key, expected in EXPECTED.items():
        assert actual[key] == expected, key
