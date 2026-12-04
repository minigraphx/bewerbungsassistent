"""Where a browser was really sent: through the redirect page of #466 on macOS and Linux, directly on Windows."""
import html.parser
import pathlib
import urllib.parse
import urllib.request


class _Redirect(html.parser.HTMLParser):
    """The meta refresh and the script of the redirect page."""

    def __init__(self):
        super().__init__()
        self.refresh = None
        self.script = ""
        self._in_script = False

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta" and (values.get("http-equiv") or "").lower() == "refresh":
            self.refresh = values["content"].split("url=", 1)[1]
        self._in_script = tag == "script"

    def handle_endtag(self, tag):
        self._in_script = False

    def handle_data(self, data):
        if self._in_script:
            self.script += data


def destination(page: pathlib.Path) -> str:
    """The address the page sends the browser to; script and refresh must agree."""
    parser = _Redirect()
    parser.feed(page.read_text(encoding="utf-8"))
    assert parser.script.strip() == f'location.replace("{parser.refresh}")', parser.script
    return parser.refresh


def file_of(target: str) -> pathlib.Path:
    """The redirect file behind a launch argument: a path, or a file:// address for the default browser."""
    if target.startswith("file:"):
        return pathlib.Path(urllib.request.url2pathname(urllib.parse.urlsplit(target).path))
    return pathlib.Path(target)


def address_of(target: str) -> str:
    """The app's address behind what a browser got: itself, or the destination of the redirect file."""
    return target if target.startswith("http") else destination(file_of(target))


def addresses(targets: list[str]) -> list[str]:
    """What the default browser got, as addresses of the app."""
    return [address_of(target) for target in targets]


def launched(commands: list[list[str]]) -> list[list[str]]:
    """The launches as if each browser had got the address itself."""
    return [[*command[:-1], address_of(command[-1])] for command in commands]
