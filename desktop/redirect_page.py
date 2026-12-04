"""On macOS the address with the token reaches the browser through a file, never as an argument (#466).

Another account on the computer reads the arguments of a process with `ps`, and a browser that starts with an address
keeps it in its arguments for its whole life. So the address goes into a page in the app folder, readable by the
person alone, which sends the browser on; the browser's arguments hold only the file's path, as Jupyter does it. The
file is overwritten by each opening and removed when the app starts and quits. Which systems use it: app_browser.py.
"""
import html
import json
import os
import pathlib
import secrets
import urllib.parse

FILE_NAME = "app-oeffnen.html"
HOST = "127.0.0.1"

PAGE = """<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Bewerbungsbegleiter</title>
<script>location.replace({script})</script>
<meta http-equiv="refresh" content="0;url={attribute}">
</head><body></body></html>
"""


def _checked(address: str) -> str:
    """Only an address of this app: the page must never send the browser anywhere else."""
    parts = urllib.parse.urlsplit(address)
    if parts.scheme != "http" or parts.hostname != HOST or any(char in address for char in "\"'<> \\"):
        raise ValueError("Die Weiterleitung nimmt nur eine Adresse der App an.")
    return address


def page(address: str) -> str:
    """The script replaces the file in the history, so «Zurück» never lands on it; the refresh is the fallback."""
    checked = _checked(address)
    return PAGE.format(script=json.dumps(checked), attribute=html.escape(checked, quote=True))


def write(folder: pathlib.Path, address: str) -> pathlib.Path:
    """A fresh file with mode 0600 in place of the old one, so a wider old file never keeps its mode or its token."""
    content = page(address)
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / FILE_NAME
    temporary = folder / f".{FILE_NAME}.{secrets.token_hex(4)}"
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            handle.write(content)
        os.replace(temporary, target)
    except BaseException:
        temporary.unlink(missing_ok=True)
        raise
    return target


def remove(folder: pathlib.Path) -> None:
    """Gone at the start and on quitting; a file that cannot be removed is overwritten by the next opening."""
    try:
        (folder / FILE_NAME).unlink(missing_ok=True)
    except OSError:
        pass
