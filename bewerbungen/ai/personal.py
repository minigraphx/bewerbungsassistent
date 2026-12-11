"""Which values are personal: collected from cv.yaml, the register entry, the letter and the building blocks,
and found in free text such as a job ad (MIN-334). `ai.pseudonym` replaces them.

Limits, on purpose: a postal code that looks like a year (1900–2099) is not replaced on its own, so years in
the CV stay readable; names in an ad are only found after a title („Frau“, „Herr“, „Madame“, „Monsieur“, „Mme“,
„Mlle“, „M.“, „Mr“, „Mrs“, „Ms“, „Mx“, „Miss“, #456) or in a personal e-mail address.
Other names of contact persons belong into the field „Kontaktperson“ of the application. French and English titles
also count in capitals, with „Dr“, „Docteur“ or „Maître“ alone, and for a second person joined with „et“ or „and“,
in the person's own documents (#457) and in ads (#603); „Dr“ alone only outside German text, where it stays as it
was. Streets and postcodes in an ad stay: a work address is public there, and the town matters for the commute.
"""
import re

import language_markers
from ai import personal_fr_en as fr_en
from ai.pseudonym import EMAIL, PHONE, Secret, parse_date, phone_numbers, url_core

MIN_TOKEN_CHARS = 3
MIN_USERNAME_CHARS = 4
# French and English titles (#456). „M.“ is not stripped from a name, where it may be an initial („M. Muster“).
OTHER_TITLE_WORDS = r"Madame|Mademoiselle|Monsieur|Mme|Mlle|Miss|Mrs|Mr|Ms|Mx"
TITLES = re.compile(rf"^(?:(?:Frau|Herr|{OTHER_TITLE_WORDS}|Dr|Prof|med|phil|iur|lic|dipl|Dipl)\.?\s+)+")
OTHER_TITLE_START = re.compile(rf"^(?:(?:{OTHER_TITLE_WORDS})\.?\s|M\.\s)")
SEVERAL_PEOPLE = re.compile(r"\s+(?:und|&)\s+|\s*[;/]\s*")
SEVERAL_PEOPLE_ANY_LANGUAGE = re.compile(r"\s+(?:und|et|and|&)\s+|\s*[;/]\s*")  # references of the person (#457)
REFERENCE_LINE = re.compile(r"^- (Referenz:|R[ée]f[ée]rence\s*:)\s*(.+)$", re.MULTILINE)
BORN = re.compile(r"geboren(?:\s+am)?\s*[:,]?\s*(.+)", re.IGNORECASE)
DATE_LIKE = re.compile(r"\d{1,2}\.\s?\d{1,2}\.\s?\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\.?\s+[A-Za-zäÄ]{3,}\.?\s+\d{4}")
TITLE_NAME = re.compile(r"\b(?:Frau|Herr)\s+(?:(?:Dr|Prof)\.\s+)*([A-ZÄÖÜ][\w'-]+)(?:\s+([A-ZÄÖÜ][\w'-]+))?")
NOT_NAMES = {"ihre", "ihr", "ihnen", "sie", "bewerbung", "bewerbungen", "unterlagen", "dr", "prof", "gerne",
             "freut", "steht", "bitte", "kontakt"}
# The German pattern above stays as it was; French and English forms have their own, with capitals like „É“
# and particles („Jean de Montexemple“, „d'Exemple“), which never become a secret of their own.
_CAPITAL_WORD = r"[A-ZÀ-ÖØ-Þ][\w'’-]+"
_PARTICLE = r"(?:(?:[dD]e|[dD]u|[dD]es|[vV]an|[vV]on|[dD]er|[dD]en|[dD]i|[dD]a|[dD]el|[dD]os|[lL]e|[lL]a)\s+|[dD]['’])"
# Academic degrees written with a spaced „M.“ in German CVs („M. Sc.“, „M. Eng.“): no Monsieur.
_DEGREE_AFTER_M = r"(?!(?:Sc|Sci|Eng|Ed|Phil|Mus|Arch|Litt|Des|Res|Jur|Iur|Th|Theol|Pharm|Med|Ing|Art|Adv|Comm)\.)"
_NAME = rf"(?:[dD]['’]|(?:[dD]e|[dD]u|[vV]an|[vV]on)\s+)?{_CAPITAL_WORD}(?:\s+{_PARTICLE}?{_CAPITAL_WORD})?"
OTHER_TITLE_NAME = re.compile(
    rf"(?<![\w.])(?:(?:{OTHER_TITLE_WORDS})\.?\s+|M\.\s+{_DEGREE_AFTER_M})(?:(?:Dr|Prof|Pr)\.?\s+)*({_NAME})")
# French and English beside the German pattern (#457, #603): titles in capitals and „Docteur“ or „Maître“ alone, „Dr“ alone
# outside German text, and a second person after „et“ or „and“ („Mme Claire Exemple et Jean Modèle“).
_DEGREES = r"(?:(?:Dr|DR|Prof|PROF|Pr)\.?\s+)*"
_CAPITALS = r"[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ'’-]+"
OWN_TITLE_NAME = re.compile(
    rf"(?<![\w.])(?:Docteure?|Ma[îi]tre|MONSIEUR|MADAME|MADEMOISELLE|DOCTEURE?|MA[ÎI]TRE)\.?\s+{_DEGREES}({_NAME})")
# In capitals „MS“ is far more often Microsoft than a title, and skill lines are often all capitals
# („MS OFFICE KENNTNISSE“, #604): after a short title in capitals, these words start no name.
CAPITAL_NOT_NAMES = (
    "OFFICE", "EXCEL", "WORD", "TEAMS", "OUTLOOK", "POWERPOINT", "ACCESS", "PROJECT", "VISIO", "SHAREPOINT",
    "DYNAMICS", "AZURE", "WINDOWS", "SQL", "EXCHANGE", "ONENOTE", "POWER", "KENNTNISSE", "ANWENDERKENNTNISSE",
    "CONNAISSANCES", "SKILLS", "KNOWLEDGE")
# A short title in capitals only before a name in capitals, so „MS Office“ in an ad stays.
CAPITAL_TITLE_NAME = re.compile(rf"(?<![\w.])(?:MME|MLLE|MISS|MRS|MR|MS|MX)\.?[ \t]+{_DEGREES}"
                                rf"(?!(?:{'|'.join(CAPITAL_NOT_NAMES)})(?![\w'’-]))"
                                rf"({_CAPITALS}(?:[ \t]+{_CAPITALS})?)(?![\w'’-])")
DOCTOR_NAME = re.compile(rf"(?<![\w.])(?:Dr|DR)\.?\s+{_DEGREES}({_NAME})")
JOINED_NAME = re.compile(
    rf"\s+(?:et|and|&)\s+(?:(?:{OTHER_TITLE_WORDS}|Dr|Docteure?|Ma[îi]tre)\.?\s+|M\.\s+)?{_DEGREES}({_NAME})")
PARTICLES = {"de", "du", "des", "van", "von", "der", "den", "di", "da", "del", "dos", "le", "la", "d'", "d’"}
# Words that follow a title without being a name: sentence starts after a German „M.“ („Grösse M. Die …“),
# titles of a salutation („Madame Monsieur,“) and functions („Monsieur Le Directeur“, „Mr President“).
OTHER_NOT_NAMES = NOT_NAMES | PARTICLES | {
    "der", "das", "dem", "des", "die", "ein", "eine", "einen", "einem", "einer", "wir", "er", "es", "ich", "du",
    "unser", "unsere", "bei", "mit", "im", "am", "auf", "für", "von", "zu", "nach", "als", "und", "oder", "diese",
    "les", "un", "une", "il", "elle", "nous", "vous", "je", "on", "ce", "cette", "ces", "notre", "votre",
    "the", "a", "an", "we", "you", "he", "she", "it", "our", "your", "this", "that", "and", "or",
    "madame", "mademoiselle", "monsieur", "messieurs", "mesdames", "mme", "mlle", "miss", "mrs", "mr", "ms", "mx",
    "sir", "madam", "directeur", "directrice", "président", "présidente", "president", "maire", "juge",
    "professeur", "professeure", "docteur", "docteure", "doyen", "doyenne", "recteur", "rectrice", "chair",
    "principal", "director", "manager", "dean", "head", "officer", "secretary", "general", "mayor", "judge"}
GENERIC_MAILBOXES = {"info", "jobs", "job", "hr", "career", "careers", "karriere", "bewerbung", "bewerbungen",
                     "kontakt", "contact", "recruiting", "personal", "team", "office", "mail", "admin", "hello",
                     "rh", "emploi", "emplois", "recrutement", "candidature", "candidatures", "postuler"}
YEAR_RANGE = range(1900, 2100)
STREET = re.compile(r"\b[A-ZÄÖÜ][\w.'-]*(?:strasse|str\.|gasse|weg|platz|allee|rain|matte|ring|hof|acker|feld|halde|stutz)\s+\d{1,4}[a-z]?\b"
                    r"|\b[A-ZÄÖÜ][\w.'-]+\s(?:Strasse|Str\.|Gasse|Weg|Platz)\s+\d{1,4}[a-z]?\b"
                    r"|\b(?:Rue|Route|Avenue|Chemin|Via|Piazza)\s[^,\n]{2,40}?\s\d{1,4}[a-z]?\b", re.IGNORECASE)
TOWN_LINE = re.compile(r"(?:^|(?<=,))[ \t]*((?:CH[- ]?)?([1-9]\d{3})\s+[A-ZÄÖÜ][\w'-]+(?:[ \t][\w'-]+){0,2})[ \t]*$", re.MULTILINE)
BIRTH_LABEL = re.compile(r"(?:\b(?:geboren|geburtsdatum|jahrgang)\b|\bgeb\.)(.*(?:\n.*)?)", re.IGNORECASE)  # tables: value on the next line
WEB_LINK = re.compile(r"(?:https?://|www\.|\b(?:linkedin|xing|github)\.com/)[^\s,;<>()]+", re.IGNORECASE)
YEAR = re.compile(r"\b(?:19|20)\d\d\b")
LABELLED = re.compile(r"\b(?:heimatort|bürgerort|zivilstand|nationalität|staatsangehörigkeit)\b\s*:?\s*([^\n,;]{2,60})",
                      re.IGNORECASE)
SOCIAL_NUMBER = re.compile(r"\b756[.\s]?\d{4}[.\s]?\d{4}[.\s]?\d{2}\b")


def _text(value) -> str:
    return value.strip() if isinstance(value, str) else ""


def strip_titles(name: str) -> str:
    return TITLES.sub("", name.strip()).strip()


def name_secrets(prefix: str, full_name: str) -> list[Secret]:
    """The full name, first and last name alone, middle names, and parts of double names.

    „Anna Maria Muster-Beispiel“ → NAME, NAME_FIRST (Anna), NAME_MIDDLE (Maria), NAME_LAST (Muster-Beispiel),
    NAME_PART (Muster), NAME_PART_2 (Beispiel). LAST always holds one word, so a salutation stays correct.
    """
    name = strip_titles(full_name)
    parts = name.split()
    result = [Secret(prefix, name, "name")]
    if len(parts) >= 2:
        result += [Secret(f"{prefix}_FIRST", parts[0], "name"), Secret(f"{prefix}_LAST", parts[-1], "name")]
        result += [Secret(f"{prefix}_MIDDLE", part, "name") for part in parts[1:-1]]
    for part in parts:
        if "-" in part:
            result += [Secret(f"{prefix}_PART", piece, "name") for piece in part.split("-")]
    return [s for s in result if len(s.value) >= MIN_TOKEN_CHARS]


def people_secrets(prefix: str, text: str, joined: re.Pattern = SEVERAL_PEOPLE) -> list[Secret]:
    """Several people in one field („Petra Meier und Hans Muster“) become CONTACT, CONTACT_2, …"""
    result = []
    for index, person in enumerate(p for p in joined.split(text) if p.strip()):
        result += name_secrets(prefix if index == 0 else f"{prefix}_{index + 1}", person)
    return result


def _profile_secrets(index: int, profile: dict) -> list[Secret]:
    url = _text(profile.get("url"))
    username = _text(profile.get("username"))
    if not username and url:
        path = url_core(url).split("/")[1:]
        username = path[-1] if path else ""
    result = [Secret(f"PROFILE_{index}", url, "url")] if url else []
    return result + ([Secret(f"PROFILE_USER_{index}", username)] if len(username) >= MIN_USERNAME_CHARS else [])


def _birth_secrets(details: list) -> list[Secret]:
    result = []
    for detail in details:
        text = _text(detail)
        if m := BORN.search(text) or fr_en.BORN.search(text):
            result.append(Secret("BIRTH_DATE", m.group(1).strip(), "date"))
        result += [Secret("BIRTH_DATE", date, "date") for date in _dates_in(text)]
    return result


def _dates_in(text: str) -> list[str]:
    """Dates as the German pattern finds them, then those only the French and English one finds (#457)."""
    german = [m for m in DATE_LIKE.finditer(text) if parse_date(m.group(0))]
    other = [m for m in fr_en.DATE_LIKE.finditer(text) if parse_date(m.group(0))
             and not any(m.start() < g.end() and g.start() < m.end() for g in german)]
    return [m.group(0) for m in sorted(german + other, key=lambda m: m.start())]


def secrets_from_cv(cv: dict, minor: bool = False) -> list[Secret]:
    """Personal values from cv.yaml (JSON Resume)."""
    basics = cv.get("basics") if isinstance(cv.get("basics"), dict) else {}
    location = basics.get("location") if isinstance(basics.get("location"), dict) else {}
    postal = _text(location.get("postalCode"))
    result = name_secrets("NAME", _text(basics.get("name")))
    result += [Secret("EMAIL", _text(basics.get("email"))), Secret("PHONE", _text(basics.get("phone")), "phone"),
               Secret("WEBSITE", _text(basics.get("url")), "url"), Secret("ADDRESS", _text(location.get("address"))),
               Secret("PHOTO", _text(basics.get("image"))),
               Secret("LOGO", _text(basics.get("x-logo"))),
               Secret("MONOGRAM", _text(basics.get("x-monogramm")), "initials")]
    if postal and not (postal.isdigit() and int(postal) in YEAR_RANGE):
        result.append(Secret("POSTAL_CODE", postal))
    for index, profile in enumerate(basics.get("profiles") or [], 1):
        if isinstance(profile, dict):
            result += _profile_secrets(index, profile)
    result += _birth_secrets(basics.get("details") or [])
    for index, reference in enumerate(cv.get("references") or [], 1):
        if isinstance(reference, dict):
            result += people_secrets(f"REFERENCE_{index}", _text(reference.get("name")), SEVERAL_PEOPLE_ANY_LANGUAGE)
    if minor:
        for index, school in enumerate(cv.get("education") or [], 1):
            if isinstance(school, dict):
                result.append(Secret(f"SCHOOL_{index}", _text(school.get("institution"))))
    return [s for s in result if s.value]


def secrets_from_application(entry: dict, letter: dict | None = None) -> list[Secret]:
    """Contact persons of the company (register entry), their e-mail and phone, and named recipients."""
    result = people_secrets("CONTACT", _text(entry.get("kontaktperson")))
    contact_way = _text(entry.get("kontakt"))
    emails = EMAIL.findall(contact_way)
    phones = PHONE.findall(contact_way)
    result += [Secret("CONTACT_EMAIL", e) for e in emails] + [Secret("CONTACT_PHONE", p, "phone") for p in phones]
    if contact_way and not emails and not phones:
        result.append(Secret("CONTACT_WAY", contact_way))
    recipients = (letter or {}).get("empfaenger") or []
    for index, line in enumerate(recipients, 1):
        if isinstance(line, str) and _is_recipient(line.strip()):
            result += people_secrets(f"RECIPIENT_{index}", line)
    return result


def secrets_from_building_blocks(text: str) -> list[Secret]:
    """References named in bausteine.md („- Referenz: Hans Muster, Beispiel AG“, „- Référence : …“,
    „- Reference: …“): the line and the names, in French and English also joined by „et“ or „and“ (#457)."""
    result = []
    for index, (label, line) in enumerate(REFERENCE_LINE.findall(text), 1):
        joined = SEVERAL_PEOPLE if label == "Referenz:" else SEVERAL_PEOPLE_ANY_LANGUAGE
        result.append(Secret(f"REFERENCE_NOTE_{index}", line.strip()))
        result += people_secrets(f"REFERENCE_NOTE_{index}_NAME", line.split(",")[0], joined)
    return result


def _mailbox_names(email: str) -> list[Secret]:
    tokens = re.split(r"[._-]", email.split("@")[0])
    if len(tokens) != 2 or not all(t.isalpha() and len(t) >= MIN_TOKEN_CHARS for t in tokens):
        return []
    if any(t.lower() in GENERIC_MAILBOXES for t in tokens):
        return []
    return name_secrets("FOUND_NAME", " ".join(t.capitalize() for t in tokens))


def secrets_found_in(texts: list[str]) -> list[Secret]:
    """E-mail addresses, phone numbers and people („Frau Petra Meier“, „Madame Claire Exemple“, „Mr John Sample“,
    „MONSIEUR JEAN EXEMPLE“, „Dr Jane Sample and John Sample“) in free text, e.g. a job ad or a reference."""
    result = []
    for text in texts:
        for email in EMAIL.findall(text):
            result += [Secret("FOUND_EMAIL", email)] + _mailbox_names(email)
        result += [Secret("FOUND_PHONE", phone, "phone") for phone in phone_numbers(text)]
        for match in TITLE_NAME.finditer(text):
            tokens = [t for t in match.groups() if t and t.lower() not in NOT_NAMES]
            if tokens:
                result += name_secrets("FOUND_CONTACT", " ".join(tokens))
        result += _titled_people_in(text)
    return result


def _name_after_other_title(written: str) -> str:
    """„Jean de Montexemple“ → „Jean Montexemple“; empty when the first word is no name („Le Directeur“)."""
    words = re.findall(_CAPITAL_WORD, written)
    if not words or words[0].lower() in OTHER_NOT_NAMES:
        return ""
    return " ".join(word for word in words if word.lower() not in OTHER_NOT_NAMES)


def _is_recipient(line: str) -> bool:
    """A line of the letter's address that names a person: „Frau Petra Meier“, „Madame Claire Exemple“, „M. Exemple“.

    A function instead of a name („Monsieur le Directeur“) is no person; German lines are taken as before.
    """
    if not OTHER_TITLE_START.match(line):
        return bool(TITLES.match(line))
    rest = re.sub(r"^M\.\s+", "", strip_titles(line)).split()
    return bool(rest) and rest[0].lower() not in OTHER_NOT_NAMES


def _birth_secrets_in(text: str, label: re.Pattern = BIRTH_LABEL) -> list[Secret]:
    result = []
    for match in label.finditer(text):
        rest = match.group(1)
        dates = _dates_in(rest)
        result += [Secret("FOUND_BIRTH_DATE", date, "date") for date in dates]
        if label is not BIRTH_LABEL and not dates:  # „DOB: 03/03/1990“, day or month first, replaced as written
            dates = fr_en.SLASH_DATE.findall(rest)
            result += [Secret("FOUND_BIRTH_DATE", date) for date in dates]
        if not dates:
            result += [Secret("FOUND_BIRTH_YEAR", year.group(0)) for year in YEAR.finditer(rest.split("\n")[0])]
    return result


def _french_and_english_lines(text: str) -> list[Secret]:
    streets, towns = fr_en.streets_and_towns(text)
    return ([Secret("FOUND_STREET", street) for street in streets] + [Secret("FOUND_TOWN", town) for town in towns]
            + _birth_secrets_in(text, fr_en.BIRTH_LABEL)
            + [Secret("FOUND_ORIGIN", value.strip()) for value in fr_en.LABELLED.findall(text)])


def _titled_people_in(text: str) -> list[Secret]:
    """People after a French or English title in an ad or the person's own documents, and the one joined to them."""
    patterns = [OTHER_TITLE_NAME, OWN_TITLE_NAME, CAPITAL_TITLE_NAME] + ([] if language_markers.reads_german(text) else [DOCTOR_NAME])
    result = []
    for match in (m for pattern in patterns for m in pattern.finditer(text)):
        first = _name_after_other_title(match.group(1))
        joined = JOINED_NAME.match(text, match.end()) if first else None
        for name in (first, _name_after_other_title(joined.group(1)) if joined else ""):
            result += name_secrets("FOUND_CONTACT", name) if name else []
    return result


def secrets_in_own_documents(texts: list[str]) -> list[Secret]:
    """What a CV or a reference says about the person: street, town line, birth date, origin, AHV number, web links.

    Scanned before anything goes to the AI, also when the form has no address yet. Lines that start with a year
    („2019 Beispiel AG“) are stations of a CV, not towns. Names of other people after a German title („Frau“, „Herr“)
    are found by `secrets_found_in`, which the gateway runs on every text; here also those after a French or English
    title, in capitals, after „Dr“, „Docteur“ or „Maître“ alone, and a second person joined with „et“ or „and“ (#457).
    """
    result = []
    for text in texts:
        result += [Secret("FOUND_STREET", street) for street in STREET.findall(text)]
        for line, postal in TOWN_LINE.findall(text):
            if int(postal) not in YEAR_RANGE or line.upper().startswith("CH"):
                result.append(Secret("FOUND_TOWN", line.strip()))
        result += _birth_secrets_in(text)
        result += [Secret("FOUND_ORIGIN", value.strip()) for value in LABELLED.findall(text)]
        result += [Secret("FOUND_SOCIAL_NUMBER", number) for number in SOCIAL_NUMBER.findall(text)]
        result += [Secret("FOUND_LINK", link.rstrip(".:!?'\""), "url") for link in WEB_LINK.findall(text)]
        result += _french_and_english_lines(text) + _titled_people_in(text)
    return result
