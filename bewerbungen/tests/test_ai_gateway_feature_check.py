"""The ways to the AI refuse a switched-off feature on their own (G134, #601), not only because each route checks first:
called directly with the feature off, none looks at the consent, reads the material, makes a client or sends."""
import dataclasses
from http import HTTPStatus

import pytest

import ai_settings
import routes_ai
from ai_switch import refusal, switch_off
from server import StatusError

WAYS = {
    "ai_gateway": lambda k, key: routes_ai.ai_gateway(k, key),
    "preview_gateway": lambda k, key: routes_ai.preview_gateway(k, key),
    "consented_client": lambda k, key: routes_ai.consented_client(k.daten, key),
    "require_consent": lambda k, key: routes_ai.require_consent(k.daten, key),
}


@pytest.fixture
def reached(monkeypatch):
    """Every step after the feature check, recorded; the consent counts as given."""
    steps = []
    monkeypatch.setattr(routes_ai.consent, "require", lambda *args: steps.append("einwilligung"))
    monkeypatch.setattr(routes_ai.tasks, "load_material", lambda *args, **kwargs: steps.append("material"))
    monkeypatch.setattr(routes_ai.tasks, "make_gateway", lambda *args, **kwargs: steps.append("gateway"))
    monkeypatch.setattr(routes_ai, "new_client", lambda: steps.append("client"))
    return steps


@pytest.mark.parametrize("way", WAYS)
@pytest.mark.parametrize("key", ai_settings.KEYS)
def test_a_way_to_the_ai_stops_a_feature_that_is_off_before_anything(tmp_path, reached, way, key):
    k = dataclasses.make_dataclass("K", ["daten"])(tmp_path)
    switch_off(tmp_path, key)

    with pytest.raises(StatusError) as refused:
        WAYS[way](k, key)

    assert (refused.value.status, str(refused.value)) == (HTTPStatus.CONFLICT, refusal(key))
    assert reached == []


@pytest.mark.parametrize("way", WAYS)
def test_with_the_feature_on_the_way_goes_on(tmp_path, reached, way):
    k = dataclasses.make_dataclass("K", ["daten"])(tmp_path)
    switch_off(tmp_path, ai_settings.QUESTIONS)  # another feature is off

    WAYS[way](k, ai_settings.RATING)

    assert reached[0] == "einwilligung" or way == "preview_gateway"
    assert reached != []
