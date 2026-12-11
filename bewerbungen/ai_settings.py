"""Which features of the app may use the AI (G134, #436): «An», «Aus» or «Benutzerdefiniert» with features switched off.

Stored in the data folder (`ki-einstellungen.yaml`), so it moves with the person's files; written with drafts before
and after. Without the file everything is «An», as before G134. A file that cannot be read, or holds values the app
does not know, counts as «Aus»: the person chose something, and nothing goes to the AI until the choice is clear again.

Every way to the AI names its feature (routes_ai.ai_gateway, consented_client, require_consent, and the estimates and
previews that read the person's files for a feature), and `require` stops it before anything is read or sent: a
feature that is off answers 409 with its own sentence. «Aus» does not withdraw consent (ai/consent.py), and «An»
without consent still asks at the first call (G60). The features live in one table, FEATURES, so the settings page
(#598) can merge or split them in one place.
"""
import dataclasses
import pathlib
from http import HTTPStatus

import yaml

from dateien import schreibe_atomar
from server import StatusError
from ui_texts import T

FILE = "ki-einstellungen.yaml"
HEADER = "# KI: welche Funktionen die KI nutzen. Geschrieben vom Bewerbungsbegleiter.\n"

ON, OFF, CUSTOM = "an", "aus", "benutzerdefiniert"
MODES = (ON, OFF, CUSTOM)
MODE_KEY, OFF_KEY = "modus", "ausgeschaltet"

RATING = "bewerten"
DRAFTS = "entwuerfe"
LETTER_CHECK = "anschreiben_pruefen"
CV_SUGGESTIONS = "lebenslauf"
FORM_HELP = "formulare"
SEARCH = "suche"
OTHER_SITES = "weitere_seiten"
QUESTIONS = "fragen"
PREFILL = "vorbefuellen"


@dataclasses.dataclass(frozen=True)
class Feature:
    key: str
    switched_off: T  # what a route of the feature answers while it is off


FEATURES = (
    # rating hits: a package, Alle prüfen, the second look, /api/seite/pruefen, /api/ki/bewerten
    Feature(RATING, T("In den Einstellungen ist die KI für das Bewerten von Stellen ausgeschaltet.")),
    # drafts of the cover letter and of the dossier's texts
    Feature(DRAFTS, T("In den Einstellungen ist die KI für Entwürfe von Anschreiben und Dossier ausgeschaltet.")),
    Feature(LETTER_CHECK, T("In den Einstellungen ist die KI für das Prüfen des Anschreibens ausgeschaltet.")),
    Feature(CV_SUGGESTIONS, T("In den Einstellungen ist die KI für Vorschläge zum Lebenslauf ausgeschaltet.")),
    # the extension's help for the open fields of a form; off, it fills by its rules only
    Feature(FORM_HELP, T("In den Einstellungen ist die KI für die Hilfe in Formularen ausgeschaltet.")),
    # Was suchen, Suchbegriffe prüfen lassen, reasons from rejected hits
    Feature(SEARCH, T("In den Einstellungen ist die KI für Vorschläge zur Suche ausgeschaltet.")),
    Feature(OTHER_SITES, T("In den Einstellungen ist die KI für das Lesen weiterer Seiten ausgeschaltet.")),
    Feature(QUESTIONS, T("In den Einstellungen ist die KI für Fragen an die KI ausgeschaltet.")),
    Feature(PREFILL, T("In den Einstellungen ist die KI für das Vorbefüllen von Meine Angaben ausgeschaltet.")),
)
KEYS = tuple(feature.key for feature in FEATURES)
BY_KEY = {feature.key: feature for feature in FEATURES}

BAD_MODE = T("Bitte wählen: An, Aus oder Benutzerdefiniert.")
BAD_FEATURES = T("Diese Funktion der KI kennt die App nicht.")
# Features «An» leaves off. Andy, 11.12.2026: «An» is all nine, «Fragen an die KI» included (#598).
ON_LEAVES_OFF: tuple[str, ...] = ()


@dataclasses.dataclass(frozen=True)
class Setting:
    mode: str
    off: tuple[str, ...]  # the features off under «Benutzerdefiniert»; kept while another mode is chosen
    custom_saved: bool = False  # whether «Benutzerdefiniert» was ever chosen, so `off` is the person's set

    def enabled(self, key: str) -> bool:
        if key not in BY_KEY:
            raise KeyError(key)  # a way to the AI with an unknown key is a bug of the app, never a silent «on»
        if self.mode == ON:
            return key not in ON_LEAVES_OFF
        return self.mode == CUSTOM and key not in self.off


DEFAULT = Setting(ON, ())
UNREADABLE = Setting(OFF, ())


def parse(values) -> Setting:
    """A setting as the page sends it or the file holds it; ValueError with a German message. A list of features
    (as every file of #436 has) means «Benutzerdefiniert» was chosen; without it the set is still the person's to make."""
    if not isinstance(values, dict) or values.get(MODE_KEY) not in MODES:
        raise ValueError(BAD_MODE)
    off = values.get(OFF_KEY, [])
    if not isinstance(off, list) or any(not isinstance(key, str) or key not in BY_KEY for key in off):
        raise ValueError(BAD_FEATURES)
    return Setting(values[MODE_KEY], tuple(key for key in KEYS if key in off), OFF_KEY in values)


def _chosen(asked: Setting, stored: Setting) -> Setting:
    """What a choice without its own list means (#598): «An» and «Aus» keep the saved set; «Benutzerdefiniert» brings
    it back, or the first time starts from what is on now, so no feature changes without the person seeing it."""
    if asked.custom_saved:
        return asked
    if stored.custom_saved:
        return Setting(asked.mode, stored.off, True)
    if asked.mode != CUSTOM:
        return asked
    return Setting(CUSTOM, tuple(key for key in KEYS if not stored.enabled(key)), True)


def load(data_dir: pathlib.Path) -> Setting:
    """The stored setting; without a file «An», with a file the app cannot read «Aus»."""
    path = data_dir / FILE
    if not path.is_file():
        return DEFAULT
    try:
        return parse(yaml.safe_load(path.read_text(encoding="utf-8")))
    except (OSError, UnicodeDecodeError, yaml.YAMLError, ValueError):
        return UNREADABLE


def enabled(data_dir: pathlib.Path, key: str) -> bool:
    return load(data_dir).enabled(key)


def require(data_dir: pathlib.Path, key: str) -> None:
    """Before anything is read for the AI or sent to it: 409 with the feature's own sentence while it is off."""
    if not enabled(data_dir, key):
        raise StatusError(BY_KEY[key].switched_off, HTTPStatus.CONFLICT)


def save(k, values) -> Setting:
    """Store the choice, with drafts before and after like every file in the data folder. The list of features is
    written only once «Benutzerdefiniert» was chosen."""
    setting = _chosen(parse(values), load(k.daten))
    path = k.daten / FILE
    stored = {MODE_KEY: setting.mode, **({OFF_KEY: list(setting.off)} if setting.custom_saved else {})}

    def store() -> None:
        text = HEADER + yaml.safe_dump(stored, allow_unicode=True, sort_keys=False)
        schreibe_atomar(path, text.encode("utf-8"))

    k.mit_entwurf(path, f"KI-Einstellungen: {setting.mode}", store)
    return setting
