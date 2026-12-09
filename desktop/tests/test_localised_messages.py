"""The messages that stayed German in a French or English app (#560): keychain, macOS update, Claude Desktop and the
MCP server, with the three other German-only texts of the same desktop files (coordinator, 9.12.2026). Each has fr
and en in the catalog and reaches the person as a T, so the server (or the MCP server itself) says it in the app
language, and the fr and en guide quote it as the app says it. Only invented folders are used."""
import pathlib
import subprocess
import sys

import pytest

import claude_setup
import mcp_server
import settings
import ui_texts
import updates
import updates_macos
from ai import connection, invitation, own_key
from server import message_of
from translation_catalog import current
from ui_message import T

MESSAGES = {
    "own key, keychain": own_key.NO_KEYCHAIN,
    "invitation, keychain": invitation.NO_KEYCHAIN,
    "Linux keychain hint": connection.KEYCHAIN_HINT_LINUX,
    "move to Applications": updates_macos.MOVE_FIRST,
    "signature unknown": updates_macos.SIGNATURE_UNKNOWN,
    "signature wrong": updates_macos.SIGNATURE_WRONG,
    "Claude Desktop unreadable": claude_setup.UNREADABLE,
    "Claude access off": mcp_server.SWITCHED_OFF,
    "download incomplete": updates_macos.INCOMPLETE,
    "new version not stored": updates_macos.NOT_STORED,
    "unknown skill": claude_setup.UNKNOWN_SKILL,
}


@pytest.mark.parametrize("name", MESSAGES)
@pytest.mark.parametrize("language", ["fr", "en"])
def test_every_message_has_its_own_text_in_french_and_english(name, language):
    german = MESSAGES[name]
    said = current().text(german, language)
    assert said and said != german, f"{name}: no {language} text"


def said_as_t(caught: pytest.ExceptionInfo, german: str) -> bool:
    message = message_of(caught.value)
    return isinstance(message, T) and message == german


@pytest.mark.parametrize("platform, hinted", [("darwin", False), ("win32", False), ("linux", True)])
def test_a_keychain_problem_is_said_in_the_app_language_with_the_linux_hint(monkeypatch, platform, hinted):
    monkeypatch.setattr(sys, "platform", platform)
    for german in (own_key.NO_KEYCHAIN, invitation.NO_KEYCHAIN):
        message = connection.keychain_problem(german)
        expected = current().text(german, "en")
        if hinted:
            expected += " " + current().text(connection.KEYCHAIN_HINT_LINUX, "en")
            assert message == f"{german} {connection.KEYCHAIN_HINT_LINUX}", "German stays as it was"
        assert isinstance(message, T) and ui_texts.uebersetze(message, "en") == expected


def test_the_place_problem_of_the_macos_app_is_a_t(tmp_path):
    problem = updates_macos.place_problem(tmp_path / "AppTranslocation" / "Bewerbungsbegleiter.app")
    assert isinstance(problem, T)
    assert ui_texts.uebersetze(problem, "fr") == current().text(updates_macos.MOVE_FIRST, "fr")


def tools(codesign_code: int = 0):
    """ditto and codesign without macOS: ditto always works, codesign answers with `codesign_code`."""
    def run(args, **kwargs):
        return subprocess.CompletedProcess(args, codesign_code if args[0] == updates_macos.CODESIGN else 0, "", "")
    return run


def unpacked(tmp_path: pathlib.Path, with_app: bool = True) -> tuple[pathlib.Path, pathlib.Path]:
    staging = tmp_path / "staging"
    inside = staging / updates_macos.NEW_APP / updates_macos.INSIDE
    (inside.parent if with_app else staging).mkdir(parents=True)
    if with_app:
        inside.write_text("neu")
    archive = tmp_path / "paket.zip"
    archive.write_bytes(b"PK")
    return archive, staging


def test_an_unknown_signing_identity_stops_the_update_with_a_t(tmp_path, monkeypatch):
    def unknown():
        raise updates_macos.signing_identity.IdentityError("not set")

    monkeypatch.setattr(updates_macos.signing_identity, "requirement", unknown)
    with pytest.raises(updates.UpdateError) as caught:
        updates_macos._unpack_and_verify(*unpacked(tmp_path), tools())
    assert said_as_t(caught, updates_macos.SIGNATURE_UNKNOWN)


def test_a_wrong_signature_stops_the_update_with_a_t(tmp_path):
    with pytest.raises(updates.UpdateError) as caught:
        updates_macos._unpack_and_verify(*unpacked(tmp_path), tools(codesign_code=1))
    assert said_as_t(caught, updates_macos.SIGNATURE_WRONG)


def test_an_incomplete_download_stops_the_update_with_a_t(tmp_path):
    with pytest.raises(updates.UpdateError) as caught:
        updates_macos._unpack_and_verify(*unpacked(tmp_path, with_app=False), tools())
    assert said_as_t(caught, updates_macos.INCOMPLETE)


def test_a_new_version_that_cannot_be_stored_stops_the_update_with_a_t(tmp_path, monkeypatch):
    def full(*args, **kwargs):
        raise OSError("disk full")

    monkeypatch.setattr(updates_macos.updates, "download", full)
    with pytest.raises(updates.UpdateError) as caught:
        updates_macos.prepare(None, tmp_path / "Bewerbungsbegleiter.app", None, None)
    assert said_as_t(caught, updates_macos.NOT_STORED)


def test_an_unknown_skill_is_a_t(tmp_path):
    with pytest.raises(ValueError) as caught:
        claude_setup.skill_zip(tmp_path, "gibt-es-nicht")
    assert said_as_t(caught, claude_setup.UNKNOWN_SKILL)


def test_unreadable_settings_of_claude_desktop_are_a_t(tmp_path):
    config = tmp_path / "claude_desktop_config.json"
    config.write_text("{ kein json", encoding="utf-8")
    with pytest.raises(ValueError) as caught:
        claude_setup.enter_in_desktop(config, ["/Programme/Bewerbungsbegleiter", "--mcp"])
    assert said_as_t(caught, claude_setup.UNREADABLE)


def switched_off_answer(paths: settings.Paths) -> dict:
    call = {"name": mcp_server.mcp_tools.TOOLS[0].name, "arguments": {}}
    reply = mcp_server.McpServer(paths, lambda *args: {}).answer(
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": call})
    assert reply["result"]["isError"] is True
    return reply["result"]["content"][0]["text"]


@pytest.mark.parametrize("language", ["de", "fr", "en"])
def test_claude_hears_that_its_access_is_off_in_the_app_language_of_the_chosen_folder(tmp_path, language):
    paths = settings.Paths(tmp_path / "app")
    folder = tmp_path / "daten"
    folder.mkdir()
    (folder / "sprachen.yaml").write_text(f"app: {language}\n", encoding="utf-8")
    settings.remember_data_dir(paths, folder)
    settings.set_claude_access(paths, False)
    expected = mcp_server.SWITCHED_OFF if language == "de" else current().text(mcp_server.SWITCHED_OFF, language)
    assert switched_off_answer(paths) == expected


def test_without_a_chosen_folder_claude_hears_it_in_german(tmp_path):
    paths = settings.Paths(tmp_path / "app")
    settings.set_claude_access(paths, False)
    assert switched_off_answer(paths) == mcp_server.SWITCHED_OFF


DOCS = pathlib.Path(__file__).resolve().parents[2] / "docs"
QUOTES = {"fr": ("« ", " »"), "en": ("“", "”")}


def _first_sentence(text: str) -> str:
    return text.split(". ")[0] + "." if ". " in text else text


def _without_period(text: str) -> str:
    return text.rstrip(".")


def _before_semicolon(text: str) -> str:
    return text.split(";")[0].rstrip()


GUIDE_ROWS = [  # page, message, the part the row quotes
    ("installation", invitation.NO_KEYCHAIN, _without_period),
    ("installation", updates_macos.SIGNATURE_WRONG, _first_sentence),
    ("installation", updates_macos.SIGNATURE_UNKNOWN, _first_sentence),
    ("installation", updates_macos.MOVE_FIRST, _before_semicolon),
    ("eigenes-abo", mcp_server.SWITCHED_OFF, _first_sentence),
    ("eigenes-abo", claude_setup.UNREADABLE, _first_sentence),
]


@pytest.mark.parametrize("page, german, part", GUIDE_ROWS)
@pytest.mark.parametrize("language", ["fr", "en"])
def test_the_guide_quotes_the_message_as_the_app_says_it_without_the_german(page, german, part, language):
    guide = (DOCS / f"{page}.{language}.md").read_text(encoding="utf-8")
    said = part(current().text(german, language).replace(" ", " "))  # the guide keeps plain spaces
    opening, closing = QUOTES[language]
    assert f"{opening}{said}{closing}" in guide
    assert _before_semicolon(_first_sentence(german)).rstrip(".") not in guide
