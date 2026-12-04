"""Labels for what a request sends to the AI, new for every request, so an answer can only point at what was sent.

A label is a single word such as «T3_9f0c» (#481). The masking of personal values looks for whole words and for
digits set apart by dots, dashes or spaces; with a hyphen the random part stood alone, and four digits such as the
person's postal code were masked inside the label, so the answer no longer named it. Joined by «_», the part never
stands alone, and no run of digits in a label is long enough for a phone number or has the separators of a date.
"""
import secrets

RANDOM_BYTES = 2


def new(prefix: str, number: int) -> str:
    return f"{prefix}{number}_{secrets.token_hex(RANDOM_BYTES)}"
