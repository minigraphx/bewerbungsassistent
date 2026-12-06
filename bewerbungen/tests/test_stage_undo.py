"""«Rückgängig» beside the stage pill (#486, C): it puts back the stage, its dates and the day of the last change of
stage (G135) as they were before the change, but only while the entry is still as that change left it. Entries are
invented; the server fixture's today is 2026-10-26."""
from register import Register
from test_app import post, server  # noqa: F401  (server is a fixture)

ROUTE = "/api/bewerbung/stand/rueckgaengig"
TODAY = "2026-10-26"
EARLIER = "2026-10-01"
FIELDS = ("status", "gespraech_am", "absage_am", "gespraech_offen_am", "stand_geaendert_am")


def entry(folder, **fields):
    return Register(folder).neu(firma="Muster GmbH", stelle="Analyst", **fields)


def saved(server, entry_id):
    return Register(server.kontext.daten).hole(entry_id)


def snapshot(b):
    return {field: b.get(field) or "" for field in FIELDS}


def drafts(server):
    return server.kontext.ablage.liste(server.kontext.daten / "bewerbungen.yaml")


def test_undo_puts_back_the_stage_its_dates_and_the_day_of_the_last_change(server):
    first = entry(server.kontext.daten, status="Beworben", beworben_am="2026-09-20", stand_geaendert_am=EARLIER)
    before = snapshot(first)
    post(server, "/api/bewerbung", {"id": first["id"], "status": "Absage", "absage_am": TODAY})
    after = snapshot(saved(server, first["id"]))
    assert after["stand_geaendert_am"] == TODAY

    status, answer = post(server, ROUTE, {"id": first["id"], "vorher": before, "nachher": after})

    assert status == 200, answer
    back = saved(server, first["id"])
    assert back["status"] == "Beworben"
    assert "absage_am" not in back
    assert back["stand_geaendert_am"] == EARLIER
    assert back["beworben_am"] == "2026-09-20"


def test_undo_puts_back_an_interview_date_and_an_answer_after_it(server):
    first = entry(server.kontext.daten, status="Gespräch", gespraech_am="2026-10-20", gespraech_offen_am="2026-10-21",
                  stand_geaendert_am=EARLIER)
    before = snapshot(first)
    post(server, "/api/bewerbung", {"id": first["id"], "status": "Gespräch", "gespraech_am": "2026-10-30",
                                    "gespraech_offen_am": ""})
    after = snapshot(saved(server, first["id"]))

    post(server, ROUTE, {"id": first["id"], "vorher": before, "nachher": after})

    back = saved(server, first["id"])
    assert (back["gespraech_am"], back["gespraech_offen_am"], back["stand_geaendert_am"]) == ("2026-10-20", "2026-10-21", EARLIER)


def test_an_entry_without_a_day_of_change_before_has_none_again(server):
    first = entry(server.kontext.daten, status="Beworben")
    before = snapshot(first)
    post(server, "/api/bewerbung", {"id": first["id"], "status": "Zurückgezogen"})
    after = snapshot(saved(server, first["id"]))

    post(server, ROUTE, {"id": first["id"], "vorher": before, "nachher": after})

    back = saved(server, first["id"])
    assert back["status"] == "Beworben"
    assert "stand_geaendert_am" not in back


def test_undo_leaves_every_other_field_as_it_is(server):
    first = entry(server.kontext.daten, status="Beworben", notiz="alt")
    before = snapshot(first)
    post(server, "/api/bewerbung", {"id": first["id"], "status": "Zusage"})
    after = snapshot(saved(server, first["id"]))
    post(server, "/api/bewerbung", {"id": first["id"], "notiz": "neu"})

    post(server, ROUTE, {"id": first["id"], "vorher": before, "nachher": after})

    assert saved(server, first["id"])["notiz"] == "neu"


def test_undo_refuses_once_the_stage_has_changed_again_and_writes_nothing(server):
    first = entry(server.kontext.daten, status="Beworben")
    before = snapshot(first)
    post(server, "/api/bewerbung", {"id": first["id"], "status": "Absage"})
    after = snapshot(saved(server, first["id"]))
    post(server, "/api/bewerbung", {"id": first["id"], "status": "Zusage"})
    stored = (server.kontext.daten / "bewerbungen.yaml").read_bytes()

    status, answer = post(server, ROUTE, {"id": first["id"], "vorher": before, "nachher": after})

    assert status == 409, answer
    assert (server.kontext.daten / "bewerbungen.yaml").read_bytes() == stored
    assert saved(server, first["id"])["status"] == "Zusage"


def test_undo_keeps_a_draft_before_and_after(server):
    first = entry(server.kontext.daten, status="Beworben")
    before = snapshot(first)
    post(server, "/api/bewerbung", {"id": first["id"], "status": "Absage"})
    after = snapshot(saved(server, first["id"]))
    count = len(drafts(server))

    post(server, ROUTE, {"id": first["id"], "vorher": before, "nachher": after})

    assert len(drafts(server)) > count


def test_undo_takes_only_the_fields_of_a_stage(server):
    first = entry(server.kontext.daten, status="Beworben")
    before = {**snapshot(first), "notiz": "untergeschoben"}

    status, _ = post(server, ROUTE, {"id": first["id"], "vorher": before, "nachher": snapshot(first)})

    assert status == 400
    assert "notiz" not in saved(server, first["id"])


def test_undo_refuses_an_unknown_stage_and_a_missing_entry(server):
    first = entry(server.kontext.daten, status="Beworben")
    wrong = {**snapshot(first), "status": "Irgendwas"}

    assert post(server, ROUTE, {"id": first["id"], "vorher": wrong, "nachher": snapshot(first)})[0] == 400
    assert post(server, ROUTE, {"id": "gibt-es-nicht", "vorher": snapshot(first), "nachher": snapshot(first)})[0] == 404
    assert post(server, ROUTE, {"id": first["id"]})[0] == 400
