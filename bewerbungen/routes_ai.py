"""API routes for the AI tasks (MIN-334, MIN-338): status, rate a job, draft the cover letter, review content.

Every call goes through `ai.gateway.Gateway`, so nothing leaves the computer unpseudonymized. AI calls run
outside the lock; only writing the letter holds it (via `mit_entwurf`, which also saves drafts).
"""
import datetime
from http import HTTPStatus

import yaml

import ai_settings
import document_language
import letter_approval
import preferences
import unterlagen
from ai import budget, consent, form_help, invitation, tasks, usage
from ai.connection import find_connection, make_client, mediation_url, own_key
from ai.errors import SETUP_ACTION, AiError, InputRefused, LocalProblem, SetupNeeded
from ai.usage import UsageLog
from dateien import schreibe_atomar
from server import ActionError, StatusError, json_antwort, message_of, pflicht
from ui_texts import T

LETTER_FILE = "anschreiben.yaml"
STELLE_FILE = "stelle.md"
NO_AD = T("Zuerst den Stellentext einfügen und speichern.")
OWN_LETTER_NO_DRAFT = T("Für diese Bewerbung gilt das eigene Anschreiben. Für einen Entwurf zuerst die Datei entfernen.")
OWN_LETTER_NO_REVIEW = T("Das eigene Anschreiben geht nicht an die KI. Bitte selbst mit dem Inserat vergleichen.")
NO_TICK = T("Bitte zuerst den Text lesen und bestätigen.")
NO_MEDIATION = T("Für diese App ist keine KI-Vermittlung eingerichtet.")
NO_LETTER = T("Zuerst ein Anschreiben entwerfen.")
CODE_EXPECTED = T("code erwartet")
WAITING_CODE = "wartender_code"  # in the context: from an invitation link, redeemed once the consent is there


def new_client():
    """Client for the configured connection; replaced in tests."""
    return make_client(find_connection())


def _folder(k, application_id: str):
    return unterlagen.bewerbungsordner(k.daten, application_id)


def _ad_text(k, application_id: str) -> str:
    path = _folder(k, application_id) / STELLE_FILE
    text = path.read_text(encoding="utf-8") if path.is_file() else ""
    if not text.strip():
        raise ValueError(NO_AD)
    return text


def _letter(k, application_id: str) -> dict | None:
    path = _folder(k, application_id) / LETTER_FILE
    if not path.is_file():
        return None
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as error:
        raise ValueError(_unreadable()) from error
    if not isinstance(data, dict):
        raise ValueError(_unreadable())
    return data


def _unreadable() -> T:
    return T("{datei} lässt sich nicht lesen.", datei=LETTER_FILE)


def _letter_text(letter: dict) -> str:
    parts = [letter.get("betreff"), letter.get("anrede"), letter.get("text"), letter.get("gruss")]
    return "\n\n".join(str(p).strip() for p in parts if p and str(p).strip())


def letter_for_ai(k, entry: dict) -> tuple[dict | None, str]:
    """The letter draft and its text for tasks that only read it; none while an own letter counts.

    With an own letter the draft may say something else than what goes out, and the own letter stays away from the AI.
    """
    letter = None if unterlagen.own_letter(k.daten, entry) else _letter(k, entry["id"])
    return letter, _letter_text(letter) if letter else ""


def _kind(k) -> str:
    return preferences.strictest_kind(k.daten)


def require_consent(data_dir, feature: str) -> None:
    """Also before slow work that leads to an AI call, such as reading large documents: the answer comes at once.
    The feature must be on (G134) before the consent is even looked at."""
    ai_settings.require(data_dir, feature)
    consent.require(data_dir, preferences.strictest_kind(data_dir))


def consented_client(data_dir, feature: str):
    """For the few calls without the material of `ai_gateway`: the same rules, no AI without the feature and consent."""
    require_consent(data_dir, feature)
    return new_client()


def ai_gateway(k, feature: str, entry: dict | None = None, letter: dict | None = None, partial: bool = False):
    """The one way of a route to the AI. `feature` is a key of ai_settings.FEATURES: while it is off nothing is read
    or sent (G134)."""
    ai_settings.require(k.daten, feature)
    consent.require(k.daten, _kind(k))
    material = tasks.load_material(k.daten, partial)
    return tasks.make_gateway(k.daten, material, new_client(), entry, letter), material


def preview_gateway(k, feature: str, entry: dict | None = None):
    """For a feature's estimate and its text with placeholders (G15): nothing is sent, so no consent and no client, but
    while the feature is off the person's files are not read for it either (G134)."""
    ai_settings.require(k.daten, feature)
    material = tasks.load_material(k.daten, partial=True)
    return tasks.make_gateway(k.daten, material, client=None, entry=entry), material


def run_ai(task):
    """AI errors are meant for the person: they become 400 with their message, in the app language. Without a set up
    and agreed AI the answer also tells the page to open the window „KI einrichten“ (G60)."""
    try:
        return task()
    except SetupNeeded as error:
        raise ActionError(message_of(error), SETUP_ACTION) from error
    except AiError as error:
        raise ValueError(message_of(error)) from error


def run_entry(task):
    """For the routes that take an invitation code or an own key (#350): only a value wrong in itself is a 400, which
    the page ties to its field (G97). A failing keychain or setup is the app's error, everything else the service's."""
    try:
        return task()
    except InputRefused as error:
        raise ValueError(message_of(error)) from error
    except LocalProblem as error:
        raise StatusError(message_of(error), HTTPStatus.INTERNAL_SERVER_ERROR) from error
    except AiError as error:
        raise StatusError(message_of(error), HTTPStatus.BAD_GATEWAY) from error


def connected() -> bool:
    """Is an AI set up? Without one a form is filled by the rules alone, and nobody needs to hear about it."""
    try:
        find_connection()
    except AiError:
        return False
    return True


def usable(k, feature: str) -> bool:
    """Set up, agreed to and the feature on (G134). For a form that runs by itself: otherwise it stays with the rules,
    no error."""
    return ai_settings.enabled(k.daten, feature) and connected() and consent.is_given(k.daten, _kind(k))


def form_fields(k, entry: dict, fields: list[form_help.FormField]) -> dict:
    """Help for the open fields of a form. The ad may be missing: then only the assignment runs."""
    ai_settings.require(k.daten, ai_settings.FORM_HELP)  # before the ad and the letter are read for the AI
    path = _folder(k, entry["id"]) / STELLE_FILE
    ad = path.read_text(encoding="utf-8") if path.is_file() else ""
    letter, text = letter_for_ai(k, entry)

    def task():
        gateway, material = ai_gateway(k, ai_settings.FORM_HELP, entry, letter, partial=True)
        return form_help.assist(gateway, material, entry, ad, text, fields)

    return run_ai(task)


def _settings_fields(setting: ai_settings.Setting) -> dict:
    """For the pages (G134): the mode, the features off under «Benutzerdefiniert», and per feature whether it is on."""
    return {"ki_einstellungen": {"modus": setting.mode, "ausgeschaltet": list(setting.off),
                                 "benutzerdefiniert_gespeichert": setting.custom_saved},
            "funktionen": {key: setting.enabled(key) for key in ai_settings.KEYS}}


def settings_save(k, parameter, body):
    """Neither the extension nor Claude reach this route (extension_access.ALLOWED, desktop/mcp_tools.py)."""
    return json_antwort(_settings_fields(ai_settings.save(k, body)))


def _status(k) -> dict:
    month = k.heute().strftime("%Y-%m")
    result = {"monat": month, "kosten_usd": UsageLog(k.daten).month_total_usd(month),
              "einwilligung": {**consent.state(k.daten, _kind(k)), "code_wartet": WAITING_CODE in k.cache},
              **_settings_fields(ai_settings.load(k.daten))}
    try:
        connection = find_connection()
    except AiError as error:
        try:
            invite = mediation_url() is not None
        except AiError:
            invite = False
        return {**result, "eingerichtet": False, "hinweis": message_of(error), "einladung": invite}
    result = {**result, "eingerichtet": True, "vermittlung": connection.via_mediation,
              "eigener_schluessel": own_key() is not None, "waehrung": usage.currency(connection.via_mediation)}
    if connection.via_mediation:
        try:
            konto = invitation.account(connection.base_url, connection.access)
            # the month of the budget and its renewal as the mediation says them (G98), never from this clock
            result = {**result, "guthaben_chf": konto.get("credit_chf"), "verbraucht_chf": konto.get("spent_chf"),
                      **budget.renewal_fields(konto)}
        except AiError as error:
            result = {**result, "hinweis": message_of(error)}
    return result


def status(k, parameter, body):
    return json_antwort(_status(k))


def redeem(k, parameter, body):
    if not isinstance(body, dict) or not isinstance(body.get("code"), str):
        raise ValueError(CODE_EXPECTED)
    url = run_entry(mediation_url)
    if url is None:
        raise StatusError(NO_MEDIATION, HTTPStatus.SERVICE_UNAVAILABLE)
    if not consent.is_given(k.daten, _kind(k)):
        k.cache[WAITING_CODE] = body["code"]
        raise StatusError(consent.MISSING, HTTPStatus.CONFLICT)  # the code waits for the consent, nothing wrong with it
    run_entry(lambda: invitation.redeem(url, body["code"], receipt=consent.receipt(k.daten)))
    return json_antwort(_status(k))


def _redeem_waiting_code(k) -> str:
    """The code of an invitation link that came before the consent; what went wrong, for the person."""
    code = k.cache.pop(WAITING_CODE, None)
    if code is None:
        return ""
    try:
        url = mediation_url()
        if url is not None:
            invitation.redeem(url, code, receipt=consent.receipt(k.daten))
    except AiError as error:
        message = message_of(error)
        if message == invitation.CODE_INVALID:
            return message
        return T("{fehler} Der Code ist noch gültig: Bitte den Einladungslink nochmals öffnen.", fehler=message)
    return ""


def hand_over_waiting_code(old, new) -> None:
    """Choosing the data folder comes with a new context; the invitation link stays valid for it."""
    if WAITING_CODE in old.cache:
        new.cache[WAITING_CODE] = old.cache[WAITING_CODE]


def consent_give(k, parameter, body):
    if not isinstance(body, dict) or body.get("zustimmung") is not True:
        raise ValueError(NO_TICK)
    consent.give(k.daten, _kind(k), str(body.get("fassung")), datetime.datetime.now(datetime.timezone.utc))
    problem = _redeem_waiting_code(k)
    status_now = _status(k)
    return json_antwort({**status_now, "einladung_fehler": problem} if problem else status_now)


def consent_withdraw(k, parameter, body):
    consent.withdraw(k.daten)
    return json_antwort(_status(k))


def rate(k, parameter, body):
    ai_settings.require(k.daten, ai_settings.RATING)
    entry = k.register().hole(pflicht(parameter, "id"))
    ad = _ad_text(k, entry["id"])

    def task():
        gateway, material = ai_gateway(k, ai_settings.RATING, entry, _letter(k, entry["id"]))
        return tasks.rate_match(gateway, material, ad)

    return json_antwort(run_ai(task))


def draft(k, parameter, body):
    ai_settings.require(k.daten, ai_settings.DRAFTS)  # before the suggested language is stored for the draft
    entry = k.register().hole(pflicht(parameter, "id"))
    if unterlagen.own_letter(k.daten, entry):
        raise ValueError(OWN_LETTER_NO_DRAFT)
    ad = _ad_text(k, entry["id"])
    entry = document_language.settle(k, entry)  # the first draft stores the suggested language (#438)
    # the language the page's line shows, also for one from before #438: CV, letter and draft share it (UI/UX ruling)
    language = document_language.build_language(k.daten, entry)

    def task():
        gateway, material = ai_gateway(k, ai_settings.DRAFTS, entry, _letter(k, entry["id"]))
        return tasks.draft_letter(gateway, material, entry, ad, language=language), material

    result, material = run_ai(task)
    path = _folder(k, entry["id"]) / LETTER_FILE

    def write() -> None:
        # read again under the lock: changes made while the AI was writing (recipient, place) stay
        letter = tasks.letter_file(result, material, entry, k.heute(), _letter(k, entry["id"]), language=language)
        schreibe_atomar(path, yaml.safe_dump(letter, allow_unicode=True, sort_keys=False).encode("utf-8"))

    k.mit_entwurf(path, f"Anschreiben {entry['firma']} von der KI entworfen", write)
    return json_antwort({key: result.get(key) for key in ("claims", "gaps_named", "suspicious_lines", "model",
                                                           "cost_usd")})


def review(k, parameter, body):
    ai_settings.require(k.daten, ai_settings.LETTER_CHECK)
    entry = k.register().hole(pflicht(parameter, "id"))
    if unterlagen.own_letter(k.daten, entry):  # the draft may say something else than what will go out
        raise ValueError(OWN_LETTER_NO_REVIEW)
    ad = _ad_text(k, entry["id"])
    letter = _letter(k, entry["id"])
    if letter is None:
        raise ValueError(NO_LETTER)

    def task():
        gateway, material = ai_gateway(k, ai_settings.LETTER_CHECK, entry, letter)
        return tasks.review_content(gateway, material, ad, _letter_text(letter))

    result = run_ai(task)
    letter_approval.keep_review(k.daten, entry["id"], result, k.heute())  # shown until the letter changes (MIN-369)
    return json_antwort(result)


GET = {"/api/ki/status": status}
POST = {"/api/ki/einladung": redeem, "/api/ki/einwilligung": consent_give, "/api/ki/einwilligung/widerruf": consent_withdraw,
        "/api/ki/bewerten": rate, "/api/ki/anschreiben": draft,
        "/api/ki/pruefen": review, "/api/ki/einstellungen": settings_save}
