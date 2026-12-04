"""Routes of the setup page (MIN-342): choose the data folder, import the einstieg file.

The step for the einstieg file only shows when such a file lies in Downloads (#219); the overview names the newest.

The app starts on a placeholder folder until a data folder is chosen; then `switch` gives the running
server the new folder, without a restart, and hands back its state. An app language chosen on the placeholder goes
along into that folder unless the folder has its own (#435); the overview names what became of it as `sprache`.
The AI invitation uses the existing routes under /api/ki/.
"""
import dataclasses
import datetime
import logging
import pathlib
import re
import sys
from http import HTTPStatus
from typing import Any, Callable

import dialogs
import extension
import settings
import setup

DIALOG_KINDS = ("ordner", "datei")
UNKNOWN_CHOICE = "Die Wahl der Dateien hat eine unbekannte Form."
# einstieg.zip or einstieg.json, also as browsers name a second download: „einstieg (1).zip“, „einstieg-1.zip“
# The template names its download einstieg-<name of the person>; browsers add " (1)" to a second one.
EINSTIEG_FILE = re.compile(r"einstieg(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?(?: ?\(\d+\))?\.(?:zip|json)", re.IGNORECASE)
log = logging.getLogger("bewerbungsbegleiter")


@dataclasses.dataclass
class Setup:
    paths: settings.Paths
    switch: Callable[[pathlib.Path], Any]  # gives the server the folder; returns its new state (Kontext)
    suggestion: pathlib.Path
    forbidden: tuple[pathlib.Path, ...] = ()
    # kind, start folder and the app language, which titles the system's dialog (#418)
    choose: Callable[[str, pathlib.Path, str], pathlib.Path | None] = (
        lambda kind, start, language: dialogs.choose(kind, start, sys.platform, language=language))
    downloads: pathlib.Path = dataclasses.field(default_factory=lambda: pathlib.Path.home() / "Downloads")
    today: Callable[[], datetime.date] = datetime.date.today
    extension_dir: pathlib.Path | None = None  # developer add-on to load in the browser (MIN-339)
    store_package: bool = False  # the Store package: only the stores, no folder to load by hand (#410)
    reveal: Callable[[pathlib.Path], None] = lambda folder: dialogs.reveal(folder, sys.platform)
    open_page: Callable[[str], None] = lambda browser: dialogs.open_extensions_page(browser, sys.platform)
    open_store: Callable[[str], None] = lambda browser: dialogs.open_store_page(browser, sys.platform)

    def data_dir(self) -> pathlib.Path | None:
        return settings.chosen_data_dir(self.paths)


def einstieg_file(downloads: pathlib.Path) -> pathlib.Path | None:
    """The newest einstieg file in Downloads, or None; a folder that cannot be read has none."""
    try:
        found = [entry for entry in downloads.iterdir() if EINSTIEG_FILE.fullmatch(entry.name) and entry.is_file()]
    except OSError:
        return None
    return max(found, key=lambda entry: entry.stat().st_mtime, default=None)


def _switch(state: Setup, k, folder: pathlib.Path) -> dict | None:
    """Give the running app `folder`; coming from the placeholder, the app language chosen there goes along (#435).
    What became of it, or None; a language that cannot be carried keeps the folder as chosen and is logged."""
    placeholder = setup.placeholder_dir(state.paths).resolve()
    from_placeholder = pathlib.Path(k.daten).resolve() == placeholder
    new = state.switch(folder)
    if not from_placeholder or new is None:
        return None
    import language_settings
    try:
        carried = language_settings.carry_app_language(placeholder, new)
    except (OSError, ValueError) as error:
        log.warning("Sprache der App nicht in den Datenordner übernommen: %s", error)
        return None
    return carried.as_dict() if carried else None


def _sync(state: Setup, k) -> tuple[bool, dict | None]:
    """Use the chosen folder when the server still runs on another one (e.g. a USB stick plugged in later): whether it
    switched, and what became of the app language chosen meanwhile."""
    chosen = state.data_dir()
    if chosen is None or not chosen.is_dir() or k.daten == chosen.resolve():
        return False, None
    return True, _switch(state, k, chosen)


def _path(body) -> str:
    value = body.get("pfad") if isinstance(body, dict) else None
    if not isinstance(value, str):
        raise ValueError("Pfad fehlt")
    return value


def make_routes(state: Setup) -> tuple[dict, dict]:
    from server import json_antwort
    from ui_texts import sprache

    def overview(k, parameter, body, switched: bool | None = None, language: dict | None = None):
        if switched is None:
            switched, language = _sync(state, k)
        chosen = state.data_dir()
        has_cv = chosen is not None and (chosen / "cv.yaml").is_file()
        found = einstieg_file(state.downloads)
        return json_antwort({"eingerichtet": chosen is not None, "datenordner": str(chosen) if chosen else None,
                             "fehlt": chosen is not None and not chosen.is_dir(), "gewechselt": switched,
                             "vorschlag": str(state.suggestion), "lebenslauf": has_cv,
                             "erweiterung": extension_info(state), "einstieg_datei": str(found) if found else None,
                             "sprache": language})

    def check(k, parameter, body):
        found = setup.check_folder(_path(body), state.forbidden)
        return json_antwort({"pfad": str(found.path), "zustand": found.state, "text": found.text})

    def choose_data_dir(k, parameter, body):
        found = setup.check_folder(_path(body), state.forbidden)
        folder = setup.prepare(found)
        language = _switch(state, k, folder)
        settings.remember_data_dir(state.paths, folder)
        return overview(k, parameter, body, switched=False, language=language)

    def dialog(k, parameter, body):
        kind = body.get("art") if isinstance(body, dict) else None
        if kind not in DIALOG_KINDS:
            raise ValueError("Unbekannte Auswahl")
        start = state.downloads if kind == "datei" else (state.data_dir() or state.suggestion).parent
        chosen = state.choose(kind, start if start.is_dir() else pathlib.Path.home(), sprache(k))
        return json_antwort({"pfad": str(chosen) if chosen else None})

    def import_einstieg(k, parameter, body):
        return _import(state, k, body, json_antwort)

    def show_folder(k, parameter, body):
        kind = body.get("art") if isinstance(body, dict) else None
        folders = {"erweiterung": state.extension_dir, "datenordner": state.data_dir()}
        if kind not in folders or folders[kind] is None:
            raise ValueError("Unbekannter Ordner")
        state.reveal(folders[kind])
        return json_antwort({"ok": True})

    def extensions_page(k, parameter, body):
        if state.extension_dir is None:
            raise ValueError("Die Erweiterung gibt es nur in der installierten App.")
        state.open_page(body.get("browser") if isinstance(body, dict) else None)
        state.reveal(state.extension_dir)
        return json_antwort({"ok": True})

    def extension_store(k, parameter, body):
        state.open_store(body.get("browser") if isinstance(body, dict) else None)
        return json_antwort({"ok": True})

    return ({"/api/app/einrichtung": overview},
            {"/api/app/ordner-pruefen": check, "/api/app/datenordner": choose_data_dir,
             "/api/app/waehlen": dialog, "/api/app/einstieg": import_einstieg,
             "/api/app/ordner-zeigen": show_folder, "/api/app/erweiterungsseite": extensions_page,
             "/api/app/erweiterung-store": extension_store})


def extension_info(state: Setup) -> dict | None:
    """The step «Browser-Erweiterung laden»: the folder to load by hand, or in the Store package the stores alone."""
    if state.store_package:
        return {"paket": True}
    if state.extension_dir is None:
        return None
    return {"ordner": str(state.extension_dir), "version": extension.version(state.extension_dir)}


def ready_data_dir(state: Setup, k) -> pathlib.Path:
    """The chosen data folder, in use by the server; ValueError with a message for the person if there is none."""
    from ui_texts import T  # bewerbungen is on the path once the server runs
    target = state.data_dir()
    if target is None:
        raise ValueError("Bitte zuerst den Datenordner wählen.")
    if not target.is_dir():
        raise ValueError(T("Der Datenordner {ordner} wurde nicht gefunden.", ordner=target))
    _sync(state, k)
    return target


def replace_request(value: object) -> tuple[bool, "import_bundle.MarkdownChoice | None"]:
    """`ersetzen` of a request: True replaces every file (as before), a list only the Markdown files named in it (G26);
    without it, existing Markdown files come back as a choice. Returns (force, choice)."""
    import import_bundle  # onboarding/
    if value is True:
        return True, None
    if value is None or value is False:
        return False, import_bundle.MarkdownChoice()
    if not isinstance(value, list) or not all(isinstance(rel, str) and rel in import_bundle.MARKDOWN for rel in value):
        raise ValueError(UNKNOWN_CHOICE)
    return False, import_bundle.MarkdownChoice(frozenset(value))


def rejected_answer(rejected, json_antwort):
    """Existing Markdown files become a question (409, the page offers a choice per file), anything else an error."""
    from rejected import ExistingFiles  # onboarding/
    from ui_message import joined  # each message keeps the app language (#433)
    if isinstance(rejected, ExistingFiles):
        return json_antwort({"fehler": joined(rejected.messages), "vorhanden": True, "wahl": rejected.choice},
                            HTTPStatus.CONFLICT)
    raise ValueError(joined(rejected.messages)) from rejected


def _import(state: Setup, k, body, json_antwort):
    import import_bundle  # onboarding/; imported late, it pulls in the form definition
    target = ready_data_dir(state, k)
    source = pathlib.Path(_path(body).strip()).expanduser()
    if not source.is_file():
        raise ValueError("Die Datei wurde nicht gefunden.")
    force, choice = replace_request(body.get("ersetzen"))
    try:
        result = import_bundle.import_file(target, source, state.today(), force=force, choice=choice)
    except import_bundle.ImportRejected as rejected:
        return rejected_answer(rejected, json_antwort)
    return json_antwort({"geschrieben": result.written, "dokumente": result.documents,
                         "unvollstaendig": result.incomplete, "unveraendert": list(result.kept_files),
                         "nicht_ersetzt": list(result.not_replaced)})
