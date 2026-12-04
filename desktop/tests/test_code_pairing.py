"""First pairing by the typed code: the app's side (#470, G137).

docs/design/erweiterung-lokal.md, «Erste Kopplung ohne Native Messaging» and «Code zum Eintippen»: a page of the app
gets a code of 10 characters with its token, the app keeps only K from PBKDF2 and the salt, proves it holds the code,
finishes the pairing once and at once, and treats a second use as double use. Codes, kennungen and secrets are invented.
"""
import hashlib
import hmac
import json
import logging
import pathlib
import re

import pytest

import code_pairing
import extension_access
from test_extension_pairing import (OUR_ORIGIN, WORKS_EMPTY, Extension, Unproven, answer, call, clock,  # noqa: F401
                                    hello, real, running, store)

CODE_ROUTE = "/api/erweiterung/code"
FIRST = "/api/erweiterung/erstkopplung"
FINISH = "/api/erweiterung/erstkopplung/abschluss"
STATE = "/api/erweiterung/stand"
ALPHABET = "23456789ACDEFGHJKMNPQRTVWXY"
VALUES = json.loads((pathlib.Path(__file__).resolve().parents[2] / "erweiterung" / "tests" / "kopplung-werte.json")
                    .read_text(encoding="utf-8"))


class CodeExtension(Extension):
    """The extension's side of the typed code, as the design describes it; item 14 (#471) builds it in the extension."""

    def __init__(self, code: str) -> None:
        super().__init__()
        self.code = code
        self.zufall = "zufall-" + self.kennung
        self.k = b""

    def derive(self, salz: str) -> bytes:
        return hashlib.pbkdf2_hmac("sha256", self.code.encode("ascii"),
                                   b"bewerbungsbegleiter-code:v1:" + bytes.fromhex(salz), 600000, 32)

    def code_mac(self, message: str) -> str:
        return hmac.new(self.k, message.encode("utf-8"), hashlib.sha256).hexdigest()

    def first(self, port: int, way: str = "code"):
        body = {"weg": way, "kennung": self.kennung, "zufall": self.zufall, "browser": "chrome"}
        return call(port, "POST", FIRST, body, {"Origin": OUR_ORIGIN})

    def proved(self, port: int) -> bool:
        status, raw, _ = self.first(port)
        if status != 200:
            return False
        body = answer(raw)
        self.k = self.derive(body["salz"])
        expected = self.code_mac(f"bewerbungsbegleiter-code-app:{port}:{self.zufall}:{self.kennung}")
        return hmac.compare_digest(body["beweis"], expected)

    def finish(self, port: int, nachweis: str | None = None):
        sent = nachweis or self.code_mac(f"bewerbungsbegleiter-code-erweiterung:{port}:{self.kennung}:{self.geheimnis}")
        body = {"weg": "code", "kennung": self.kennung, "geheimnis": self.geheimnis, "browser": "chrome",
                "nachweis": sent}
        return call(port, "POST", FINISH, body, {"Origin": OUR_ORIGIN})

    def pair_by_code(self, port: int) -> dict:
        """Step 1 and the finish; the key counts only with the right siegel."""
        assert self.proved(port)
        status, raw, _ = self.finish(port)
        assert status == 200, raw
        body = answer(raw)
        siegel = self.code_mac(f"bewerbungsbegleiter-code-bestaetigung:{port}:{self.kennung}:{body['bestaetigung']}")
        assert hmac.compare_digest(body["siegel"], siegel)
        self.learn(body["bestaetigung"])
        return body


def show_code(opened) -> dict:
    status, raw, _ = call(opened.server_address[1], "POST", CODE_ROUTE, {}, {"X-Token": opened.token})
    assert status == 200, raw
    return answer(raw)


def code_state(opened, nummer: str) -> dict:
    status, raw, _ = call(opened.server_address[1], "GET", f"{STATE}?t={opened.token}")
    assert status == 200, raw
    found = [entry for entry in answer(raw)["codes"] if entry["nummer"] == nummer]
    return found[0] if found else {}


# ---------- the shared values ----------

def test_k_is_pbkdf2_with_600000_rounds_and_the_salt_of_the_code():
    shared = VALUES["code"]
    assert code_pairing.ROUNDS == shared["runden"] == 600000
    assert code_pairing.derive(shared["code"], shared["salz"]).hex() == shared["schluessel"]


@pytest.mark.parametrize("at", VALUES["code"]["ports"], ids=lambda at: str(at["port"]))
def test_proof_nachweis_and_siegel_are_the_shared_values(at):
    shared = VALUES["code"]
    key = bytes.fromhex(shared["schluessel"])
    assert code_pairing.app_proof(key, at["port"], VALUES["zufall"], shared["kennung"]) == at["beweis"]
    assert code_pairing.extension_proof(key, at["port"], shared["kennung"], VALUES["geheimnis"]) == at["nachweis"]
    assert code_pairing.confirmation_seal(key, at["port"], shared["kennung"], VALUES["bestaetigung"]) == at["siegel"]


# ---------- showing a code ----------

def test_a_page_gets_a_code_of_10_characters_from_the_27_only_with_its_token(real):
    port = real.server_address[1]
    assert call(port, "POST", CODE_ROUTE, {})[0] == 403
    headers = {"X-Erweiterung": f"{'k' * 16}:{'0' * 64}", "Origin": OUR_ORIGIN}
    assert call(port, "POST", CODE_ROUTE, {}, headers)[0] == 403, "the extension never gets a code"

    shown = show_code(real)

    assert set(shown) == {"code", "nummer"}
    assert re.fullmatch(f"[{ALPHABET}]{{10}}", shown["code"])
    assert code_state(real, shown["nummer"]) == {"nummer": shown["nummer"], "stand": "offen"}


def test_codes_are_drawn_anew_each_time_with_a_salt_of_their_own(real):
    codes, salts = [], []
    for _ in range(4):
        code = show_code(real)["code"]
        status, raw, _ = CodeExtension(code).first(real.server_address[1])
        assert status == 200
        codes.append(code)
        salts.append(answer(raw)["salz"])
    assert len(set(codes)) == 4 and len(set(salts)) == 4
    assert all(re.fullmatch("[0-9a-f]{32}", salt) for salt in salts)


def test_the_app_keeps_only_k_and_the_salt_never_the_code(real):
    code = show_code(real)["code"]
    held = real.extension._typed  # noqa: SLF001 - what the app keeps is the point of this test
    kept = [getattr(held, field) for field in held.__dataclass_fields__]
    assert not [value for value in kept if code in str(value) or code.encode("ascii") in repr(value).encode("utf-8")]
    assert code not in repr(held)
    assert held.key == code_pairing.derive(code, held.salz)


def test_only_one_code_counts_and_a_new_one_ends_the_old(real):
    first = show_code(real)
    second = show_code(real)
    port = real.server_address[1]
    assert not CodeExtension(first["code"]).proved(port)
    assert CodeExtension(second["code"]).proved(port)
    assert code_state(real, first["nummer"])["stand"] == "ersetzt"


# ---------- pairing with it ----------

def test_a_pairing_by_code_counts_fully_at_once(real, store):
    shown = show_code(real)
    extension = CodeExtension(shown["code"])
    port = real.server_address[1]

    extension.pair_by_code(port)

    assert extension_access.load(store)[extension.kennung].key == extension.key
    status, raw = extension.request(port, *WORKS_EMPTY, {})
    assert status == 200, raw
    assert answer(hello(port, extension, "z" * 24, extension.header())[1]).get("einstieg")
    assert code_state(real, shown["nummer"]) == {"nummer": shown["nummer"], "stand": "verbunden", "browser": "chrome"}


def test_without_a_code_shown_there_is_no_proof(real):
    status, raw, _ = CodeExtension("ACD4F7KMXQ").first(real.server_address[1])
    assert status == 403 and "beweis" not in answer(raw) and "salz" not in answer(raw)


def test_a_wrong_code_gets_a_proof_that_does_not_fit(real):
    code = show_code(real)["code"]
    wrong = ("2" if code[0] != "2" else "3") + code[1:]
    assert not CodeExtension(wrong).proved(real.server_address[1])
    assert CodeExtension(code).proved(real.server_address[1])


def test_the_proof_is_bound_to_the_port_and_the_kennung(real):
    extension = CodeExtension(show_code(real)["code"])
    port = real.server_address[1]
    status, raw, _ = extension.first(port)
    body = answer(raw)
    extension.k = extension.derive(body["salz"])
    other_port = extension.code_mac(f"bewerbungsbegleiter-code-app:{port + 1}:{extension.zufall}:{extension.kennung}")
    other_kennung = extension.code_mac(f"bewerbungsbegleiter-code-app:{port}:{extension.zufall}:{'k' * 16}")
    assert status == 200 and body["beweis"] not in (other_port, other_kennung)


def test_an_unknown_way_is_refused(real):
    show_code(real)
    extension = CodeExtension("ACD4F7KMXQ")
    assert extension.first(real.server_address[1], way="anders")[0] == 400


def test_a_wrong_nachweis_is_refused_and_burns_nothing(real):
    extension = CodeExtension(show_code(real)["code"])
    port = real.server_address[1]
    assert extension.proved(port)
    status, raw, _ = extension.finish(port, nachweis="0" * 64)
    assert status == 403 and "bestaetigung" not in answer(raw)
    extension.pair_by_code(port)


def test_a_code_holds_for_10_minutes(real, clock):
    shown = show_code(real)
    clock.now += 600
    assert CodeExtension(shown["code"]).proved(real.server_address[1])
    clock.now += 1
    extension = CodeExtension(shown["code"])
    assert not extension.proved(real.server_address[1])
    assert extension.finish(real.server_address[1])[0] == 403
    assert code_state(real, shown["nummer"])["stand"] == "abgelaufen"


# ---------- once only ----------

def test_the_same_kennung_again_gets_the_same_answer(real):
    extension = CodeExtension(show_code(real)["code"])
    port = real.server_address[1]
    first = extension.pair_by_code(port)

    again = extension.pair_by_code(port)

    assert again == first
    extension.start_session(port)


def test_another_kennung_with_a_valid_nachweis_is_double_use(real, store, caplog):
    shown = show_code(real)
    port = real.server_address[1]
    extension = CodeExtension(shown["code"])
    extension.pair_by_code(port)
    other = CodeExtension(shown["code"])

    assert other.proved(port), "a used code is proved until it expires"
    with caplog.at_level(logging.WARNING, logger="bewerbungsbegleiter"):
        status, raw, _ = other.finish(port)

    assert status == 403 and "bestaetigung" not in answer(raw)
    assert extension.kennung not in extension_access.load(store)
    with pytest.raises(Unproven):
        extension.start_session(port)
    assert code_state(real, shown["nummer"]) == {"nummer": shown["nummer"], "stand": "doppelt"}
    warnings = [record.getMessage() for record in caplog.records if record.levelno == logging.WARNING]
    assert warnings and not any(extension.kennung in line or shown["code"] in line for line in warnings)
    assert not CodeExtension(shown["code"]).proved(port), "after double use the code proves nothing more"


def test_the_same_kennung_with_another_geheimnis_is_double_use(real):
    shown = show_code(real)
    port = real.server_address[1]
    extension = CodeExtension(shown["code"])
    extension.pair_by_code(port)
    thief = CodeExtension(shown["code"])
    thief.kennung, thief.zufall = extension.kennung, extension.zufall  # sent to every port in step 1, so not secret

    assert thief.proved(port)
    assert thief.finish(port)[0] == 403
    with pytest.raises(Unproven):
        extension.start_session(port)
    assert code_state(real, shown["nummer"])["stand"] == "doppelt"


def test_after_double_use_the_page_gets_a_new_code_that_works(real):
    shown = show_code(real)
    port = real.server_address[1]
    CodeExtension(shown["code"]).pair_by_code(port)
    second = CodeExtension(shown["code"])
    assert second.proved(port)
    assert second.finish(port)[0] == 403

    fresh = show_code(real)

    assert fresh["code"] != shown["code"]
    assert code_state(real, shown["nummer"])["stand"] == "doppelt", "the old box still says what happened"
    CodeExtension(fresh["code"]).pair_by_code(port)


# ---------- nothing secret in the log ----------

def test_the_log_of_a_whole_pairing_holds_no_code(tmp_path, store, clock, caplog):
    with caplog.at_level(logging.DEBUG):
        with running(tmp_path, store, clock) as opened:
            code = show_code(opened)["code"]
            extension = CodeExtension(code)
            body = extension.pair_by_code(opened.server_address[1])
            extension.request(opened.server_address[1], *WORKS_EMPTY, {})
            second = CodeExtension(code)
            assert second.proved(opened.server_address[1])
            assert second.finish(opened.server_address[1])[0] == 403  # double use, with its warning
    port = opened.server_address[1]
    secret = [code, extension.k.hex(), extension.geheimnis, body["siegel"], body["bestaetigung"],
              extension.code_mac(f"bewerbungsbegleiter-code-erweiterung:{port}:{extension.kennung}:{extension.geheimnis}"),
              extension.code_mac(f"bewerbungsbegleiter-code-app:{port}:{extension.zufall}:{extension.kennung}")]
    logged = "\n".join(record.getMessage() for record in caplog.records)
    assert logged, "the server logs its requests"
    assert not [value for value in secret if value in logged]
