"""The first setup follows the system language before a data folder exists (#446, G10, Andy 2.12.2026).

On a fresh start the app runs on its placeholder folder. It reads the language of the system (macOS, Windows, Linux)
and, when that is French or English, keeps it there as the app language, so Einrichtung comes in it and the switch at
its top shows it. Choosing the data folder carries it into that folder's sprachen.yaml (#435). A German system, or one
in a language the app does not have, changes nothing. All system settings here are invented in a temporary folder.
"""
import http.client
import json
import plistlib
import threading

import pytest
import yaml

import app
import language_settings
import routes_setup
import settings
import setup
import start
import system_language
import ui_texts

PAGE = "/einrichtung"


# Reading the system language


def global_preferences(home, languages, fmt=plistlib.FMT_BINARY):
    folder = home / "Library" / "Preferences"
    folder.mkdir(parents=True)
    (folder / ".GlobalPreferences.plist").write_bytes(plistlib.dumps({"AppleLanguages": languages}, fmt=fmt))


def test_macos_names_the_first_language_of_the_persons_list_that_the_app_has(tmp_path):
    global_preferences(tmp_path, ["it-CH", "fr-CH", "de-CH"])
    assert system_language.detect("darwin", {}, tmp_path) == "fr"


def test_macos_reads_an_xml_list_too_and_english_variants_count_as_english(tmp_path):
    global_preferences(tmp_path, ["en-GB"], fmt=plistlib.FMT_XML)
    assert system_language.detect("darwin", {}, tmp_path) == "en"


def test_macos_without_a_readable_list_falls_back_to_the_environment_then_german(tmp_path):
    assert system_language.detect("darwin", {"LANG": "fr_CH.UTF-8"}, tmp_path) == "fr"
    broken = tmp_path / "Library" / "Preferences"
    broken.mkdir(parents=True)
    (broken / ".GlobalPreferences.plist").write_bytes(b"not a plist")
    assert system_language.detect("darwin", {}, tmp_path) == "de"


def test_linux_reads_language_then_lc_all_lc_messages_and_lang(tmp_path):
    assert system_language.detect("linux", {"LANGUAGE": "it:en_GB:de", "LANG": "de_CH.UTF-8"}, tmp_path) == "en"
    assert system_language.detect("linux", {"LC_ALL": "fr_FR.UTF-8", "LANG": "en_US.UTF-8"}, tmp_path) == "fr"
    assert system_language.detect("linux", {"LC_MESSAGES": "en_US.UTF-8"}, tmp_path) == "en"
    assert system_language.detect("linux", {"LANG": "C.UTF-8"}, tmp_path) == "de"
    assert system_language.detect("linux", {"LANG": "it_CH.UTF-8"}, tmp_path) == "de"


def test_windows_reads_the_language_of_the_user_interface(tmp_path):
    french_swiss = 0x100C
    assert system_language.detect("win32", {}, tmp_path, windows_ui=lambda: french_swiss) == "fr"
    assert system_language.detect("win32", {}, tmp_path, windows_ui=lambda: 0x0809) == "en"  # English (UK)
    assert system_language.detect("win32", {}, tmp_path, windows_ui=lambda: None) == "de"


# The placeholder folder of the first start


def test_a_fresh_start_on_a_french_system_keeps_french_on_the_placeholder(tmp_path):
    paths = settings.Paths(tmp_path / "app")

    folder = start.start_folder(paths, system=lambda: "fr")

    assert folder == setup.placeholder_dir(paths)
    assert language_settings.app_language(folder) == "fr"


def test_a_german_system_writes_nothing(tmp_path):
    paths = settings.Paths(tmp_path / "app")

    folder = start.start_folder(paths, system=lambda: "de")

    assert not (folder / language_settings.FILE).exists()


def test_a_language_chosen_on_the_placeholder_stays_whatever_the_system_says(tmp_path):
    paths = settings.Paths(tmp_path / "app")
    placeholder = setup.placeholder_dir(paths)
    (placeholder / language_settings.FILE).write_text("app: de\n", encoding="utf-8")

    start.start_folder(paths, system=lambda: "en")

    assert language_settings.app_language(placeholder) == "de"


def test_once_a_folder_was_chosen_the_system_no_longer_counts(tmp_path):
    paths = settings.Paths(tmp_path / "app")
    settings.remember_data_dir(paths, tmp_path / "usb-stick" / "daten")  # chosen, but not plugged in

    folder = start.start_folder(paths, system=lambda: "fr")

    assert folder == setup.placeholder_dir(paths)
    assert not (folder / language_settings.FILE).exists()


# The page under the preview, the switch and the chosen folder


@pytest.fixture
def preview(monkeypatch):
    monkeypatch.setenv(ui_texts.PREVIEW_ENV, "1")


def first_start(tmp_path, language):
    """The app as on a fresh start on a system in `language`, switching folders as the desktop app does."""
    paths = settings.Paths(tmp_path / "app")
    server = app.erstelle_server(start.start_folder(paths, system=lambda: language))

    def switch(folder):
        server.kontext = app.erstelle_kontext(folder)
        return server.kontext

    state = routes_setup.Setup(paths=paths, switch=switch, suggestion=tmp_path / "Dokumente" / "Bewerbungsbegleiter",
                               downloads=tmp_path / "Downloads")
    get_routes, post_routes = routes_setup.make_routes(state)
    server.routen_get.update(get_routes)
    server.routen_post.update(post_routes)
    threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
    return server


@pytest.fixture
def servers():
    started = []
    yield started
    for server in started:
        server.shutdown()
        server.server_close()


def connect(server):
    port = server.server_address[1]
    return http.client.HTTPConnection("127.0.0.1", port, timeout=30), {"Host": f"127.0.0.1:{port}"}


def page(server, path=PAGE) -> str:
    connection, headers = connect(server)
    connection.request("GET", f"/?t={server.token}", headers=headers)
    cookie = connection.getresponse()
    cookie.read()
    connection.request("GET", path, headers={**headers, "Cookie": cookie.getheader("Set-Cookie").split(";", 1)[0]})
    answer = connection.getresponse()
    body = answer.read().decode("utf-8")
    connection.close()
    assert answer.status == 200
    return body


def post(server, path, body) -> dict:
    connection, headers = connect(server)
    connection.request("POST", path, body=json.dumps(body),
                       headers={**headers, "X-Token": server.token, "Content-Type": "application/json"})
    answer = connection.getresponse()
    data = json.loads(answer.read())
    connection.close()
    assert answer.status == 200, data
    return data


def get(server, path) -> dict:
    connection, headers = connect(server)
    connection.request("GET", f"{path}?t={server.token}", headers=headers)
    answer = connection.getresponse()
    data = json.loads(answer.read())
    connection.close()
    return data


def stored(folder) -> dict:
    path = folder / language_settings.FILE
    return yaml.safe_load(path.read_text(encoding="utf-8")) if path.is_file() else {}


def test_a_french_system_shows_einrichtung_in_french_and_the_folder_keeps_it(tmp_path, preview, servers):
    server = first_start(tmp_path, "fr")
    servers.append(server)

    assert '<html lang="fr">' in page(server)
    assert get(server, "/api/sprachen")["app"] == "fr", "the switch at the top shows French"

    folder = tmp_path / "Bewerbungsbegleiter"
    answer = post(server, "/api/app/datenordner", {"pfad": str(folder)})

    assert answer["sprache"] == {"ergebnis": "uebernommen", "app": "fr"}
    assert stored(folder) == {"app": "fr"}


def test_the_switch_changes_the_language_and_the_folder_gets_the_choice(tmp_path, preview, servers):
    server = first_start(tmp_path, "fr")
    servers.append(server)

    post(server, "/api/sprachen", {"app": "en"})

    assert '<html lang="en">' in page(server)
    folder = tmp_path / "Bewerbungsbegleiter"
    post(server, "/api/app/datenordner", {"pfad": str(folder)})
    assert stored(folder) == {"app": "en"}


def test_a_german_system_is_unchanged(tmp_path, preview, servers):
    server = first_start(tmp_path, "de")
    servers.append(server)

    assert '<html lang="de">' in page(server)
    folder = tmp_path / "Bewerbungsbegleiter"
    answer = post(server, "/api/app/datenordner", {"pfad": str(folder)})

    assert answer["sprache"] is None
    assert not (folder / language_settings.FILE).exists()
