"""«App entfernen» in Einstellungen › Erweitert (#359, G150): what is there, then the removal and its report.

A temporary home and a fake keychain; the app never quits for real here.
"""
import json
import logging
import pathlib

import pytest

import claude_setup
import removal
import routes_removal
import settings
from ai import connection
from test_removal import FakeKeychain, app_folder, claude_config, data_folder, write


def routes_for(tmp_path, platform="darwin", environ=None, keychain=None, packaged=False, released=None):
    home = tmp_path / "home"
    environ = environ or {}
    app_dir = settings.app_dir(environ, platform, home)
    stops = []
    routes = routes_removal.RemovalRoutes(
        paths=settings.Paths(app_dir), stop_soon=lambda: stops.append(True),
        place=lambda: removal.Place(platform=platform, home=home, environ=environ, app_dir=app_dir),
        tools=lambda: removal.Tools(keychain=keychain), packaged=lambda: packaged,
        release_log=(released.append if released is not None else lambda folder: None))
    return routes, home, app_dir, stops


def get(routes):
    found, _ = routes_removal.make_routes(routes)
    return found[routes_removal.ROUTE](None, {}, None).wert


def post(routes, body):
    _, found = routes_removal.make_routes(routes)
    return found[routes_removal.ROUTE](None, {}, body).wert


def test_the_classic_windows_install_has_no_route_so_the_card_stays_hidden(tmp_path):
    routes, *_ = routes_for(tmp_path, platform="win32", environ={"APPDATA": str(tmp_path / "Roaming")})

    assert routes_removal.make_routes(routes) == ({}, {})


@pytest.mark.parametrize("platform, environ, packaged, kind", [
    ("win32", {}, True, removal.STORE),
    ("darwin", {}, False, removal.MACOS),
    ("linux", {"APPIMAGE": "/apps/B.AppImage"}, False, removal.APPIMAGE),
    ("linux", {}, False, removal.LINUX),
])
def test_the_page_learns_the_kind_of_install(tmp_path, platform, environ, packaged, kind):
    routes, *_ = routes_for(tmp_path, platform=platform, environ=environ, packaged=packaged)

    assert get(routes)["art"] == kind


def test_the_dialog_learns_only_what_is_there(tmp_path):
    keychain = FakeKeychain({(connection.KEYRING_SERVICE, connection.KEYRING_ACCOUNT): "geheim"})
    routes, *_ = routes_for(tmp_path, keychain=keychain)

    assert get(routes)["vorhanden"] == {"zugang": True, "eigenerSchluessel": False, "claudeDesktop": False,
                                        "schluesselbundUnklar": False}


def test_an_own_key_an_old_access_and_a_claude_backup_count_as_there(tmp_path):
    keychain = FakeKeychain({(connection.KEYRING_SERVICE, connection.OWN_KEY_ACCOUNT): "geheim",
                             (connection.OLD_KEYRING_SERVICE, connection.KEYRING_ACCOUNT): "alt"})
    routes, home, _, _ = routes_for(tmp_path, keychain=keychain)
    config = home / "Library" / "Application Support" / "Claude" / claude_setup.CONFIG_NAME
    write(config.with_name(config.name + claude_setup.BACKUP_SUFFIX), "{}")

    assert get(routes)["vorhanden"] == {"zugang": True, "eigenerSchluessel": True, "claudeDesktop": True,
                                        "schluesselbundUnklar": False}


def test_asking_what_is_there_changes_nothing(tmp_path):
    keychain = FakeKeychain({(connection.KEYRING_SERVICE, connection.KEYRING_ACCOUNT): "geheim"})
    routes, home, app_dir, stops = routes_for(tmp_path, keychain=keychain)
    data = data_folder(home)
    app_folder(app_dir, data)
    config = claude_config(home / "Library" / "Application Support" / "Claude" / claude_setup.CONFIG_NAME)
    before = config.read_bytes()

    assert get(routes)["vorhanden"]["claudeDesktop"] is True
    assert keychain.entries and config.read_bytes() == before and (app_dir / settings.SETTINGS_FILE).is_file()
    assert stops == []


def test_an_unreadable_keychain_is_said_so_the_dialog_still_warns_about_the_access(tmp_path):
    routes, *_ = routes_for(tmp_path, keychain=FakeKeychain({}, broken=True))

    assert get(routes)["vorhanden"] == {"zugang": False, "eigenerSchluessel": False, "claudeDesktop": False,
                                        "schluesselbundUnklar": True}


def test_removing_needs_the_confirmation(tmp_path):
    routes, _, app_dir, stops = routes_for(tmp_path)
    write(app_dir / settings.LOG_FILE)

    for body in (None, {}, {"bestaetigt": "ja"}):
        with pytest.raises(ValueError):
            post(routes, body)
    assert (app_dir / settings.LOG_FILE).is_file() and stops == []


def test_removing_reports_by_code_names_the_folders_and_then_quits(tmp_path):
    released = []
    keychain = FakeKeychain({(connection.KEYRING_SERVICE, connection.KEYRING_ACCOUNT): "geheim"})
    routes, home, app_dir, stops = routes_for(tmp_path, keychain=keychain, released=released)
    data = data_folder(home)
    app_folder(app_dir, data)

    answer = post(routes, {"bestaetigt": True})

    assert answer == {"art": removal.MACOS, "entfernt": [removal.KEYCHAIN, removal.APP_FOLDER], "nichtEntfernt": [],
                      "appOrdner": str(app_dir), "datenordner": str(data), "appimage": None}
    assert released == [app_dir]
    assert stops == [True]
    assert not app_dir.exists() and (data / "cv.yaml").is_file()


def test_a_part_that_stays_is_reported_and_the_app_still_quits(tmp_path):
    routes, _, _, stops = routes_for(tmp_path, keychain=FakeKeychain({}, broken=True))

    answer = post(routes, {"bestaetigt": True})

    assert answer["nichtEntfernt"] == [removal.KEYCHAIN]
    assert answer["datenordner"] is None
    assert stops == [True]


def test_the_appimage_file_is_named_for_the_last_step(tmp_path):
    routes, *_ = routes_for(tmp_path, platform="linux", environ={"APPIMAGE": "/apps/B.AppImage"})

    assert post(routes, {"bestaetigt": True})["appimage"] == "/apps/B.AppImage"


def test_releasing_the_log_closes_only_handlers_in_the_app_folder(tmp_path):
    app_dir = tmp_path / "app"
    app_dir.mkdir()
    ours = logging.FileHandler(app_dir / settings.LOG_FILE, encoding="utf-8")
    other = logging.FileHandler(tmp_path / "anderes.log", encoding="utf-8")
    root = logging.getLogger()
    root.addHandler(ours)
    root.addHandler(other)
    try:
        routes_removal.release_log(app_dir)

        assert ours not in root.handlers and other in root.handlers
        assert ours.stream is None
    finally:
        root.removeHandler(other)
        other.close()
        ours.close()
