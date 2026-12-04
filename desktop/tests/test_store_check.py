"""The checks of the variant standard in the MSIX trial (#410, G133): a stand-in for the extension from the store.

The trial runs on the CI's Windows runner (.github/workflows/msix-versuch.yml); here the stand-in pairs by the link
with a real server of the app, as the installed package would answer it. Codes, kennungen and folders are invented.
"""
import json
import pathlib
import socket
import threading
import urllib.parse

import pytest
import yaml

import app
import extension_access
import native_messaging
from msix import msix_check, store_check
from test_extension_pairing import OUR_ORIGIN, SEAL, call, clock, real, running, store  # noqa: F401
from test_link_pairing import held

NOT_FOUND = "ERROR: The system was unable to find the specified registry key or value."


def test_the_link_carries_the_code_like_the_popup_of_the_extension():
    assert store_check.link_url("A" * 43) == f"bewerbungsbegleiter://oeffnen?browser=chrome&koppeln={'A' * 43}"


def test_in_the_package_no_host_key_is_visible():
    left = {msix_check.HOST_KEYS["Edge"]: "    (Default)    REG_SZ    C:\\Muster\\host.json\n"}

    assert store_check.check_no_host(lambda key: NOT_FOUND).line().startswith("PASS kein-host:")
    found = store_check.check_no_host(lambda key: left.get(key, NOT_FOUND))
    assert found.line().startswith("FAIL kein-host:") and "Edge" in found.seen


def stand_in(real, code: str):
    """What the trial does: the link hands the code to the running app (here with the token, as a second start does),
    then the stand-in pairs over the server."""
    held(real, code)
    return store_check.pair_by_link(code, (real.server_address[1],), call, OUR_ORIGIN, wait_seconds=0)


def test_the_first_pairing_by_link_and_a_request_over_the_server_pass_with_the_real_app(real):
    code = store_check.new_code()
    link, pairing = stand_in(real, code)

    assert link.passed, link.line()
    server = store_check.check_server(pairing, real.token, call, OUR_ORIGIN)
    assert server.passed, server.line()
    assert "Siegel" in server.seen
    for result in (link, server):
        assert code not in result.seen and pairing.key not in result.seen, "no code or key in the summary"


def test_without_the_code_in_the_app_the_link_fails_and_names_the_ports(real):
    port = real.server_address[1]
    link, pairing = store_check.pair_by_link(store_check.new_code(), (port,), call, OUR_ORIGIN, wait_seconds=0)

    assert pairing is None
    assert link.line().startswith("FAIL link:") and str(port) in link.seen


def test_a_server_that_cannot_prove_the_code_is_not_taken_for_the_app():
    rogue = lambda port, method, path, body, headers: (200, json.dumps({"beweis": "0" * 64}).encode(), {})
    link, pairing = store_check.pair_by_link(store_check.new_code(), (31470,), rogue, OUR_ORIGIN, wait_seconds=0)

    assert pairing is None and not link.passed


def test_an_answer_without_the_right_seal_does_not_count_as_reaching_the_app(real):
    link, pairing = stand_in(real, store_check.new_code())
    assert link.passed

    def unsealed(port, method, path, body, headers):
        status, raw, answer_headers = call(port, method, path, body, headers)
        return status, raw, {key: value for key, value in answer_headers.items() if key != SEAL}

    assert not store_check.check_server(pairing, real.token, unsealed, OUR_ORIGIN).passed


def test_without_the_token_the_page_cannot_confirm_and_the_server_check_fails(real):
    _, pairing = stand_in(real, store_check.new_code())

    server = store_check.check_server(pairing, "erfunden", call, OUR_ORIGIN)
    assert server.line().startswith("FAIL server:")


def places(tmp_path):
    roaming, local = tmp_path / "Roaming", tmp_path / "Local"
    return roaming, local, "Muster_abc123", local / "Microsoft" / "WindowsApps" / "bewerbungsbegleiter.exe"


def test_after_uninstalling_nothing_stays_but_the_entry_in_claude_desktop(tmp_path):
    roaming, local, family, alias = places(tmp_path)
    config = roaming / "Claude" / "claude_desktop_config.json"
    config.parent.mkdir(parents=True)
    config.write_text(json.dumps({"mcpServers": {"bewerbungsbegleiter": {"command": "x"}}}), encoding="utf-8")

    clean = store_check.check_uninstalled(roaming, local, family, alias, lambda key: NOT_FOUND)

    assert clean.line().startswith("PASS deinstalliert:"), clean.line()
    assert "Claude Desktop" in clean.seen


@pytest.mark.parametrize("left", ["app", "package", "alias", "link"])
def test_after_uninstalling_each_leftover_is_named(tmp_path, left):
    roaming, local, family, alias = places(tmp_path)
    query = lambda key: NOT_FOUND
    if left == "app":
        (roaming / "Bewerbungsbegleiter").mkdir(parents=True)
    elif left == "package":
        (local / "Packages" / family / "LocalCache").mkdir(parents=True)
    elif left == "alias":
        alias.parent.mkdir(parents=True)
        alias.write_bytes(b"")
    else:
        query = lambda key: "    (Default)    REG_SZ    \"C:\\Muster\\app.exe\" \"%1\"\n" if key == msix_check.LINK_KEY else NOT_FOUND

    found = store_check.check_uninstalled(roaming, local, family, alias, query)

    assert found.line().startswith("FAIL deinstalliert:"), found.line()


WORKFLOW = pathlib.Path(__file__).resolve().parents[2] / ".github" / "workflows" / "msix-versuch.yml"


def steps_running(script: str) -> list[dict]:
    steps = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["msix"]["steps"]
    return [step for step in steps if script in step.get("run", "")]


def test_the_trial_with_variant_standard_runs_the_stand_in_and_checks_the_uninstall():
    standard = steps_running("desktop/msix/store_check.py")
    assert [step.get("if") for step in standard] == ["env.VARIANTE == 'standard'", "always() && env.VARIANTE == 'standard'"]
    assert "--after-uninstall" in standard[1]["run"] and "Remove-AppxPackage" in standard[1]["run"]
    others = steps_running("desktop/msix/msix_check.py")
    assert others and all("env.VARIANTE != 'standard'" in step.get("if", "") for step in others), \
        "the host checks stay for the variants with Native Messaging"


@pytest.fixture
def packaged(tmp_path, store, clock):
    """A server that admits the extensions as the app does (start.serve), and the folders of the package."""
    data = tmp_path / "daten"
    data.mkdir()
    access = extension_access.ExtensionAccess(store, native_messaging.EXTENSION_IDS, clock=clock, version="9.9.9")
    opened = app.erstelle_server(data, port=0, extension=access)
    threading.Thread(target=opened.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
    roaming, local = tmp_path / "Roaming", tmp_path / "Local"
    folder = local / "Packages" / "Muster_abc123" / "LocalCache" / "Roaming" / msix_check.APP_NAME
    folder.mkdir(parents=True)
    (folder / msix_check.INSTANCE_FILE).write_text(
        json.dumps({"port": opened.server_address[1], "token": opened.token}), encoding="utf-8")
    try:
        yield opened, {"APPDATA": str(roaming), "LOCALAPPDATA": str(local)}, folder
    finally:
        opened.shutdown()
        opened.server_close()


def opening_link(opened):
    """Windows hands the link to the package's app, which holds its code (here as a second start would forward it)."""
    return lambda url: held(opened, urllib.parse.parse_qs(urllib.parse.urlparse(url).query)["koppeln"][0])


def test_the_trial_pairs_with_an_origin_the_app_admits(packaged):
    opened, environ, _ = packaged
    port = opened.server_address[1]

    results = store_check.run("Muster_abc123", environ, call=call, opener=opening_link(opened), candidates=(port,),
                              query=lambda key: NOT_FOUND)

    by_name = {result.name: result for result in results}
    assert by_name["link"].passed, by_name["link"].line()
    assert by_name["server"].passed, by_name["server"].line()


def test_a_refused_link_names_the_status_each_port_answered(packaged):
    opened, environ, _ = packaged
    port = opened.server_address[1]
    closed = free_port()

    link, _ = store_check.pair_by_link(store_check.new_code(), (port, closed), call, "chrome-extension://fremd",
                                       wait_seconds=0)

    assert not link.passed
    assert f"{port}: Status 403" in link.seen and f"{closed}: keine Verbindung" in link.seen


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


CODE = "Q" * 43
TOKEN = "T" * 43


def test_on_failure_the_diagnosis_shows_the_log_tail_and_processes_without_code_or_token(tmp_path):
    folder = tmp_path / "Packages" / "Muster_abc123" / "LocalCache" / "Roaming" / msix_check.APP_NAME
    folder.mkdir(parents=True)
    lines = [f"Zeile {number}" for number in range(100)]
    lines += [f"Link bewerbungsbegleiter://oeffnen?browser=chrome&koppeln={CODE}", f"Seite ?t={TOKEN} offen"]
    (folder / "protokoll.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

    text = "\n".join(store_check.diagnose([tmp_path / "fehlt", folder], lambda: "Bewerbungsbegleiter.exe PID 4711"))

    assert "Zeile 99" in text and "Zeile 0\n" not in text, "only the tail"
    assert "koppeln=" in text and "PID 4711" in text and str(folder) in text
    assert CODE not in text and TOKEN not in text
    assert "fehlt" in text and "kein Protokoll" in text


@pytest.mark.parametrize("passed", [True, False])
def test_main_exits_non_zero_when_a_check_fails(monkeypatch, capsys, passed):
    results = [msix_check.Result(name, passed or name != "link", "gesehen") for name in store_check.CHECKS]
    monkeypatch.setattr(store_check, "run", lambda family, environ: results)
    monkeypatch.setattr(store_check, "diagnose", lambda places, processes=None: ["Diagnose"])
    monkeypatch.setenv("APPDATA", "C:\\Muster\\Roaming")
    monkeypatch.setenv("LOCALAPPDATA", "C:\\Muster\\Local")
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)

    assert store_check.main(["--family", "Muster_abc123"]) == (0 if passed else 1)
    assert ("Diagnose" in capsys.readouterr().out) is not passed


def test_main_exits_non_zero_when_something_stays_after_uninstalling(monkeypatch, tmp_path):
    (tmp_path / "Roaming" / msix_check.APP_NAME).mkdir(parents=True)
    monkeypatch.setenv("APPDATA", str(tmp_path / "Roaming"))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "Local"))
    monkeypatch.setattr(msix_check, "reg_query", lambda key: NOT_FOUND)
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)

    assert store_check.main(["--family", "Muster_abc123", "--after-uninstall"]) == 1


def test_the_workflow_step_does_not_swallow_the_exit_code_of_the_checks():
    workflow = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    job = workflow["jobs"]["msix"]
    assert job["defaults"]["run"]["shell"] == "pwsh", "pwsh ends the step with the exit code of the last command"
    for step in steps_running("desktop/msix/store_check.py"):
        last = [line for line in step["run"].splitlines() if line.strip()][-1]
        assert last.startswith("python desktop/msix/store_check.py") and "|" not in last, step["name"]
        assert "continue-on-error" not in step and "LASTEXITCODE" not in step["run"], step["name"]


def test_the_summary_lists_the_checks_of_the_standard_variant_in_order():
    results = [msix_check.Result(name, True, "gesehen") for name in store_check.CHECKS]

    assert store_check.CHECKS == ("kein-host", "link", "server", "claude")
    assert [line.split()[1].rstrip(":") for line in store_check.summary(results).splitlines()[2:]] == list(store_check.CHECKS)
