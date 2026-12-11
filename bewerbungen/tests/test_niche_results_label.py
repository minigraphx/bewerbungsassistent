"""The English switch for remote niche results (#561, G125) says results, like the rest of the English catalog, and
the English guide quotes it as the app shows it. French and German stay as they are."""
import pathlib

from translation_catalog import current

SWITCH = "Nischen-Treffer ausserhalb der Region behalten, wenn das Inserat Remote nennt"
# the hint under the switch since G153 (UI/UX 11.12.2026), case a1
HELP = ("Voreingestellt an, weil Ihr Suchprofil Remote zulässt. Ausgeschaltet sortiert die App sie aus wie andere "
        "Treffer ausserhalb der Region.")
GUIDE = pathlib.Path(__file__).resolve().parents[2] / "docs" / "installation.en.md"


def test_the_english_switch_speaks_of_niche_results():
    label = current().text(SWITCH, "en")
    assert label == "Keep niche results outside the region when the ad mentions remote work"


def test_the_english_help_line_under_the_switch_speaks_of_results():
    help_line = current().text(HELP, "en")
    assert help_line.endswith("like other results outside the region.") and "hits" not in help_line
    # the same verb as the English guide (UI/UX on #602)
    assert "the app filters them out" in help_line


def test_the_english_guide_says_filtered_out_for_remote_outside_the_region_like_the_app():
    guide = GUIDE.read_text(encoding="utf-8")
    assert "the app filters out such jobs outside the region" in guide
    assert "the app then filters out every such job outside your cantons and places" in guide


def test_the_french_switch_stays_as_it_was():
    assert current().text(SWITCH, "fr") == "Garder les résultats de niche hors région quand l'annonce mentionne le télétravail"


def test_the_english_guide_quotes_the_switch_as_the_app_shows_it():
    guide = GUIDE.read_text(encoding="utf-8")
    assert guide.count(f"**{current().text(SWITCH, 'en')}**") == 2
    assert "niche hits" not in guide
