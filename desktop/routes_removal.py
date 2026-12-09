"""Route of the card «App entfernen» under Einstellungen › Erweitert (#359, G150). Only in the packaged app.

GET says the kind of install and what the confirmation names; POST removes, answers with the report by code, and then
the app quits. The page words everything itself from what it already loaded, so nothing is asked of the server after
the answer. The classic Windows install has no route: its uninstaller calls `--entfernen`, and the page hides the card.
"""
import dataclasses
import logging
import pathlib
from typing import Callable

import msix_package
import removal
import settings

log = logging.getLogger("bewerbungsbegleiter")

ROUTE = "/api/app/entfernen"


def release_log(app_dir: pathlib.Path) -> None:
    """Close the log file in the app folder: Windows does not delete a file that is still open."""
    root = logging.getLogger()
    for handler in list(root.handlers):
        name = getattr(handler, "baseFilename", None)
        if name and app_dir.resolve() in pathlib.Path(name).resolve().parents:
            root.removeHandler(handler)
            handler.close()


@dataclasses.dataclass(frozen=True)
class RemovalRoutes:
    paths: settings.Paths
    stop_soon: Callable[[], None]
    place: Callable[[], removal.Place] = removal.Place.here
    tools: Callable[[], removal.Tools] = removal.Tools.real
    packaged: Callable[[], bool] = msix_package.running_packaged
    release_log: Callable[[pathlib.Path], None] = release_log

    def here(self) -> removal.Place:
        """The app folder the running app uses, whatever the environment says."""
        return dataclasses.replace(self.place(), app_dir=self.paths.app_dir)

    def kind(self) -> str:
        place = self.place()
        return removal.kind(place.platform, place.environ, self.packaged())


def make_routes(routes: RemovalRoutes) -> tuple[dict, dict]:
    if routes.kind() == removal.WINDOWS_INSTALLER:
        return {}, {}
    from server import json_antwort

    def state(k, parameter, body):
        found = removal.present(routes.here(), routes.tools())
        return json_antwort({"art": routes.kind(), "vorhanden": {
            "zugang": found.invitation, "eigenerSchluessel": found.own_key, "claudeDesktop": found.claude_desktop,
            "schluesselbundUnklar": found.keychain_unreadable}})

    def remove(k, parameter, body):
        if not isinstance(body, dict) or body.get("bestaetigt") is not True:
            raise ValueError("bestaetigt erwartet ja")  # kein UI-Text: only the page sends it
        place = routes.here()
        data = settings.chosen_data_dir(routes.paths)  # read before the settings go
        log.info("App entfernen: auf Wunsch der Person")
        routes.release_log(place.app_dir)
        report = removal.remove_all(place, routes.tools())
        routes.stop_soon()
        return json_antwort({"art": routes.kind(), "entfernt": list(report.removed), "nichtEntfernt": list(report.failed),
                             "appOrdner": str(place.app_dir), "datenordner": str(data) if data else None,
                             "appimage": place.environ.get("APPIMAGE")})

    return {ROUTE: state}, {ROUTE: remove}
