"""Meine Angaben: a value whose German and English the person emptied is deleted with its French (#563).

The page sends such a value without its French; should one still come as {de: "", en: "", fr}, the import treats it
as empty too, so cv.yaml never holds it as {fr}. A value in French alone, as a file may hold it, stays (#440). All
data is invented.
"""
from test_french_values import CV
from test_full_cv_edit import changed_lines, errors_of, save, write_cv


def test_a_text_a_line_and_a_highlight_emptied_in_german_and_english_leave_cv_yaml(tmp_path):
    path = write_cv(tmp_path, CV)

    def edit(data):
        data["summary"]["summary"] = {"de": "", "en": " ", "fr": "Développeuse avec dix ans d'expérience."}
        data["work"][0]["highlights"][0] = {"de": "", "en": "", "fr": "Mise en place de pipelines"}
        data["interests"]["interests"][0] = {"de": "", "fr": "Randonnée"}

    save(tmp_path, edit)

    assert changed_lines(CV, path.read_text(encoding="utf-8")) == [
        "-   summary:",
        "-     de: Software-Entwicklerin mit zehn Jahren Praxis.",
        "-     en: Software developer with ten years of experience.",
        "-     fr: Développeuse avec dix ans d'expérience.",
        "- ",
        "-       - {de: Aufbau von Datenpipelines, en: Built data pipelines, fr: Mise en place de pipelines}",
        "- interests:",
        "-   - name: {de: Wandern, en: Hiking, fr: Randonnée}",
    ]


def test_a_required_value_emptied_in_german_and_english_is_missing(tmp_path):
    path = write_cv(tmp_path, CV)

    def edit(data):
        data["work"][0]["position"] = {"de": "", "en": "", "fr": "Développeuse de logiciels"}

    assert errors_of(path, edit) == ["work.0.position|required"]
