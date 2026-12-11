"""French and English month names in dates of the person's own documents (#457, G10).

German months keep their own rule in `pseudonym.parse_date` (the first three letters), so German results stay
as they were. Here every word is listed whole: a shared prefix would mix up „juin“ and „juillet“, or read
„mar“ as March and „mars“ alike.
"""
import re

FRENCH = {
    1: ["janvier", "janv"], 2: ["février", "fevrier", "févr", "fevr", "fév", "fev"], 3: ["mars"], 4: ["avril", "avr"],
    5: ["mai"], 6: ["juin"], 7: ["juillet", "juil"], 8: ["août", "aout"], 9: ["septembre", "sept"],
    10: ["octobre", "oct"], 11: ["novembre", "nov"], 12: ["décembre", "decembre", "déc", "dec"],
}
ENGLISH = {
    1: ["january", "jan"], 2: ["february", "feb"], 3: ["march", "mar"], 4: ["april", "apr"], 5: ["may"],
    6: ["june", "jun"], 7: ["july", "jul"], 8: ["august", "aug"], 9: ["september", "sept", "sep"],
    10: ["october", "oct"], 11: ["november", "nov"], 12: ["december", "dec"],
}
NUMBER_OF = {word: month for table in (FRENCH, ENGLISH) for month, words in table.items() for word in words}
DAY_SUFFIX = r"(?:er|st|nd|rd|th)"  # „1er mars“, „3rd March“
_WORD = r"[^\W\d_]+"
DAY_MONTH = re.compile(rf"(\d{{1,2}}){DAY_SUFFIX}?\.?\s+({_WORD})\.?,?\s+(\d{{4}})")
MONTH_DAY = re.compile(rf"({_WORD})\.?\s+(\d{{1,2}}){DAY_SUFFIX}?,?\s+(\d{{4}})")  # „March 3, 1990“


def month_number(word: str) -> int | None:
    return NUMBER_OF.get(word.casefold())


def parse(text: str) -> tuple[int, int, int] | None:
    """(day, month, year) from „3 mars 1990“, „1er février 1990“, „3rd March 1990“ or „March 3, 1990“."""
    for pattern, day_group, month_group in ((DAY_MONTH, 1, 2), (MONTH_DAY, 2, 1)):
        for match in pattern.finditer(text):
            month, day = month_number(match.group(month_group)), int(match.group(day_group))
            if month and 1 <= day <= 31:
                return day, month, int(match.group(3))
    return None


def written_forms(day: int, month: int, year: int) -> list[str]:
    """Patterns for this date with a French or English month name, in either order."""
    names = "|".join(re.escape(word) for word in sorted({*FRENCH[month], *ENGLISH[month]}, key=len, reverse=True))
    day_part = rf"0?{day}{DAY_SUFFIX}?"
    return [rf"{day_part}\.?\s+(?:{names})\.?,?\s+{year}", rf"(?:{names})\.?\s+{day_part},?\s+{year}"]
