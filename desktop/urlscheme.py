"""The link `bewerbungsbegleiter://einladung?code=…` opens the app and redeems the invitation (MIN-342, MIN-344).

On Windows the scheme is registered for the current user (HKCU, no admin rights); the installer does the
same and removes it again on uninstall. On macOS the app bundle declares it (Info.plist), on Linux the menu
entry that the AppImage writes on every start (linux_desktop.py, #73).

The extension's popup opens `bewerbungsbegleiter://oeffnen?browser=chrome|edge` with «App öffnen» (#409, G130); with
`koppeln=1` the extension asks for the page it pairs on. With `koppeln=<code>` (#468, G137) it also brings the code of
its first pairing (bewerbungen/link_pairing.py): only the app gets it, so it never goes into a log, an argument or an
address, and the request's repr leaves it out.
"""
import dataclasses
import re
import sys
import urllib.parse

SCHEME = "bewerbungsbegleiter"
CODE = re.compile(r"[A-Za-z0-9 -]{4,40}")
REGISTRY_KEY = rf"Software\Classes\{SCHEME}"
SETUP_REQUEST = "ki=einrichten"  # the page opens the window „KI einrichten“ (G60) for an invitation link
OPEN_BROWSERS = ("chrome", "edge")  # the browsers of the extension, as in bewerbungen/extension_access.py
PAIR_PARAMETER = "koppeln"
LINK_CODE = re.compile(r"[A-Za-z0-9_-]{43}")  # as link_pairing.LINK_CODE: 32 random bytes, base64url
# The page opened for pairing tells the person, once paired, to go on in the popup (step 9 of «Sichtbare Schritte»)
PAIRING_PAGE = "kopplung=popup"


@dataclasses.dataclass(frozen=True)
class OpenRequest:
    browser: str
    pair: bool
    link_code: str | None = dataclasses.field(default=None, repr=False)


def _parts(argument: str | None, host: str) -> dict[str, list[str]] | None:
    """The query of a link of this scheme to `host`, or None for anything else."""
    if not argument:
        return None
    parts = urllib.parse.urlsplit(argument.strip())
    if parts.scheme != SCHEME or (parts.netloc or parts.path.strip("/")) != host:
        return None
    return urllib.parse.parse_qs(parts.query)


def invitation_code(argument: str | None) -> str | None:
    """The code of an invitation link, or None for anything else."""
    query = _parts(argument, "einladung")
    if query is None:
        return None
    code = query.get("code", [""])[-1].strip()
    return code if CODE.fullmatch(code) else None


def open_request(argument: str | None) -> OpenRequest | None:
    """«App öffnen» of the extension in this browser, or None for anything else."""
    query = _parts(argument, "oeffnen")
    if query is None:
        return None
    browser = query.get("browser", [""])[-1]
    if browser not in OPEN_BROWSERS:
        return None
    pair = query.get(PAIR_PARAMETER, [""])[-1]
    code = pair if LINK_CODE.fullmatch(pair) else None
    return OpenRequest(browser=browser, pair=pair == "1" or code is not None, link_code=code)


def register_windows(executable: str) -> bool:
    """Register the scheme for the current user; False if not on Windows or not possible."""
    if sys.platform != "win32":
        return False
    try:
        import winreg
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, REGISTRY_KEY) as key:
            winreg.SetValueEx(key, None, 0, winreg.REG_SZ, "URL:Bewerbungsbegleiter")
            winreg.SetValueEx(key, "URL Protocol", 0, winreg.REG_SZ, "")
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, REGISTRY_KEY + r"\shell\open\command") as key:
            winreg.SetValueEx(key, None, 0, winreg.REG_SZ, f'"{executable}" "%1"')
        return True
    except OSError:
        return False
