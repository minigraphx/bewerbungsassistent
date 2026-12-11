"""Every route of a feature of the AI follows its setting (G134, #436): off, the route answers 409 with the sentence of
the feature before anything is read for the AI and no client is made; on again, a route that asks the AI sends, and an
estimate or preview answers again without sending. Invented data only; the AI answers with a simulated rate limit."""
import json

import anthropic
import pytest

import ai_settings
import own_sites
import routes_ai
import routes_cv_suggestions
from ai import connection
from ai_switch import refusal, switch_off, switch_on
from hits import Hits
from sample_folder import BRIEF_ID
from test_ai_exclusions import AD_TEXT, DISMISSED
from test_ai_tasks import FakeClient, response
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_apply import ready
from test_form_help import question, raw
from test_own_sites import PORTAL, SEARCH, page
from test_routes_ai import ki  # noqa: F401  (ki is a fixture)
from test_routes_page import AD as OPEN_PAGE

NEW_HIT = {**DISMISSED[0], "id": "jobs-ch-n1", "stelle": "Python Entwickler Logistik", "zustand": "neu"}
FORM = "<formular>"  # the id of an application with an open form, made by the fixture
FIELDS = [raw(), question()]
SENDS, SHOWS = True, False
ROUTES = [
    (ai_settings.RATING, "POST", "/api/ki/bewerten", {}, {"id": BRIEF_ID}, SENDS),
    (ai_settings.RATING, "POST", "/api/suche/bewerten", {}, {"id": NEW_HIT["id"]}, SENDS),
    (ai_settings.RATING, "POST", "/api/suche/bewerten-paket", {"ids": [NEW_HIT["id"]]}, {}, SENDS),
    (ai_settings.RATING, "POST", "/api/seite/pruefen", OPEN_PAGE, {}, SENDS),
    (ai_settings.RATING, "GET", "/api/suche/alle-pruefen", None, {}, SHOWS),
    (ai_settings.DRAFTS, "POST", "/api/ki/anschreiben", {}, {"id": BRIEF_ID}, SENDS),
    (ai_settings.DRAFTS, "POST", "/api/ki/dossier-texte", {}, {"id": BRIEF_ID}, SENDS),
    (ai_settings.LETTER_CHECK, "POST", "/api/ki/pruefen", {}, {"id": BRIEF_ID}, SENDS),
    (ai_settings.CV_SUGGESTIONS, "POST", "/api/lebenslauf/erstellen/vorschlag", {"id": BRIEF_ID}, {}, SENDS),
    (ai_settings.CV_SUGGESTIONS, "GET", "/api/lebenslauf/erstellen/text", None, {"id": BRIEF_ID}, SHOWS),
    (ai_settings.CV_SUGGESTIONS, "GET", "/api/lebenslauf/erstellen/schaetzung", None, {"id": BRIEF_ID}, SHOWS),
    (ai_settings.FORM_HELP, "POST", "/api/bewerben/felder", {"id": FORM, "felder": FIELDS}, {}, SENDS),
    (ai_settings.SEARCH, "POST", "/api/beruf/vorschlag", {"interessen": "Daten", "staerken": "genau"}, {}, SENDS),
    (ai_settings.SEARCH, "POST", "/api/suchbegriffe/vorschlag", {}, {}, SENDS),
    (ai_settings.SEARCH, "GET", "/api/suchbegriffe/text", None, {}, SHOWS),
    (ai_settings.SEARCH, "GET", "/api/suchbegriffe/schaetzung", None, {}, SHOWS),
    (ai_settings.SEARCH, "POST", "/api/suche/ki-ausschluesse/vorschlag", {}, {}, SENDS),
    (ai_settings.SEARCH, "GET", "/api/suche/ki-ausschluesse", None, {}, SHOWS),
    (ai_settings.SEARCH, "GET", "/api/suche/ki-ausschluesse/text", None, {}, SHOWS),
    (ai_settings.OTHER_SITES, "POST", "/api/suche/seite-lesen", page(), {}, SENDS),
]


def rate_limited() -> FakeClient:
    return FakeClient(error=anthropic.RateLimitError("x", response=response(429, {"retry-after": "30"}), body=None))


def ask(s, method: str, path: str, body, parameter: dict) -> tuple[int, dict]:
    if isinstance(body, dict) and body.get("id") == FORM:
        body = {**body, "id": s.form_id}
    if method == "POST":
        return post(s, path, body, **parameter)
    status, _, content = get(s, path, **parameter)
    return status, json.loads(content)


@pytest.fixture
def everything(ki, monkeypatch):  # noqa: F811
    """A job search with dismissed hits, one new hit with its text, a further site and an own key."""
    store = Hits(ki.kontext.daten)
    store._write(DISMISSED + [NEW_HIT])
    (store.folder / "texte").mkdir(parents=True, exist_ok=True)
    for one in DISMISSED + [NEW_HIT]:
        (store.folder / "texte" / f"{one['id']}.txt").write_text(AD_TEXT, encoding="utf-8")
    own_sites.save(store, [SEARCH])
    for module in (connection, own_sites, routes_ai):
        monkeypatch.setattr(module, "own_key", lambda: "sk-ant-erfunden")
    monkeypatch.setattr(connection, "has_own_key", lambda: True)
    ki.form_id = ready(ki)["id"]
    return ki


@pytest.mark.parametrize(("key", "method", "path", "body", "parameter", "sends"), ROUTES,
                         ids=[f"{route[0]}-{route[2]}" for route in ROUTES])
def test_off_the_route_refuses_before_anything_and_on_it_works_again(everything, monkeypatch, key, method, path, body,
                                                                    parameter, sends):
    made = []
    monkeypatch.setattr(routes_ai, "new_client", lambda: made.append(path))
    switch_off(everything.kontext.daten, key)

    status, answer = ask(everything, method, path, body, parameter)

    assert (status, answer.get("fehler")) == (409, refusal(key))
    assert made == []

    switch_on(everything.kontext.daten)
    client = rate_limited()
    monkeypatch.setattr(routes_ai, "new_client", lambda: client)
    status, answer = ask(everything, method, path, body, parameter)
    assert status != 409, answer
    assert bool(client.messages.calls) is sends, answer


def test_every_route_of_the_table_is_one_of_a_feature():
    assert {route[0] for route in ROUTES} | {ai_settings.QUESTIONS, ai_settings.PREFILL} == set(ai_settings.KEYS)
    assert PORTAL in json.dumps(page())


def test_with_form_help_off_the_form_gets_no_ai(everything):  # noqa: F811
    switch_off(everything.kontext.daten, ai_settings.FORM_HELP)
    status, _, content = get(everything, "/api/bewerben/daten", id=everything.form_id)
    off = json.loads(content)
    switch_on(everything.kontext.daten)
    on = json.loads(get(everything, "/api/bewerben/daten", id=everything.form_id)[2])

    assert off.get("ki") is False and on.get("ki") is True, (status, off)


def test_with_cv_suggestions_off_the_panel_offers_no_ai(everything):  # noqa: F811
    daten = everything.kontext.daten
    switch_off(daten, ai_settings.CV_SUGGESTIONS)
    entry = everything.kontext.register().hole(BRIEF_ID)

    assert routes_cv_suggestions.ai_state(everything.kontext, entry) == routes_cv_suggestions.OFF
    switch_on(daten)
    assert routes_cv_suggestions.ai_state(everything.kontext, entry) != routes_cv_suggestions.OFF


@pytest.mark.questions_page
def test_questions_off_send_nothing_and_on_send_again(ki, monkeypatch):  # noqa: F811
    client = rate_limited()
    monkeypatch.setattr(routes_ai, "new_client", lambda: client)
    switch_off(ki.kontext.daten, ai_settings.QUESTIONS)
    body = {"frage": "Wie schreibe ich einen Betreff?", "verlauf": []}

    status, answer = post(ki, "/api/fragen/senden", body)

    assert (status, answer["fehler"]) == (409, refusal(ai_settings.QUESTIONS)) and client.messages.calls == []
    switch_on(ki.kontext.daten)
    status, answer = post(ki, "/api/fragen/senden", body)
    assert status != 409 and len(client.messages.calls) == 1, answer
