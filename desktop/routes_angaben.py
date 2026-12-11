"""Routes of the page „Meine Angaben“ (MIN-366): the onboarding template inside the app.

The port of the app changes with every start, so the browser's own storage would be lost: the state of the
form and the documents go straight to the data folder (`dokumente/`, not in Git). Taking over uses the same
checks as importing a file (`onboarding/import_bundle.py`), with drafts of what it replaces.
Suggestions from documents (`onboarding/prefill.py`) run outside the lock, because the AI takes a while. Before them
the page names cost and time (G85, `onboarding/prefill_estimate.py`), read here without the AI; neither the extension
nor Claude reach that route.
The page opens on the cv.yaml of the data folder (`onboarding/cv_read.py`, G23), and taking over merges into it.
Existing Markdown files are kept unless the person chooses to replace them, after seeing the diff (G26).
It suggests the tags already in the data folder (`onboarding/known_tags.py`, G24).
It also reads search profile, style profile and building blocks back into the form (`onboarding/basics_read.py`,
#217); taking over with what it read merges into them, only what changed (`onboarding/basics_merge.py`).
"""
import base64
import binascii
import json
import logging
import pathlib
import threading

import preferences
from routes_setup import Setup, ready_data_dir, rejected_answer, replace_request
from ui_message import T, joined

log = logging.getLogger(__name__)

STATE_FILE = "dokumente/angaben-stand.json"
UPLOAD_ROUTE = "/api/angaben/unterlage"
PREFILL_ROUTE = "/api/angaben/vorbefuellen"
PREFILL_ESTIMATE_ROUTE = f"{PREFILL_ROUTE}/schaetzung"  # cost and time before the run, without the AI (G85)
KIND_ROUTE = "/api/angaben/unterlage-art"  # the person corrects the guessed kind of a document (G84)
BASE64_OVERHEAD = 4 / 3
JSON_OVERHEAD_BYTES = 10_000
DEFAULT_TRACK = "job"  # only for the wording of messages
TRACKS = {preferences.JOB: "job", preferences.APPRENTICESHIP: "apprenticeship"}  # setup → form (form.json tracks)
PREFILL_RUNNING = "Die Unterlagen werden schon gelesen. Bitte einen Moment warten."
CV_KEPT = T("Der Lebenslauf (cv.yaml) bleibt, wie er war: Die Datei lässt sich nicht lesen, darum kommen die Angaben "
            "nicht hinein. Ändern lässt er sich unter „Inhalte als Text“.")


def _body(body) -> dict:
    if not isinstance(body, dict):
        raise ValueError("Die Anfrage hat eine unbekannte Form.")
    return body


def _state_path(folder: pathlib.Path) -> pathlib.Path:
    from dateien import im_ordner
    return im_ordner(folder, STATE_FILE)


def _existing_basics(folder: pathlib.Path) -> list[str]:
    import convert
    return [rel for rel in convert.BASICS if (folder / rel).is_file()]


def _read_state(folder: pathlib.Path) -> dict | None:
    """The kept state of the form; a broken file must not keep the person from the page."""
    path = _state_path(folder)
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        log.warning("Zwischenstand nicht lesbar: %s", error)
        return None


def _track(form: dict, value: object) -> str:
    return value if isinstance(value, str) and value in form["tracks"] else DEFAULT_TRACK


def _one_at_a_time(routes: dict, lock: threading.Lock) -> dict:
    """The server runs requests in threads; the list of pending documents is read, changed and written back."""

    def guarded(route):
        def run(k, parameter, body):
            with lock:
                return route(k, parameter, body)
        return run

    return {path: guarded(route) for path, route in routes.items()}


def _decode(body: dict) -> bytes:
    data = body.get("data")
    if not isinstance(data, str):
        raise ValueError("Die Datei fehlt.")
    try:
        return base64.b64decode(data, validate=True)
    except binascii.Error as error:
        raise ValueError("Die Datei liess sich nicht lesen.") from error


def _choice(folder: pathlib.Path) -> dict:
    """What the setup chose (MIN-369), or what follows from the search profile before a choice: the page shows it on
    the start instead of asking again, and starts in its track."""
    choice = preferences.load(folder)
    return {"track": TRACKS[choice.sought], "anrede": choice.address, "rav": choice.rav, "gewaehlt": choice.chosen}


def make_routes(state: Setup) -> tuple[dict, dict, dict]:
    """GET routes, POST routes and the request size allowed for uploads."""
    from dateien import schreibe_atomar
    from server import json_antwort
    import ai_settings
    import archive
    import basics_read
    import cv_read
    import documents
    import import_bundle
    import import_documents
    import known_tags
    import prefill
    import prefill_estimate
    import proof_kinds
    import read_documents
    import routes_ai
    import routes_rate_all
    import validation

    form = validation.load_form()
    documents_lock = threading.Lock()
    prefill_running = threading.Lock()
    upload_limit = int(form["documents"]["maxFileBytes"] * BASE64_OVERHEAD) + JSON_OVERHEAD_BYTES

    def overview(k, parameter, body):
        folder = ready_data_dir(state, k)
        choice = _choice(folder)
        cv_answers = cv_read.read_form_data(folder)
        return json_antwort({"stand": _read_state(folder), "unterlagen": import_documents.pending_documents(folder),
                             "vorhanden": _existing_basics(folder), "wahl": choice, "lebenslauf": cv_answers,
                             "grundlagen": basics_read.read_back(form, folder, choice["track"], cv_answers),
                             "tags": known_tags.known_tags(folder, form),
                             "franzoesisch": cv_read.folder_holds_french(folder)})

    def not_taken_over(k, parameter, body):
        stored = _read_state(ready_data_dir(state, k))
        return json_antwort({"offen": isinstance(stored, dict) and stored.get("offen") is True})

    def keep_state(k, parameter, body):
        folder = ready_data_dir(state, k)
        stored = _body(body).get("stand")
        if not isinstance(stored, dict):
            raise ValueError("Der Zwischenstand hat eine unbekannte Form.")
        schreibe_atomar(_state_path(folder), json.dumps(stored, ensure_ascii=False).encode("utf-8"))
        return json_antwort({"ok": True})

    def discard_state(k, parameter, body):
        _state_path(ready_data_dir(state, k)).unlink(missing_ok=True)
        return json_antwort({"ok": True})

    def add_document(k, parameter, body):
        folder = ready_data_dir(state, k)
        request = _body(body)
        data = _decode(request)
        known = import_documents.pending_documents(folder)
        entry = {"category": request.get("category"), "name": request.get("name"), "size": len(data)}
        entries = [*({"category": d["category"], "name": d["name"], "size": d["size"]} for d in known), entry]
        errors = documents.validate_documents(form, entries)
        if errors:
            track = _track(form, request.get("track"))
            raise ValueError(joined([documents.describe(form, track, entries, e) for e in errors]))
        document = archive.Document(entry["category"], entry["name"], data)
        import_documents.store_documents(folder, (document,), state.today())
        return json_antwort({"unterlagen": import_documents.pending_documents(folder)})

    def remove_document(k, parameter, body):
        folder = ready_data_dir(state, k)
        rel = _body(body).get("datei")
        if not isinstance(rel, str):
            raise ValueError("Die Unterlage fehlt.")
        import_documents.remove_pending(folder, rel)
        return json_antwort({"unterlagen": import_documents.pending_documents(folder)})

    def change_kind(k, parameter, body):
        """The person corrects the guessed kind (G84): the file moves to the folder of that kind, within its limits."""
        folder = ready_data_dir(state, k)
        request = _body(body)
        rel, category = request.get("datei"), request.get("category")
        if not isinstance(rel, str) or not isinstance(category, str):
            raise ValueError("Die Unterlage fehlt.")
        known = import_documents.pending_documents(folder)
        if rel not in {d["datei"] for d in known}:
            raise ValueError("Diese Unterlage gibt es nicht (mehr).")
        entries = [{"category": category if d["datei"] == rel else d["category"], "name": d["name"], "size": d["size"]}
                   for d in known]
        track = _track(form, request.get("track"))
        errors = documents.validate_documents(form, entries)
        if errors:
            raise ValueError(joined([documents.describe(form, track, entries, e) for e in errors]))
        recorded = proof_kinds.load(folder)  # an unreadable record stops the change before the file moves
        kind_name = T(validation.for_track(documents.categories(form)[category]["kindPlural"], track))
        moved = import_documents.move_pending(folder, rel, category, kind_name)
        if moved != rel:
            _forget_recorded_kind(k, folder, recorded, rel)
        return json_antwort({"datei": moved, "unterlagen": import_documents.pending_documents(folder)})

    def _forget_recorded_kind(k, folder: pathlib.Path, recorded: dict[str, str], rel: str) -> None:
        """A kind recorded for the old path („Diplom“, G63) no longer holds: the new folder gives the kind now."""
        updated = proof_kinds.without(recorded, rel)
        if updated == recorded:
            return
        record = folder / proof_kinds.FILE
        description = f"Art von {pathlib.PurePosixPath(rel).name} vergessen"
        k.ablage.speichere(record, f"Stand vor: {description}")
        proof_kinds.save(folder, updated)
        k.ablage.speichere(record, description)

    def take_over(k, parameter, body):
        folder = ready_data_dir(state, k)
        request = _body(body)
        force, choice = replace_request(request.get("ersetzen"))
        try:
            result = import_bundle.import_answers(folder, request.get("bundle"), state.today(), force=force, choice=choice,
                                                  base=request.get("grundlagen"))
        except import_bundle.ImportRejected as rejected:
            return rejected_answer(rejected, json_antwort)
        if not result.incomplete:
            import_documents.settle_read(folder)
        return json_antwort({"geschrieben": result.written, "unvollstaendig": result.incomplete,
                             "behalten": list(result.kept_terms), "unveraendert": list(result.kept_files),
                             "nicht_ersetzt": list(result.not_replaced),
                             "hinweis": CV_KEPT if result.kept_files else ""})

    def estimate_prefill(k, parameter, body):
        """What „Vorbefüllen“ would send, read here as the run reads it: nothing is masked, sent, marked or written."""
        folder = ready_data_dir(state, k)
        ai_settings.require(folder, ai_settings.PREFILL)  # before the documents are read for it (G134)
        track = _track(form, parameter.get("track"))
        reading = read_documents.collect_texts(folder, import_documents.pending_documents(folder))
        found = prefill_estimate.estimate(form, track, reading)
        money = routes_rate_all.priced(found.cost_usd, bool(found.count))
        return json_antwort({"anzahl": found.count, **money.fields(), "dauer_minuten": found.minutes,
                             "nicht_gelesen": [{"name": s.name, "grund": s.reason} for s in reading.skipped],
                             "gekuerzt": [t.name for t in reading.texts if t.shortened]})

    def prefill_documents(k, parameter, body):
        """Suggestions only: nothing is written to the person's files, the page shows them for checking."""
        folder = ready_data_dir(state, k)
        request = _body(body)
        data = request.get("data")
        if not isinstance(data, dict):
            raise ValueError("Die Angaben haben eine unbekannte Form.")

        def suggest() -> dict:
            routes_ai.require_consent(folder, ai_settings.PREFILL)  # before reading: large PDFs take seconds (#156)
            return prefill.suggest(form, folder, request.get("track"), data,
                                   lambda: routes_ai.consented_client(folder, ai_settings.PREFILL))

        if not prefill_running.acquire(blocking=False):
            raise ValueError(PREFILL_RUNNING)
        try:
            result = routes_ai.run_ai(suggest)
        finally:
            prefill_running.release()
        with documents_lock:
            import_documents.mark_read(folder, result["datei"])
        return json_antwort(result)

    return ({"/api/angaben/stand": overview, "/api/angaben/offen": not_taken_over,
             PREFILL_ESTIMATE_ROUTE: estimate_prefill},
            _one_at_a_time({"/api/angaben/stand": keep_state, "/api/angaben/stand-loeschen": discard_state,
                            UPLOAD_ROUTE: add_document, "/api/angaben/unterlage-entfernen": remove_document,
                            KIND_ROUTE: change_kind,
                            "/api/angaben/uebernehmen": take_over}, documents_lock)
            | {PREFILL_ROUTE: prefill_documents},
            {UPLOAD_ROUTE: upload_limit})
