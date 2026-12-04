"""Route of the card «Browser der App» under Einstellungen, Browser und Erweiterung (G99, #369). Only in the packaged app.

The page learns the choice and which browsers this computer has; it saves on change. A browser that is not found
cannot be saved, but a saved one that is gone stays the choice, so the page can say it was not found.
"""
import dataclasses
import pathlib
from typing import Callable

import app_browser
import settings


EXTENSION_BROWSERS = ("chrome", "edge")
# The pages that open in the extension's browser (#408): setup step 2 and the card «Erweiterung», both at its anchor
OPENED_PAGES = ("einrichtung", "einstellungen")
OPENED_ANCHOR = "#erweiterung"


@dataclasses.dataclass(frozen=True)
class BrowserRoutes:
    paths: settings.Paths
    system: Callable[[pathlib.Path], app_browser.System] = app_browser.current_system
    entry: Callable[[str], str] | None = None  # page -> its address with the token, once the server runs

    def here(self) -> app_browser.System:
        return self.system(self.paths.app_dir)


def _state(routes: BrowserRoutes) -> dict:
    system = routes.here()
    found = app_browser.installed(system)
    return {"gewaehlt": settings.app_browser(routes.paths), "plattform": app_browser.page_platform(system.platform),
            "browser": [{"wert": choice, "gefunden": found[choice]} for choice in settings.BROWSER_CHOICES]}


def make_routes(routes: BrowserRoutes) -> tuple[dict, dict]:
    from server import json_antwort

    def show(k, parameter, body):
        return json_antwort(_state(routes))

    def choose(k, parameter, body):
        choice = body.get("wahl") if isinstance(body, dict) else None
        if choice not in settings.BROWSER_CHOICES:
            raise ValueError("Diesen Browser kennt die App nicht.")
        if not app_browser.installed(routes.here())[choice]:
            raise ValueError("Dieser Browser wurde auf diesem Computer nicht gefunden.")
        settings.set_app_browser(routes.paths, choice)
        return json_antwort(_state(routes))

    def open_in(k, parameter, body):
        """„In Chrome weitermachen“, „App in Edge öffnen“: the page there pairs the extension; the choice stays."""
        browser = body.get("browser") if isinstance(body, dict) else None
        page = body.get("seite") if isinstance(body, dict) else None
        if browser not in EXTENSION_BROWSERS or page not in OPENED_PAGES or routes.entry is None:
            raise ValueError("Diesen Browser kennt die App nicht.")
        system = routes.here()
        if app_browser.command(browser, "", system) is None:
            raise ValueError("Dieser Browser wurde auf diesem Computer nicht gefunden.")
        if not app_browser.open_in(browser, routes.entry(page) + OPENED_ANCHOR, system):
            raise ValueError("Der Browser liess sich nicht öffnen.")
        return json_antwort({})

    return {"/api/app/browser": show}, {"/api/app/browser": choose, "/api/app/browser/oeffnen": open_in}
