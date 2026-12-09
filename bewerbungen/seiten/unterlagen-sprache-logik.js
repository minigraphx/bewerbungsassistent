"use strict";
// The words of the language of the documents on an application's page (#438, G12, UI/UX ruling of 23.11.2026): the
// line in the header, the hint of the group «Sprache der Unterlagen» and the message after a change. No DOM; the
// state comes from `unterlagen_sprache` of /api/bewerbung (document_language.py). Tests in
// tests/unterlagen_sprache.test.cjs.
(function (global) {
  // Loaded before this file on the page; required in the tests. Texts in the app language through Texte.
  const texts = () => (typeof module !== "undefined" ? require("./texte.js") : global.Texte);
  // Under its own name, so each lookup reads Texte.t for the scanner; the page's Texte is found when a text is made.
  const Texte = { t: (deutsch, werte) => texts().t(deutsch, werte) };

  const ORDER = Object.freeze(["de", "fr", "en"]);
  const SETTINGS_URL = "/einstellungen#sprache";
  const DATA_URL = "/angaben";
  // Stands in for a link while a sentence is translated, then splits it; never shown.
  const MARK = String.fromCharCode(1);
  const NAMES = {
    de: () => Texte.t("Deutsch"), fr: () => Texte.t("Französisch"), en: () => Texte.t("Englisch"),
    it: () => Texte.t("Italienisch"),
  };

  const name = code => (NAMES[code] ? NAMES[code]() : code);
  // French writes the name of a language small within a sentence («en allemand»), the buttons keep the capital.
  const LOWER_IN_SENTENCE = ["fr"];
  function inSentence(code) {
    const shown = name(code);
    return LOWER_IN_SENTENCE.includes(texts().sprache()) ? shown.charAt(0).toLowerCase() + shown.slice(1) : shown;
  }
  const offered = s => ORDER.filter(code => (s.angebot || []).includes(code));
  const adOutside = s => Boolean(s.inserat) && !offered(s).includes(s.inserat);

  /**
   * The line under the title, or null for none: `teile` for a «·» line, `aendern` whether «Ändern» stands beside
   * it, `einstellungen` whether the link «Bewerbungssprachen ändern» does. `sent`: after sending, never «Ändern».
   */
  function line(s, sent = false) {
    if (!s) return null;
    const documents = Texte.t("Unterlagen auf {sprache}", { sprache: inSentence(s.sprache) });
    const ad = s.inserat ? Texte.t("Inserat auf {sprache}", { sprache: inSentence(s.inserat) }) : "";
    if (offered(s).length < 2) {
      if (!s.inserat || s.inserat === s.sprache) return null;
      return { teile: [documents, ad], aendern: false, einstellungen: !sent };
    }
    const asAd = !s.gewaehlt && s.inserat === s.sprache;
    const teile = adOutside(s) ? [documents, ad]
      : asAd ? [Texte.t("Unterlagen auf {sprache}, wie das Inserat", { sprache: inSentence(s.sprache) })] : [documents];
    return { teile, aendern: !sent, einstellungen: false };
  }

  /** The buttons of the group, in the order of the ruling: [{code, name, gewaehlt}]. */
  function buttons(s) {
    return offered(s).map(code => ({ code, name: name(code), gewaehlt: code === s.sprache }));
  }

  /** A sentence translated with MARK in place of the link: [before, {text, href}, after], empty parts left out. */
  function withLink(sentence, link) {
    const [before, after = ""] = sentence.split(MARK);
    return [before, link, after].filter(part => part !== "");
  }

  /** Whether the person's data has nothing in `code` yet, so headings change and their texts stay. */
  const lacksData = (s, code = s.sprache) => (s.fehlende_angaben || []).includes(code);

  /** The line about data not in the language yet, with the link to Meine Angaben; null when there is data. */
  function dataHint(s, du) {
    if (!lacksData(s)) return null;
    const sprache = inSentence(s.sprache);
    const sentence = du
      ? Texte.t("Deine Angaben gibt es noch nicht auf {sprache}. Überschriften und Datum stehen auf {sprache}, deine Texte bleiben, wie sie sind.", { sprache })
      : Texte.t("Ihre Angaben gibt es noch nicht auf {sprache}. Überschriften und Datum stehen auf {sprache}, Ihre Texte bleiben, wie sie sind.", { sprache });
    return [sentence, " ", { text: Texte.t("Meine Angaben"), href: DATA_URL }];
  }

  /** The hint of the group: a list of lines, each a list of texts and links ({text, href}). */
  function groupHint(s, du) {
    const lines = [[Texte.t("Gilt für Lebenslauf und Anschreiben dieser Bewerbung. Die KI entwirft das Anschreiben in dieser Sprache.")]];
    if (adOutside(s)) {
      const link = { text: Texte.t("Einstellungen"), href: SETTINGS_URL };
      const values = { sprache: inSentence(s.inserat), einstellungen: MARK };
      lines.push(withLink(du
        ? Texte.t("{sprache} ist keine deiner Bewerbungssprachen. Du änderst sie unter {einstellungen}.", values)
        : Texte.t("{sprache} ist keine Ihrer Bewerbungssprachen. Sie ändern sie unter {einstellungen}.", values), link));
    }
    const data = dataHint(s, du);
    if (data) lines.push(data);
    return lines;
  }

  /** The name of the group «Ändern» opens, set by the script so no page carries it (tests/sprachwahl_seiten). */
  const groupLabel = () => Texte.t("Sprache der Unterlagen");

  /** What role=status says after a change. */
  const announcement = code => Texte.t("Unterlagen jetzt auf {sprache}.", { sprache: inSentence(code) });

  /**
   * The message after a change from `before` to `after` (both states), or null. `page`: {ownLetter, approved, pdfs,
   * ai}. Returns {text, aktionen: [{art, text}]} with art «entwerfen» (only with the AI on) and «aendern».
   */
  function afterChange(before, after, page) {
    if (!before || !after || before.sprache === after.sprache) return null;
    const sprache = inSentence(after.sprache);
    const rebuild = page.pdfs
      ? Texte.t("Mit «Unterlagen erstellen» entstehen Lebenslauf und Anschreiben auf {sprache}.", { sprache }) : "";
    if (page.ownLetter) {
      const own = Texte.t("Das eigene Anschreiben bleibt, wie es ist. Die Sprache gilt für den Lebenslauf.");
      return { text: [own, rebuild].filter(Boolean).join(" "), aktionen: [] };
    }
    if (!before.anschreiben) return rebuild ? { text: rebuild, aktionen: [] } : null;
    const parts = [Texte.t("Das Anschreiben ist noch auf {sprache}.", { sprache: inSentence(before.anschreiben) }),
      page.approved ? Texte.t("Mit dem Wechsel ist die Freigabe aufgehoben.") : "", rebuild];
    const aktionen = [
      ...(page.ai ? [{ art: "entwerfen", text: Texte.t("Auf {sprache} neu entwerfen", { sprache }) }] : []),
      { art: "aendern", text: Texte.t("Selbst ändern") },
    ];
    return { text: parts.filter(Boolean).join(" "), aktionen };
  }

  const logik = { ORDER, SETTINGS_URL, DATA_URL, name, inSentence, line, buttons, groupHint, dataHint, groupLabel, announcement, afterChange };
  if (typeof module !== "undefined") module.exports = logik;
  else global.UnterlagenSpracheLogik = logik;
})(typeof window !== "undefined" ? window : globalThis);
