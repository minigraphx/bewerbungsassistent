"""The language of the system, for Einrichtung before a data folder exists (#446, G10).

The first language in the person's own list that the app has (de, fr, en), else German:
- macOS: `AppleLanguages` in the global preferences, as System Settings orders them; a frozen app started from the
  Finder has no LANG, so the environment comes only after that;
- Windows: the language of the user interface (GetUserDefaultUILanguage);
- Linux and the rest: LANGUAGE, LC_ALL, LC_MESSAGES and LANG, as gettext reads them.
Nothing here is ever stored outside the app's own placeholder folder.
"""
import locale
import logging
import os
import pathlib
import plistlib
import re
import sys
from typing import Callable, Iterable, Mapping

APP_LANGUAGES = ("de", "fr", "en")  # as language_settings.APP_LANGUAGES
DEFAULT = "de"
GLOBAL_PREFERENCES = pathlib.Path("Library") / "Preferences" / ".GlobalPreferences.plist"
ENVIRONMENT = ("LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG")
TAG = re.compile(r"[A-Za-z]{2,3}")  # the language part of „fr-CH“, „en_GB.UTF-8“, „de“
log = logging.getLogger("bewerbungsbegleiter")


def code_of(tag: object) -> str | None:
    """`fr` for „fr-CH“ or „fr_CH.UTF-8“; None for a language the app does not have, „C“ or anything else."""
    found = TAG.match(tag) if isinstance(tag, str) else None
    code = found[0].lower() if found else None
    return code if code in APP_LANGUAGES else None


def _first(tags: Iterable[object]) -> str | None:
    return next(filter(None, map(code_of, tags)), None)


def _macos(home: pathlib.Path) -> list[object]:
    try:
        preferences = plistlib.loads((home / GLOBAL_PREFERENCES).read_bytes())
    except (OSError, plistlib.InvalidFileException, ValueError) as error:
        log.info("Sprachen des Systems nicht lesbar: %s", error)
        return []
    languages = preferences.get("AppleLanguages") if isinstance(preferences, dict) else None
    return list(languages) if isinstance(languages, list) else []


def _environment(environ: Mapping[str, str]) -> list[str]:
    # LANGUAGE lists several, separated by colons; the others name one each
    return [tag for name in ENVIRONMENT for tag in environ.get(name, "").split(":") if tag]


def _windows_ui() -> int | None:
    try:
        import ctypes
        return ctypes.windll.kernel32.GetUserDefaultUILanguage()
    except (AttributeError, OSError):
        return None


def detect(platform: str = sys.platform, environ: Mapping[str, str] = os.environ, home: pathlib.Path | None = None,
           windows_ui: Callable[[], int | None] = _windows_ui) -> str:
    """de, fr or en: the system's language when the app has it, else German."""
    tags: list[object] = []
    if platform == "darwin":
        tags = _macos(home if home is not None else pathlib.Path.home())
    elif platform == "win32":
        tags = [locale.windows_locale.get(windows_ui() or 0)]
    return _first([*tags, *_environment(environ)]) or DEFAULT
