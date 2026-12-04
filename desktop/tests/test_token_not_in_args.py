"""On macOS the token never travels in the arguments of a browser or open (#466, HIGH 3 of the review of #465).

Another account reads process arguments with `ps` on macOS. The address with the token goes into a redirect page in
the app folder, readable by the person alone; the browser only gets that file. Windows and Linux keep the address for
now (see app_browser.py). No test starts a real browser or touches the real app folder; the token is invented.
"""
import os
import pathlib
import sys

import pytest

import app_browser
import redirect_page
import routes_browser
import settings
import start
import urlscheme
from redirect_target import destination, file_of

MARK = "erfunden466abc"  # stands for the token of this run
EARLIER_MARK = "frueher466xyz"  # stands for the token of an earlier run
ADDRESS = f"http://127.0.0.1:31470/?t={MARK}"
WINDOWS_PROGRAMS = {"chrome.exe": r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                    "msedge.exe": r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"}


class Recorder:
    def __init__(self, exit_code=None):
        self.exit_code = exit_code
        self.launched: list[list[str]] = []
        self.defaults: list[str] = []

    def launch(self, command):
        self.launched.append(command)
        return self.exit_code

    def open_default(self, address):
        self.defaults.append(address)
        return True


def system(platform, folder, recorder):
    return app_browser.System(
        redirect_dir=folder, platform=platform, home=pathlib.Path("/Users/muster"),
        which=lambda name: f"/usr/bin/{name}",
        exists=lambda path: True,
        app_path=WINDOWS_PROGRAMS.get,
        launch=recorder.launch, open_default=recorder.open_default)


@pytest.fixture
def folder(tmp_path):
    return tmp_path / "app"


# ---------- every launch path ----------

@pytest.mark.parametrize("browser, name", [("chrome", "Google Chrome"), ("edge", "Microsoft Edge")])
def test_on_macos_a_named_browser_gets_the_redirect_file_and_never_the_token(folder, browser, name):
    recorder = Recorder()

    assert app_browser.open_in(browser, ADDRESS, system("darwin", folder, recorder))

    [command] = recorder.launched
    assert command[:3] == ["open", "-a", name] and all(MARK not in argument for argument in command)
    assert file_of(command[-1]) == folder / redirect_page.FILE_NAME
    assert destination(file_of(command[-1])) == ADDRESS


def test_on_macos_the_default_browser_gets_the_redirect_file_as_a_file_address(folder):
    recorder = Recorder()

    assert app_browser.open_app(settings.DEFAULT_BROWSER, ADDRESS, system("darwin", folder, recorder)) is None

    [target] = recorder.defaults
    assert MARK not in target and target.startswith("file:")
    assert destination(file_of(target)) == ADDRESS


@pytest.mark.parametrize("platform, program", [
    ("win32", WINDOWS_PROGRAMS["msedge.exe"]),  # foreign command lines are closed; the Store package hides the file
    ("linux", "/usr/bin/microsoft-edge"),  # until the Linux item settles where Snap and Flatpak browsers read a file
])
def test_windows_and_linux_keep_the_address_and_write_no_file(folder, platform, program):
    recorder = Recorder()
    current = system(platform, folder, recorder)

    assert app_browser.open_in("edge", ADDRESS, current)
    assert app_browser.open_app(settings.DEFAULT_BROWSER, ADDRESS, current) is None

    assert recorder.launched == [[program, ADDRESS]] and recorder.defaults == [ADDRESS]
    assert not folder.exists()


def test_on_macos_the_chosen_browser_and_its_fallback_get_no_token(folder):
    recorder = Recorder(exit_code=1)

    assert app_browser.open_app("chrome", ADDRESS, system("darwin", folder, recorder)) == "chrome"

    assert all(MARK not in argument for command in recorder.launched for argument in command)
    [target] = recorder.defaults
    assert MARK not in target
    assert destination(file_of(target)) == app_browser.with_notice(ADDRESS, "chrome")


def test_on_macos_the_route_that_opens_a_page_in_the_extensions_browser_passes_no_token(folder):
    recorder = Recorder()
    entry = lambda page: f"http://127.0.0.1:31470/{page}?t={MARK}"
    _, post = routes_browser.make_routes(routes_browser.BrowserRoutes(
        paths=settings.Paths(folder), system=lambda where: system("darwin", where, recorder), entry=entry))

    post["/api/app/browser/oeffnen"](None, {}, {"browser": "chrome", "seite": "einrichtung"})

    [command] = recorder.launched
    assert command[:3] == ["open", "-a", "Google Chrome"] and MARK not in " ".join(command)
    assert destination(file_of(command[-1])) == f"{entry('einrichtung')}#erweiterung"


def test_on_macos_the_start_and_the_extensions_link_open_through_the_app_folder(folder, monkeypatch):
    paths = settings.Paths(folder)
    recorder = Recorder()
    monkeypatch.setattr(app_browser, "current_system", lambda where: system("darwin", where, recorder))
    settings.set_app_browser(paths, "chrome")

    start.open_app(paths, ADDRESS)
    start.link_page(paths, urlscheme.OpenRequest("edge", True), ADDRESS)

    assert len(recorder.launched) == 2
    assert all(MARK not in argument for command in recorder.launched for argument in command)
    assert destination(folder / redirect_page.FILE_NAME) == f"{ADDRESS}&{urlscheme.PAIRING_PAGE}"


# ---------- the redirect file ----------

@pytest.mark.skipif(sys.platform == "win32", reason="Windows guards the app folder with its ACL, not with mode bits")
def test_the_redirect_file_is_readable_by_the_person_alone_even_over_a_wider_old_file(folder):
    folder.mkdir()
    (folder / redirect_page.FILE_NAME).write_text("alt", encoding="utf-8")
    os.chmod(folder / redirect_page.FILE_NAME, 0o644)

    page = redirect_page.write(folder, ADDRESS)

    assert page.stat().st_mode & 0o777 == 0o600


def test_the_redirect_file_leads_to_the_page_with_fragment_and_parameters(folder):
    address = f"{ADDRESS}&{urlscheme.PAIRING_PAGE}#erweiterung"

    assert destination(redirect_page.write(folder, address)) == address


def test_a_new_address_overwrites_the_old_token_and_leaves_no_other_file(folder):
    redirect_page.write(folder, f"http://127.0.0.1:31471/?t={EARLIER_MARK}")
    redirect_page.write(folder, ADDRESS)

    assert [path.name for path in folder.iterdir()] == [redirect_page.FILE_NAME]
    assert EARLIER_MARK not in (folder / redirect_page.FILE_NAME).read_text(encoding="utf-8")


def test_removing_the_file_is_quiet_when_it_is_gone(folder):
    redirect_page.write(folder, ADDRESS)
    redirect_page.remove(folder)
    redirect_page.remove(folder)

    assert not (folder / redirect_page.FILE_NAME).exists()


@pytest.mark.parametrize("address", ["https://example.ch/?t=x", "http://localhost:31470/?t=x", "file:///etc/passwd",
                                     'http://127.0.0.1:31470/?t=x"><script>', "javascript:alert(1)"])
def test_only_an_address_of_this_app_goes_into_the_redirect(folder, address):
    with pytest.raises(ValueError):
        redirect_page.write(folder, address)
    assert not (folder / redirect_page.FILE_NAME).exists()


def test_on_macos_a_stale_file_from_an_earlier_run_never_carries_its_token_past_the_start(folder, monkeypatch):
    import presence
    import server

    class NoWatchdog(presence.Watchdog):
        def start(self):
            pass

        def stop(self):
            pass

    def interrupted(self, poll_interval=0.5):
        raise KeyboardInterrupt

    seen = []
    folder.mkdir()
    (folder / redirect_page.FILE_NAME).write_text(f"http://127.0.0.1:31471/?t={EARLIER_MARK}", encoding="utf-8")
    monkeypatch.delenv("BEWERBUNGSBEGLEITER_KI_URL", raising=False)
    monkeypatch.setattr(presence, "Watchdog", NoWatchdog)
    monkeypatch.setattr(app_browser, "current_system", lambda where: app_browser.System(
        redirect_dir=where, platform="darwin", open_default=lambda target: seen.append(destination(file_of(target))) or True))
    monkeypatch.setattr(start, "prepare_extension", lambda paths: None)
    monkeypatch.setattr(start, "adopt_claude_entry", lambda config, command: None)
    monkeypatch.setattr(start, "_apply_build_defaults", lambda defaults: None)
    monkeypatch.setattr(server.Server, "serve_forever", interrupted)

    assert start.serve(settings.Paths(folder), None) == 0

    assert len(seen) == 1 and EARLIER_MARK not in seen[0]
    assert not (folder / redirect_page.FILE_NAME).exists(), "the app removes the file when it quits"
