"""No raw no-break space or no-break hyphen in the catalog (#538): both look like their plain twins in an editor, so
the catalog writes them as escapes (\\u00a0). jobroom_nobr.test.cjs checks only U+2011, for the name Job-Room."""
import pathlib

import pytest

SPRACHEN = pathlib.Path(__file__).resolve().parents[1] / "sprachen"
RAW = {" ": "U+00A0 (no-break space)", "‑": "U+2011 (no-break hyphen)"}


def test_the_catalog_has_files_to_check():
    assert sorted(SPRACHEN.iterdir()), "the scan below would pass on an empty folder"


@pytest.mark.parametrize("path", sorted(SPRACHEN.iterdir()), ids=lambda path: path.name)
def test_no_catalog_file_holds_a_raw_no_break_character(path):
    lines = enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
    found = [f"{path.name}:{number}: {name}" for number, line in lines for character, name in RAW.items() if character in line]
    assert not found, "write it as an escape, e.g. \\u00a0: " + "; ".join(found)
