"""Which features may use the AI (G134, #436): the stored choice, the route that changes it, the status for the pages,
and that every way to the AI names its feature. Each feature's own routes are tested off and on next to their other
tests; the three of routes_ai are here."""
import ast
import json
import pathlib

import pytest
import yaml

import ai_settings
import extension_access
from ai_switch import refusal, switch_off, switch_on
from sample_folder import BRIEF_ID
from test_ai_tasks import DRAFT, RATING, FakeClient
from test_app import get, post, server  # noqa: F401  (server is a fixture)
from test_routes_ai import REVIEW, ki, use  # noqa: F401  (ki is a fixture)

ROOT = pathlib.Path(__file__).resolve().parents[2]
DESKTOP = ROOT / "desktop"
# The ways to the AI; each takes the feature as its second argument, or as `feature=`.
WAYS = {"ai_gateway": 1, "preview_gateway": 1, "consented_client": 1, "require_consent": 1, "usable": 1}
# Command-line tools that measure models on the developer's own folder, never run by the app
MEASURING_TOOLS = {"measure_grades.py", "measure_terms.py"}


def get_status(server):  # noqa: F811
    return get(server, "/api/ki/status")[2]


# The stored choice


def test_without_the_file_every_feature_is_on(tmp_path):
    setting = ai_settings.load(tmp_path)

    assert setting.mode == ai_settings.ON
    assert all(setting.enabled(key) for key in ai_settings.KEYS)


def test_off_switches_every_feature_off_and_custom_only_the_chosen(tmp_path):
    switch_off(tmp_path, ai_settings.RATING, ai_settings.QUESTIONS)
    custom = ai_settings.load(tmp_path)
    assert [key for key in ai_settings.KEYS if not custom.enabled(key)] == [ai_settings.RATING, ai_settings.QUESTIONS]

    (tmp_path / ai_settings.FILE).write_text(yaml.safe_dump({"modus": "aus", "ausgeschaltet": []}), encoding="utf-8")
    assert not any(ai_settings.load(tmp_path).enabled(key) for key in ai_settings.KEYS)


@pytest.mark.parametrize("text", ["modus: [\n", "modus: vielleicht\n", "modus: benutzerdefiniert\nausgeschaltet: [raten]\n"])
def test_a_file_the_app_cannot_read_sends_nothing(tmp_path, text):
    (tmp_path / ai_settings.FILE).write_text(text, encoding="utf-8")

    assert not any(ai_settings.load(tmp_path).enabled(key) for key in ai_settings.KEYS)


def test_an_unknown_feature_key_is_a_bug_never_a_silent_yes(tmp_path):
    with pytest.raises(KeyError):
        ai_settings.enabled(tmp_path, "raten")


def test_the_features_live_in_one_table_with_a_sentence_each():
    assert len(set(ai_settings.KEYS)) == len(ai_settings.FEATURES) == 9
    sentences = [str(feature.switched_off) for feature in ai_settings.FEATURES]
    assert len(set(sentences)) == len(sentences) and all("ausgeschaltet" in s for s in sentences)


# The route and the status


def test_the_status_names_each_feature_and_the_route_changes_them_with_drafts(server):  # noqa: F811
    daten = server.kontext.daten
    before = json.loads(get_status(server))
    assert before["ki_einstellungen"] == {"modus": "an", "ausgeschaltet": [], "benutzerdefiniert_gespeichert": False}
    assert before["funktionen"] == {key: True for key in ai_settings.KEYS}

    status, answer = post(server, "/api/ki/einstellungen", {"modus": "benutzerdefiniert", "ausgeschaltet": ["fragen"]})

    assert status == 200 and answer["funktionen"]["fragen"] is False and answer["funktionen"]["bewerten"] is True
    assert json.loads(get_status(server))["funktionen"] == answer["funktionen"]
    stored = yaml.safe_load((daten / ai_settings.FILE).read_text(encoding="utf-8"))
    assert stored == {"modus": "benutzerdefiniert", "ausgeschaltet": ["fragen"]}
    assert len(server.kontext.ablage.liste(daten / ai_settings.FILE)) >= 1


def test_off_keeps_the_custom_list_for_later(server):  # noqa: F811
    post(server, "/api/ki/einstellungen", {"modus": "aus", "ausgeschaltet": ["fragen"]})

    answer = json.loads(get_status(server))

    assert answer["ki_einstellungen"] == {"modus": "aus", "ausgeschaltet": ["fragen"], "benutzerdefiniert_gespeichert": True}
    assert not any(answer["funktionen"].values())


# «Benutzerdefiniert» never changes a feature silently (#598)


def _choose(server, body):  # noqa: F811
    status, answer = post(server, "/api/ki/einstellungen", body)
    assert status == 200, answer
    return answer


def _off(answer):
    return [key for key, on in answer["funktionen"].items() if not on]


def test_custom_chosen_for_the_first_time_starts_from_on_with_every_feature_on(server):  # noqa: F811
    answer = _choose(server, {"modus": "benutzerdefiniert"})

    assert answer["ki_einstellungen"]["modus"] == "benutzerdefiniert" and _off(answer) == []
    assert answer["ki_einstellungen"]["benutzerdefiniert_gespeichert"] is True


def test_custom_chosen_for_the_first_time_starts_from_off_with_every_feature_off(server):  # noqa: F811
    _choose(server, {"modus": "aus"})

    answer = _choose(server, {"modus": "benutzerdefiniert"})

    assert answer["ki_einstellungen"]["modus"] == "benutzerdefiniert" and _off(answer) == list(ai_settings.KEYS)


def test_custom_chosen_again_brings_back_the_saved_set(server):  # noqa: F811
    _choose(server, {"modus": "benutzerdefiniert", "ausgeschaltet": ["fragen", "bewerten"]})
    _choose(server, {"modus": "an"})
    assert _off(json.loads(get_status(server))) == []

    answer = _choose(server, {"modus": "benutzerdefiniert"})

    assert sorted(_off(answer)) == ["bewerten", "fragen"]


def test_on_or_off_without_a_custom_choice_writes_no_list(server):  # noqa: F811
    _choose(server, {"modus": "aus"})

    stored = yaml.safe_load((server.kontext.daten / ai_settings.FILE).read_text(encoding="utf-8"))

    assert stored == {"modus": "aus"}
    assert json.loads(get_status(server))["ki_einstellungen"]["benutzerdefiniert_gespeichert"] is False


def test_on_or_off_keeps_the_saved_set_in_the_file(server):  # noqa: F811
    _choose(server, {"modus": "benutzerdefiniert", "ausgeschaltet": ["fragen"]})

    _choose(server, {"modus": "an"})

    stored = yaml.safe_load((server.kontext.daten / ai_settings.FILE).read_text(encoding="utf-8"))
    assert stored == {"modus": "an", "ausgeschaltet": ["fragen"]}


def test_a_file_of_436_with_its_list_reads_as_before(tmp_path):
    (tmp_path / ai_settings.FILE).write_text(yaml.safe_dump({"modus": "an", "ausgeschaltet": []}), encoding="utf-8")

    setting = ai_settings.load(tmp_path)

    assert setting.mode == ai_settings.ON and all(setting.enabled(key) for key in ai_settings.KEYS)


def test_on_switches_on_all_nine_features_questions_included(tmp_path):
    # Andy, 11.12.2026: «An» is every feature, «Fragen an die KI» too; ON_LEAVES_OFF is the one place to change that
    assert ai_settings.ON_LEAVES_OFF == ()
    assert ai_settings.load(tmp_path).enabled(ai_settings.QUESTIONS)


@pytest.mark.parametrize("body", [{}, {"modus": "vielleicht"}, {"modus": "benutzerdefiniert", "ausgeschaltet": ["raten"]},
                                  {"modus": "an", "ausgeschaltet": "fragen"}])
def test_a_choice_the_app_does_not_know_is_refused_and_nothing_is_written(server, body):  # noqa: F811
    status, answer = post(server, "/api/ki/einstellungen", body)

    assert status == 400 and answer["fehler"]
    assert not (server.kontext.daten / ai_settings.FILE).exists()


def test_off_keeps_the_consent(server):  # noqa: F811
    given = json.loads(get_status(server))["einwilligung"]

    post(server, "/api/ki/einstellungen", {"modus": "aus", "ausgeschaltet": []})

    assert json.loads(get_status(server))["einwilligung"] == given


def test_neither_the_extension_nor_claude_reach_the_setting():
    for name in ("native_host.py", "mcp_tools.py"):
        assert "/api/ki/einstellungen" not in (DESKTOP / name).read_text(encoding="utf-8")
    assert not any("/api/ki/einstellungen" in path for _, path in extension_access.ALLOWED)


# Every way to the AI names its feature


def _sources():
    for folder in ("bewerbungen", "desktop", "onboarding"):
        for path in sorted((ROOT / folder).rglob("*.py")):
            if "tests" not in path.parts and ".venv" not in path.parts:
                yield path


def _called(node: ast.Call) -> str | None:
    function = node.func
    return function.attr if isinstance(function, ast.Attribute) else getattr(function, "id", None)


def _feature_of(node: ast.Call, position: int) -> ast.expr | None:
    named = [keyword.value for keyword in node.keywords if keyword.arg == "feature"]
    return named[0] if named else node.args[position] if len(node.args) > position else None


def test_every_call_of_a_way_to_the_ai_names_a_feature_of_the_table():
    calls, missing = [], []
    for path in _sources():
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call) or _called(node) not in WAYS:
                continue
            calls.append(path.name)
            feature = _feature_of(node, WAYS[_called(node)])
            named = isinstance(feature, ast.Attribute) and isinstance(feature.value, ast.Name) \
                and feature.value.id == "ai_settings" and getattr(ai_settings, feature.attr, None) in ai_settings.KEYS
            if not named and not (path.name == "routes_ai.py" and isinstance(feature, ast.Name) and feature.id == "feature"):
                missing.append(f"{path.relative_to(ROOT)}:{node.lineno} {_called(node)}")
    assert missing == []
    assert {"routes_search.py", "routes_page.py", "routes_chat.py", "routes_angaben.py", "routes_apply.py"} <= set(calls)


def test_nothing_but_routes_ai_builds_a_gateway_or_reads_the_material_for_the_ai():
    found = []
    for path in _sources():
        if path.name in MEASURING_TOOLS | {"routes_ai.py"} or path.parent.name == "ai":
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and _called(node) in {"make_gateway", "load_material", "Gateway"}:
                found.append(f"{path.relative_to(ROOT)}:{node.lineno} {_called(node)}")
    # onboarding/prefill.py builds its own gateway with the client the route hands it: consented_client(…, feature)
    assert found == ["onboarding/prefill.py:274 Gateway"]


# The features of routes_ai, off and on


ROUTES_AI = [(ai_settings.RATING, "/api/ki/bewerten", RATING),
             (ai_settings.DRAFTS, "/api/ki/anschreiben", {**DRAFT, "salutation": "Sehr geehrte Damen und Herren"}),
             (ai_settings.LETTER_CHECK, "/api/ki/pruefen", REVIEW)]


@pytest.mark.parametrize(("key", "route", "reply"), ROUTES_AI)
def test_a_feature_off_sends_nothing_and_on_sends_again(ki, monkeypatch, key, route, reply):  # noqa: F811
    daten = ki.kontext.daten
    letter = daten / "bewerbungen" / BRIEF_ID / "anschreiben.yaml"
    written = letter.read_bytes()
    client = use(monkeypatch, FakeClient(reply=reply))
    switch_off(daten, key)

    status, answer = post(ki, route, {}, id=BRIEF_ID)

    assert (status, answer["fehler"]) == (409, refusal(key))
    assert client.messages.calls == [] and letter.read_bytes() == written

    switch_on(daten)
    status, _ = post(ki, route, {}, id=BRIEF_ID)
    assert status == 200 and len(client.messages.calls) == 1


def test_one_feature_off_leaves_the_others_on(ki, monkeypatch):  # noqa: F811
    client = use(monkeypatch, FakeClient(reply=RATING))
    switch_off(ki.kontext.daten, ai_settings.QUESTIONS, ai_settings.DRAFTS)

    status, _ = post(ki, "/api/ki/bewerten", {}, id=BRIEF_ID)

    assert status == 200 and len(client.messages.calls) == 1
