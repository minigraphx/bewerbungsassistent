"""Logging server for the #404 prototype: records every request the test extension or the test link handler sends.

It binds 127.0.0.1 only and answers like the app's server (bewerbungen/server.py): no CORS headers and no
do_OPTIONS, so a preflight would get 501 and show up in the log. One JSON line per request, with all headers.

    python3 docs/design/prototyp-lokal/log_server.py --log <file> [--port 31479]
"""
import argparse
import datetime
import http.server
import json
import pathlib
import sys
import threading
import urllib.parse

DEFAULT_PORT = 31479
MAX_BODY = 4096
LOCK = threading.Lock()


def record(log_file: pathlib.Path, entry: dict) -> None:
    line = json.dumps(entry, ensure_ascii=False)
    with LOCK:
        with log_file.open("a", encoding="utf-8") as out:
            out.write(line + "\n")
    print(line, flush=True)


def _without_secrets(key: str, value: str) -> str:
    # The browser sends every cookie it holds for 127.0.0.1, the real app's session among them: keep only their names.
    if key.lower() != "cookie":
        return value
    names = [part.split("=", 1)[0].strip() for part in value.split(";") if part.strip()]
    return "; ".join(f"{name}=(Wert entfernt)" for name in names)


def handler_for(log_file: pathlib.Path) -> type[http.server.BaseHTTPRequestHandler]:
    class Handler(http.server.BaseHTTPRequestHandler):
        server_version = "Prototyp404"

        def _entry(self, body: str | None) -> dict:
            parts = urllib.parse.urlsplit(self.path)
            return {
                "zeit": datetime.datetime.now().isoformat(timespec="seconds"),
                "methode": self.command,
                "pfad": parts.path,
                "abfrage": {key: values[-1] for key, values in urllib.parse.parse_qs(parts.query).items()},
                "kopf": {key: _without_secrets(key, value) for key, value in self.headers.items()},
                "inhalt": body,
            }

        def _body(self) -> str | None:
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return "(Content-Length ungültig)"
            if length <= 0:
                return None
            return self.rfile.read(min(length, MAX_BODY)).decode("utf-8", "replace")

        def _answer(self, status: int, value: dict) -> None:
            data = json.dumps(value).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:  # noqa: N802 (name given by BaseHTTPRequestHandler)
            record(log_file, self._entry(None))
            self._answer(200, {"ok": True, "methode": "GET"})

        def do_POST(self) -> None:  # noqa: N802
            record(log_file, self._entry(self._body()))
            self._answer(200, {"ok": True, "methode": "POST"})

        def send_error(self, code: int, message: str | None = None, explain: str | None = None) -> None:
            # Unsupported methods (OPTIONS among them) end here, as in the app; log them before answering.
            if code == 501:
                record(log_file, {**self._entry(None), "antwort": 501})
            super().send_error(code, message, explain)

        def log_message(self, format: str, *args: object) -> None:
            pass  # record() already writes one line per request

    return Handler


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--log", type=pathlib.Path, required=True, help="file the JSON lines are appended to")
    args = parser.parse_args(argv)
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), handler_for(args.log))
    except OSError as error:
        print(f"Port {args.port} nicht verfügbar: {error}", file=sys.stderr)
        return 1
    print(f"Protokoll-Server auf http://127.0.0.1:{args.port}, schreibt nach {args.log}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
