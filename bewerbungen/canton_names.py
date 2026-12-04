"""The names of the 26 cantons in the app language (#449, G10, from the UI/UX ruling on #424).

A fixed table per language: fr the official French names, en the names English uses. Only what the person reads
changes: the search profile keeps its codes, `place_cantons.CANTON_NAMES` stays the German table, and German pages show
what they showed before. Meine Angaben reads the same names from the catalog (sprachen/angaben.json);
tests/test_canton_names.py holds both equal.
"""
from typing import Any

from place_cantons import CANTON_NAMES as GERMAN
from ui_message import T

GERMAN_LANGUAGE = "de"
FRENCH = {
    "AG": "Argovie", "AI": "Appenzell Rhodes-Intérieures", "AR": "Appenzell Rhodes-Extérieures", "BE": "Berne",
    "BL": "Bâle-Campagne", "BS": "Bâle-Ville", "FR": "Fribourg", "GE": "Genève", "GL": "Glaris", "GR": "Grisons",
    "JU": "Jura", "LU": "Lucerne", "NE": "Neuchâtel", "NW": "Nidwald", "OW": "Obwald", "SG": "Saint-Gall",
    "SH": "Schaffhouse", "SO": "Soleure", "SZ": "Schwytz", "TG": "Thurgovie", "TI": "Tessin", "UR": "Uri", "VD": "Vaud",
    "VS": "Valais", "ZG": "Zoug", "ZH": "Zurich",
}
ENGLISH = {
    "AG": "Aargau", "AI": "Appenzell Innerrhoden", "AR": "Appenzell Ausserrhoden", "BE": "Bern", "BL": "Basel-Landschaft",
    "BS": "Basel-Stadt", "FR": "Fribourg", "GE": "Geneva", "GL": "Glarus", "GR": "Graubünden", "JU": "Jura",
    "LU": "Lucerne", "NE": "Neuchâtel", "NW": "Nidwalden", "OW": "Obwalden", "SG": "St. Gallen", "SH": "Schaffhausen",
    "SO": "Solothurn", "SZ": "Schwyz", "TG": "Thurgau", "TI": "Ticino", "UR": "Uri", "VD": "Vaud", "VS": "Valais",
    "ZG": "Zug", "ZH": "Zurich",
}
NAMES = {GERMAN_LANGUAGE: GERMAN, "fr": FRENCH, "en": ENGLISH}
_CODE_OF = {name: code for code, name in GERMAN.items()}


class CantonName(T):
    """A canton in a message: the German name as text, in another language the name from the table, not the catalog."""

    def __new__(cls, german: str) -> "CantonName":
        message = str.__new__(cls, german)
        message.template = german
        message._pairs = ()
        return message

    def in_language(self, catalog: Any, language: str) -> str:
        code = _CODE_OF.get(str(self))
        return NAMES.get(language, GERMAN).get(code, str(self)) if code else str(self)


def name(code: str) -> CantonName:
    """The canton of a code, said in the app language wherever the server says its messages."""
    return CantonName(GERMAN[code])


def labels(language: str) -> dict[str, str]:
    """The names beside the canton boxes of Suche einstellen; none in German, whose boxes show the codes as before."""
    return {} if language == GERMAN_LANGUAGE else dict(NAMES.get(language, {}))
