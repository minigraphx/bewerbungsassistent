"""#516, G148: an application that was not sent can be deleted, with drafts before and after, and «Rückgängig» puts
the entry, its files and the link of its hit back exactly. All data here is invented."""
import json
import pathlib

import pytest
import yaml

from sample_folder import BRIEF_ID
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_hit_register_stage import taken_over
from test_routes_search import HIT, listing, search  # noqa: F401  (search is a fixture)

CASES = json.loads((pathlib.Path(__file__).parent / "sent_cases.json").read_text(encoding="utf-8"))
DELETE = "/api/bewerbung/loeschen"
UNDO = "/api/bewerbung/loeschen/rueckgaengig"
TOO_LATE = "Rückgängig geht nicht mehr. Die Bewerbung liegt unter Entwürfe."


def register_bytes(s) -> bytes:
    return (s.kontext.daten / "bewerbungen.yaml").read_bytes()


def entry_ids(s) -> list[str]:
    return [entry["id"] for entry in s.kontext.register().alle()]


def folder(s, entry_id: str) -> pathlib.Path:
    return s.kontext.daten / "bewerbungen" / entry_id


def files_in(path: pathlib.Path) -> dict[str, bytes]:
    return {p.relative_to(path).as_posix(): p.read_bytes() for p in sorted(path.rglob("*")) if p.is_file()}


def hits_bytes(s) -> bytes:
    return (s.kontext.daten / "suche" / "treffer.yaml").read_bytes()


def stored_hit(s, hit_id: str) -> dict:
    return next(hit for hit in yaml.safe_load(hits_bytes(s)) if hit["id"] == hit_id)


def with_fields(s, entry_id: str, fields: dict) -> None:
    register = s.kontext.register()
    register.speichere({**register.hole(entry_id), **fields})


def test_the_rule_for_sent_is_the_shared_one():
    import entry_removal
    assert all(entry_removal.is_sent(case) for case in CASES["sent"])
    assert not any(entry_removal.is_sent(case) for case in CASES["unsent"])


def test_an_unsent_application_is_deleted_with_drafts_before_and_after(server):  # noqa: F811
    (folder(server, BRIEF_ID) / "stelle.md").write_text("# Data Engineer\n\nErfundenes Inserat.\n", encoding="utf-8")
    before = register_bytes(server)

    status, answer = post(server, DELETE, {"id": BRIEF_ID})

    assert status == 200
    assert answer["bewerbung"]["id"] == BRIEF_ID and answer["token"]
    assert BRIEF_ID not in entry_ids(server)
    assert not folder(server, BRIEF_ID).exists()
    ablage = server.kontext.ablage
    register_drafts = ablage.liste(server.kontext.daten / "bewerbungen.yaml")
    assert before in {ablage.inhalt(draft.id) for draft in register_drafts}
    assert register_bytes(server) in {ablage.inhalt(draft.id) for draft in register_drafts}
    letter_drafts = ablage.liste(folder(server, BRIEF_ID) / "anschreiben.yaml")
    ad_drafts = ablage.liste(folder(server, BRIEF_ID) / "stelle.md")
    assert letter_drafts and ad_drafts  # the files stay under Entwürfe


def test_undo_puts_register_and_files_back_byte_for_byte(server):  # noqa: F811
    (folder(server, BRIEF_ID) / "stelle.md").write_text("# Data Engineer\n", encoding="utf-8")
    register_before, files_before = register_bytes(server), files_in(folder(server, BRIEF_ID))
    token = post(server, DELETE, {"id": BRIEF_ID})[1]["token"]

    status, answer = post(server, UNDO, {"token": token})

    assert status == 200
    assert answer["bewerbung"]["id"] == BRIEF_ID
    assert register_bytes(server) == register_before
    assert files_in(folder(server, BRIEF_ID)) == files_before


def test_undo_works_once(server):  # noqa: F811
    token = post(server, DELETE, {"id": BRIEF_ID})[1]["token"]
    assert post(server, UNDO, {"token": token})[0] == 200
    status, answer = post(server, UNDO, {"token": token})
    assert status == 409 and answer["fehler"] == TOO_LATE


@pytest.mark.parametrize("fields", CASES["sent"], ids=lambda case: "-".join(case))
def test_a_sent_application_is_refused_and_nothing_changes(server, fields):  # noqa: F811
    with_fields(server, BRIEF_ID, fields)
    register_before, files_before = register_bytes(server), files_in(folder(server, BRIEF_ID))

    status, answer = post(server, DELETE, {"id": BRIEF_ID})

    assert status == 409 and answer["fehler"]
    assert register_bytes(server) == register_before
    assert files_in(folder(server, BRIEF_ID)) == files_before


@pytest.mark.parametrize("fields", CASES["unsent"], ids=lambda case: "-".join(case))
def test_every_unsent_stage_can_be_deleted(server, fields):  # noqa: F811
    with_fields(server, BRIEF_ID, fields)
    assert post(server, DELETE, {"id": BRIEF_ID})[0] == 200
    assert BRIEF_ID not in entry_ids(server)


def test_undo_after_the_register_changed_says_it_is_too_late(server):  # noqa: F811
    token = post(server, DELETE, {"id": BRIEF_ID})[1]["token"]
    server.kontext.register().neu(firma="Erfunden AG", stelle="Analyst")

    status, answer = post(server, UNDO, {"token": token})

    assert status == 409 and answer["fehler"] == TOO_LATE
    assert BRIEF_ID not in entry_ids(server)


def test_unknown_application_and_unknown_token(server):  # noqa: F811
    assert post(server, DELETE, {"id": "gibt-es-nicht"})[0] == 404
    assert post(server, UNDO, {"token": "unbekannt"})[0] == 409
    assert post(server, DELETE, {})[0] == 400


def test_the_hit_goes_to_nicht_jetzt_dated_today_and_learns_nothing(search):  # noqa: F811
    hit_id, entry_id = taken_over(search)
    profile = (search.kontext.daten / "suchprofil.md").read_bytes()

    assert post(search, DELETE, {"id": entry_id})[0] == 200

    hit = stored_hit(search, hit_id)
    assert hit["zustand"] == "archiviert"
    assert hit["entschieden_am"] == "2026-10-26"
    assert "bewerbung_id" not in hit
    assert (search.kontext.daten / "suchprofil.md").read_bytes() == profile  # no exclusion learned (G142)
    assert not (search.kontext.daten / "suche" / "einstellungen.yaml").exists() or b"ausgeblendet" not in (
        search.kontext.daten / "suche" / "einstellungen.yaml").read_bytes()


def test_the_hit_links_to_the_other_application_for_the_same_job(search):  # noqa: F811
    hit_id, entry_id = taken_over(search)
    other = search.kontext.register().neu(firma=HIT["firma"], stelle="Python Developer (doppelt)",
                                          link=HIT["link"].replace("https://www.", "http://") + "?utm_source=x")

    assert post(search, DELETE, {"id": entry_id})[0] == 200

    hit = stored_hit(search, hit_id)
    assert (hit["zustand"], hit["bewerbung_id"]) == ("uebernommen", other["id"])
    assert next(h for h in listing(search)["treffer"] if h["id"] == hit_id)["stand"] == "Gemerkt"


def test_undo_puts_the_hit_back_exactly(search):  # noqa: F811
    hit_id, entry_id = taken_over(search)
    before = hits_bytes(search)
    token = post(search, DELETE, {"id": entry_id})[1]["token"]
    assert hits_bytes(search) != before

    assert post(search, UNDO, {"token": token})[0] == 200

    assert hits_bytes(search) == before
    assert entry_id in entry_ids(search)


def test_a_sent_application_from_a_hit_keeps_its_hit(search):  # noqa: F811
    hit_id, entry_id = taken_over(search)
    post(search, "/api/bewerbungen/stand", {"ids": [entry_id], "status": "Beworben"})
    before = hits_bytes(search)

    assert post(search, DELETE, {"id": entry_id})[0] == 409

    assert hits_bytes(search) == before
