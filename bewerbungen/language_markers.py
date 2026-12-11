"""Short words that tell the languages of a text apart, counted locally and never by the AI (#438, #457)."""
import collections
import re

WORD = re.compile(r"[^\W\d_]+")
# Short words common in ads of each language and rare in the others; Italian only to say it is not offered.
MARKERS = {
    "de": frozenset("der die das und ist sind wir sie ihr ihre ihnen mit für von zu zur zum auf eine einen einem "
                    "einer den dem nicht sich als auch werden wird bei oder unsere unser suchen über nach".split()),
    "fr": frozenset("le les et est sont nous vous votre vos notre nos avec pour une du dans sur au aux qui que "
                    "pas cette ces être".split()),
    "en": frozenset("the and is are we you your our with for of to who that this will be as at from have".split()),
    "it": frozenset("il gli della delle degli del di è sono noi con per una che non nostro nostra nostri sua "
                    "nel nella alla".split()),
}


def counts(text: str) -> collections.Counter:
    """How many marker words of each language the text has."""
    result = collections.Counter()
    for word in WORD.findall(text.lower()):
        for language, words in MARKERS.items():
            if word in words:
                result[language] += 1
    return result


def reads_german(text: str) -> bool:
    """More German marker words than French or English ones: „Dr. Hans Muster“ in a German reference."""
    found = counts(text)
    return found["de"] > 0 and found["de"] >= max(found["fr"], found["en"])
