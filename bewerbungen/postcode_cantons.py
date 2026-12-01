"""The cantons of Swiss postcodes (#462): the rebuilt jobscout24 searches by canton, no longer by postcode.

Without a chosen region, jobscout24 searches the cantons of the postcodes it used before, each canton once. The app
turns the postcodes into cantons before the plan reaches the extension, so the table lives here only
(`postcode_canton_table.py`, from swisstopo's official list) and the run size counts the same searches the
extension runs. A postcode the table does not have gives no canton: the plan names it instead of searching all of
Switzerland.
"""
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


def cantons_of(postcode: str) -> tuple[str, ...]:
    """The cantons a postcode's places lie in, mostly one; none for a postcode the list does not have."""
    return _BY_POSTCODE.get(str(postcode).strip(), ())


def cantons_for(postcodes: list[str] | tuple[str, ...]) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """The cantons of all postcodes, each once and in order, and the postcodes without a canton, each once."""
    found = [(code, cantons_of(code)) for code in postcodes]
    cantons = tuple(dict.fromkeys(canton for _, listed in found for canton in listed))
    unknown = tuple(dict.fromkeys(str(code).strip() for code, listed in found if not listed))
    return cantons, unknown
