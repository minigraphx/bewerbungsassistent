"""The app in the Store package (#410, G133; docs/design/erweiterung-lokal.md, «Paket für den Microsoft Store»):
no Native Messaging host, no unpacked extension, and Claude Desktop only in a settings file that already exists."""
import json
import pathlib

import pytest

import claude_setup
import routes_claude
import routes_setup
import settings
import start

COMMAND = ("C:/Users/erfunden/AppData/Local/Microsoft/WindowsApps/bewerbungsbegleiter.exe", "--mcp")


def test_in_the_package_the_app_registers_no_host_and_unpacks_no_extension(tmp_path, monkeypatch):
    paths = settings.Paths(tmp_path / "app")
    done = []
    monkeypatch.setattr(start.native_messaging, "register", lambda *a, **k: done.append("register") or [])
    monkeypatch.setattr(start.native_messaging, "forget_old_host", lambda *a, **k: done.append("forget"))
    monkeypatch.setattr(start.extension, "install", lambda *a, **k: done.append("install") or tmp_path / "ext")

    assert start.prepare_extension(paths, packaged=True) is None
    assert done == []

    assert start.prepare_extension(paths, packaged=False) == tmp_path / "ext"
    assert done == ["forget", "register", "install"], "the installer build keeps both ways"


def setup_state(tmp_path, **extra) -> routes_setup.Setup:
    return routes_setup.Setup(paths=settings.Paths(tmp_path / "app"), switch=lambda folder: None,
                              suggestion=tmp_path / "Bewerbungen", **extra)


def test_the_setup_offers_the_stores_in_the_package_and_no_folder(tmp_path):
    assert routes_setup.extension_info(setup_state(tmp_path, store_package=True)) == {"paket": True}
    assert routes_setup.extension_info(setup_state(tmp_path)) is None, "the plain app has no extension step"
    folder = tmp_path / "erweiterung"
    folder.mkdir()
    (folder / "manifest.json").write_text('{"version": "0.4.0"}', encoding="utf-8")
    assert routes_setup.extension_info(setup_state(tmp_path, extension_dir=folder)) == {"ordner": str(folder), "version": "0.4.0"}


def test_claude_desktop_only_in_a_file_that_exists_when_asked(tmp_path):
    config = tmp_path / "Claude" / "claude_desktop_config.json"

    with pytest.raises(claude_setup.NotSetUp):
        claude_setup.enter_in_desktop(config, list(COMMAND), only_existing=True)
    assert not config.parent.exists(), "no folder MSIX would hide where Claude Desktop does not look"

    config.parent.mkdir()
    config.write_text('{"mcpServers": {}}', encoding="utf-8")
    claude_setup.enter_in_desktop(config, list(COMMAND), only_existing=True)
    assert claude_setup.SERVER_NAME in json.loads(config.read_text(encoding="utf-8"))["mcpServers"]


def test_outside_the_package_the_entry_still_makes_the_file(tmp_path):
    config = tmp_path / "Claude" / "claude_desktop_config.json"
    claude_setup.enter_in_desktop(config, list(COMMAND))
    assert claude_setup.is_entered(config)


def claude_state(tmp_path, only_existing: bool) -> tuple[dict, routes_claude.ClaudeRoutes]:
    paths = settings.Paths(tmp_path / "app")
    settings.set_claude_access(paths, True)
    setup = routes_claude.ClaudeRoutes(paths=paths, config=tmp_path / "Claude" / "claude_desktop_config.json",
                                       command=COMMAND, skills=tmp_path / "skills", only_existing=only_existing)
    return routes_claude.state_of(setup), setup


def test_the_page_hears_when_claude_desktop_is_not_set_up_yet(tmp_path):
    state, setup = claude_state(tmp_path, only_existing=True)
    assert state["desktop_fehlt"] is True
    setup.config.parent.mkdir()
    setup.config.write_text("{}", encoding="utf-8")
    assert routes_claude.state_of(setup)["desktop_fehlt"] is False
    assert claude_state(tmp_path / "anders", only_existing=False)[0]["desktop_fehlt"] is False


def test_entering_without_the_file_is_refused_with_the_words_of_step_12(tmp_path):
    _, setup = claude_state(tmp_path, only_existing=True)
    _, post = routes_claude.make_routes(setup)
    with pytest.raises(ValueError, match="Claude Desktop ist auf diesem Computer noch nicht eingerichtet"):
        post["/api/claude/desktop"](None, {}, {"eintragen": True})
    assert not setup.config.parent.exists()


def test_the_app_asks_for_an_existing_file_only_in_the_package(tmp_path, monkeypatch):
    paths = settings.Paths(tmp_path / "app")
    monkeypatch.setattr(start, "_host_executable", lambda paths: pathlib.PurePath("/app/Bewerbungsbegleiter"))
    # Never the real settings of Claude Desktop on this computer
    monkeypatch.setattr(claude_setup, "desktop_config", lambda *a: tmp_path / "Claude" / "claude_desktop_config.json")
    monkeypatch.setattr(start, "adopt_claude_entry", lambda config, command: None)
    assert start.claude_routes(paths, packaged=True).only_existing is True
    assert start.claude_routes(paths, packaged=False).only_existing is False
