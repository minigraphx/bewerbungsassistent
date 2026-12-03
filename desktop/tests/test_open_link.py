"""«App öffnen» from the extension popup (#409, G130; docs/design/erweiterung-lokal.md, «Wenn die App nicht läuft»).

The link bewerbungsbegleiter://oeffnen?browser=… starts an app that is paired with that browser without a new page,
and otherwise opens the app's page in that browser, where the extension pairs. Keys and dates are invented.
"""
import types

import pytest

import extension_access
import settings
import start
import urlscheme

ENTRY = "http://127.0.0.1:31470/?t=erfundenesToken"
INVENTED_KEY = "ab" * 32


@pytest.fixture
def paths(tmp_path, monkeypatch):
    found = settings.Paths(tmp_path / "app")
    monkeypatch.setattr(start.settings, "app_dir", lambda: found.app_dir)
    return found


@pytest.fixture
def opened(monkeypatch):
    """Every way start.py has to show a page, recorded instead of starting a browser."""
    seen = {"in": [], "chosen": []}
    monkeypatch.setattr(start.app_browser, "open_in", lambda browser, address, system: seen["in"].append((browser, address)) or True)
    monkeypatch.setattr(start, "open_app", lambda paths, address: seen["chosen"].append(address))
    return seen


def paired_with(paths, browser: str) -> None:
    pairing = extension_access.Pairing(INVENTED_KEY, browser, "2026-12-03")
    extension_access.save(paths.extensions, {"erfundeneKennung_0123456": pairing})


def running_app(monkeypatch):
    monkeypatch.setattr(start.instance, "find", lambda paths: types.SimpleNamespace(entry_url=ENTRY))


@pytest.mark.parametrize("link, browser, pair", [
    ("bewerbungsbegleiter://oeffnen?browser=chrome", "chrome", False),
    ("bewerbungsbegleiter://oeffnen/?browser=edge", "edge", False),
    ("bewerbungsbegleiter://oeffnen?browser=edge&koppeln=1", "edge", True),
])
def test_the_open_link_names_its_browser_and_whether_the_extension_pairs(link, browser, pair):
    assert urlscheme.open_request(link) == urlscheme.OpenRequest(browser=browser, pair=pair)


@pytest.mark.parametrize("link", [
    "bewerbungsbegleiter://oeffnen?browser=firefox",
    "bewerbungsbegleiter://oeffnen",
    "bewerbungsbegleiter://einladung?code=ABCD-EFGH",
    "https://oeffnen?browser=chrome",
    "bewerbungsbegleiter://oeffnen?browser=<script>",
    None,
])
def test_anything_else_is_no_open_request(link):
    assert urlscheme.open_request(link) is None


def test_the_invitation_link_still_works_beside_it():
    assert urlscheme.invitation_code("bewerbungsbegleiter://einladung?code=ABCD-EFGH") == "ABCD-EFGH"
    assert urlscheme.invitation_code("bewerbungsbegleiter://oeffnen?browser=chrome") is None


def test_a_running_app_paired_with_that_browser_opens_no_page(paths, opened, monkeypatch):
    running_app(monkeypatch)
    paired_with(paths, "chrome")

    assert start.main(["bewerbungsbegleiter://oeffnen?browser=chrome"]) == 0

    assert opened == {"in": [], "chosen": []}


def test_without_a_pairing_for_that_browser_the_page_opens_in_it(paths, opened, monkeypatch):
    running_app(monkeypatch)
    paired_with(paths, "chrome")

    assert start.main(["bewerbungsbegleiter://oeffnen?browser=edge"]) == 0

    assert opened == {"in": [("edge", f"{ENTRY}&{urlscheme.PAIRING_PAGE}")], "chosen": []}


def test_an_extension_that_asks_to_pair_gets_the_page_even_beside_another_pairing(paths, opened, monkeypatch):
    """A second profile of the same browser: the app has a Chrome pairing, this extension has none."""
    running_app(monkeypatch)
    paired_with(paths, "chrome")

    assert start.main(["bewerbungsbegleiter://oeffnen?browser=chrome&koppeln=1"]) == 0

    assert opened["in"] == [("chrome", f"{ENTRY}&{urlscheme.PAIRING_PAGE}")]


def test_a_browser_that_does_not_start_leaves_the_page_to_the_chosen_one(paths, opened, monkeypatch):
    running_app(monkeypatch)
    monkeypatch.setattr(start.app_browser, "open_in", lambda browser, address, system: False)

    assert start.main(["bewerbungsbegleiter://oeffnen?browser=edge"]) == 0

    assert opened["chosen"] == [f"{ENTRY}&{urlscheme.PAIRING_PAGE}"]


def test_a_plain_start_of_the_running_app_still_opens_its_page(paths, opened, monkeypatch):
    running_app(monkeypatch)

    assert start.main([]) == 0

    assert opened == {"in": [], "chosen": [ENTRY]}


def test_a_link_that_starts_the_app_hands_its_request_to_the_start(paths, monkeypatch):
    monkeypatch.setattr(start.instance, "find", lambda paths: None)
    started = []
    monkeypatch.setattr(start, "serve", lambda paths, code, open_browser=True, opening=None: started.append((code, open_browser, opening)) or 0)

    assert start.main(["bewerbungsbegleiter://oeffnen?browser=chrome"]) == 0

    assert started == [(None, False, urlscheme.OpenRequest(browser="chrome", pair=False))]


def test_after_the_start_the_link_decides_the_page_like_for_a_running_app(paths, opened):
    """serve() shows its first page through this: nothing for a paired browser, else the page in that browser."""
    paired_with(paths, "chrome")

    start.first_page(paths, ENTRY, None, open_browser=False, opening=urlscheme.OpenRequest("chrome", False))
    assert opened == {"in": [], "chosen": []}

    start.first_page(paths, ENTRY, None, open_browser=False, opening=urlscheme.OpenRequest("edge", False))
    assert opened["in"] == [("edge", f"{ENTRY}&{urlscheme.PAIRING_PAGE}")]

    start.first_page(paths, ENTRY, "ABCD-EFGH", open_browser=True, opening=None)
    assert opened["chosen"] == [f"{ENTRY}&{urlscheme.SETUP_REQUEST}"]


def test_an_unreadable_pairing_file_counts_as_none(paths, opened, monkeypatch):
    running_app(monkeypatch)
    paths.app_dir.mkdir(parents=True)
    paths.extensions.write_text("{kaputt", encoding="utf-8")

    assert start.main(["bewerbungsbegleiter://oeffnen?browser=chrome"]) == 0

    assert opened["in"] == [("chrome", f"{ENTRY}&{urlscheme.PAIRING_PAGE}")]
