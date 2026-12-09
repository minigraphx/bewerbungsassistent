"""Removing the app leaves nothing of it outside the data folder (#359): every test runs in a temporary home.

The keychain and the Windows registry are fakes; the data folder, the browsers' own files and other programs' entries
must stay. Invented data only.
"""
import json
import pathlib

import keyring.errors
import pytest

import claude_setup
import removal
import settings
from ai import connection

UNRELATED = ("anderes-programm", "konto")


class FakeKeychain:
    """The keyring calls the app uses, on a dict; `broken` makes every call fail like a locked keychain."""

    def __init__(self, entries: dict, broken: bool = False, error: type = RuntimeError):
        self.entries = dict(entries)
        self.broken = broken
        self.error = error

    def get_password(self, service, account):
        if self.broken:
            raise self.error("locked")
        return self.entries.get((service, account))

    def delete_password(self, service, account):
        if self.broken:
            raise self.error("locked")
        if (service, account) not in self.entries:
            raise KeyError(account)  # keyring raises PasswordDeleteError then
        del self.entries[(service, account)]


def app_keychain() -> FakeKeychain:
    return FakeKeychain({(service, account): "geheim" for service in (connection.KEYRING_SERVICE, connection.OLD_KEYRING_SERVICE)
                         for account in (connection.KEYRING_ACCOUNT, connection.OWN_KEY_ACCOUNT)} | {UNRELATED: "bleibt"})


class FakeRegistry:
    """HKCU keys below Software, as paths; deleting a key deletes what lies below it."""

    def __init__(self, keys):
        self.keys = set(keys)

    def delete_tree(self, key: str) -> bool:
        found = {k for k in self.keys if k == key or k.startswith(key + "\\")}
        self.keys -= found
        return bool(found)


def write(path: pathlib.Path, text: str = "x") -> pathlib.Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def claude_config(path: pathlib.Path) -> pathlib.Path:
    content = {"mcpServers": {claude_setup.SERVER_NAME: {"command": "/apps/B"}, "anderer-server": {"command": "x"}}, "theme": "dark"}
    write(path, json.dumps(content))
    write(path.with_name(path.name + claude_setup.BACKUP_SUFFIX), json.dumps({"theme": "dark"}))
    return path


def app_folder(app_dir: pathlib.Path, data_dir: pathlib.Path) -> None:
    write(app_dir / settings.SETTINGS_FILE, json.dumps({"datenordner": str(data_dir)}))
    for name in (settings.INSTANCE_FILE, settings.LOG_FILE, settings.EXTENSIONS_FILE, "native-messaging-host.sh",
                 "erweiterung/manifest.json"):
        write(app_dir / name)


def data_folder(home: pathlib.Path) -> pathlib.Path:
    folder = home / "Documents" / "Bewerbungsbegleiter"
    write(folder / "cv.yaml", "name: Erfunden")
    write(folder / "bewerbungen" / "register.yaml", "[]")
    return folder


def files_in(folder: pathlib.Path) -> set[str]:
    return {str(path.relative_to(folder)) for path in folder.rglob("*")}


def place(platform: str, home: pathlib.Path, environ: dict | None = None) -> removal.Place:
    environ = environ or {}
    return removal.Place(platform=platform, home=home, environ=environ,
                         app_dir=settings.app_dir(environ, platform, home))


@pytest.fixture
def mac(tmp_path):
    home = tmp_path / "home"
    support = home / "Library" / "Application Support"
    data = data_folder(home)
    app_folder(support / "Bewerbungsbegleiter", data)
    write(support / "Bewerbungsassistent" / settings.SETTINGS_FILE)
    for browser in ("Google/Chrome", "Microsoft Edge"):
        hosts = support / browser / "NativeMessagingHosts"
        for name in ("bewerbungsbegleiter.json", "bewerbungsassistent.json", "fremder.host.json"):
            write(hosts / name)
    write(support / "Google/Chrome" / "Default" / "Preferences", "{}")
    config = claude_config(support / "Claude" / claude_setup.CONFIG_NAME)
    return home, data, config


def test_on_macos_nothing_of_the_app_stays_outside_the_data_folder(mac):
    home, data, config = mac
    keychain = app_keychain()
    before = files_in(data)

    report = removal.remove_all(place("darwin", home), removal.Tools(keychain=keychain))

    support = home / "Library" / "Application Support"
    assert not (support / "Bewerbungsbegleiter").exists() and not (support / "Bewerbungsassistent").exists()
    for browser in ("Google/Chrome", "Microsoft Edge"):
        assert sorted(p.name for p in (support / browser / "NativeMessagingHosts").iterdir()) == ["fremder.host.json"]
    assert (support / "Google/Chrome" / "Default" / "Preferences").is_file()
    content = json.loads(config.read_text(encoding="utf-8"))
    assert content == {"mcpServers": {"anderer-server": {"command": "x"}}, "theme": "dark"}
    assert not config.with_name(config.name + claude_setup.BACKUP_SUFFIX).exists()
    assert keychain.entries == {UNRELATED: "bleibt"}
    assert files_in(data) == before
    assert report.failed == ()
    assert set(report.removed) == {removal.APP_FOLDER, removal.KEYCHAIN, removal.CLAUDE_DESKTOP, removal.BROWSERS}


def test_a_second_run_finds_nothing_and_fails_at_nothing(mac):
    home, _, _ = mac
    removal.remove_all(place("darwin", home), removal.Tools(keychain=app_keychain()))

    report = removal.remove_all(place("darwin", home), removal.Tools(keychain=FakeKeychain({})))

    assert report == removal.Report(removed=(), failed=())


def test_a_keychain_that_fails_is_reported_and_the_rest_still_goes(mac):
    home, _, config = mac

    report = removal.remove_all(place("darwin", home), removal.Tools(keychain=FakeKeychain({}, broken=True)))

    assert report.failed == (removal.KEYCHAIN,)
    assert not (home / "Library" / "Application Support" / "Bewerbungsbegleiter").exists()
    assert not config.with_name(config.name + claude_setup.BACKUP_SUFFIX).exists()


def test_a_locked_keychain_has_its_own_code(mac):
    home, _, _ = mac
    keychain = FakeKeychain({}, broken=True, error=keyring.errors.KeyringLocked)

    report = removal.remove_all(place("darwin", home), removal.Tools(keychain=keychain))

    assert report.failed == (removal.KEYCHAIN_LOCKED,)


def test_without_a_keychain_library_the_keychain_is_skipped_quietly(mac):
    home, _, _ = mac

    report = removal.remove_all(place("darwin", home), removal.Tools(keychain=None))

    assert removal.KEYCHAIN not in report.removed + report.failed


def test_a_data_folder_inside_the_app_folder_is_never_touched(tmp_path):
    home = tmp_path / "home"
    app_dir = settings.app_dir({}, "darwin", home)
    data = app_dir / "Daten"
    write(data / "cv.yaml", "name: Erfunden")
    app_folder(app_dir, data)

    report = removal.remove_all(place("darwin", home), removal.Tools(keychain=None))

    assert files_in(data) == {"cv.yaml"}
    assert not (app_dir / settings.SETTINGS_FILE).exists() and not (app_dir / "erweiterung").exists()
    assert report.removed == (removal.APP_FOLDER,)


def test_a_data_folder_that_is_the_app_folder_stays_whole(tmp_path):
    home = tmp_path / "home"
    app_dir = settings.app_dir({}, "darwin", home)
    app_folder(app_dir, app_dir)
    before = files_in(app_dir)

    report = removal.remove_all(place("darwin", home), removal.Tools(keychain=None))

    assert files_in(app_dir) == before
    assert report.removed == ()


def test_a_data_folder_in_the_old_app_folder_named_by_the_new_settings_stays(tmp_path):
    home = tmp_path / "home"
    app_dir = settings.app_dir({}, "darwin", home)
    data = app_dir.with_name("Bewerbungsassistent") / "Daten"
    write(data / "cv.yaml", "name: Erfunden")
    write(data.parent / settings.LOG_FILE)
    app_folder(app_dir, data)

    removal.remove_all(place("darwin", home), removal.Tools(keychain=None))

    assert files_in(data) == {"cv.yaml"}
    assert not app_dir.exists() and not (data.parent / settings.LOG_FILE).exists()


@pytest.fixture
def linux(tmp_path):
    home = tmp_path / "home"
    config_home = home / ".config"
    data = data_folder(home)
    app_folder(config_home / "bewerbungsbegleiter", data)
    for browser in ("google-chrome", "chromium"):
        for name in ("bewerbungsbegleiter.json", "bewerbungsassistent.json", "fremder.host.json"):
            write(config_home / browser / "NativeMessagingHosts" / name)
    share = home / ".local" / "share"
    write(share / "applications" / "bewerbungsbegleiter.desktop")
    write(share / "applications" / "anderes.desktop")
    write(share / "icons" / "hicolor" / "128x128" / "apps" / "bewerbungsbegleiter.png")
    write(config_home / "mimeapps.list", "[Default Applications]\nx-scheme-handler/bewerbungsbegleiter=bewerbungsbegleiter.desktop\n"
          "x-scheme-handler/mailto=thunderbird.desktop\n\n[Added Associations]\n"
          "x-scheme-handler/bewerbungsbegleiter=bewerbungsbegleiter.desktop;\ntext/html=firefox.desktop;\n")
    config = claude_config(config_home / "Claude" / claude_setup.CONFIG_NAME)
    return home, data, config


def test_on_linux_the_menu_entry_icon_and_link_go_too(linux):
    home, data, config = linux
    before = files_in(data)

    report = removal.remove_all(place("linux", home), removal.Tools(keychain=app_keychain()))

    share = home / ".local" / "share"
    assert sorted(p.name for p in (share / "applications").iterdir()) == ["anderes.desktop"]
    assert not (share / "icons" / "hicolor" / "128x128" / "apps" / "bewerbungsbegleiter.png").exists()
    mime = (home / ".config" / "mimeapps.list").read_text(encoding="utf-8")
    assert "bewerbungsbegleiter" not in mime
    assert "x-scheme-handler/mailto=thunderbird.desktop" in mime and "text/html=firefox.desktop;" in mime
    assert not (home / ".config" / "bewerbungsbegleiter").exists()
    for browser in ("google-chrome", "chromium"):
        assert sorted(p.name for p in (home / ".config" / browser / "NativeMessagingHosts").iterdir()) == ["fremder.host.json"]
    assert claude_setup.SERVER_NAME not in json.loads(config.read_text(encoding="utf-8"))["mcpServers"]
    assert files_in(data) == before
    assert report.failed == ()
    assert removal.MENU_ENTRY in report.removed and removal.LINK in report.removed


def test_on_linux_the_xdg_folders_count(linux, tmp_path):
    home, _, _ = linux
    config_home = tmp_path / "config"
    data_home = tmp_path / "share"
    write(config_home / "bewerbungsbegleiter" / settings.LOG_FILE)
    write(data_home / "applications" / "bewerbungsbegleiter.desktop")
    write(config_home / "mimeapps.list", "[Default Applications]\nx-scheme-handler/bewerbungsbegleiter=bewerbungsbegleiter.desktop\n")
    environ = {"XDG_CONFIG_HOME": str(config_home), "XDG_DATA_HOME": str(data_home)}

    removal.remove_all(place("linux", home, environ), removal.Tools(keychain=None))

    assert not (config_home / "bewerbungsbegleiter").exists()
    assert not (data_home / "applications" / "bewerbungsbegleiter.desktop").exists()
    assert "bewerbungsbegleiter" not in (config_home / "mimeapps.list").read_text(encoding="utf-8")


def test_on_windows_the_keys_of_browsers_and_link_go_and_others_stay(tmp_path):
    home = tmp_path / "home"
    roaming = tmp_path / "Roaming"
    environ = {"APPDATA": str(roaming)}
    data = data_folder(home)
    app_folder(roaming / "Bewerbungsbegleiter", data)
    config = claude_config(roaming / "Claude" / claude_setup.CONFIG_NAME)
    ours = [rf"{key}\{name}" for key in ("Software\\Google\\Chrome\\NativeMessagingHosts", "Software\\Microsoft\\Edge\\NativeMessagingHosts",
                                          "Software\\Chromium\\NativeMessagingHosts", "Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts")
            for name in ("bewerbungsbegleiter", "bewerbungsassistent")]
    links = ["Software\\Classes\\bewerbungsbegleiter", "Software\\Classes\\bewerbungsbegleiter\\shell\\open\\command",
             "Software\\Classes\\bewerbungsassistent"]
    others = ["Software\\Google\\Chrome\\NativeMessagingHosts\\fremder.host", "Software\\Classes\\mailto"]
    registry = FakeRegistry(ours + links + others)

    report = removal.remove_all(place("win32", home, environ), removal.Tools(keychain=app_keychain(), delete_registry_tree=registry.delete_tree))

    assert registry.keys == set(others)
    assert not (roaming / "Bewerbungsbegleiter").exists()
    assert claude_setup.SERVER_NAME not in json.loads(config.read_text(encoding="utf-8"))["mcpServers"]
    assert files_in(data) == {"cv.yaml", "bewerbungen", "bewerbungen/register.yaml"}
    assert report.failed == ()
    assert set(report.removed) == {removal.APP_FOLDER, removal.KEYCHAIN, removal.CLAUDE_DESKTOP, removal.BROWSERS, removal.LINK}


def test_a_claude_desktop_config_without_the_entry_is_left_as_it_is(tmp_path):
    home = tmp_path / "home"
    config = write(home / ".config" / "Claude" / claude_setup.CONFIG_NAME, '{"mcpServers": {"anderer-server": {}}}')
    before = config.read_bytes()

    report = removal.remove_all(place("linux", home), removal.Tools(keychain=None))

    assert config.read_bytes() == before
    assert removal.CLAUDE_DESKTOP not in report.removed
