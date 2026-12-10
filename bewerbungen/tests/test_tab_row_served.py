"""The scripts of Stellen and Firmen reach the browser (#568): every script a page loads is a route of the app, so
the scrolling tab row of tab-row.js runs in the app, not only in the layout tests that read the file from disk."""
import pathlib
import re

import app

SEITEN = pathlib.Path(__file__).resolve().parent.parent / "seiten"
SCRIPT = re.compile(r'<script src="(/[^"]+)"></script>')


def test_every_script_of_the_stellen_and_firmen_pages_is_served():
    for page in ("treffer.html", "firmen.html"):
        scripts = SCRIPT.findall((SEITEN / page).read_text(encoding="utf-8"))
        assert "/tab-row.js" in scripts, page
        missing = [script for script in scripts if script not in app.SEITEN]
        assert not missing, f"{page} loads scripts the app does not serve: {missing}"
