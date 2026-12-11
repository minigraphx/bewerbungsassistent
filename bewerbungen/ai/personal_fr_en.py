"""French and English forms of personal lines in the person's own documents (#457, G10).

`ai.personal` keeps its German patterns as they were and adds these beside them, so German results do not change:
birth dates after „né le“, „date de naissance“, „born“, „date of birth“ or „DOB“, dates with French and English
month names, origin and status lines, streets with the number first („12 rue …“, „12 Baker Street“) or French
abbreviations („Ch. des …“), French postcodes after „F-“ or after a street, and British postcodes.
"""
import re

from ai import month_names

BORN = re.compile(r"(?:\bnée?\s+le\b|\bdate\s+de\s+naissance\b|\bdate\s+of\s+birth\b|\bborn(?:\s+on)?\b|\bDOB\b)"
                  r"\s*[:,]?\s*(.+)", re.IGNORECASE)
BIRTH_LABEL = re.compile(r"(?:\bnée?\s+le\b|\bdate\s+de\s+naissance\b|\bdate\s+of\s+birth\b|\bborn(?:\s+on)?\b|\bDOB\b)"
                         r"(.*(?:\n.*)?)", re.IGNORECASE)  # tables: value on the next line
_MONTH_WORD = r"[^\W\d_]{3,}"
DATE_LIKE = re.compile(rf"\d{{1,2}}{month_names.DAY_SUFFIX}?\.?\s+{_MONTH_WORD}\.?,?\s+\d{{4}}"
                       rf"|{_MONTH_WORD}\.?\s+\d{{1,2}}{month_names.DAY_SUFFIX}?,?\s+\d{{4}}")
SLASH_DATE = re.compile(r"(?<![\d/])\d{1,2}/\d{1,2}/(?:\d{4}|\d{2})(?![\d/])")  # „03/03/1990“, day or month first
LABELLED = re.compile(r"\b(?:lieu\s+d['’]origine|[ée]tat\s+civil|nationalit[ée]|nationality|citizenship|marital\s+status)"
                      r"\b\s*:?\s*([^\n,;]{2,60})", re.IGNORECASE)
_FRENCH_STREET = r"rue|route|avenue|av\.|chemin|ch\.|boulevard|bd\.?|place|quai|impasse|all[ée]e"
STREETS = (
    # Swiss French with the number last, beside „Rue“, „Route“, „Avenue“ and „Chemin“ of the German pattern
    re.compile(r"\b(?:Av\.|Ch\.|Bd\.?|Boulevard|Place|Quai|Impasse|All[ée]e)\s[^,\n]{2,40}?\s\d{1,4}[a-z]?\b",
               re.IGNORECASE),
    # French with the number first: „12 rue de l'Exemple“, „4 bis chemin …“, „12, avenue …“
    re.compile(rf"\b\d{{1,4}}(?:\s?(?:bis|ter))?,?\s(?:{_FRENCH_STREET})\s[^,\n\d]{{0,40}}[^\s,\n\d]", re.IGNORECASE),
    # English: „12 Baker Street“, „7 Sample Rd“, „9 Sample St.“ at the end of a line or before a comma
    re.compile(r"\b\d{1,4}[A-Za-z]?\s(?:[A-Z][\w'’-]+\s){1,3}(?:Street|Road|Rd|Lane|Avenue|Ave)\b"
               r"|\b\d{1,4}[A-Za-z]?\s(?:[A-Z][\w'’-]+\s){1,3}St\.(?=[ \t]*(?:,|$))", re.MULTILINE),
)
_TOWN = r"[A-ZÀ-ÖØ-Þ][\w'’-]+(?:[ \t][\w'’-]+){0,2}"
FRENCH_TOWN_LINE = re.compile(rf"(?:^|(?<=,))[ \t]*((?:F|FR)[- ]?\d{{5}}[ \t]+{_TOWN})[ \t]*$", re.MULTILINE)
# A bare French postcode counts only right after a street (matched from there), so „50000 téléchargements“ stays
POSTCODE_AFTER_STREET = re.compile(rf"[ \t]*(?:,[ \t]*|\n[ \t]*)(\d{{5}}[ \t]+{_TOWN})[ \t]*$", re.MULTILINE)
BRITISH_TOWN_LINE = re.compile(r"(?:^|(?<=,))[ \t]*((?:[A-Z][\w'’-]+[ \t]+){0,2}[A-Z]{1,2}\d[A-Z\d]?[ \t]?\d[A-Z]{2})[ \t]*$",
                               re.MULTILINE)


def streets_and_towns(text: str) -> tuple[list[str], list[str]]:
    """French and English streets, and the town lines with a French or British postcode."""
    streets, towns = [], []
    for pattern in STREETS:
        for match in pattern.finditer(text):
            streets.append(match.group(0).strip())
            if pattern is not STREETS[0] and (after := POSTCODE_AFTER_STREET.match(text, match.end())):
                towns.append(after.group(1).strip())
    towns += [line.strip() for line in FRENCH_TOWN_LINE.findall(text) + BRITISH_TOWN_LINE.findall(text)]
    return streets, towns
