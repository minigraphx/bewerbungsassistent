"""Checks of the variant `standard` of the MSIX trial (#410, G133): the Store package without Native Messaging.

Runs on the CI's Windows runner after the package is installed and its app started (.github/workflows/msix-versuch.yml).
A stand-in for the extension from the store, built on the protocol of bewerbungen/link_pairing.py and
extension_access.py, does what the extension does without Native Messaging: it opens the link of «Verbinden» with a
fresh code, finds the app on the fixed ports, pairs by the code over the local server, lets the app confirm the pairing
as a page of the app would, and sends one request with a session. After uninstalling, only the data folder and the
entry in Claude Desktop may stay (E7 in docs/design/erweiterung-lokal.md). Never in the summary: code, key or proofs.
Any FAIL exits 1, so the step of the trial fails, and prints the app's processes and the tail of its log.

  python desktop/msix/store_check.py --family <PackageFamilyName>
  python desktop/msix/store_check.py --family <PackageFamilyName> --after-uninstall
"""
import argparse
import dataclasses
import hmac
import http.client
import json
import os
import pathlib
import re
import secrets
import subprocess
import sys
import time
from typing import Callable, Mapping

REPO = pathlib.Path(__file__).resolve().parents[2]
for _folder in (REPO / "desktop", REPO / "bewerbungen"):  # run as a script from the repo on the runner
    if str(_folder) not in sys.path:
        sys.path.insert(0, str(_folder))

import extension_access  # noqa: E402
import link_pairing  # noqa: E402
import native_messaging  # noqa: E402
import ports  # noqa: E402
from msix import msix_check  # noqa: E402
from msix.msix_check import Result  # noqa: E402

CHECKS = ("kein-host", "link", "server", "claude")
WORKS_EMPTY = ("POST", "/api/inserate/holen")  # one route the extension reaches, and it answers in an empty folder
# The extension from the Chrome Web Store; a browser sends the origin without the slash that manifests carry
ORIGIN = extension_access.ORIGIN_PREFIX + native_messaging.EXTENSION_IDS[-1]
LINK_WAIT_SECONDS = 60
HTTP_TIMEOUT = 10
LOG_FILE = "protokoll.txt"  # as settings.LOG_FILE
LOG_TAIL_LINES = 40
# Codes, tokens, kennungen and keys are base64url of 16 bytes or more; no line of the diagnosis may carry one
SECRET_LIKE = re.compile(r"[A-Za-z0-9_-]{22,}")
ALIAS = pathlib.Path("Microsoft") / "WindowsApps" / "bewerbungsbegleiter.exe"

# port, method, path, body, headers -> status, raw body, headers of the answer
Call = Callable[[int, str, str, dict | None, dict], tuple[int, bytes, Mapping[str, str]]]


@dataclasses.dataclass(frozen=True)
class Paired:
    port: int
    kennung: str
    key: str = dataclasses.field(repr=False)


def new_code() -> str:
    """32 random bytes, base64url, as the popup makes them."""
    return secrets.token_urlsafe(32)


def link_url(code: str, browser: str = "chrome") -> str:
    return f"bewerbungsbegleiter://oeffnen?browser={browser}&koppeln={code}"


def http_call(port: int, method: str, path: str, body: dict | None, headers: dict) -> tuple[int, bytes, Mapping[str, str]]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=HTTP_TIMEOUT)
    data = None if body is None else json.dumps(body).encode("utf-8")
    sent = {**({"Content-Type": "application/json"} if data is not None else {}), **headers}
    try:
        connection.request(method, path, body=data, headers=sent)
        response = connection.getresponse()
        return response.status, response.read(), dict(response.headers)
    finally:
        connection.close()


def _json(raw: bytes) -> dict:
    try:
        found = json.loads(raw)
    except ValueError:
        return {}
    return found if isinstance(found, dict) else {}


def check_no_host(query: Callable[[str], str]) -> Result:
    """In the package the app registers no Native Messaging host (#410)."""
    seen = [browser for browser, key in msix_check.HOST_KEYS.items() if msix_check.default_value(query(key))]
    return Result("kein-host", not seen, f"Host-Schlüssel sichtbar: {', '.join(seen)}" if seen
                  else "kein Host-Schlüssel für Chrome oder Edge")


def _proving_port(code: str, candidates: tuple[int, ...], call: Call, origin: str, kennung: str
                  ) -> tuple[int | None, dict[int, str]]:
    """The first port whose server proves it holds the code of the link, and what each port asked answered."""
    zufall = secrets.token_urlsafe(18)
    body = {"weg": link_pairing.WAY, "kennung": kennung, "zufall": zufall, "browser": "chrome",
            "codekennung": link_pairing.code_id(code)}
    answers: dict[int, str] = {}
    for port in candidates:
        try:
            status, raw, _ = call(port, "POST", link_pairing.FIRST_PATH, body, {"Origin": origin})
        except OSError:
            answers = {**answers, port: "keine Verbindung"}
            continue
        answers = {**answers, port: f"Status {status}"}
        expected = link_pairing.app_proof(code, port, zufall, kennung)
        if status == 200 and hmac.compare_digest(str(_json(raw).get("beweis", "")), expected):
            return port, answers
    return None, answers


def _answered(answers: dict[int, str]) -> str:
    return ", ".join(f"{port}: {seen}" for port, seen in answers.items())


def pair_by_link(code: str, candidates: tuple[int, ...], call: Call, origin: str,
                 wait_seconds: float = LINK_WAIT_SECONDS, sleep: Callable[[float], None] = time.sleep
                 ) -> tuple[Result, Paired | None]:
    """The first pairing by the code of the link, as the extension makes it, waiting until the app holds the code."""
    kennung = secrets.token_urlsafe(16)
    deadline = time.monotonic() + wait_seconds
    port, answers = _proving_port(code, candidates, call, origin, kennung)
    while port is None and time.monotonic() < deadline:
        sleep(1)
        port, answers = _proving_port(code, candidates, call, origin, kennung)
    named = f"{candidates[0]}–{candidates[-1]}" if len(candidates) > 1 else str(candidates[0])
    if port is None:
        return Result("link", False, f"kein Server auf den Ports {named} bewies den Code des Links; zuletzt "
                                     f"{_answered(answers)}"), None
    geheimnis = secrets.token_urlsafe(32)
    body = {"weg": link_pairing.WAY, "kennung": kennung, "geheimnis": geheimnis, "browser": "chrome",
            "nachweis": link_pairing.extension_proof(code, port, kennung, geheimnis),
            "codekennung": link_pairing.code_id(code)}
    status, raw, _ = call(port, "POST", link_pairing.FINISH_PATH, body, {"Origin": origin})
    finish = _json(raw)
    bestaetigung = str(finish.get("bestaetigung", ""))
    sealed = status == 200 and hmac.compare_digest(
        str(finish.get("siegel", "")), link_pairing.confirmation_seal(code, port, kennung, bestaetigung))
    if not sealed:
        return Result("link", False, f"Port {port} bewies den Code, der Abschluss nicht (Status {status})"), None
    paired = Paired(port, kennung, extension_access.derive_key(geheimnis, bestaetigung))
    return Result("link", True, f"Port {port} bewies den Code des Links; Abschluss mit gültigem Siegel"), paired


def check_server(paired: Paired, token: str, call: Call, origin: str) -> Result:
    """The page confirms the pairing with its token; then hallo with the app's proof and one sealed request."""
    port = paired.port
    status, _, _ = call(port, "POST", extension_access.CONFIRM_PATH, {"kennung": paired.kennung}, {"X-Token": token})
    if status != 200:
        return Result("server", False, f"Bestätigung durch die Seite abgelehnt (Status {status})")
    zufall = secrets.token_urlsafe(18)
    status, raw, _ = call(port, "POST", extension_access.HELLO_PATH, {"kennung": paired.kennung, "zufall": zufall},
                          {"Origin": origin})
    hello = _json(raw)
    if status != 200 or not hmac.compare_digest(str(hello.get("beweis", "")),
                                                extension_access.proof(paired.key, port, zufall)):
        return Result("server", False, f"hallo ohne gültigen Beweis der App (Status {status})")
    session = extension_access.session_key(paired.key, port, zufall, str(hello.get("zufall_app", "")))
    method, path = WORKS_EMPTY
    headers = {extension_access.HEADER: f"{paired.kennung}:{extension_access.request_tag(session)}", "Origin": origin}
    status, raw, answer = call(port, method, path, {}, headers)
    seal = {name.lower(): value for name, value in answer.items()}.get(extension_access.SEAL_HEADER.lower(), "")
    if status == 403 or not hmac.compare_digest(seal, extension_access.answer_seal(session, status, raw)):
        return Result("server", False, f"{path}: Status {status}, {'Siegel falsch' if seal else 'ohne Siegel'}")
    return Result("server", True, f"Port {port}: bestätigt, hallo mit Beweis, {path} Status {status} mit gültigem Siegel")


def check_uninstalled(roaming: pathlib.Path, local: pathlib.Path, family: str, alias: pathlib.Path,
                      query: Callable[[str], str]) -> Result:
    """After Remove-AppxPackage: no key, no app folder, no package data, no alias; the entry in Claude Desktop may stay."""
    keys = {**msix_check.HOST_KEYS, "Link": msix_check.LINK_KEY}
    left = [name for name, key in keys.items() if msix_check.default_value(query(key))]
    left += [str(place) for place in (roaming / msix_check.APP_NAME, local / "Packages" / family, alias) if place.exists()]
    claude = roaming / msix_check.CLAUDE_CONFIG
    kept = "Eintrag in Claude Desktop bleibt" if msix_check.holds_entry(claude) else "kein Eintrag in Claude Desktop"
    seen = f"bleibt: {', '.join(left)}" if left else "weder Schlüssel noch Ordner noch Alias bleiben"
    return Result("deinstalliert", not left, f"{seen}; {kept}")


def open_link(url: str) -> None:
    """The link as a browser opens it: Windows hands it to the app the package registered."""
    os.startfile(url)  # noqa: S606 (only on the runner of the trial)


def summary(results: list[Result]) -> str:
    return "MSIX-Versuch, Variante standard (#410)\n\n" + "\n".join(result.line() for result in results)


def run(family: str, environ: dict, call: Call = http_call, opener: Callable[[str], None] = open_link,
        candidates: tuple[int, ...] = ports.PORTS, query: Callable[[str], str] = msix_check.reg_query) -> list[Result]:
    roaming, local = pathlib.Path(environ["APPDATA"]), pathlib.Path(environ["LOCALAPPDATA"])
    msix_check.keep_open(roaming, local, family)
    no_host = check_no_host(query)
    found = msix_check.running_app(msix_check.app_places(roaming, local, family))
    if found is None:
        missing = "laufende App nicht gefunden (keine instanz.json)"
        link, server = Result("link", False, missing), Result("server", False, missing)
    else:
        code = new_code()
        opener(link_url(code))
        link, paired = pair_by_link(code, candidates, call, ORIGIN)
        server = check_server(paired, found[2], call, ORIGIN) if paired else Result(
            "server", False, "ohne Kopplung nicht geprüft")
    return [no_host, link, server, msix_check.check_claude(roaming, local, family)]


def app_processes() -> str:
    done = subprocess.run(["tasklist", "/FI", f"IMAGENAME eq {msix_check.EXECUTABLE}", "/FO", "CSV", "/NH"],  # noqa: S603, S607
                          capture_output=True, text=True, errors="replace")
    return (done.stdout + done.stderr).strip() or "keine Ausgabe von tasklist"


def _hidden(line: str) -> str:
    return SECRET_LIKE.sub("[…]", line)


def _log_tail(folder: pathlib.Path) -> list[str]:
    log_file = folder / LOG_FILE
    try:
        lines = log_file.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return [f"{log_file}: kein Protokoll"]
    return [f"{log_file}, letzte {min(len(lines), LOG_TAIL_LINES)} Zeilen:"] + [
        f"  {_hidden(line)}" for line in lines[-LOG_TAIL_LINES:]]


def diagnose(places: list[pathlib.Path], processes: Callable[[], str] = app_processes) -> list[str]:
    """What the app did when a check failed: its processes and the tail of its log, never a code or token."""
    lines = ["Diagnose nach FAIL", f"Prozesse {msix_check.EXECUTABLE}: {_hidden(processes())}"]
    return lines + [line for place in places for line in _log_tail(place)]


def _report(text: str) -> None:
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as handle:
            handle.write("```\n" + text + "\n```\n")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Checks of the MSIX trial, variant standard (#410)")
    ap.add_argument("--family", required=True, help="PackageFamilyName of the installed package")
    ap.add_argument("--after-uninstall", action="store_true", help="only check that nothing stays")
    args = ap.parse_args(argv)
    environ = dict(os.environ)
    roaming, local = pathlib.Path(environ["APPDATA"]), pathlib.Path(environ["LOCALAPPDATA"])
    if args.after_uninstall:
        left = check_uninstalled(roaming, local, args.family, local / ALIAS, msix_check.reg_query)
        _report(left.line())
        return 0 if left.passed else 1
    results = run(args.family, environ)
    _report(summary(results))
    if all(result.passed for result in results):
        return 0
    _report("\n".join(diagnose(msix_check.app_places(roaming, local, args.family))))
    return 1  # the step of the trial fails with it; a FAIL line in a green job proves nothing


if __name__ == "__main__":
    sys.exit(main())
