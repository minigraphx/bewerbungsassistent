"""Meine Angaben keeps the French of a value in several languages (#440, G12).

Since #98 cv.yaml may hold {de, en, fr}. The page edits German and English; whatever it does to them, the French
stays in cv.yaml byte for byte, for every kind of field: a text, a text in block form, a line of highlights plain and
with tags, a keyword plain and with a level, an interest. All data is invented.
"""
import cv_read
from test_full_cv_edit import changed_lines, errors_of, save, write_cv

CV = """\
# Lebenslauf von Hand (frei erfunden)
basics:
  name: Erika Beispiel
  email: erika@example.ch
  label: {de: Entwicklerin, fr: Développeuse}
  location:
    city: Bern
  summary:
    de: Software-Entwicklerin mit zehn Jahren Praxis.
    en: Software developer with ten years of experience.
    fr: Développeuse avec dix ans d'expérience.

work:
  - position: {de: Software-Entwicklerin, en: Software developer, fr: Développeuse de logiciels}
    name: Beispiel AG
    startDate: '2022-06-01'
    highlights:
      - {de: Aufbau von Datenpipelines, en: Built data pipelines, fr: Mise en place de pipelines}
      - text: {de: Schulungen intern, en: Internal training, fr: Formations internes}
        tags: [bildung]
      - Wartung der Plattform
languages:
  - language: Deutsch
    fluency: {de: Muttersprache, en: Native, fr: Langue maternelle}

skills:
  - name: Finanzen
    keywords:
      - {de: Buchhaltung, en: Accounting, fr: Comptabilité}
      - name: {de: Lohnwesen, en: Payroll, fr: Paie}
        level: 4
interests:
  - name: {de: Wandern, en: Hiking, fr: Randonnée}
"""

POSITION = {"de": "Software-Entwicklerin", "en": "Software developer", "fr": "Développeuse de logiciels"}


def test_the_french_comes_with_the_answers_the_page_opens_with(tmp_path):
    write_cv(tmp_path, CV)

    data = cv_read.read_form_data(tmp_path)

    assert data["work"][0]["position"] == POSITION
    assert data["person"]["label"] == {"de": "Entwicklerin", "fr": "Développeuse"}
    assert data["summary"]["summary"]["fr"] == "Développeuse avec dix ans d'expérience."
    assert data["work"][0]["highlights"][1] == {
        "text": {"de": "Schulungen intern", "en": "Internal training", "fr": "Formations internes"}, "tags": ["bildung"]}
    assert data["skills"][0]["keywords"][1] == {"text": {"de": "Lohnwesen", "en": "Payroll", "fr": "Paie"}, "level": "4"}
    assert data["interests"]["interests"] == [{"de": "Wandern", "en": "Hiking", "fr": "Randonnée"}]


def test_a_cv_with_french_saves_unchanged_byte_for_byte(tmp_path):
    path = write_cv(tmp_path, CV)

    assert errors_of(path, None) == []
    save(tmp_path)

    assert path.read_text(encoding="utf-8") == CV


def test_editing_german_or_english_changes_only_that_language(tmp_path):
    path = write_cv(tmp_path, CV)

    def edit(data):
        work = data["work"][0]
        work["position"] = {**work["position"], "de": "Senior-Entwicklerin"}
        work["highlights"][0] = {**work["highlights"][0], "en": "Built the data pipelines"}
        work["highlights"][1] = {**work["highlights"][1],
                                 "text": {**work["highlights"][1]["text"], "de": "Schulungen für das Team"}}
        data["summary"]["summary"] = {**data["summary"]["summary"], "en": "Developer with ten years of experience."}
        data["person"]["label"] = {**data["person"]["label"], "de": "Senior-Entwicklerin"}
        data["languages"][0]["fluency"] = {**data["languages"][0]["fluency"], "en": "Mother tongue"}
        keywords = data["skills"][0]["keywords"]
        keywords[0] = {"text": {**keywords[0], "de": "Finanzbuchhaltung"}, "level": ""}
        keywords[1] = {**keywords[1], "text": {**keywords[1]["text"], "en": "Payroll accounting"}}
        data["interests"]["interests"][0] = {**data["interests"]["interests"][0], "de": "Bergwandern"}

    assert errors_of(path, edit) == []
    save(tmp_path, edit)

    assert changed_lines(CV, path.read_text(encoding="utf-8")) == [
        "-   label: {de: Entwicklerin, fr: Développeuse}",
        "+   label: {de: Senior-Entwicklerin, fr: Développeuse}",
        "-     en: Software developer with ten years of experience.",
        "+     en: Developer with ten years of experience.",
        "-   - position: {de: Software-Entwicklerin, en: Software developer, fr: Développeuse de logiciels}",
        "+   - position: {de: Senior-Entwicklerin, en: Software developer, fr: Développeuse de logiciels}",
        "-       - {de: Aufbau von Datenpipelines, en: Built data pipelines, fr: Mise en place de pipelines}",
        "+       - {de: Aufbau von Datenpipelines, en: Built the data pipelines, fr: Mise en place de pipelines}",
        "-       - text: {de: Schulungen intern, en: Internal training, fr: Formations internes}",
        "+       - text: {de: Schulungen für das Team, en: Internal training, fr: Formations internes}",
        "-     fluency: {de: Muttersprache, en: Native, fr: Langue maternelle}",
        "+     fluency: {de: Muttersprache, en: Mother tongue, fr: Langue maternelle}",
        "-       - {de: Buchhaltung, en: Accounting, fr: Comptabilité}",
        "+       - {de: Finanzbuchhaltung, en: Accounting, fr: Comptabilité}",
        "-       - name: {de: Lohnwesen, en: Payroll, fr: Paie}",
        "+       - name: {de: Lohnwesen, en: Payroll accounting, fr: Paie}",
        "-   - name: {de: Wandern, en: Hiking, fr: Randonnée}",
        "+   - name: {de: Bergwandern, en: Hiking, fr: Randonnée}",
    ]


def test_dropping_the_english_keeps_the_french(tmp_path):
    path = write_cv(tmp_path, CV)

    def edit(data):
        data["work"][0]["position"] = {"de": "Software-Entwicklerin", "fr": "Développeuse de logiciels"}

    save(tmp_path, edit)

    assert changed_lines(CV, path.read_text(encoding="utf-8")) == [
        "-   - position: {de: Software-Entwicklerin, en: Software developer, fr: Développeuse de logiciels}",
        "+   - position: {de: Software-Entwicklerin, fr: Développeuse de logiciels}",
    ]
