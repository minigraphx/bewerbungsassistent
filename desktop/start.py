"""Start of the desktop app (MIN-342): double-click, the browser opens the local interface.

  Bewerbungsbegleiter.exe                         start, or open the running app
  Bewerbungsbegleiter.exe bewerbungsbegleiter://einladung?code=…   also redeem an invitation
  Bewerbungsbegleiter.exe bewerbungsbegleiter://oeffnen?browser=…  «App öffnen» of the extension (#409)
  Bewerbungsbegleiter.exe --selbsttest            build a CV and a letter from example data, then exit
  Bewerbungsbegleiter.exe chrome-extension://…/    started by the browser for the extension (Native Messaging)
"""
import argparse
import logging
import os
import pathlib
import sys
from typing import TYPE_CHECKING, Callable

import app_browser
import apple_events
import extension
import instance
import linux_desktop
import mcp_server
import msix_package
import native_host
import native_messaging
import ports
import presence
import redirect_page
import removal
import rename_migration
import settings
import setup
import system_language
import updates_macos
import urlscheme

if TYPE_CHECKING:
    from kontext import Kontext  # bewerbungen/, on the path once the app runs

log = logging.getLogger("bewerbungsbegleiter")

FAILED_UPDATE_NOTE = "update-fehlgeschlagen.txt"


def bundle_dir() -> pathlib.Path:
    """Folder with the bundled files: next to the code, or PyInstaller's folder in the package."""
    return pathlib.Path(getattr(sys, "_MEIPASS", pathlib.Path(__file__).resolve().parent))


def _setup_logging(paths: settings.Paths) -> None:
    paths.app_dir.mkdir(parents=True, exist_ok=True)
    handlers = [logging.FileHandler(paths.log, encoding="utf-8")]
    if sys.stderr is not None:
        handlers.append(logging.StreamHandler())
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", handlers=handlers, force=True)


def _apply_build_defaults(defaults: dict) -> None:
    """Addresses that come with the package; an environment variable still wins."""
    import os
    import updates
    from ai.connection import URL_VARIABLE
    from ai.consent import PAGE_VARIABLE
    for key, variable in (("ki_url", URL_VARIABLE), ("datenschutz_url", PAGE_VARIABLE), ("update_url", updates.URL_VARIABLE)):
        if defaults.get(key) and not os.environ.get(variable):
            os.environ[variable] = str(defaults[key])


def _redeem(kontext, code: str) -> None:
    """Through the route of the app: without the consent the code waits for it (MIN-401)."""
    import routes_ai
    from server import StatusError
    try:
        routes_ai.redeem(kontext, {}, {"code": code})
        log.info("Einladung eingelöst")
    except (ValueError, StatusError) as error:
        log.warning("Einladung nicht eingelöst: %s", error)


def browser_address(entry_url: str, code: str | None) -> str:
    """With an invitation the page opens the window „KI einrichten“ (G60): the consent, or the AI that is set up."""
    return f"{entry_url}&{urlscheme.SETUP_REQUEST}" if code else entry_url


def open_app(paths: settings.Paths, address: str) -> None:
    """In the browser chosen under Einstellungen (G99); the default browser steps in when that one fails."""
    failed = app_browser.open_app(settings.app_browser(paths), address, app_browser.current_system(paths.app_dir))
    if failed:
        log.warning("App im Standardbrowser geöffnet, %s liess sich nicht starten", failed)


def paired_browsers(paths: settings.Paths) -> frozenset[str]:
    """The browsers with an extension paired to this app; an unreadable file counts as none (#406)."""
    import extension_access
    return frozenset(pairing.browser for pairing in extension_access.load(paths.extensions).values())


def link_page(paths: settings.Paths, request: urlscheme.OpenRequest, entry_url: str) -> None:
    """«App öffnen» of the extension (#409): a browser already paired needs no page, the app just runs (as #404 found);
    otherwise the page opens in that browser, where the extension pairs without a click."""
    if not request.pair and request.browser in paired_browsers(paths):
        log.info("App über den Link der Erweiterung gestartet, ohne Seite (%s ist verbunden)", request.browser)
        return
    address = f"{entry_url}&{urlscheme.PAIRING_PAGE}"
    if app_browser.open_in(request.browser, address, app_browser.current_system(paths.app_dir)):
        return
    log.warning("%s liess sich für die Kopplung nicht starten, die App öffnet sich im gewählten Browser", request.browser)
    open_app(paths, address)


def first_page(paths: settings.Paths, entry_url: str, code: str | None, open_browser: bool,
               opening: urlscheme.OpenRequest | None) -> None:
    """What the app shows after its start: what the extension's link asks for, else its page unless told not to."""
    if opening is not None:
        link_page(paths, opening, entry_url)
    elif open_browser:
        open_app(paths, browser_address(entry_url, code))


def hold_link_code(access, opening: urlscheme.OpenRequest | None) -> None:
    """The code of the extension's first pairing (#468) stays in this app; the log says only that it came."""
    if access is None or opening is None or opening.link_code is None:
        return
    access.hold_link_code(opening.link_code)
    log.info("Code für die erste Kopplung der Erweiterung erhalten")


def received_link(paths: settings.Paths, server, link: str) -> None:
    """A link the running app receives itself: on macOS the system hands it over as an Apple Event (#468)."""
    code = urlscheme.invitation_code(link)
    opening = urlscheme.open_request(link)
    if code is None and opening is None:
        log.warning("Link vom System nicht erkannt")
        return
    hold_link_code(server.extension, opening)
    if code:
        _redeem(server.kontext, code)
    first_page(paths, server.entry_url, code, True, opening)


def _adopt_keychain() -> None:
    from ai.connection import adopt_old_keychain
    log.info("App-Ordner unter dem neuen Namen übernommen")
    adopt_old_keychain()


def parse(argv: list[str] | None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(description="Bewerbungsbegleiter")
    ap.add_argument("link", nargs="?", help="Einladungslink bewerbungsbegleiter://einladung?code=…")
    ap.add_argument("--selbsttest", action="store_true", help="Lebenslauf und Anschreiben probehalber bauen")
    ap.add_argument("--kein-browser", action="store_true", help="Browser nicht öffnen")
    ap.add_argument(updates_macos.CHECK_FLAG, action="store_true", help="Nach einem Update beim Beenden: Version prüfen, nichts öffnen")
    return ap.parse_args(argv)


def check_after_update() -> int:
    """The new version after an update on quitting (MIN-382): it loads, tells the swap and ends; no failure, no way back."""
    import selftest
    try:
        selftest.check_modules()
    except Exception as error:  # noqa: BLE001 (the swap brings the old version back)
        log.error("Neue Version unvollständig: %s", error)
        return 1
    updates_macos.confirm_started(updates_macos.running_app())
    return 0


def main(argv: list[str] | None = None) -> int:
    raw = sys.argv[1:] if argv is None else argv
    if native_host.invoked(raw):
        paths = settings.Paths(settings.app_dir())
        _setup_logging(paths)
        return native_host.main(paths)
    if mcp_server.invoked(raw):
        paths = settings.Paths(settings.app_dir())
        _setup_logging(paths)
        return mcp_server.main(paths)
    if removal.invoked(raw):
        return removal.run_switch()
    args = parse(argv)
    if args.selbsttest:
        import selftest
        return selftest.run()
    if args.nach_update:
        return check_after_update()
    paths = settings.Paths(settings.app_dir())
    adopted = rename_migration.adopt_app_folder(paths.app_dir)  # before the log creates the new folder
    _setup_logging(paths)
    if adopted:
        _adopt_keychain()
    code = urlscheme.invitation_code(args.link)
    opening = urlscheme.open_request(args.link)
    running = instance.find(paths)
    if running is not None:
        problem = instance.forward_code(running, code) if code else None
        if problem:
            log.warning("Einladung nicht eingelöst: %s", problem)
        if opening is not None and opening.link_code and not instance.forward_link_code(running, opening.link_code):
            log.warning("Code der Erweiterung nicht an die laufende App übergeben")
        first_page(paths, running.entry_url, code, not args.kein_browser, opening)
        return 0
    return serve(paths, code, open_browser=not args.kein_browser and opening is None, opening=opening)


def _install_dir() -> pathlib.Path:
    """Folder of the installed app (replaced by updates); in development the folder of this module."""
    return pathlib.Path(sys.executable).parent if getattr(sys, "frozen", False) else bundle_dir()


def _host_executable(paths: settings.Paths) -> pathlib.PurePath:
    """What browsers and Claude start; in the Store package the alias, since the program's folder changes with each update."""
    if getattr(sys, "frozen", False) and msix_package.running_packaged():
        return msix_package.alias_path()
    if getattr(sys, "frozen", False):
        return linux_desktop.launch_path(pathlib.Path(sys.executable), dict(os.environ))
    return native_messaging.launcher(paths, sys.platform, bundle_dir(), pathlib.Path(sys.executable))


def prepare_extension(paths: settings.Paths, packaged: bool | None = None) -> pathlib.Path | None:
    """Register the Native Messaging host and provide the extension folder; the app runs without them too.

    The Store package does neither (#410): the host's keys needed a restricted capability the Store refused, and the
    extension comes from the stores there, pairing over the local server by the link or a typed code."""
    if msix_package.running_packaged() if packaged is None else packaged:
        log.info("Store-Paket: kein Native Messaging, die Erweiterung kommt aus den Stores")
        return None
    frozen = getattr(sys, "frozen", False)
    try:
        native_messaging.forget_old_host()
        where = native_messaging.register(paths, _host_executable(paths))
        log.info("Native Messaging eingetragen: %s", ", ".join(where) or "kein Browser gefunden")
        return extension.install(paths, extension.source(bundle_dir(), frozen), frozen)
    except OSError as error:
        log.warning("Erweiterung nicht vorbereitet: %s", error)
        return None


def start_folder(paths: settings.Paths, system: Callable[[], str] = system_language.detect) -> pathlib.Path:
    """The chosen data folder, or a placeholder until one is chosen (or when it is gone, e.g. a USB stick). Before any
    folder was chosen, the placeholder takes the system's language for Einrichtung (#446)."""
    chosen = settings.chosen_data_dir(paths)
    if chosen is not None and chosen.is_dir():
        return chosen
    if chosen is not None:
        log.warning("Datenordner nicht gefunden: %s", chosen)
        return setup.placeholder_dir(paths)
    placeholder = setup.placeholder_dir(paths)
    _keep_system_language(placeholder, system)
    return placeholder


def _keep_system_language(placeholder: pathlib.Path, system: Callable[[], str]) -> None:
    import language_settings  # bewerbungen/, on the path once the app runs
    try:
        language = system()
        if language_settings.keep_system_language(placeholder, language):
            log.info("Sprache der Einrichtung aus dem System: %s", language)
    except OSError as error:
        log.warning("Sprache des Systems nicht übernommen, die Einrichtung bleibt deutsch: %s", error)


def adopt_claude_entry(config: pathlib.Path, command: list[str]) -> None:
    """An entry under the old name would start a program that no longer exists; the start goes on without it."""
    import claude_setup
    try:
        if claude_setup.adopt_old_entry(config, command):
            log.info("Eintrag in Claude Desktop unter dem neuen Namen übernommen")
    except (OSError, ValueError) as error:
        log.warning("Eintrag in Claude Desktop nicht übernommen: %s", error)


def claude_routes(paths: settings.Paths, packaged: bool | None = None) -> "routes_claude.ClaudeRoutes":
    import claude_setup
    import routes_claude
    command = claude_setup.server_command(_host_executable(paths))
    config = claude_setup.desktop_config(sys.platform, dict(os.environ), pathlib.Path.home())
    adopt_claude_entry(config, command)
    # In the package a new file would land in its private copy of AppData, where Claude Desktop never looks (#410)
    only_existing = msix_package.running_packaged() if packaged is None else packaged
    return routes_claude.ClaudeRoutes(paths=paths, config=config, command=tuple(command),
                                      skills=claude_setup.skills_folder(bundle_dir()), only_existing=only_existing)


def register_link(platform: str = sys.platform) -> None:
    """The invitation link opens the packed app; macOS and the Store package declare it, the others register it here."""
    if not getattr(sys, "frozen", False):
        return
    if platform == "win32" and msix_package.running_packaged():
        return
    if platform == "win32":
        urlscheme.register_windows(sys.executable)
    elif platform.startswith("linux"):
        executable = linux_desktop.launch_path(pathlib.Path(sys.executable), dict(os.environ))
        linux_desktop.register_quietly(executable, bundle_dir() / "erweiterung" / "icons" / "icon128.png")


def folder_switch(holder: dict) -> Callable[[pathlib.Path], "Kontext"]:
    """Gives the running server the state of another data folder, without a restart, and hands it back, so the setup
    can carry the first start's app language into it (#435)."""
    import app
    import routes_ai

    def switch(folder: pathlib.Path) -> "Kontext":
        new_context = app.erstelle_kontext(folder)
        routes_ai.hand_over_waiting_code(holder["server"].kontext, new_context)
        holder["server"].kontext = new_context
        log.info("Datenordner gewechselt: %s", folder)
        return new_context

    return switch


def serve(paths: settings.Paths, code: str | None, open_browser: bool = True,
          opening: urlscheme.OpenRequest | None = None) -> int:
    import app  # the existing interface (bewerbungen/app.py)
    import version
    from extension_access import ExtensionAccess
    register_link()
    _apply_build_defaults(settings.build_defaults(bundle_dir()))
    import routes_app
    import routes_angaben
    import routes_browser
    import routes_claude
    import routes_removal
    import routes_setup
    data = start_folder(paths)
    holder: dict = {}
    controls = routes_app.Controls(stop=lambda: holder["server"].shutdown(), failed_note=paths.app_dir / FAILED_UPDATE_NOTE,
                                   paths=paths)
    switch = folder_switch(holder)
    state = routes_setup.Setup(paths=paths, switch=switch, suggestion=settings.documents_dir() / settings.SUGGESTED_DATA_FOLDER,
                               forbidden=(paths.app_dir, _install_dir()), extension_dir=prepare_extension(paths),
                               store_package=msix_package.running_packaged())
    app_get, app_post = routes_app.make_routes(controls)
    setup_get, setup_post = routes_setup.make_routes(state)
    angaben_get, angaben_post, limits = routes_angaben.make_routes(state)
    claude_get, claude_post = routes_claude.make_routes(claude_routes(paths))
    entry = lambda page: f"{holder['server'].url}{page}?t={holder['server'].token}"
    browser_get, browser_post = routes_browser.make_routes(routes_browser.BrowserRoutes(paths=paths, entry=entry))
    removal_get, removal_post = routes_removal.make_routes(
        routes_removal.RemovalRoutes(paths=paths, stop_soon=controls.stop_soon))
    pages = presence.Presence()
    pages_get, pages_post = presence.make_routes(pages)
    get = {**app_get, **setup_get, **angaben_get, **claude_get, **browser_get, **removal_get, **pages_get}
    post = {**app_post, **setup_post, **angaben_post, **claude_post, **browser_post, **removal_post, **pages_post}
    try:
        context = app.erstelle_kontext(data)
        access = ExtensionAccess(paths.extensions, native_messaging.EXTENSION_IDS, version.VERSION)
        server = ports.on_first_free(lambda port: app.erstelle_server(
            data, port=port, kontext=context, extra_routes=(get, post), body_limits=limits,
            questions_page=settings.questions_page(paths), activity=pages.request, extension=access))
        holder["server"] = server
    except (ValueError, OSError) as error:
        log.error("Start nicht möglich: %s", error)
        return 1
    redirect_page.remove(paths.app_dir)  # a page left by a crash holds a token of an earlier run
    instance.write(paths, server.server_address[1], server.token)
    updates_macos.confirm_started(controls.app)
    hold_link_code(access, opening)
    if code:
        _redeem(server.kontext, code)
    log.info("Bewerbungsbegleiter läuft auf %s, Daten in %s", server.url, data)
    watchdog = presence.Watchdog(pages, lambda: routes_app.quit_app_now(controls))

    def work() -> None:
        watchdog.start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            watchdog.stop()
            server.server_close()
            instance.remove(paths)
            redirect_page.remove(paths.app_dir)

    # Without a page the extension's requests hold the app; its probing after «App öffnen» comes within the minute
    show_first = lambda: first_page(paths, server.entry_url, code, open_browser, opening)
    if apple_events.wanted():
        _with_apple_events(paths, server, work, show_first)
    else:
        show_first()
        work()
    return 0


def _with_apple_events(paths: settings.Paths, server, work: Callable[[], None], show_first: Callable[[], None]) -> None:
    """macOS (#468): the main thread takes links as Apple Events. A link that started the app comes before the launch is
    done and opens what it asks for, so the start page stays shut, as a link argument keeps it shut elsewhere."""
    came: list[str] = []

    def on_link(link: str) -> None:
        came.append("link")
        received_link(paths, server, link)

    apple_events.run(work, on_link, lambda: None if came else show_first())


if __name__ == "__main__":
    sys.exit(main())
