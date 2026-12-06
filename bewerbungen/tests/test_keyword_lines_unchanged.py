"""#494: telling notes under Keywords apart changes nothing for a profile that has none.

The terms of vorlagen/suchprofil.md and of every search profile written in a test under bewerbungen/tests were taken
with the code before #494 into fixtures/keyword_terms_before.json; they must stay the same. A profile the snapshot
lacks, such as one a later test adds, is not compared. The new cases are the profiles of test_keyword_notes.py, which
the snapshot leaves out on purpose. Write it anew with `python tests/test_keyword_lines_unchanged.py --write` only on
code that should give these terms.
"""
import ast
import hashlib
import json
import sys
from pathlib import Path

import search_plan

TESTS = Path(__file__).parent
REPO = TESTS.parent.parent
SNAPSHOT = TESTS / "fixtures" / "keyword_terms_before.json"
MARK = "## Keywords"
NEW_CASES = {"test_keyword_notes.py", "test_keyword_lines_unchanged.py"}


def _profiles() -> dict[str, str]:
    """Every profile text by its digest: the template, and each string with a Keywords section in a test file."""
    found = {"vorlagen/suchprofil.md": (REPO / "vorlagen" / "suchprofil.md").read_text(encoding="utf-8")}
    for path in sorted(TESTS.glob("test_*.py")):
        if path.name in NEW_CASES:
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and MARK in node.value:
                found[hashlib.sha256(node.value.encode("utf-8")).hexdigest()[:16]] = node.value
    return found


def _terms(text: str) -> dict:
    try:
        return {"begriffe": list(search_plan.job_terms(text)), "werte": list(search_plan.keyword_values(text))}
    except ValueError as error:
        return {"fehler": str(error)}


def test_every_profile_without_notes_searches_the_same_terms_as_before():
    before = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    compared = {key: text for key, text in _profiles().items() if key in before}
    assert len(compared) >= 40, "the snapshot no longer covers the profiles of the tests"
    changed = {key: (before[key], _terms(text)) for key, text in compared.items() if _terms(text) != before[key]}
    assert changed == {}


if __name__ == "__main__" and "--write" in sys.argv:
    SNAPSHOT.write_text(json.dumps({key: _terms(text) for key, text in _profiles().items()}, ensure_ascii=False, indent=1,
                                   sort_keys=True) + "\n", encoding="utf-8")
