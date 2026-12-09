"""The uninstaller of the classic Windows installer calls the app with a cleanup switch (#359)."""
import pathlib
import re

import removal
import start

INSTALLER = pathlib.Path(__file__).resolve().parents[1] / "installer.iss"


def uninstall_run_lines() -> list[str]:
    script = INSTALLER.read_text(encoding="utf-8")
    found = re.search(r"^\[UninstallRun\]\n(.*?)(?=^\[|\Z)", script, re.MULTILINE | re.DOTALL)
    assert found, "installer.iss has no [UninstallRun] section"
    return [line for line in found.group(1).splitlines() if line.strip() and not line.lstrip().startswith(";")]


def test_the_uninstaller_runs_the_app_with_the_switch_and_waits_for_it():
    lines = uninstall_run_lines()

    assert len(lines) == 1
    line = lines[0]
    assert 'Filename: "{app}\\{#AppExe}"' in line
    assert f'Parameters: "{removal.SWITCH}"' in line
    flags = re.search(r"Flags:\s*([^;]*)", line).group(1).split()
    assert "waituntilterminated" in flags and "runhidden" in flags
    assert "RunOnceId:" in line


def test_the_switch_is_recognised_among_other_arguments():
    assert removal.invoked([removal.SWITCH])
    assert not removal.invoked(["bewerbungsbegleiter://einladung?code=ABCD-EFGH"])


def test_the_switch_removes_without_opening_a_log_in_the_app_folder(monkeypatch, tmp_path):
    calls = []
    place = removal.Place(platform="win32", home=tmp_path, environ={}, app_dir=tmp_path / "app")
    monkeypatch.setattr(removal.Place, "here", classmethod(lambda cls: place))
    monkeypatch.setattr(removal.Tools, "real", classmethod(lambda cls: removal.Tools(keychain=None)))
    monkeypatch.setattr(removal, "stop_running", lambda app_dir: calls.append(("stop", app_dir)))
    monkeypatch.setattr(removal, "remove_all", lambda p, t: calls.append(("remove", p)) or removal.Report((), ()))
    monkeypatch.setattr(start, "_setup_logging", lambda paths: (_ for _ in ()).throw(AssertionError("log opened")))

    assert start.main([removal.SWITCH]) == 0
    assert calls == [("stop", place.app_dir), ("remove", place)]


def test_a_part_that_could_not_go_ends_the_switch_with_an_error(monkeypatch, tmp_path):
    place = removal.Place(platform="win32", home=tmp_path, environ={}, app_dir=tmp_path / "app")
    monkeypatch.setattr(removal.Place, "here", classmethod(lambda cls: place))
    monkeypatch.setattr(removal.Tools, "real", classmethod(lambda cls: removal.Tools(keychain=None)))
    monkeypatch.setattr(removal, "stop_running", lambda app_dir: None)
    monkeypatch.setattr(removal, "remove_all", lambda p, t: removal.Report((), (removal.KEYCHAIN,)))

    assert removal.run_switch() == 1


# The closing message of the uninstaller, as UI/UX ruled on 9.12.2026 (#359); the installer speaks with Sie.
UNINSTALLED = {
    "de": "Bewerbungsbegleiter wurde entfernt. Ihr Datenordner mit Angaben und Bewerbungen bleibt. "
          "Die Browser-Erweiterung entfernen Sie in Chrome oder Edge unter Erweiterungen.",
    "fr": "Bewerbungsbegleiter a été retiré. Votre dossier de données avec les informations et candidatures reste. "
          "Retirez l'extension dans Chrome ou Edge, sous Extensions.",
    "en": "Bewerbungsbegleiter has been removed. Your data folder with details and applications stays. "
          "Remove the browser extension in Chrome or Edge under Extensions.",
}


def test_every_installer_language_closes_with_the_ruled_message():
    script = INSTALLER.read_text(encoding="utf-8")
    languages = re.findall(r'^Name: "(\w+)"; MessagesFile:', script, re.MULTILINE)
    messages = re.search(r"^\[Messages\]\n(.*?)(?=^\[|\Z)", script, re.MULTILINE | re.DOTALL)
    assert languages and messages, "installer.iss names no language or has no [Messages] section"
    entries = dict(re.findall(r"^(\w+)\.UninstalledAll=(.*)$", messages.group(1), re.MULTILINE))

    assert entries == {language: UNINSTALLED[language] for language in languages}
