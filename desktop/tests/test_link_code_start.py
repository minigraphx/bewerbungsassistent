"""The code in the link reaches the app and nothing passes it on as an argument (#468, G137).

docs/design/erweiterung-lokal.md, «Code im Link» and «Wo der Link sichtbar wird»: urlscheme reads koppeln=<L>; a second
start hands L to the running app in the body of `POST /api/app/kopplungslink`; a new start keeps it; on macOS the running
app takes the Apple Event itself. Another account reads process arguments, so L is in no argument the app or a second
start passes on: not to a browser, not to `open`, not in an address. Codes and tokens are invented; no test starts a
real browser or registers the real handler.
"""
import ctypes
import pathlib
import subprocess
import sys
import urllib.request

import pytest

import app
import app_browser
import apple_events
import extension_access
import instance
import presence
import redirect_page
import server
import settings
import start
import urlscheme
from test_extension_pairing import clock, running, store  # noqa: F401  (fixtures)
from test_link_pairing import LinkExtension

CODE = "Link-Code-erfunden_0123456789abcdefghijklmn"
LINK = f"bewerbungsbegleiter://oeffnen?browser=chrome&koppeln={CODE}"
SPEC = pathlib.Path(__file__).resolve().parents[1] / "bewerbungsbegleiter.spec"


class Recorder:
    """Every way the app has to start a program or show an address, recorded instead of done."""

    def __init__(self, folder: pathlib.Path) -> None:
        self.folder = folder
        self.launched: list[list[str]] = []
        self.defaults: list[str] = []
        self.requests: list[str] = []
        self.started: list[list[str]] = []
        self.pages: list[str] = []  # the redirect page as it was when the browser got it; the app removes it on quitting

    def _keep_page(self) -> None:
        page = self.folder / redirect_page.FILE_NAME
        if page.exists():
            self.pages.append(page.read_text(encoding="utf-8"))

    def launch(self, command):
        self.launched.append(list(command))
        self._keep_page()
        return None

    def open_default(self, address):
        self.defaults.append(address)
        self._keep_page()
        return True

    def system(self, platform: str):
        return lambda where: app_browser.System(
            redirect_dir=where, platform=platform, home=pathlib.Path("/Users/muster"),
            which=lambda name: f"/usr/bin/{name}", exists=lambda path: True,
            app_path=lambda program: rf"C:\Programme\{program}", launch=self.launch, open_default=self.open_default)

    def everything(self) -> str:
        """All that left the process: arguments, addresses, request lines, and the redirect pages the browsers got."""
        parts = [*(" ".join(command) for command in self.launched + self.started), *self.defaults, *self.requests,
                 *self.pages]
        return "\n".join(parts)


@pytest.fixture
def folder(tmp_path, monkeypatch):
    found = tmp_path / "app"
    monkeypatch.setattr(start.settings, "app_dir", lambda: found)
    return found


@pytest.fixture
def recorder(folder, monkeypatch):
    seen = Recorder(folder)
    real_urlopen = urllib.request.urlopen

    def urlopen(request, *args, **kwargs):
        seen.requests.append(request.full_url if isinstance(request, urllib.request.Request) else str(request))
        if isinstance(request, urllib.request.Request):
            seen.requests.extend(f"{name}: {value}" for name, value in request.header_items())
        return real_urlopen(request, *args, **kwargs)

    def popen(command, *args, **kwargs):
        seen.started.append([str(part) for part in command])
        raise OSError("no program is started in this test")

    monkeypatch.setattr(urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(subprocess, "Popen", popen)
    return seen


# ---------- the link ----------

def test_the_open_link_carries_the_code_and_asks_for_the_page():
    request = urlscheme.open_request(LINK)

    assert request == urlscheme.OpenRequest(browser="chrome", pair=True, link_code=CODE)
    assert CODE not in repr(request)


@pytest.mark.parametrize("value", ["1", "x" * 42, "x" * 44, "+" * 43, ""])
def test_anything_but_a_code_of_43_characters_carries_none(value):
    request = urlscheme.open_request(f"bewerbungsbegleiter://oeffnen?browser=edge&koppeln={value}")
    assert request.link_code is None and request.pair == (value == "1")


# ---------- a second start ----------

@pytest.mark.parametrize("platform", ["darwin", "win32"])
def test_a_second_start_hands_the_code_over_in_a_body_and_passes_it_on_nowhere(tmp_path, store, clock, folder,
                                                                                 recorder, monkeypatch, platform):
    monkeypatch.setattr(app_browser, "current_system", recorder.system(platform))
    with running(tmp_path, store, clock) as opened:
        monkeypatch.setattr(start.instance, "find",
                            lambda paths: instance.Running(opened.server_address[1], opened.token))

        assert start.main([LINK]) == 0

        assert LinkExtension(CODE).proved(opened.server_address[1]), "the running app holds the code"
    assert recorder.launched and urlscheme.PAIRING_PAGE in recorder.everything()
    assert any(request.endswith("/api/app/kopplungslink") for request in recorder.requests)
    assert CODE not in recorder.everything()


def test_a_second_start_that_cannot_hand_over_the_code_still_opens_the_page(folder, recorder, monkeypatch):
    monkeypatch.setattr(app_browser, "current_system", recorder.system("win32"))
    monkeypatch.setattr(start.instance, "find", lambda paths: instance.Running(9, "erfundenesToken"))

    assert start.main([LINK]) == 0

    assert recorder.launched and CODE not in recorder.everything()


# ---------- a new start ----------

class NoWatchdog(presence.Watchdog):
    def start(self):
        pass

    def stop(self):
        pass


@pytest.fixture
def quiet_start(monkeypatch):
    """serve() as far as it goes without serving: what it built is kept for the test."""
    built = {}
    original = app.erstelle_server

    def kept(*args, **kwargs):
        built["server"] = original(*args, **kwargs)
        return built["server"]

    def interrupted(self, poll_interval=0.5):
        raise KeyboardInterrupt

    monkeypatch.delenv("BEWERBUNGSBEGLEITER_KI_URL", raising=False)
    monkeypatch.setattr(presence, "Watchdog", NoWatchdog)
    monkeypatch.setattr(app, "erstelle_server", kept)
    monkeypatch.setattr(start, "prepare_extension", lambda paths: None)
    monkeypatch.setattr(start, "adopt_claude_entry", lambda config, command: None)
    monkeypatch.setattr(start, "_apply_build_defaults", lambda defaults: None)
    monkeypatch.setattr(start, "register_link", lambda: None)
    monkeypatch.setattr(server.Server, "serve_forever", interrupted)
    monkeypatch.setattr(start.instance, "find", lambda paths: None)
    return built


def proves(access: extension_access.ExtensionAccess, code: str) -> bool:
    extension = LinkExtension(code)
    body = {"weg": "link", "kennung": extension.kennung, "zufall": extension.zufall, "browser": "chrome",
            "codekennung": extension.code_id()}
    try:
        return bool(access.first_pairing(body, 31470).get("beweis"))
    except extension_access.Refused:
        return False


@pytest.mark.parametrize("old_switch", [False, True, "ja"])
def test_a_settings_file_with_the_old_questions_switch_starts_with_the_page_for_questions(
        folder, recorder, quiet_start, monkeypatch, old_switch):
    # #598: «Fragen an die KI» follows the AI setting of the data folder; «fragen_seite» of the app reads, does nothing
    settings.save(settings.Paths(folder), {"fragen_seite": old_switch})
    monkeypatch.setattr(app_browser, "current_system", recorder.system("darwin"))
    monkeypatch.setattr(start.apple_events, "wanted", lambda: False)

    assert start.main([]) == 0

    built = quiet_start["server"]
    assert "/fragen" in built.seiten and "/api/fragen/stand" in built.routen_get
    assert "/api/fragen/senden" in built.routen_post


@pytest.mark.parametrize("platform", ["darwin", "win32"])
def test_a_new_start_keeps_the_code_itself_and_passes_it_on_nowhere(folder, recorder, quiet_start, monkeypatch,
                                                                     platform):
    monkeypatch.setattr(app_browser, "current_system", recorder.system(platform))
    monkeypatch.setattr(start.apple_events, "wanted", lambda: False)

    assert start.main([LINK]) == 0

    assert proves(quiet_start["server"].extension, CODE)
    assert recorder.launched and CODE not in recorder.everything()


# ---------- macOS: the running app takes the Apple Event ----------

def test_on_macos_the_packed_app_takes_links_as_apple_events_and_never_as_arguments():
    assert apple_events.wanted("darwin", True)
    assert not apple_events.wanted("darwin", False)  # from the repo there is no bundle the system could send it to
    assert not apple_events.wanted("win32", True)
    text = SPEC.read_text(encoding="utf-8")
    assert "argv_emulation=False" in text and "argv_emulation=True" not in text


def test_on_macos_the_link_of_the_apple_event_reaches_the_running_app(folder, recorder, quiet_start, monkeypatch):
    """serve() hands the main thread to the event loop; the page waits for the launch, a link comes as an event."""
    monkeypatch.setattr(app_browser, "current_system", recorder.system("darwin"))
    monkeypatch.setattr(start.apple_events, "wanted", lambda: True)
    steps = []

    def event_loop(work, on_link, on_launched):
        steps.append("loop")
        on_launched()
        steps.append(len(recorder.launched) + len(recorder.defaults))
        on_link(LINK)
        steps.append(proves(quiet_start["server"].extension, CODE))
        work()

    monkeypatch.setattr(start.apple_events, "run", event_loop)

    assert start.main([]) == 0

    assert steps == ["loop", 1, True]
    assert len(recorder.launched) + len(recorder.defaults) == 2, "the start page, then the page for the link"
    assert CODE not in recorder.everything()
    assert not (folder / "instanz.json").exists(), "the work cleans up as before"


def test_on_macos_a_link_that_started_the_app_opens_only_its_own_page(folder, recorder, quiet_start, monkeypatch):
    monkeypatch.setattr(app_browser, "current_system", recorder.system("darwin"))
    monkeypatch.setattr(start.apple_events, "wanted", lambda: True)

    def event_loop(work, on_link, on_launched):
        on_link(LINK)  # AppKit delivers the launch's link before the launch is done
        on_launched()
        work()

    monkeypatch.setattr(start.apple_events, "run", event_loop)

    assert start.main([]) == 0

    assert len(recorder.launched) == 1 and not recorder.defaults
    assert urlscheme.PAIRING_PAGE in recorder.everything() and CODE not in recorder.everything()


def test_a_link_the_running_app_receives_is_never_logged(tmp_path, store, clock, folder, recorder, monkeypatch, caplog):
    monkeypatch.setattr(app_browser, "current_system", recorder.system("darwin"))
    with caplog.at_level("DEBUG"):
        with running(tmp_path, store, clock) as opened:
            start.received_link(settings.Paths(folder), opened, LINK)
            start.received_link(settings.Paths(folder), opened, f"bewerbungsbegleiter://unbekannt?koppeln={CODE}")
            assert LinkExtension(CODE).proved(opened.server_address[1])
    assert caplog.records and CODE not in "\n".join(record.getMessage() for record in caplog.records)
    assert CODE not in recorder.everything()


@pytest.mark.skipif(sys.platform != "darwin", reason="the Apple Event manager is part of macOS")
def test_on_macos_the_apple_event_manager_hands_the_link_to_the_handler():
    received = []
    receiver = apple_events.Receiver(on_link=received.append)
    receiver.listen()
    try:
        status = dispatch_get_url(LINK)
    finally:
        receiver.forget()

    assert status == 0 and received == [LINK]


def dispatch_get_url(link: str) -> int:
    """A GURL event as Launch Services sends it, dispatched in this process to the handler that is installed."""
    runtime = apple_events.runtime()
    send, void = runtime.send, ctypes.c_void_p

    class AEDesc(ctypes.Structure):
        _fields_ = [("descriptorType", ctypes.c_uint32), ("dataHandle", ctypes.c_void_p)]

    descriptors = runtime.cls("NSAppleEventDescriptor")
    event = send(void, descriptors, "appleEventWithEventClass:eventID:targetDescriptor:returnID:transactionID:",
                 (ctypes.c_uint32, apple_events.INTERNET_EVENT), (ctypes.c_uint32, apple_events.GET_URL),
                 (void, None), (ctypes.c_int16, -1), (ctypes.c_int32, 0))
    text = send(void, runtime.cls("NSString"), "stringWithUTF8String:", (ctypes.c_char_p, link.encode("utf-8")))
    send(None, event, "setParamDescriptor:forKeyword:",
         (void, send(void, descriptors, "descriptorWithString:", (void, text))),
         (ctypes.c_uint32, apple_events.DIRECT_OBJECT))
    manager = send(void, runtime.cls("NSAppleEventManager"), "sharedAppleEventManager")
    reply = AEDesc()
    return send(ctypes.c_int16, manager, "dispatchRawAppleEvent:withRawReply:handlerRefCon:",
                (void, send(void, event, "aeDesc")), (void, ctypes.addressof(reply)), (void, None))


def test_the_extensions_link_without_a_code_works_as_before():
    assert urlscheme.open_request("bewerbungsbegleiter://oeffnen?browser=edge&koppeln=1") == urlscheme.OpenRequest(
        browser="edge", pair=True)
