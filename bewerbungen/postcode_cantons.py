"""The cantons of Swiss postcodes (#462): the rebuilt jobscout24 searches by canton, no longer by postcode.

Without a chosen region, jobscout24 searches the cantons of the postcodes it used before, each canton once. The app
turns the postcodes into cantons before the plan reaches the extension, so the table lives here only
(`postcode_canton_table.py`, from swisstopo's official list) and the run size counts the same searches the
extension runs. A postcode the table does not have takes the canton its three-digit neighbours share only when it
ends in 00, as the PO-box postcodes of the towns do (#464); any other one, such as an invented 3094, gets none, and the
plan names it instead of searching all of Switzerland. «CH-3011» and «CH 3011» read as 3011.
"""
import re

import postcode_canton_table
from place_cantons import CANTON_NAMES

CANTONS = tuple(CANTON_NAMES)


def _by_postcode() -> dict[str, tuple[str, ...]]:
    found: dict[str, list[str]] = {}
    for canton, listed in postcode_canton_table.POSTCODES.items():
        for code in listed.split():
            found.setdefault(code, []).append(canton)
    return {code: tuple(cantons) for code, cantons in found.items()}


_BY_POSTCODE = _by_postcode()

# Postcodes of PO boxes and large firms (3000, 8000, 2500) are missing from the list but share their first three
# digits with places of one canton. Two digits would not do: 55 of 83 two-digit groups span cantons, 40 for one.
PREFIX_DIGITS = 3
# #464: only such a round postcode is plausible without the list; taking the prefix for any code accepted 1984
# invented ones, which then searched a canton without the hint the guide promises.
PO_BOX_ENDING = "00"
# #464: the country prefix as on a letter, «CH-3011», «CH 3011» or «CH3011», any case
COUNTRY_PREFIX = re.compile(r"^CH\s*-?\s*(?=\d)", re.IGNORECASE)


def _by_prefix() -> dict[str, tuple[str, ...]]:
    found: dict[str, dict[str, None]] = {}
    for code, cantons in _BY_POSTCODE.items():
        found.setdefault(code[:PREFIX_DIGITS], {}).update(dict.fromkeys(cantons))
    return {prefix: tuple(cantons) for prefix, cantons in found.items()}


_BY_PREFIX = _by_prefix()


def bare(postcode: str) -> str:
    """The postcode without spaces around it and without a leading «CH-»."""
    return COUNTRY_PREFIX.sub("", str(postcode).strip())


def cantons_of(postcode: str) -> tuple[str, ...]:
    """The cantons a postcode's places lie in, mostly one. A postcode the list does not have and that ends in 00 takes
    the canton of the listed postcodes with the same first three digits, if they all lie in one; otherwise it gets
    none."""
    code = bare(postcode)
    if code in _BY_POSTCODE:
        return _BY_POSTCODE[code]
    if len(code) != 4 or not code.isdigit() or not code.endswith(PO_BOX_ENDING):
        return ()
    neighbours = _BY_PREFIX.get(code[:PREFIX_DIGITS], ())
    return neighbours if len(neighbours) == 1 else ()


def cantons_for(postcodes: list[str] | tuple[str, ...]) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """The cantons of all postcodes, each once and in order, and the postcodes without a canton, each once."""
    found = [(code, cantons_of(code)) for code in postcodes]
    cantons = tuple(dict.fromkeys(canton for _, listed in found for canton in listed))
    unknown = tuple(dict.fromkeys(str(code).strip() for code, listed in found if not listed))
    return cantons, unknown
