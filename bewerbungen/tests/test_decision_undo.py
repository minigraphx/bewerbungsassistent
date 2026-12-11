"""#588, G152: «Rückgängig» after Merken, «Nicht jetzt» or «Passt nicht» on Stellen puts the hit back exactly, in its
tab and week group. Undoing Merken removes the application Merken created only while it is untouched (Andy,
11.12.2026), the way deleting one does (#516); an application Merken only attached the hit to (#517) is never touched.
All data here is invented."""
import pathlib

import pytest

from hits import Hits
from test_app import post, server  # noqa: F401  (server is a fixture)
from test_entry_removal import entry_ids, files_in, folder, hits_bytes, register_bytes, stored_hit
from test_routes_search import HIT, listing, search  # noqa: F401  (search is a fixture)

UNDO = "/api/suche/entscheid/rueckgaengig"
NO_UNDO = "Das lässt sich nicht mehr rückgängig machen."
LAST_WEEK = "2026-10-14"  # the fixture's today is Monday 26.10.2026


def found(s) -> str:
    """A new hit in the list, as the search leaves it."""
    post(s, "/api/suche/treffer", {"treffer": [HIT]})
    return listing(s)["treffer"][0]["id"]


def decided_last_week(s, hit_id: str, state: str) -> dict:
    """The hit as it stands after a decision of last week, under «Nicht jetzt» or «Passt nicht»."""
    store = Hits(s.kontext.daten)
    before = stored_hit(s, hit_id)
    after = {**before, "zustand": state, "entschieden_am": LAST_WEEK}
    assert store.swap([(before, after)])
    return after


def move(s, hit_id: str, target: str) -> str:
    status, answer = post(s, "/api/suche/verwerfen", {"nach": target}, id=hit_id)
    assert status == 200 and answer["zustand"] == target
    return answer["rueckgaengig"]


def merke(s, hit_id: str) -> tuple[str, str]:
    status, answer = post(s, "/api/suche/uebernehmen", {}, id=hit_id)
    assert status == 200
    return answer["bewerbung_id"], answer["rueckgaengig"]


@pytest.mark.parametrize("target", ["archiviert", "verworfen"])
def test_a_move_from_neu_is_undone_exactly(search, target):  # noqa: F811
    hit_id = found(search)
    before = hits_bytes(search)
    token = move(search, hit_id, target)

    status, answer = post(search, UNDO, {"token": token})

    assert status == 200
    assert hits_bytes(search) == before
    assert answer["treffer"]["zustand"] == "neu" and answer["bewerbung_entfernt"] is False


@pytest.mark.parametrize(("state", "target"), [("archiviert", "neu"), ("verworfen", "archiviert"), ("archiviert", "verworfen")])
def test_undo_brings_back_the_day_of_the_earlier_decision(search, state, target):  # noqa: F811
    hit_id = found(search)
    earlier = decided_last_week(search, hit_id, state)
    token = move(search, hit_id, target)
    assert stored_hit(search, hit_id)["entschieden_am"] == "2026-10-26"

    assert post(search, UNDO, {"token": token})[0] == 200

    assert stored_hit(search, hit_id) == earlier  # back in its tab and under «Letzte Woche»


def test_undoing_merken_removes_the_untouched_application_it_created(search):  # noqa: F811
    hit_id = found(search)
    hits_before, register_before = hits_bytes(search), register_bytes(search)
    entry_id, token = merke(search, hit_id)
    ad = (folder(search, entry_id) / "stelle.md").read_bytes()

    status, answer = post(search, UNDO, {"token": token})

    assert status == 200 and answer["bewerbung_entfernt"] is True
    assert answer["treffer"]["zustand"] == "neu" and "bewerbung_id" not in answer["treffer"]
    assert hits_bytes(search) == hits_before
    assert entry_id not in entry_ids(search) and register_bytes(search) == register_before
    assert not folder(search, entry_id).exists()
    kept = list((search.kontext.daten / ".entwuerfe" / "geloescht").glob(f"{entry_id}-*"))
    assert len(kept) == 1 and files_in(kept[0]) == {"stelle.md": ad}
    ablage = search.kontext.ablage
    drafts = {ablage.inhalt(draft.id) for draft in ablage.liste(search.kontext.daten / "bewerbungen.yaml")}
    assert register_before in drafts and register_bytes(search) in drafts
    assert ablage.liste(folder(search, entry_id) / "stelle.md")  # the ad stays under Entwürfe


def touch_ad(s, entry_id: str) -> None:
    (folder(s, entry_id) / "stelle.md").write_text("# Python Developer\n\nVon Hand ergänzt.\n", encoding="utf-8")


def add_letter(s, entry_id: str) -> None:
    (folder(s, entry_id) / "anschreiben.yaml").write_text("betreff: Erfunden\n", encoding="utf-8")


def add_form_copy(s, entry_id: str) -> None:
    (folder(s, entry_id) / "an-formular").mkdir()


def change_entry(s, entry_id: str) -> None:
    register = s.kontext.register()
    register.speichere({**register.hole(entry_id), "notiz": "Am Telefon nachgefragt."})


def mark_sent(s, entry_id: str) -> None:
    post(s, "/api/bewerbungen/stand", {"ids": [entry_id], "status": "Beworben"})


@pytest.mark.parametrize("touch", [touch_ad, add_letter, add_form_copy, change_entry, mark_sent])
def test_a_touched_application_stays_and_the_hit_stays_saved(search, touch):  # noqa: F811
    hit_id = found(search)
    entry_id, token = merke(search, hit_id)
    touch(search, entry_id)
    hits_before, register_before = hits_bytes(search), register_bytes(search)
    files_before = files_in(folder(search, entry_id))

    status, answer = post(search, UNDO, {"token": token})

    assert status == 200 and answer == {"geaendert": True}
    assert hits_bytes(search) == hits_before and stored_hit(search, hit_id)["zustand"] == "uebernommen"
    assert register_bytes(search) == register_before
    assert files_in(folder(search, entry_id)) == files_before


def test_an_application_merken_only_attached_the_hit_to_is_never_touched(search):  # noqa: F811
    entry = search.kontext.register().neu(firma=HIT["firma"], stelle="Python-Entwickler:in", link=HIT["link"])
    hit_id = found(search)
    hits_before = hits_bytes(search)
    attached, token = merke(search, hit_id)
    assert attached == entry["id"]
    # the ad Merken filled in stays with the application, as everything else of it (ruling on #588)
    register_after, files_after = register_bytes(search), files_in(folder(search, entry["id"]))

    status, answer = post(search, UNDO, {"token": token})

    assert status == 200 and answer["bewerbung_entfernt"] is False
    assert hits_bytes(search) == hits_before
    assert register_bytes(search) == register_after and files_in(folder(search, entry["id"])) == files_after


def test_a_hit_changed_since_the_decision_is_too_late(search):  # noqa: F811
    hit_id = found(search)
    token = move(search, hit_id, "archiviert")
    assert post(search, "/api/suche/sterne", {"sterne": 4}, id=hit_id)[0] == 200
    before = hits_bytes(search)

    status, answer = post(search, UNDO, {"token": token})

    assert status == 409 and answer["fehler"] == NO_UNDO
    assert hits_bytes(search) == before


def test_a_merken_whose_hit_changed_keeps_its_application(search):  # noqa: F811
    hit_id = found(search)
    entry_id, token = merke(search, hit_id)
    assert post(search, "/api/suche/sterne", {"sterne": 5}, id=hit_id)[0] == 200

    assert post(search, UNDO, {"token": token})[0] == 409

    assert entry_id in entry_ids(search) and folder(search, entry_id).is_dir()


def test_undo_works_once_and_an_unknown_token_is_too_late(search):  # noqa: F811
    token = move(search, found(search), "verworfen")
    assert post(search, UNDO, {"token": token})[0] == 200
    assert post(search, UNDO, {"token": token}) == (409, {"fehler": NO_UNDO})
    assert post(search, UNDO, {"token": "unbekannt"})[0] == 409
    assert post(search, UNDO, {})[0] == 400


def test_neither_the_extension_nor_claude_reach_the_route():
    import extension_access
    import routes_decision_undo
    root = pathlib.Path(__file__).resolve().parents[2]
    assert set(routes_decision_undo.POST) == {UNDO}
    for name in ("native_host.py", "mcp_tools.py"):
        text = (root / "desktop" / name).read_text(encoding="utf-8")
        assert "entscheid/rueckgaengig" not in text and "routes_decision_undo" not in text, name
    assert not any(UNDO in path for _, path in extension_access.ALLOWED)
