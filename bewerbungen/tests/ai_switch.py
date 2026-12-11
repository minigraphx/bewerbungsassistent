"""Switch features of the AI off and on again in a test's data folder (G134, #436), as the settings page would."""
import pathlib

import yaml

import ai_settings


def switch_off(data_dir: pathlib.Path, *keys: str) -> None:
    """«Benutzerdefiniert» with these features off; the others stay on."""
    stored = {ai_settings.MODE_KEY: ai_settings.CUSTOM, ai_settings.OFF_KEY: list(keys)}
    (data_dir / ai_settings.FILE).write_text(yaml.safe_dump(stored), encoding="utf-8")


def switch_on(data_dir: pathlib.Path) -> None:
    """Back to no file, which is «An» for every feature."""
    (data_dir / ai_settings.FILE).unlink(missing_ok=True)


def refusal(key: str) -> str:
    """What a route of the feature answers while it is off."""
    return str(ai_settings.BY_KEY[key].switched_off)
