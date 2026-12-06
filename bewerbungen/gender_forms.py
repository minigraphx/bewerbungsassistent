"""Gender forms written with a colon, a star or an underscore (#494): „Informatiker:in“ is one term, the same as
„Informatiker/in“.

The portals know the slash form, so the plan sends that one; the profile keeps the person's spelling. A colon only
counts when it follows a letter and ends the word with one of these endings, so „Kernliste:Python“ stays a label.
"""
import re

COLON_FORM = re.compile(r"(?<=[^\W\d_]):(?=(?:innen|in|frau|mann)\b)", re.IGNORECASE)
_OTHER_FORMS = re.compile(r"(?<=[^\W\d_])(?:\*(?=(?:innen|in)\b)|_(?=in\b))", re.IGNORECASE)


def slashed(text: str) -> str:
    """The text with every gender form in the slash form, the rest as written."""
    return _OTHER_FORMS.sub("/", COLON_FORM.sub("/", text or ""))


def without_form_colons(text: str) -> str:
    """The text without the colon of each gender form, so a check that refuses every colon still refuses any other."""
    return COLON_FORM.sub("", text or "")


def is_form_colon(text: str, index: int) -> bool:
    """Whether the colon at `index` starts a gender form, so it belongs to its word and separates nothing."""
    return COLON_FORM.match(text, index) is not None
