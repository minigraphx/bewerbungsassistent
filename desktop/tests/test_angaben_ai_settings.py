"""„Vorbefüllen“ on Meine Angaben follows the settings of the AI (G134, #436): with prefill off, neither the run nor its
estimate reads a document or creates an AI client; on again, the run sends. Invented files only, no network."""
import pytest
import yaml

import ai_settings
import read_documents
import routes_ai
import routes_angaben
from test_angaben import PREFILL_DATA, call, consent_given, install_client, prefill_reply, started, upload  # noqa: F401

CV = "Erika Beispiel, Entwicklerin bei Muster GmbH seit 2019".encode()


def switch_off_prefill(folder) -> None:
    stored = {ai_settings.MODE_KEY: ai_settings.CUSTOM, ai_settings.OFF_KEY: [ai_settings.PREFILL]}
    (folder / ai_settings.FILE).write_text(yaml.safe_dump(stored), encoding="utf-8")


@pytest.fixture
def watched(monkeypatch):
    """What was read for the AI and whether a client was made, while prefill is off."""
    seen = []
    monkeypatch.setattr(read_documents, "collect_texts", lambda *args: seen.append("gelesen"))
    monkeypatch.setattr(routes_ai, "new_client", lambda: seen.append("client"))
    return seen


@pytest.mark.parametrize("path, body", [(routes_angaben.PREFILL_ROUTE, {"track": "job", "data": PREFILL_DATA}),
                                        (routes_angaben.PREFILL_ESTIMATE_ROUTE, None)])
def test_prefill_off_reads_and_sends_nothing(started, watched, path, body):
    server, folder, _ = started
    upload(server, name="cv.txt", data=CV)
    switch_off_prefill(folder)

    status, answer = call(server, path, body)

    assert (status, answer["fehler"]) == (409, str(ai_settings.BY_KEY[ai_settings.PREFILL].switched_off))
    assert watched == []


def test_prefill_on_again_sends_once(started, monkeypatch):
    server, folder, _ = started
    messages = install_client(monkeypatch, prefill_reply())
    upload(server, name="cv.txt", data=CV)
    switch_off_prefill(folder)
    assert call(server, routes_angaben.PREFILL_ROUTE, {"track": "job", "data": PREFILL_DATA})[0] == 409

    (folder / ai_settings.FILE).unlink()
    status, _ = call(server, routes_angaben.PREFILL_ROUTE, {"track": "job", "data": PREFILL_DATA})

    assert status == 200 and len(messages.calls) == 1
