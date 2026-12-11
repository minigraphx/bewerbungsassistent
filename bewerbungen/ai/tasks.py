"""AI tasks of the app: rate a job ad, draft a cover letter, review content (MIN-338).

Each task loads the person's files, builds a Gateway with a Pseudonymizer for exactly these files and
returns plain data. Writing files is left to the caller, so it can save drafts (Entwürfe) around it.
"""
import dataclasses
import datetime
import pathlib
import re
from collections.abc import Callable

import yaml

from ai import prompts
from ai.errors import BAD_ANSWER, AiError, AnswerError
from ai.gateway import Answer, Gateway, Request
from ai.labels import new as new_label
from ai.personal import secrets_from_application, secrets_from_building_blocks, secrets_from_cv
from ai.pseudonym import Pseudonymizer
from ai.usage import UsageLog
import pfade  # noqa: F401  (makes the module lebenslauf importable)
import language_settings
import preferences
import search_plan
from dateien import im_ordner
from dossier_data import with_written_monogram
from ui_message import T

FILES = {"cv": "cv.yaml", "profile": "suchprofil.md", "style": "anschreiben/stil.md",
         "blocks": "anschreiben/bausteine.md"}
TRIAL = "Schnupperlehre"  # register field „art“
APPRENTICESHIP_MARK = "## Lehrbeginn"  # section only the apprenticeship search profile has
MODELS = {"rate": "claude-sonnet-5-5", "draft": "claude-opus-5-5", "review": "claude-sonnet-5-5",
          "prefill": "claude-sonnet-5-5", "rate_package": "claude-sonnet-5-5", "form_fields": "claude-haiku-5-5",
          "form_answers": "claude-sonnet-5-5", "career": "claude-sonnet-5-5", "site_list": "claude-haiku-5-5", "chat": "claude-sonnet-5-5",
          "dossier_texts": "claude-sonnet-5-5", "terms": "claude-sonnet-5-5", "exclusions": "claude-sonnet-5-5",
          "cv_suggestions": "claude-sonnet-5-5"}
# Thinking counts toward max_tokens, and only tokens used are billed: a lower limit saves nothing, it only turns a long
# thought into an error (Haiku on the terms, #274). So every task gets the most the mediation passes on; more would
# need streaming, since the app waits at most connection.TIMEOUT_SECONDS.
MEDIATION_MAX_TOKENS = 16_000
MAX_TOKENS = {task: MEDIATION_MAX_TOKENS for task in MODELS}
# Sonnet at medium answered the terms better than Haiku and in about 1000 tokens (measure_terms.py, #274).
# Exclusions from dismissed hits (#319) and the CV suggestions (#293) are tasks of the same size as the terms, not
# measured on their own yet.
EFFORTS = {"terms": "medium", "exclusions": "medium", "cv_suggestions": "medium"}
GRADES = {g / 2 for g in range(2, 13)}  # 1, 1.5, … 6
MAX_AD_CHARS = 30_000
PACKAGE_SIZE = 10
MAX_PACKAGE_AD_CHARS = 12_000  # ten long ads must not cost as much as a book; ads are rarely longer
MISSING = "Für die KI fehlt noch {name}. Zuerst Meine Angaben abschliessen."
CV_UNREADABLE = T("cv.yaml lässt sich nicht lesen.")


@dataclasses.dataclass(frozen=True)
class Material:
    """The person's basics as the AI sees them (before pseudonymization)."""
    cv: dict
    cv_text: str
    profile: str
    style: str
    blocks: str
    missing: tuple[str, ...] = ()
    address: str = preferences.SIE  # how the AI speaks to the person (MIN-369)
    apprenticeship_chosen: bool = False  # in the setup, also before the search profile says so (MIN-401)
    language: str = language_settings.DEFAULT_APP  # the app's language, in which the AI writes to the person (G11)

    @property
    def rules(self) -> str:
        """The shared rules of every task that writes to the person."""
        return prompts.rules(self.address, self.language)

    @property
    def minor(self) -> bool:
        """Without a search profile nobody knows: then the stricter masking applies."""
        return self.apprenticeship_chosen or APPRENTICESHIP_MARK in self.profile or FILES["profile"] in self.missing

    @property
    def remote_allowed(self) -> bool:
        """G153: the profile says «Remote: ja», so remote work makes up for a place outside the region."""
        return search_plan.niche_remote_of(self.profile).remote == search_plan.REMOTE_YES

    @property
    def context(self) -> str:
        return prompts.context(self.cv_text, self.profile, self.style, self.blocks)


def load_material(data_dir: pathlib.Path, partial: bool = False) -> Material:
    """`partial` is for tasks that use only what the page shows: whoever uploaded their own files has no style profile."""
    paths = {key: im_ordner(data_dir, rel) for key, rel in FILES.items()}
    missing = tuple(FILES[key] for key, path in paths.items() if not path.is_file())
    if missing and not partial:
        raise AiError(T(MISSING, name=missing[0]))
    texts = {key: path.read_text(encoding="utf-8") if path.is_file() else "" for key, path in paths.items()}
    try:
        cv = yaml.safe_load(texts["cv"]) or {}
    except yaml.YAMLError as error:
        raise AiError(CV_UNREADABLE) from error
    if not isinstance(cv, dict):
        raise AiError(CV_UNREADABLE)
    return Material(with_written_monogram(cv, texts["cv"]), texts["cv"], texts["profile"], texts["style"], texts["blocks"], missing,
                    preferences.load(data_dir).address,
                    preferences.strictest_kind(data_dir) == preferences.APPRENTICESHIP,
                    language_settings.app_language(data_dir))


def make_gateway(data_dir: pathlib.Path, material: Material, client, entry: dict | None = None,
                 letter: dict | None = None) -> Gateway:
    secrets = secrets_from_cv(material.cv, minor=material.minor) + secrets_from_building_blocks(material.blocks)
    if entry is not None:
        secrets += secrets_from_application(entry, letter)
    return Gateway(client, Pseudonymizer(secrets), UsageLog(data_dir))


def _ad(ad_text: str) -> str:
    text = (ad_text or "").strip()
    if not text:
        raise AiError(T("Der Text des Inserats fehlt."))
    if len(text) > MAX_AD_CHARS:
        raise AiError(T("Das Inserat ist zu lang (höchstens {anzahl} Zeichen).", anzahl=MAX_AD_CHARS))
    return text


def _details(entry: dict) -> dict[str, str]:
    keys = {"firma": "Firma", "stelle": "Stelle", "ort": "Ort", "pensum": "Pensum", "kontaktperson": "Ansprechperson",
            "vermittler": "Vermittler"}
    return {label: str(entry[key]) for key, label in keys.items() if entry.get(key)}


def _request(material: Material, task: str, instructions: str, prompt: str, schema: dict, model: str | None) -> Request:
    return Request(task=task, model=model or MODELS[task], rules=material.rules, context=material.context,
                   instructions=instructions, prompt=prompt, max_tokens=MAX_TOKENS[task], schema=schema)


def _ask(gateway: Gateway, material: Material, task: str, instructions: str, prompt: str, schema: dict,
         model: str | None) -> Answer:
    return gateway.ask(_request(material, task, instructions, prompt, schema, model))


def rate_match(gateway: Gateway, material: Material, ad_text: str, model: str | None = None) -> dict:
    instructions = prompts.rate_single(material.minor, material.remote_allowed)
    answer = _ask(gateway, material, "rate", instructions, prompts.job_prompt(_ad(ad_text)), prompts.RATE_SCHEMA, model)
    data = answer.data
    if not isinstance(data, dict) or not _is_grade(data.get("grade")):
        raise AiError(BAD_ANSWER)
    return {**data, "model": answer.model, "cost_usd": answer.cost_usd}


def _is_grade(value: object) -> bool:
    return not isinstance(value, bool) and isinstance(value, (int, float)) and value in GRADES


def _texts(value: object) -> list[str]:
    return [line for line in value if isinstance(line, str)] if isinstance(value, list) else []


def _clean_rating(raw: dict, minor: bool) -> dict | None:
    if not _is_grade(raw.get("grade")):
        return None
    rating = {"grade": raw["grade"], "summary": raw["summary"] if isinstance(raw.get("summary"), str) else "",
              "fits": _texts(raw.get("fits")), "hooks": _texts(raw.get("hooks")), "new_gaps": _texts(raw.get("new_gaps")),
              "suspicious_lines": _texts(raw.get("suspicious_lines")),
              "uncertain": raw["uncertain"].strip() if isinstance(raw.get("uncertain"), str) else ""}
    if minor and _is_grade(raw.get("profession_grade")):
        return {**rating, "profession_grade": raw["profession_grade"]}
    return rating


def _in_ad(term: str, ad_text: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(term)}(?!\w)", ad_text, re.IGNORECASE) is not None


def _hook_terms(raw: object, hooks: list[str], ad_text: str, personal: Callable[[str], bool]) -> list[str] | None:
    """The ad's own term of each hook (#582): one entry per hook or none at all; a term that is not a whole word of
    the ad, or that keeps a placeholder or holds a personal value, becomes empty."""
    if not isinstance(raw, list) or len(raw) != len(hooks) or not all(isinstance(term, str) for term in raw):
        return None
    kept = [" ".join(term.split()) for term in raw]
    return [term if term and _in_ad(term, ad_text) and not personal(term) else "" for term in kept]


def _with_terms(rating: dict, raw: dict, ad_text: str, personal: Callable[[str], bool]) -> dict:
    terms = _hook_terms(raw.get("hook_terms"), rating["hooks"], ad_text, personal)
    return {**rating, "hook_terms": terms} if terms is not None else rating


def _rated_entries(data: object, labels: list[str], minor: bool) -> dict[str, tuple[dict, dict]]:
    """Per label the clean rating and the entry as it came. Only entries whose label belongs to this request, each
    label once; a label named twice says nothing."""
    entries = data.get("ratings") if isinstance(data, dict) else None
    if not isinstance(entries, list):
        raise AnswerError(BAD_ANSWER)
    named = [e.get("id") for e in entries if isinstance(e, dict)]
    usable = {e["id"]: (_clean_rating(e, minor), e) for e in entries
              if isinstance(e, dict) and e.get("id") in labels and named.count(e["id"]) == 1}
    return {label: (rating, raw) for label, (rating, raw) in usable.items() if rating}


def rate_package(gateway: Gateway, material: Material, ads: list[tuple[str, str]], model: str | None = None) -> dict:
    """Rate several ads in one call; ads are (id, text). The label of an ad is new for every call, so a text cannot
    aim at another ad, and a rating belongs to an id only through its label. Ids without a usable answer are `missing`."""
    if not 1 <= len(ads) <= PACKAGE_SIZE:
        raise ValueError(T("Ein Paket hat 1 bis {anzahl} Inserate.", anzahl=PACKAGE_SIZE))
    labels = [new_label("T", number) for number in range(1, len(ads) + 1)]
    by_label = {label: ad_id for label, (ad_id, _) in zip(labels, ads)}
    texts = [(label, _ad(text[:MAX_PACKAGE_AD_CHARS])) for label, (_, text) in zip(labels, ads)]
    instructions = prompts.rate_instructions(material.minor, material.language, material.remote_allowed)
    schema = prompts.rate_package_schema(labels, material.minor, material.language)
    request = _request(material, "rate_package", instructions, prompts.package_prompt(texts), schema, model)
    answer = gateway.ask(request)
    try:
        found = _rated_entries(answer.data, labels, material.minor)
    except AnswerError as error:
        raise AnswerError(str(error), cost_usd=answer.cost_usd) from error
    if material.language in prompts.LANGUAGE_NAMES:
        ad_texts, personal = dict(texts), gateway.holds_personal(request)
        found = {label: (_with_terms(rating, raw, ad_texts[label], personal), raw) for label, (rating, raw) in found.items()}
    ratings = {by_label[label]: rating for label, (rating, _) in found.items()}
    return {"ratings": ratings, "missing": [ad_id for ad_id, _ in ads if ad_id not in ratings],
            "model": answer.model, "cost_usd": answer.cost_usd}


def draft_letter(gateway: Gateway, material: Material, entry: dict, ad_text: str, model: str | None = None,
                 language: str = prompts.GERMAN) -> dict:
    """The letter in `language`, the language of the documents (#98); what the person reads follows the app."""
    prompt = prompts.letter_prompt(_ad(ad_text), _details(entry), language, material.language)
    instructions = prompts.DRAFT_TRIAL if entry.get("art") == TRIAL else prompts.DRAFT
    answer = _ask(gateway, material, "draft", instructions, prompt, prompts.DRAFT_SCHEMA, model)
    data = answer.data
    if not _is_draft(data):
        raise AiError(BAD_ANSWER)
    return {**data, "model": answer.model, "cost_usd": answer.cost_usd}


def _is_draft(data) -> bool:
    if not isinstance(data, dict) or not all(isinstance(data.get(k), str) for k in ("subject", "salutation", "closing")):
        return False
    paragraphs = data.get("paragraphs")
    return isinstance(paragraphs, list) and bool(paragraphs) and all(isinstance(p, str) for p in paragraphs)


def draft_dossier_texts(gateway: Gateway, material: Material, entry: dict, ad_text: str, letter_text: str,
                        language: str, model: str | None = None) -> dict:
    """Greeting and thanks of the dossier (G19); the ad may be empty, a long one is cut like in a package."""
    ad = (ad_text or "").strip()[:MAX_AD_CHARS]
    prompt = prompts.dossier_texts_prompt(ad, _details(entry), letter_text, language)
    answer = _ask(gateway, material, "dossier_texts", prompts.DOSSIER_TEXTS, prompt, prompts.DOSSIER_TEXTS_SCHEMA, model)
    data = answer.data
    if not isinstance(data, dict) or not all(isinstance(data.get(key), str) for key in ("greeting", "thanks")):
        raise AiError(BAD_ANSWER)
    return {"greeting": data["greeting"].strip(), "thanks": data["thanks"].strip(),
            "suspicious_lines": _texts(data.get("suspicious_lines")), "model": answer.model,
            "cost_usd": answer.cost_usd}


def review_content(gateway: Gateway, material: Material, ad_text: str, letter_text: str,
                   model: str | None = None) -> dict:
    prompt = prompts.review_prompt(_ad(ad_text), letter_text)
    answer = _ask(gateway, material, "review", prompts.REVIEW, prompt, prompts.REVIEW_SCHEMA, model)
    data = answer.data
    if not isinstance(data, dict) or not isinstance(data.get("requirements"), list):
        raise AiError(BAD_ANSWER)
    return {**data, "model": answer.model, "cost_usd": answer.cost_usd}


def prefill_instructions(field_guide: str) -> str:
    """The task and the fields of the form; also counted by the estimate before „Vorbefüllen“ (G85)."""
    return f"{prompts.PREFILL}\n\n{prompts.PREFILL_FIELDS}\n{field_guide}"


def suggest_from_documents(gateway: Gateway, prompt: str, field_guide: str, model: str | None = None) -> dict:
    """Suggestions for the form from uploaded documents. There are no files of the person yet, so no shared context."""
    answer = gateway.ask(Request(task="prefill", model=model or MODELS["prefill"], rules=prompts.PREFILL_RULES,
                                 context="", instructions=prefill_instructions(field_guide), prompt=prompt,
                                 max_tokens=MAX_TOKENS["prefill"], schema=prompts.PREFILL_SCHEMA))
    if not isinstance(answer.data, dict):
        raise AiError(BAD_ANSWER)
    return {**answer.data, "model": answer.model, "cost_usd": answer.cost_usd}


def letter_file(draft: dict, material: Material, entry: dict, today: datetime.date,
                existing: dict | None = None, language: str | None = None) -> dict:
    """Content of anschreiben.yaml from a draft. Everything else in an existing file stays (sender,
    signature, recipient, place); only date, subject, salutation, text and closing are new, and the language when
    the application has one (#438)."""
    old = {**(existing or {}), **({"sprache": language} if language else {})}
    basics = material.cv.get("basics") if isinstance(material.cv.get("basics"), dict) else {}
    location = basics.get("location") if isinstance(basics.get("location"), dict) else {}
    recipient = old.get("empfaenger") or [line for line in (entry.get("firma"), entry.get("kontaktperson")) if line]
    return {
        "lebenslauf": "../../cv.yaml",
        **old,
        "empfaenger": recipient,
        "ort": old.get("ort") or location.get("city") or "",
        "datum": today.isoformat(),
        "betreff": draft["subject"],
        "anrede": draft["salutation"],
        "text": "\n\n".join(p.strip() for p in draft["paragraphs"] if p.strip()) + "\n",
        "gruss": draft["closing"],
    }
