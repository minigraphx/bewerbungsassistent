"""First pairing by the code in the link of «App öffnen» or «Verbinden»: the app's side (#468, G137).

docs/design/erweiterung-lokal.md, «Erste Kopplung ohne Native Messaging» and «Code im Link»: the app holds at most three
codes for 120 seconds each and once only, proves it holds one, finishes the pairing, keeps it provisional until a page
of the app confirms it, and treats a second use as double use. Codes, kennungen and secrets are invented.
"""
import hashlib
import hmac
import json
import logging
import pathlib
import secrets

import pytest

import extension_access
import link_pairing
from test_extension_pairing import (CONFIRM, OUR_ORIGIN, WORKS_EMPTY, Extension, Unproven, answer, call,  # noqa: F401
                                    clock, confirm, hello, real, running, store)

FIRST = "/api/erweiterung/erstkopplung"
FINISH = "/api/erweiterung/erstkopplung/abschluss"
LINK = "/api/app/kopplungslink"
VALUES = json.loads((pathlib.Path(__file__).resolve().parents[2] / "erweiterung" / "tests" / "kopplung-werte.json")
                    .read_text(encoding="utf-8"))


def new_code() -> str:
    return secrets.token_urlsafe(32)


class LinkExtension(Extension):
    """The extension's side of the link way, as the design describes it; item 12 builds it in the extension."""

    def __init__(self, code: str) -> None:
        super().__init__()
        self.code = code
        self.zufall = secrets.token_urlsafe(18)

    def code_id(self) -> str:
        return hashlib.sha256(f"bewerbungsbegleiter-link-id:{self.code}".encode("utf-8")).hexdigest()

    def link_mac(self, message: str) -> str:
        return hmac.new(self.code.encode("utf-8"), message.encode("utf-8"), hashlib.sha256).hexdigest()

    def first(self, port: int, way: str = "link"):
        body = {"weg": way, "kennung": self.kennung, "zufall": self.zufall, "browser": "chrome",
                "codekennung": self.code_id()}
        return call(port, "POST", FIRST, body, {"Origin": OUR_ORIGIN})

    def proved(self, port: int) -> bool:
        status, raw, _ = self.first(port)
        expected = self.link_mac(f"bewerbungsbegleiter-link-app:{port}:{self.zufall}:{self.kennung}")
        return status == 200 and hmac.compare_digest(answer(raw).get("beweis", ""), expected)

    def finish(self, port: int, nachweis: str | None = None):
        sent = nachweis or self.link_mac(f"bewerbungsbegleiter-link-erweiterung:{port}:{self.kennung}:{self.geheimnis}")
        body = {"weg": "link", "kennung": self.kennung, "geheimnis": self.geheimnis, "browser": "chrome",
                "nachweis": sent, "codekennung": self.code_id()}
        return call(port, "POST", FINISH, body, {"Origin": OUR_ORIGIN})

    def pair_by_link(self, port: int) -> dict:
        """Step 1 and the finish; the key counts only with the right siegel."""
        assert self.proved(port)
        status, raw, _ = self.finish(port)
        assert status == 200, raw
        body = answer(raw)
        siegel = self.link_mac(f"bewerbungsbegleiter-link-bestaetigung:{port}:{self.kennung}:{body['bestaetigung']}")
        assert hmac.compare_digest(body["siegel"], siegel)
        self.learn(body["bestaetigung"])
        return body


def hold(opened, code: str):
    return call(opened.server_address[1], "POST", LINK, {"code": code}, {"X-Token": opened.token})


def held(opened, code: str) -> None:
    status, raw, _ = hold(opened, code)
    assert status == 200, raw


def hello_answer(port: int, extension: Extension) -> tuple[int, dict]:
    status, raw, _ = hello(port, extension, extension.zufall if hasattr(extension, "zufall") else "z" * 24)
    return status, answer(raw)


# ---------- the shared values ----------

@pytest.mark.parametrize("at", VALUES["link"]["ports"], ids=lambda at: str(at["port"]))
def test_codekennung_proof_nachweis_and_siegel_are_the_shared_values(at):
    link = VALUES["link"]
    assert link_pairing.code_id(link["code"]) == link["codekennung"]
    assert link_pairing.app_proof(link["code"], at["port"], VALUES["zufall"], link["kennung"]) == at["beweis"]
    assert link_pairing.extension_proof(link["code"], at["port"], link["kennung"], VALUES["geheimnis"]) == at["nachweis"]
    assert link_pairing.confirmation_seal(link["code"], at["port"], link["kennung"], VALUES["bestaetigung"]) == at["siegel"]


# ---------- holding codes ----------

def test_the_running_app_takes_a_code_only_with_its_token(real):
    code = new_code()
    status, _, _ = call(real.server_address[1], "POST", LINK, {"code": code})
    assert status == 403
    assert not LinkExtension(code).proved(real.server_address[1])

    held(real, code)
    assert LinkExtension(code).proved(real.server_address[1])


@pytest.mark.parametrize("code", ["kurz", "x" * 42, "x" * 44, "+" * 43, 43, None])
def test_a_code_of_another_form_is_refused(real, code):
    assert hold(real, code)[0] == 400


def test_the_extension_header_does_not_reach_the_route_for_codes(real):
    headers = {"X-Erweiterung": f"{'k' * 16}:{'0' * 64}", "Origin": OUR_ORIGIN}
    assert call(real.server_address[1], "POST", LINK, {"code": new_code()}, headers)[0] == 403


def test_the_app_holds_at_most_three_codes_and_a_fourth_pushes_out_the_oldest(real, clock):
    codes = [new_code() for _ in range(4)]
    for code in codes:
        held(real, code)
        clock.now += 1
    port = real.server_address[1]
    assert [LinkExtension(code).proved(port) for code in codes] == [False, True, True, True]


def test_a_code_holds_for_120_seconds(real, clock):
    code = new_code()
    held(real, code)
    clock.now += 120
    assert LinkExtension(code).proved(real.server_address[1])
    clock.now += 1
    extension = LinkExtension(code)
    assert not extension.proved(real.server_address[1])
    assert extension.finish(real.server_address[1])[0] == 403


def test_without_a_code_held_there_is_no_proof(real):
    status, raw, _ = LinkExtension(new_code()).first(real.server_address[1])
    assert status == 403 and "beweis" not in answer(raw)


def test_the_proof_is_bound_to_the_port_and_the_kennung(real):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    status, raw, _ = extension.first(real.server_address[1])
    proof = answer(raw)["beweis"]
    other_port = extension.link_mac(f"bewerbungsbegleiter-link-app:{real.server_address[1] + 1}:{extension.zufall}:"
                                    f"{extension.kennung}")
    other_kennung = extension.link_mac(f"bewerbungsbegleiter-link-app:{real.server_address[1]}:{extension.zufall}:"
                                       f"{'k' * 16}")
    assert status == 200 and proof not in (other_port, other_kennung)


def test_a_way_other_than_link_or_code_is_refused(real):
    code = new_code()
    held(real, code)
    assert LinkExtension(code).first(real.server_address[1], way="anders")[0] == 400


def test_a_wrong_nachweis_is_refused_and_burns_nothing(real):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    status, raw, _ = extension.finish(real.server_address[1], nachweis="0" * 64)
    assert status == 403 and "bestaetigung" not in answer(raw)
    extension.pair_by_link(real.server_address[1])


# ---------- provisional until the page confirms ----------

def test_a_provisional_pairing_gets_only_the_proof_from_hallo(real):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    extension.pair_by_link(real.server_address[1])

    status, body = hello_answer(real.server_address[1], extension)

    assert status == 200 and set(body) == {"beweis"}
    assert hmac.compare_digest(body["beweis"], extension.expected_proof(real.server_address[1], extension.zufall))


def test_a_provisional_pairing_has_no_caller_and_reaches_no_route(real):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    extension.pair_by_link(real.server_address[1])
    port = real.server_address[1]
    with pytest.raises(KeyError):
        extension.start_session(port)  # no zufall_app: the app starts no session for it
    zufall_app = "app-zufall-erfunden-0123"
    extension.sitzung = extension.session_from(port, extension.zufall, zufall_app)

    assert real.extension.authorized(f"{extension.kennung}:{extension.tag()}") is None
    assert real.extension.session(f"{extension.kennung}:{extension.tag()}") is None
    assert call(port, *WORKS_EMPTY, {}, extension.header())[0] == 403
    assert real.extension.overview()["kopplungen"] == []


def test_the_page_confirms_a_link_pairing_without_a_new_bestaetigung_or_key(real, store):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    extension.pair_by_link(real.server_address[1])

    confirmed = confirm(real, extension.kennung)

    assert confirmed == {"kennung": extension.kennung, "browser": "chrome"}
    assert extension_access.load(store)[extension.kennung].key == extension.key
    status, raw = extension.request(real.server_address[1], *WORKS_EMPTY, {})
    assert status == 200, raw
    extension.start_session(real.server_address[1])
    assert answer(hello(real.server_address[1], extension, "z" * 24, extension.header())[1]).get("einstieg")


def test_an_unconfirmed_link_pairing_expires_after_120_seconds(real, clock):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    extension.pair_by_link(real.server_address[1])
    clock.now += 121

    assert hello_answer(real.server_address[1], extension)[0] == 403
    status, _, _ = call(real.server_address[1], "POST", CONFIRM, {"kennung": extension.kennung},
                        {"X-Token": real.token})
    assert status == 404


def test_an_ordinary_pairing_still_gets_its_bestaetigung_from_the_page(real):
    extension = Extension()
    call(real.server_address[1], "POST", "/api/erweiterung/kopplung", extension.pairing_request(), {"Origin": OUR_ORIGIN})
    assert set(confirm(real, extension.kennung)) == {"kennung", "browser", "bestaetigung"}


# ---------- once only ----------

def test_the_same_kennung_again_gets_the_same_answer(real):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    first = extension.pair_by_link(real.server_address[1])

    again = extension.pair_by_link(real.server_address[1])

    assert again == first
    assert hello_answer(real.server_address[1], extension)[0] == 200


def test_the_same_kennung_with_another_geheimnis_is_double_use(real, caplog):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    extension.pair_by_link(real.server_address[1])
    thief = LinkExtension(code)
    thief.kennung = extension.kennung  # sent to every port in step 1, so not secret

    with caplog.at_level(logging.WARNING, logger="bewerbungsbegleiter"):
        status, raw, _ = thief.finish(real.server_address[1])

    assert status == 403 and "bestaetigung" not in answer(raw)
    assert hello_answer(real.server_address[1], extension)[0] == 403, "the first pairing is gone"
    warnings = [record.getMessage() for record in caplog.records if record.levelno == logging.WARNING]
    assert warnings and not any(extension.kennung in line or code in line for line in warnings)


def test_another_kennung_with_a_valid_nachweis_is_double_use_even_after_the_page_confirmed(real, store):
    code = new_code()
    held(real, code)
    extension = LinkExtension(code)
    extension.pair_by_link(real.server_address[1])
    confirm(real, extension.kennung)
    other = LinkExtension(code)

    assert other.proved(real.server_address[1]), "a used code is proved until it expires"
    assert other.finish(real.server_address[1])[0] == 403
    assert extension.kennung not in extension_access.load(store)
    with pytest.raises(Unproven):
        extension.start_session(real.server_address[1])
    assert hello_answer(real.server_address[1], other)[0] == 403


def test_after_double_use_the_code_proves_nothing_more(real):
    code = new_code()
    held(real, code)
    LinkExtension(code).pair_by_link(real.server_address[1])
    LinkExtension(code).finish(real.server_address[1])
    assert not LinkExtension(code).proved(real.server_address[1])


def test_a_confirmed_pairing_of_that_kennung_wins_over_a_link_pairing_in_hallo(real):
    """The kennung goes out in step 1 to every port: a link pairing in its name must not lock out its paired extension."""
    paired = Extension()
    call(real.server_address[1], "POST", "/api/erweiterung/kopplung", paired.pairing_request(), {"Origin": OUR_ORIGIN})
    paired.learn(confirm(real, paired.kennung)["bestaetigung"])
    code = new_code()
    held(real, code)
    stranger = LinkExtension(code)
    stranger.kennung = paired.kennung
    stranger.pair_by_link(real.server_address[1])

    paired.start_session(real.server_address[1])


def test_a_second_code_for_a_provisional_kennung_leaves_neither_pairing_standing(real):
    """Someone with another code (from a web page's link) finishing in the name of a kennung seen in step 1."""
    first_code, second_code = new_code(), new_code()
    held(real, first_code)
    held(real, second_code)
    extension = LinkExtension(first_code)
    extension.pair_by_link(real.server_address[1])
    stranger = LinkExtension(second_code)
    stranger.kennung = extension.kennung

    assert stranger.finish(real.server_address[1])[0] == 403
    assert hello_answer(real.server_address[1], extension)[0] == 403
    status, _, _ = call(real.server_address[1], "POST", CONFIRM, {"kennung": extension.kennung}, {"X-Token": real.token})
    assert status == 404, "the page confirms nothing in that name"


def test_an_open_request_of_the_kennung_goes_before_a_link_pairing_when_the_page_confirms(real, store):
    """The page confirms a kennung; a link pairing in that name must not take the key the extension asked for."""
    code = new_code()
    held(real, code)
    stranger = LinkExtension(code)
    asking = Extension()
    stranger.kennung = asking.kennung
    stranger.pair_by_link(real.server_address[1])
    call(real.server_address[1], "POST", "/api/erweiterung/kopplung", asking.pairing_request(), {"Origin": OUR_ORIGIN})

    asking.learn(confirm(real, asking.kennung)["bestaetigung"])

    assert extension_access.load(store)[asking.kennung].key == asking.key != stranger.key
    asking.start_session(real.server_address[1])


# ---------- nothing secret in the log ----------

def test_the_log_of_a_whole_pairing_holds_no_code(tmp_path, store, clock, caplog):
    code = new_code()
    extension = LinkExtension(code)
    with caplog.at_level(logging.DEBUG):
        with running(tmp_path, store, clock) as opened:
            held(opened, code)
            body = extension.pair_by_link(opened.server_address[1])
            hello_answer(opened.server_address[1], extension)
            confirm(opened, extension.kennung)
            extension.request(opened.server_address[1], *WORKS_EMPTY, {})
            LinkExtension(code).finish(opened.server_address[1])  # double use, with its warning
    port = opened.server_address[1]
    secret = [code, extension.code_id(), extension.geheimnis, body["siegel"], body["bestaetigung"],
              extension.link_mac(f"bewerbungsbegleiter-link-erweiterung:{port}:{extension.kennung}:{extension.geheimnis}"),
              extension.link_mac(f"bewerbungsbegleiter-link-app:{port}:{extension.zufall}:{extension.kennung}")]
    logged = "\n".join(record.getMessage() for record in caplog.records)
    assert logged, "the server logs its requests"
    assert not [value for value in secret if value in logged]
