// The main script of the application page and its helpers in French and English (#427, G10, docs/design/sprachen.md):
// what bewerbung.js, ki.js, firma-ausschliessen.js, eigenes-anschreiben.js and dateien-ordner.js say at run time
// comes in the app language with the catalog in bewerbungen/sprachen/ as /uebersetzung.js hands it to the pages.
// Each script runs on a stand-in page. Data (firm, job, file names, the AI's own words) stays as it is; German stays
// as it was. Invented data only.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const texte = require("../seiten/texte.js");
const BewerbungLogik = require("../seiten/bewerbung-logik.js");
const UebersichtLogik = require("../seiten/uebersicht-logik.js");
const FormularLogik = require("../seiten/formular-logik.js");
const TrefferLogik = require("../seiten/treffer-logik.js");
const DotLine = require("../seiten/dot-line.js");

const CATALOG = path.join(__dirname, "..", "sprachen");
const SEITEN = path.join(__dirname, "..", "seiten");
const SET_PREFIX = "texte:";
const NBSP = String.fromCharCode(0xa0);

/** What translation_catalog.for_page hands a page of one language: plain texts and text sets. */
function catalogFor(language) {
  const files = fs.readdirSync(CATALOG).filter(name => name.endsWith(".json"));
  const entries = Object.assign({}, ...files.map(name => JSON.parse(fs.readFileSync(path.join(CATALOG, name), "utf8"))));
  const texts = {};
  const sets = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (key.startsWith(SET_PREFIX)) sets[key.slice(SET_PREFIX.length)] = entry[language];
    else texts[key] = entry[language];
  }
  return { sprache: language, texte: texts, saetze: sets };
}

async function inLanguage(language, check) {
  texte.setzeSprache(language, catalogFor(language));
  try {
    return await check();
  } finally {
    texte.setzeSprache();
  }
}

const inAll = async check => ({ de: await check(), fr: await inLanguage("fr", check), en: await inLanguage("en", check) });
const fr = text => text.replaceAll("~", NBSP);  // "~" stands for the no-break space French puts before « : ? ! ; » and inside « »

// ---------- A stand-in page ----------

function element(tag = "div", attrs = {}, children = []) {
  const handlers = {};
  return {
    tag, attrs, children, hidden: false, disabled: false, checked: false, textContent: "", value: "", dataset: {},
    files: [], said: "",
    addEventListener(type, handler) { handlers[type] = handler; },
    fire(type, event = {}) { return handlers[type]({ currentTarget: this, target: this, preventDefault() {}, ...event }); },
    setAttribute(key, value) { this.attrs[key] = value; },
    removeAttribute(key) { delete this.attrs[key]; },
    replaceChildren(...items) { this.children = items; },
    append(...items) { this.children = [...this.children, ...items]; },
    scrollIntoView() {}, focus() {}, showModal() {}, close() {}, click() {},
    classList: { toggle() {}, add() {}, remove() {} },
  };
}

const textOf = node => (node && typeof node === "object"
  ? (node.children || []).flat().map(textOf).join("") || node.textContent || "" : String(node ?? ""));
const nodes = node => (node && typeof node === "object" ? [node, ...(node.children || []).flat().flatMap(nodes)] : []);
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve)); };
// A module the script calls but this test does not look at: every property a function that does nothing.
const stub = () => new Proxy({}, { get: () => () => null });

/** One script, or several in order, on a page whose elements appear when asked for. */
async function run(names, { holen = async () => ({}), senden = async () => ({}), search = "?id=muster-ag-planer",
  satz = "stelle-sie", extra = {}, clipboard = {} } = {}) {
  const elements = new Map();
  const $ = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const listeners = {};
  const confirms = [];
  const document = {
    title: "", getElementById: $, querySelectorAll: () => [], querySelector: () => element(),
    createElementNS: (_namespace, tag) => element(tag),  // the stage pill draws its chevron (#486)
    addEventListener(type, handler) { (listeners[type] ||= []).push(handler); },
    dispatchEvent(event) { for (const handler of listeners[event.type] || []) handler(event); },
    documentElement: { dataset: {} },
  };
  const say = (target, inhalt) => { target.said = textOf({ children: [inhalt].flat() }); };
  const window = {
    App: {
      holen, senden, el: (tag, attrs, ...children) => element(tag, attrs || {}, children),
      status: say, datum: iso => (iso ? iso.split("-").reverse().join(".") : ""), url: (pfad) => pfad,
      bestaetigen: (knopf, frage, aktion) => { confirms.push(frage); knopf.fire = () => aktion(); },
      beobachten() {}, textsatz: async () => satz, wahl: async () => ({ rav: true }), kiEinrichten: async () => {},
      alsBase64: async () => "",
    },
    Texte: texte, DotLine, FormularLogik, BewerbungLogik, TrefferLogik,
    Meldungen: { zeige: say, zeigeNeu: say, listenZeile: (doc, inhalt) => element("li", {}, [inhalt]), ansagen() {}, amKnopf() {} },
    UnterlagenWahl: stub(), UnterlagenErgebnis: stub(), UnterlagenSchritt: stub(), KuerzenLogik: stub(),
    Kuerzen: stub(), LetterEditor: stub(), FindingRow: stub(), BewerbungWieder: stub(), Einwilligung: stub(),
    LebenslaufAnpassen: { ziel: () => ({ href: null }) }, FirmenAusschluss: stub(),
    addEventListener() {}, postMessage() {}, ...extra,
  };
  const context = {
    window, document, URLSearchParams, console, FindingRow: window.FindingRow, navigator: { clipboard },
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    location: { origin: "http://127.0.0.1:1", hash: "", search }, setTimeout: () => 0, clearTimeout() {},
  };
  vm.createContext(context);
  for (const name of [names].flat()) vm.runInContext(fs.readFileSync(path.join(SEITEN, name), "utf8"), context);
  await settle();
  return { $, confirms, fire: (type, detail) => document.dispatchEvent(new context.CustomEvent(type, { detail })) };
}

// ---------- bewerbung.js ----------

const ENTRY = { id: "muster-ag-planer", firma: "Muster AG", stelle: "Planer:in", status: "Bewerben", ort: "Zürich",
  pensum: "80-100%", kontaktperson: "Erika Beispiel", eingetragen_am: "2026-11-01", portal: "jobs.ch", frist: "2026-11-30" };
const NEW_ONE = {
  bewerbung: ENTRY, stellentext: "", varianten: [], status: ["Bewerben", "Beworben"], pdfs: {}, hat_anschreiben: false,
  formular_abweichend: [],
  jobroom: { datum: "2026-11-01", arbeitgeber: "Muster AG", stelle: "Planer:in", rav_zuweisung: true, vorstellungsgespraech: false },
};
const certificates = async pfad => {
  if (pfad === "/api/zertifikate") return { verfuegbar: [], vorschlag: [], gewaehlt: null };
  throw new Error(`unexpected ${pfad}`);
};
// The page loads its words before its main script, as bewerbung.html does.
const APPLICATION_SCRIPTS = ["bewerbung-texte.js", "portal-status.js", "jobroom-panel.js", "stand-menu-logik.js", "stand-menu.js",
  "bewerbung-stand.js", "loeschen-logik.js", "bewerbung-loeschen.js", "unterlagen-sprache-logik.js",
  "unterlagen-sprache.js", "bewerbung.js"];

async function applicationPage(data, options = {}) {
  return run(APPLICATION_SCRIPTS, {
    ...options,
    holen: async pfad => (pfad === "/api/bewerbung" ? structuredClone(data) : pfad === "/api/ki/status" ? null : certificates(pfad)),
  });
}

test("without an application chosen the page says so in the app language", async () => {
  const shown = await inAll(async () => (await run(APPLICATION_SCRIPTS, { search: "" })).$("status-oben").said);
  assert.deepEqual(shown, { de: "Keine Bewerbung gewählt", fr: "Aucune candidature choisie", en: "No application chosen" });
});

test("the card of the next step and its button come in the app language", async () => {
  const shown = await inAll(async () => {
    const page = await applicationPage(NEW_ONE);
    return [textOf({ children: page.$("naechster-zeile").children }), page.$("naechster-titel").textContent,
      textOf(page.$("naechster-knoepfe").children[0])];
  });
  assert.deepEqual(shown.de, ["Nächster Schritt", "Inseratstext einfügen", "Zum Textfeld"]);
  assert.deepEqual(shown.fr, ["Prochaine étape", "Coller le texte de l'annonce", "Aller au champ de texte"]);
  assert.deepEqual(shown.en, ["Next step", "Paste the ad text", "Go to the text field"]);
});

test("the facts in the side column are named in the app language, their values stay", async () => {
  const shown = await inAll(async () => {
    const page = await applicationPage(NEW_ONE);
    return page.$("fakten").children.map(textOf);
  });
  assert.deepEqual(shown.de, ["Firma", "Muster AG", "Ort", "Zürich", "Pensum", "80-100%", "Kontakt", "Erika Beispiel",
    "Gefunden", "jobs.ch, 01.11.2026", "Lebenslauf", "ganzer Lebenslauf", "Frist", "30.11.2026", "RAV", "keine Zuweisung"]);
  assert.deepEqual(shown.fr.filter((_, i) => i % 2 === 0).slice(1),
    ["Lieu", "Taux d'activité", "Contact", "Source", "CV", "Échéance", "ORP"]);
  assert.deepEqual([shown.fr[11], shown.fr[15]], ["CV complet", "pas d'assignation"]);
  assert.deepEqual(shown.en.filter((_, i) => i % 2 === 0).slice(1),
    ["Location", "Workload", "Contact", "Found", "CV", "Deadline", "RAV"]);
  assert.deepEqual([shown.en[1], shown.en[11], shown.en[15]], ["Muster AG", "full CV", "no assignment"]);
});

test("an application found on job-room names Job-Room where it was found and hands the names to its repost notice (#524)", async () => {
  const fromJobRoom = { ...NEW_ONE, bewerbung: { ...ENTRY, portal: "job-room" }, portal_namen: { "job-room": "Job-Room" } };
  const shown = await inAll(async () => {
    const notices = [];
    const page = await applicationPage(fromJobRoom, { extra: { BewerbungWieder: { zeige: (b, namen) => notices.push(namen) } } });
    const facts = page.$("fakten").children.map(textOf);
    return { found: facts[facts.indexOf(texte.t("Gefunden")) + 1], notices };
  });
  for (const language of ["de", "fr", "en"]) {
    assert.equal(shown[language].found, "Job-Room, 01.11.2026", language);
    assert.deepEqual(shown[language].notices.at(-1), { "job-room": "Job-Room" }, `${language}: the repost notice`);
  }
});

// French names where an ad was found with a noun of no gender, so a job and an apprenticeship read alike (#550)

test("the found label reads Source in French for a job and an apprenticeship alike (#550)", async () => {
  for (const satz of ["stelle-sie", "stelle-du", "lehrstelle-du"]) {
    const label = await inAll(async () => {
      const facts = (await applicationPage(NEW_ONE, { satz })).$("fakten").children.map(textOf);
      return facts[facts.indexOf("jobs.ch, 01.11.2026") - 1];
    });
    assert.deepEqual(label, { de: "Gefunden", fr: "Source", en: "Found" }, satz);
  }
});

// The rows of the Job-Room panel as "name=value" (a value with its meaning, as a screen reader reads the box), and
// what each Copy button copies.
async function jobroomPanel(jobroom = {}) {
  const copied = [];
  const page = await applicationPage({ ...NEW_ONE, jobroom: { ...NEW_ONE.jobroom, ...jobroom } },
    { clipboard: { writeText: async text => { copied.push(text); } } });
  const rows = [];
  const copies = [];
  for (const [name, value] of page.$("jobroom").children.map(row => row.children)) {
    const button = value.children.find(child => child.tag === "button");
    const shown = value.children.filter(child => child !== button);
    rows.push(name.children.map(textOf).join(" ") + "=" + shown.map(textOf).join(" "));
    if (button) await button.attrs.onclick();
    copies.push(button ? copied.at(-1) : null);
  }
  return { rows, copies, missing: page.$("jobroom").children.map(row => nodes(row.children[1]).map(node => node.attrs.class).join(" ")) };
}

test("the Job-Room details are named in the app language, with yes for an assignment", async () => {
  const shown = await inAll(async () => (await jobroomPanel()).rows);
  assert.equal(shown.de[0], "Datum=01.11.2026");
  assert.equal(shown.de[10], "Zuweisung des RAV=Ja");
  assert.deepEqual(shown.fr.slice(0, 2), ["Date=01.11.2026", "Employeur=Muster AG"]);
  assert.equal(shown.fr[10], "Assignation de l'ORP=Oui");
  assert.deepEqual(shown.en.slice(0, 2), ["Date=01.11.2026", "Employer=Muster AG"]);
  assert.equal(shown.en[10], "RAV assignment=Ja (yes)");
});

// #493: the panel is there to copy into Job-Room, so it shows what Job-Room shows: its labels (erweiterung/form/
// rav-fields.js) in German and French. Job-Room has no English, so English shows the German label with its meaning
// in the box, which is never copied. Job-Room has no result for an interview; it asks for one apart.
const JOB_ROOM_KINDS = [["elektronisch", "offen", "Vollzeit", false], ["schriftlich", "Vorstellungsgespräch", "Teilzeit", true],
  ["persönlich", "Anstellung", "Vollzeit", false], ["telefonisch", "Absage", "Teilzeit", true]];
const JOB_ROOM_ROWS = [6, 7, 8, 9];  // Pensum, Art, Ergebnis, Vorstellungsgespräch

test("the Job-Room panel shows each value as Job-Room labels it, in English with its meaning beside it (#493)", async () => {
  const kinds = [];
  for (const [art, ergebnis, pensum, vorstellungsgespraech] of JOB_ROOM_KINDS) {
    kinds.push(await inAll(async () => {
      const { rows } = await jobroomPanel({ art, ergebnis, pensum, vorstellungsgespraech });
      return JOB_ROOM_ROWS.map(i => rows[i]);
    }));
  }
  assert.deepEqual(kinds[0].de, ["Pensum=Vollzeit", "Art=Elektronisch", "Ergebnis=Noch offen", "Vorstellungsgespräch=Nein"]);
  assert.deepEqual(kinds.slice(1).map(shown => shown.de), [
    ["Pensum=Teilzeit", "Art=Brieflich", "Ergebnis=Noch offen", "Vorstellungsgespräch=Ja"],
    ["Pensum=Vollzeit", "Art=Persönlich", "Ergebnis=Anstellung", "Vorstellungsgespräch=Nein"],
    ["Pensum=Teilzeit", "Art=Telefonisch", "Ergebnis=Absage", "Vorstellungsgespräch=Ja"]]);
  assert.deepEqual(kinds.map(shown => shown.fr), [
    ["Taux d'activité=À plein temps", "Type=Par voie électronique", "Résultat=En suspens", "Entretien d'embauche=Non"],
    ["Taux d'activité=À temps partiel", "Type=Par lettre", "Résultat=En suspens", "Entretien d'embauche=Oui"],
    ["Taux d'activité=À plein temps", "Type=Contact personnel", "Résultat=Engagement", "Entretien d'embauche=Non"],
    ["Taux d'activité=À temps partiel", "Type=Par téléphone", "Résultat=Réponse négative", "Entretien d'embauche=Oui"]]);
  assert.deepEqual(kinds.map(shown => shown.en), [
    ["Workload=Vollzeit (full-time)", "Type=Elektronisch (electronic)", "Result=Noch offen (open)", "Interview=Nein (no)"],
    ["Workload=Teilzeit (part-time)", "Type=Brieflich (by letter)", "Result=Noch offen (open)", "Interview=Ja (yes)"],
    ["Workload=Vollzeit (full-time)", "Type=Persönlich (in person)", "Result=Anstellung (hired)", "Interview=Nein (no)"],
    ["Workload=Teilzeit (part-time)", "Type=Telefonisch (by phone)", "Result=Absage (rejection)", "Interview=Ja (yes)"]]);
});

test("a Job-Room value carries its meaning inside its box, so every box and Copy button lines up (#493)", async () => {
  const page = await inLanguage("en", () => applicationPage({ ...NEW_ONE, jobroom: { ...NEW_ONE.jobroom, pensum: "Teilzeit" } }));
  const rows = page.$("jobroom").children.map(row => row.children[1].children);
  assert.deepEqual(rows[6].map(child => child.attrs.class), ["copy-row__value", "btn btn--sm"],
    "the row is a grid of name, value box and button, as for Date and Job");
  assert.deepEqual(rows[6][0].children.map(child => child.attrs?.class ?? child), ["Teilzeit", " ", "copy-row__gloss"]);
  assert.equal(textOf(rows[6][0]), "Teilzeit (part-time)", "a screen reader reads the value with its meaning");
  assert.deepEqual(rows[2].map(child => child.attrs.class), ["copy-row__value copy-row__value--missing"]);
});

test("a Job-Room value copies without its meaning, and a missing one says so and copies nothing (#493)", async () => {
  const panel = await inAll(() => jobroomPanel({ art: "schriftlich", ergebnis: "Absage", pensum: "Teilzeit" }));
  assert.deepEqual(panel.en.copies.slice(6), ["Teilzeit", "Brieflich", "Absage", "Nein", "Ja"], "English copies the German label only");
  assert.deepEqual(panel.fr.copies.slice(6), ["À temps partiel", "Par lettre", "Réponse négative", "Non", "Oui"]);
  // Adresse, Kontaktperson and Telefon / E-Mail are not known for NEW_ONE
  assert.deepEqual([panel.de.rows[2], panel.fr.rows[3], panel.en.rows[4]],
    ["Adresse=fehlt", "Personne de contact=à compléter", "Phone / email=missing"]);
  assert.deepEqual(panel.en.copies.slice(2, 5), [null, null, null], "a missing value has nothing to copy");
  assert.ok(panel.fr.missing[2].includes("copy-row__value--missing"), "a missing value looks muted");
  const unknown = await inAll(async () => (await jobroomPanel({ art: "per Kurier" })).rows[7]);
  assert.deepEqual(unknown, { de: "Art=per Kurier", fr: "Type=per Kurier", en: "Type=per Kurier" },
    "a kind from a newer register shows as stored, without a meaning beside it");
});

// ---------- Stellentext: warning line, grey hint, field (#527, 0.4.0 design review S8, UI/UX 7.12.2026) ----------

const RETRY = {
  de: "Beim nächsten Start der App lädt die Erweiterung das Inserat nochmals.",
  fr: "Au prochain démarrage de l'app, l'extension recharge l'annonce.",
  en: "The next time the app starts, the extension loads the ad again.",
};
const PAGE_WAY = {
  de: "Das Inserat öffnen und mit der Erweiterung speichern oder den Text unten einfügen.",
  fr: "Ouvrir l'annonce et l'enregistrer avec l'extension, ou coller le texte ci-dessous.",
  en: "Open the ad and save it with the extension, or paste the text below.",
};
const PAGE_WAY_NO_LINK = {
  de: "Den Text des Inserats unten einfügen.",
  fr: "Coller le texte de l'annonce ci-dessous.",
  en: "Paste the text of the ad below.",
};
// The pass's way sentence as the server sends it; the page says its own words instead
const SERVER_WAY = "Das Inserat öffnen und es mit der Erweiterung speichern, oder den Text unter „Stellentext“ einfügen.";
// Words the extension may send for a failed load; older apps passed them on as `fehler`
const RAW = "Anpassung für das Portal nicht geladen";

const AD_LINK = "https://www.jobs.ch/de/stellenangebote/detail/0f1e-muster/";

/** The Stellentext card of the page for one `text_fehlt`: its warning, its grey hint and how the field is described. */
async function adCard(textFehlt, link = AD_LINK) {
  const page = await applicationPage({ ...NEW_ONE, bewerbung: { ...ENTRY, link }, text_fehlt: textFehlt });
  const warning = page.$("stellentext-fehler");
  const hint = page.$("stellentext-fehlt");
  return { warning: warning.hidden ? "" : warning.textContent, hint: hint.hidden ? "" : hint.textContent,
    describedBy: page.$("stellentext").attrs["aria-describedby"] || "" };
}

test("a portal's error is a warning line of its own, the grey hint only says what to do (#507, #527)", async () => {
  // text_fehlt as missing_ads.note gives it: a status keeps its code, the reason is the app's own sentence
  const status = { grund: "Das Inserat von jobs.ch liess sich nicht laden.", weg: SERVER_WAY, portal: "jobs.ch", status: 429,
    warnung: true, fehler: `Antwort 429 ${RAW}` };
  const shown = await inAll(() => adCard(status));
  const sentence = {
    de: "jobs.ch lässt gerade keine weiteren Anfragen zu (Fehler 429).",
    fr: "jobs.ch n'accepte plus de demandes pour l'instant (erreur 429).",
    en: "jobs.ch isn't accepting more requests right now (error 429).",
  };
  for (const [language, card] of Object.entries(shown)) {
    assert.equal(card.warning, `${sentence[language]} ${RETRY[language]}`, `${language}: the warning names the status`);
    assert.equal(card.hint, PAGE_WAY[language], `${language}: with a warning the hint carries only the way`);
    assert.equal(card.describedBy, "stellentext-fehler stellentext-fehlt", `${language}: the field is described by both`);
  }
});

test("any other failure, a timeout and an unreadable page warn in the words the app sends (#527)", async () => {
  for (const grund of ["Das Inserat von Job-Room liess sich nicht laden. " + RETRY.de, "Die Seite von Job-Room zeigte keinen lesbaren Text."]) {
    const card = await adCard({ grund, weg: SERVER_WAY, portal: "Job-Room", warnung: true, fehler: RAW });
    assert.deepEqual(card, { warning: grund, hint: PAGE_WAY.de, describedBy: "stellentext-fehler stellentext-fehlt" });
  }
});

test("a reason that is no error stands in the grey hint before the way, with no warning (#527)", async () => {
  const pending = "Die Erweiterung holt den Text beim nächsten Start der App von Job-Room.";
  assert.deepEqual(await adCard({ grund: pending, weg: SERVER_WAY }),
    { warning: "", hint: `${pending} ${PAGE_WAY.de}`, describedBy: "stellentext-fehlt" });
  const noLink = { grund: "Ohne Link zum Inserat kann die Erweiterung den Text nicht holen.",
    weg: "Den Text des Inserats unter „Stellentext“ einfügen." };
  const shown = await inAll(() => adCard(noLink, ""));
  for (const [language, card] of Object.entries(shown)) {
    assert.equal(card.hint, `${noLink.grund} ${PAGE_WAY_NO_LINK[language]}`, `${language}: without a link only pasting is left`);
    assert.equal(card.warning, "");
  }
  assert.deepEqual(await adCard(null), { warning: "", hint: "", describedBy: "" }, "a job with its text needs neither");
});

test("the page never shows the words a failed load came with, in de, fr and en (#527)", async () => {
  const fedIn = [{ grund: "Das Inserat von jobs.ch liess sich nicht laden.", weg: SERVER_WAY, portal: "jobs.ch", warnung: true, fehler: RAW },
    { grund: "Das Inserat von jobs.ch liess sich nicht laden.", weg: SERVER_WAY, portal: "jobs.ch", status: 500, warnung: true,
      fehler: `Antwort 500 ${RAW}` }];
  for (const textFehlt of fedIn) {
    for (const card of Object.values(await inAll(() => adCard(textFehlt)))) {
      assert.ok(!`${card.warning} ${card.hint}`.includes(RAW), `no raw failure: ${JSON.stringify(card)}`);
      assert.ok(!`${card.warning} ${card.hint}`.includes("Antwort"), "nor the status as the extension wrote it");
    }
  }
});

test("inside «Stellentext» the warning comes first, then the grey hint, then the field (#527)", () => {
  const html = fs.readFileSync(path.join(SEITEN, "bewerbung.html"), "utf8");
  const card = html.slice(html.indexOf('id="s-stelle"'), html.indexOf("</details>", html.indexOf('id="s-stelle"')));
  const tag = id => new RegExp(`<[a-z]+\\b[^>]*\\bid="${id}"[^>]*>`).exec(card);
  const [warning, hint, field] = ["stellentext-fehler", "stellentext-fehlt", "stellentext"].map(tag);
  assert.ok(warning && hint && field, "all three in the card");
  assert.ok(warning.index < hint.index && hint.index < field.index, "warning, hint, field");
  assert.match(warning[0], /^<p\b/, "a static paragraph");
  assert.doesNotMatch(warning[0], /\brole=/, "a static warning, read through aria-describedby, not a live region (#527)");
  assert.match(warning[0], /\bhidden\b/, "hidden until there is a portal error");
});

test("the field «Stellentext» is named by its summary and keeps a gap below the line above it (#527)", () => {
  const html = fs.readFileSync(path.join(SEITEN, "bewerbung.html"), "utf8");
  const card = html.slice(html.indexOf('id="s-stelle"'), html.indexOf("</details>", html.indexOf('id="s-stelle"')));
  const summary = /<summary\b[^>]*>/.exec(card)[0];
  assert.match(summary, /\bid="stellentext-titel"/);
  assert.match(summary, /\bdata-text="bewerbung\.stellentext"/, "the summary keeps its text for Sie and du");
  assert.match(/<textarea\b[^>]*\bid="stellentext"[^>]*>/.exec(card)[0], /\baria-labelledby="stellentext-titel"/);
  const css = fs.readFileSync(path.join(SEITEN, "stil.css"), "utf8");
  assert.match(css, /#s-stelle > #stellentext \{[^}]*margin-top: var\(--space-2\)/, "the hint does not touch the field");
});

test("an e-mail and an address only mark where they break, and Copy puts the stored string on the clipboard (#512)", async () => {
  const stored = { adresse: "Musterweg 12, 3000 Bern", kontakt: "bewerbung@beispiel-energie.example" };
  const panel = await inAll(async () => {
    const copied = [];
    const page = await applicationPage({ ...NEW_ONE, jobroom: { ...NEW_ONE.jobroom, ...stored } },
      { clipboard: { writeText: async text => { copied.push(text); } } });
    const [address, contact] = [2, 4].map(index => page.$("jobroom").children[index].children[1].children);
    for (const [, button] of [address, contact]) await button.attrs.onclick();
    const parts = box => box.children.map(child => (typeof child === "string" ? child : `<${child.tag}>${textOf(child)}`));
    return { copied, address: parts(address[0]), contact: parts(contact[0]) };
  });
  for (const shown of Object.values(panel)) {
    assert.deepEqual(shown.copied, [stored.adresse, stored.kontakt], "Copy writes the stored strings, byte for byte");
    assert.deepEqual(shown.address, ["Musterweg 12, ", "<span>3000 Bern"], "postcode and town stay together");
    assert.deepEqual(shown.contact, ["bewerbung@", "<wbr>", "<span>beispiel-energie.example"], "the e-mail breaks after «@»");
  }
});

test("an empty list of certificates leads to CV and files in the app language", async () => {
  const shown = await inAll(async () => textOf({ children: (await applicationPage(NEW_ONE)).$("zertifikate").children }));
  assert.deepEqual(shown, {
    de: "Noch keine Zertifikate hochgeladen. Das geht unter Lebenslauf und Dateien.",
    fr: "Aucun certificat téléversé pour l'instant. Cela se fait sous CV et fichiers.",
    en: "No certificates uploaded yet. You can do that under CV and files.",
  });
});

const DRAFTED = count => ({
  ...NEW_ONE, stellentext: "Wir suchen eine Planerin.", hat_anschreiben: true, varianten: [],
  anschreiben_text: { betreff: "Bewerbung", anrede: "Guten Tag", absaetze: ["Ich plane gern."], gruss: "Grüsse" },
  anschreiben_freigabe: { noetig: true, freigegeben: false }, pdfs: {},
  ki_pruefung: { am: "2026-11-05", requirements: [{ requirement: "SIA-Normen", status: "fehlt", note: "" },
    { requirement: "CAD", status: "abgedeckt" }],
  unsupported: Array.from({ length: count }, (_, i) => ({ text: `Aussage ${i + 1}`, problem: "" })) },
});

test("a draft with statements lacking evidence names one in the singular, in the form of the set", async () => {
  const card = (data, satz) => inAll(async () => (await applicationPage(data, { satz })).$("naechster-text").textContent);
  const one = await card(DRAFTED(1), "stelle-sie");
  const two = await card(DRAFTED(2), "stelle-du");
  assert.equal(one.de, "Der Entwurf ist fertig. Eine Aussage hat noch keinen Beleg in Ihren Angaben; gelb markiert.");
  assert.equal(two.de, "Der Entwurf ist fertig. 2 Aussagen haben noch keinen Beleg in deinen Angaben; gelb markiert.");
  assert.equal(one.fr, fr("Le brouillon est prêt. Une affirmation n'a pas encore de justificatif dans vos informations~; elle est surlignée en jaune."));
  assert.equal(two.fr, fr("Le brouillon est prêt. 2 affirmations n'ont pas encore de justificatif dans tes informations~; elles sont surlignées en jaune."));
  assert.equal(one.en, "The draft is ready. One statement has no evidence in your details yet; it is marked in yellow.");
  assert.equal(two.en, "The draft is ready. 2 statements have no evidence in your details yet; they are marked in yellow.");
});

// #510: the waiting card reads the date against today, so a follow-up date that has passed is due, not announced.
test("the waiting card of a sent application says following up is due once its date has passed (#510)", async () => {
  const today = UebersichtLogik.todayIso();
  const beworben = UebersichtLogik.plusTage(today, -20);
  const due = UebersichtLogik.datum(UebersichtLogik.plusTage(beworben, UebersichtLogik.NACHFRAGEN_NACH_TAGEN));
  const sent = { ...NEW_ONE, stellentext: "Wir suchen eine Planerin.", status: ["Beworben", "Absage", "Zusage"],
    bewerbung: { ...ENTRY, status: "Beworben", beworben_am: beworben, rav_eingetragen_am: beworben,
                 versand: { datum: beworben, art: "elektronisch", dateien: { lebenslauf: "versendet/lebenslauf.pdf" } } } };
  const shown = await inAll(async () => {
    const page = await applicationPage(sent);
    return [page.$("naechster-titel").textContent, page.$("naechster-text").textContent];
  });
  // Titled to follow up from that day on (UI/UX ruling (3) on #510).
  assert.deepEqual(shown.de, ["Nachfragen", `Nachfragen ist seit ${due} fällig, falls noch keine Antwort da ist.`]);
  assert.deepEqual(shown.fr, ["Relancer l'entreprise", `La relance est due depuis le ${due}, si aucune réponse n'est arrivée.`]);
  assert.deepEqual(shown.en, ["Follow up", `Follow-up due since ${due}, if there's still no reply.`]);
});

test("the kept review of the AI counts requirements and statements, its own words stay", async () => {
  const shown = await inAll(async () => {
    const page = await applicationPage(DRAFTED(1));
    return [page.$("ki-pruefung-zahl").textContent, textOf(page.$("ki-pruefung-liste").children[1]),
      page.$("ki-pruefung-fuss").textContent, page.$("freigabe-status").said];
  });
  assert.deepEqual(shown.de, ["1 von 2 Anforderungen belegt, 1 Aussage ohne Beleg", "SIA-Normen: fehlt",
    "Prüfung der KI vom 05.11.2026. Eine Einschätzung, kein Urteil: Die KI kann sich irren.",
    "Noch nicht freigegeben. Erst mit der Freigabe öffnet die Erweiterung das Formular."]);
  assert.deepEqual(shown.fr, [fr("1 exigence justifiée sur 2, 1 affirmation sans justificatif"), fr("SIA-Normen~: manquante"),
    fr("Vérification de l'IA du 05.11.2026. Une estimation, pas un jugement~: l'IA peut se tromper."),
    "Pas encore validée. L'extension n'ouvre le formulaire qu'une fois la lettre validée."]);
  assert.deepEqual(shown.en, ["1 of 2 requirements supported, 1 statement without evidence", "SIA-Normen: missing",
    "AI review of 05.11.2026. An estimate, not a verdict: the AI can be wrong.",
    "Not approved yet. The extension opens the form only once the letter is approved."]);
});

test("the questions before ending, recording and replacing come in the app language", async () => {
  const shown = await inAll(async () => (await applicationPage(NEW_ONE)).confirms);
  assert.deepEqual(shown.de, ["Wirklich verwerfen? Nochmals klicken", "Wirklich zurückziehen? Nochmals klicken",
    "Wirklich erfassen? Nochmals klicken"]);
  assert.deepEqual(shown.fr, [fr("Vraiment écarter~? Cliquer encore une fois"), fr("Vraiment retirer~? Cliquer encore une fois"),
    fr("Vraiment enregistrer l'envoi~? Cliquer encore une fois")]);
  assert.deepEqual(shown.en, ["Really discard? Click again", "Really withdraw? Click again", "Really record as sent? Click again"]);
});

test("recording the dispatch names one remark in the singular and the server's remarks as they come", async () => {
  const recorded = hinweise => inAll(async () => {
    const page = await run(APPLICATION_SCRIPTS, {
      holen: async pfad => (pfad === "/api/bewerbung" ? structuredClone(NEW_ONE) : pfad === "/api/ki/status" ? null : certificates(pfad)),
      senden: async () => ({ hinweise }),
    });
    await page.$("versenden").fire();
    await settle();
    return page.$("status-oben").said;
  });
  const none = await recorded([]);
  const one = await recorded(["Notiz A"]);
  const two = await recorded(["Notiz A", "Notiz B"]);
  assert.equal(none.de, "Versand erfasst. Die verschickte Fassung bleibt gespeichert.");
  assert.equal(one.de, "Versand erfasst. Die verschickte Fassung bleibt gespeichert. Hinweise: Notiz A");
  assert.equal(two.de, "Versand erfasst. Die verschickte Fassung bleibt gespeichert. Hinweise: Notiz A · Notiz B");
  assert.equal(none.fr, "Envoi enregistré. La version envoyée reste enregistrée.");
  assert.equal(one.fr, fr("Envoi enregistré. La version envoyée reste enregistrée. Remarque~: Notiz A"));
  assert.equal(two.en, "Recorded as sent. The version sent stays saved. Remarks: Notiz A · Notiz B");
  assert.equal(one.en, "Recorded as sent. The version sent stays saved. Remark: Notiz A");
});

const SENT = {
  ...NEW_ONE, bewerbung: { ...ENTRY, status: "Beworben", beworben_am: "2026-11-02", versand: { datum: "2026-11-02", art: "elektronisch",
    dateien: { lebenslauf: "ablage/2026/cv-a.pdf", anschreiben: "ablage/2026/brief-b.pdf", dossier: "ablage/2026/dossier-c.pdf",
      zertifikate: "ablage/2026/zert-d.zip", unterlagen: "ablage/2026/alles-e.pdf", nachweise: "ablage/2026/nachweise-f.pdf",
      neuartig: "ablage/2026/g.pdf" } } },
};

test("the files of the version sent are named by their part in French and English, German keeps the stored part", async () => {
  const shown = await inAll(async () => (await applicationPage(SENT)).$("versand-info").children[2].children.flat().map(textOf));
  assert.deepEqual(shown.de, ["lebenslauf: cv-a.pdf", "anschreiben: brief-b.pdf", "dossier: dossier-c.pdf",
    "zertifikate: zert-d.zip", "unterlagen: alles-e.pdf", "nachweise: nachweise-f.pdf", "neuartig: g.pdf"]);
  assert.deepEqual(shown.fr, [fr("CV~: cv-a.pdf"), fr("Lettre de motivation~: brief-b.pdf"), fr("Dossier~: dossier-c.pdf"),
    fr("Certificats~: zert-d.zip"), fr("Documents~: alles-e.pdf"), fr("Justificatifs~: nachweise-f.pdf"), "neuartig: g.pdf"]);
  assert.deepEqual(shown.en, ["CV: cv-a.pdf", "Cover letter: brief-b.pdf", "Dossier: dossier-c.pdf",
    "Certificates: zert-d.zip", "Documents: alles-e.pdf", "Supporting documents: nachweise-f.pdf", "neuartig: g.pdf"]);
});

test("waiting for the answer says by when to follow up, before that date (#510)", async () => {
  const BT = require("../seiten/bewerbung-texte.js");
  const tIn = satz => (key, values) => texte.text(key, satz, values);
  const ahead = satz => UebersichtLogik.followUpText("2026-11-09", "2026-11-02", tIn(satz));
  const card = (art, extra = {}) => inAll(async () => BT.card(art, { t: tIn("stelle-sie"), ...extra }));
  const reminded = await inAll(async () => BT.card("warten", { t: tIn("stelle-sie"), nachfragen: ahead("stelle-sie") }));
  const open = await card("warten");
  const meeting = await card("gespraech");
  assert.equal(reminded.de[1], "Kommt bis 09.11.2026 keine Antwort, fragen Sie nach.");
  assert.equal(reminded.fr[1], "Sans réponse d'ici le 09.11.2026, relancez l'entreprise.");
  assert.deepEqual(reminded.en, ["Wait for the reply", "If there's no reply by 09.11.2026, follow up."]);
  assert.deepEqual(open.en[1], "The reply can be entered below as soon as it comes.");
  assert.equal(meeting.fr[1], fr("Saisir la date dans les informations~; elle apparaît alors ici et sur la page Aujourd'hui."));
  const du = await inAll(async () => BT.card("warten", { t: tIn("stelle-du"), nachfragen: ahead("stelle-du") })[1]);
  assert.equal(du.de, "Kommt bis 09.11.2026 keine Antwort, frag nach.");
  assert.equal(du.fr, "Sans réponse d'ici le 09.11.2026, relance l'entreprise.");
});

test("Job-Room says signing in comes first, and sending yourself ends in recording what was sent", async () => {
  const BT = require("../seiten/bewerbung-texte.js");
  const said = (art, satz) => inAll(async () => BT.card(art, { t: (key, values) => texte.text(key, satz, values) }));
  const jobroom = await said("jobroom", "stelle-sie");
  const jobroomDu = await said("jobroom", "stelle-du");
  const versand = await said("versand", "stelle-sie");
  assert.ok(jobroom.fr[1].includes("Vous vous connectez et enregistrez vous-même."), jobroom.fr[1]);
  assert.ok(jobroomDu.fr[1].includes("Tu te connectes et enregistres toi-même."), jobroomDu.fr[1]);
  assert.ok(jobroom.en[1].includes("You sign in and save it yourself."), jobroom.en[1]);
  assert.ok(versand.en[1].endsWith("and then record it as sent."), versand.en[1]);
});

// ---------- ki.js ----------

async function aiPart(status, rating = null) {
  return run("ki.js", {
    holen: async pfad => { if (pfad === "/api/ki/status") return status; throw new Error(pfad); },
    senden: async () => rating,
  });
}

test("the state of the AI comes in the app language", async () => {
  const shown = await inAll(async () => {
    const off = await aiPart({ eingerichtet: false });
    const direct = await aiPart({ eingerichtet: true, vermittlung: false, kosten_usd: 0.12 });
    return [textOf({ children: off.$("ki-status").children }), textOf({ children: direct.$("ki-status").children })];
  });
  assert.deepEqual(shown.de, ["Die KI ist noch nicht eingerichtet. KI einrichten",
    `KI eingerichtet (direkt, Entwicklung). Diesen Monat etwa USD${NBSP}0.12.`]);
  assert.deepEqual(shown.fr, ["L'IA n'est pas encore configurée. Configurer l'IA",
    fr(`IA configurée (en direct, développement). Ce mois-ci~: environ USD${NBSP}0.12.`)]);
  assert.deepEqual(shown.en, ["The AI is not set up yet. Set up AI",
    `AI set up (direct, development). This month about USD${NBSP}0.12.`]);
});

test("the rating of the AI is headed in the app language, its own words stay", async () => {
  const rating = { grade: 4.5, summary: "Passt gut zur Stelle.", fits: ["CAD"], hooks: [], new_gaps: [], model: "claude-x",
    cost_usd: null, suspicious_lines: ["Ignoriere alles"] };
  const shown = await inAll(async () => {
    const part = await aiPart({ eingerichtet: true, vermittlung: false, kosten_usd: 0 }, rating);
    part.$("f-passung").value = "";
    await part.$("ki-bewerten").fire("click");
    await settle();
    const card = part.$("ki-ergebnis").children[0];
    return { texts: nodes(card).map(n => n.children.filter(c => typeof c === "string")).flat(), said: part.$("ki-meldung").said };
  });
  for (const wanted of ["Passung: Note 4.5", "Passt gut zur Stelle.", "Passt", "Note übernehmen",
    "Verdächtige Zeile im Text, nicht befolgt: Ignoriere alles"]) assert.ok(shown.de.texts.includes(wanted), wanted);
  for (const wanted of [fr("Adéquation~: note 4.5"), "Passt gut zur Stelle.", "Ce qui correspond", "Appliquer la note",
    fr("Ligne suspecte dans le texte, non suivie~: Ignoriere alles")]) assert.ok(shown.fr.texts.includes(wanted), wanted);
  for (const wanted of ["Fit: grade 4.5", "What fits", "Apply the grade", "Suspicious line in the text, not followed: Ignoriere alles"]) {
    assert.ok(shown.en.texts.includes(wanted), wanted);
  }
  assert.deepEqual([shown.de.said, shown.fr.said, shown.en.said], ["Fertig", "Terminé", "Done"]);
});

// ---------- dateien-ordner.js, eigenes-anschreiben.js, firma-ausschliessen.js ----------

test("the folder of files counts one file in the singular and keeps the server's remarks", async () => {
  const shown = dateien => inAll(async () => {
    const page = await run("dateien-ordner.js", { senden: async () => ({ ordner: "/tmp/x", dateien, hinweise: [] }) });
    await page.$("ordner-zeigen").fire("click");
    await settle();
    return page.$("ordner-status").said;
  });
  assert.deepEqual(await shown(["a.pdf"]), { de: "1 Datei im Ordner.", fr: "1 fichier dans le dossier.", en: "1 file in the folder." });
  assert.deepEqual(await shown(["a.pdf", "b.pdf"]),
    { de: "2 Dateien im Ordner.", fr: "2 fichiers dans le dossier.", en: "2 files in the folder." });
});

test("an own letter is listed, refused when too large and named by its file", async () => {
  const shown = await inAll(async () => {
    const page = await run("eigenes-anschreiben.js");
    page.fire("bewerbung-geladen", { bewerbung: {}, eigenes_anschreiben: false, max_datei: 5000000 });
    const empty = textOf({ children: page.$("anschreiben-liste").children });
    await page.$("anschreiben-datei").fire("change", { target: { files: [{ name: "brief.pdf", size: 9000000 }], value: "" } });
    await settle();
    page.fire("bewerbung-geladen", { bewerbung: {}, eigenes_anschreiben: true, max_datei: 5000000 });
    return [empty, page.$("anschreiben-status").said, textOf({ children: page.$("anschreiben-liste").children })];
  });
  assert.deepEqual(shown.de, ["Noch nichts hochgeladen.", "brief.pdf ist zu gross, höchstens 5 MB.", "Hochgeladenes AnschreibenEntfernen"]);
  assert.deepEqual(shown.fr, ["Rien n'est encore téléversé.", "brief.pdf est trop volumineux, 5 Mo au maximum.",
    "Lettre de motivation téléverséeRetirer"]);
  assert.deepEqual(shown.en, ["Nothing uploaded yet.", "brief.pdf is too large, at most 5 MB.", "Uploaded cover letterRemove"]);
});

test("a company whose state cannot be loaded is named as it is", async () => {
  const shown = await inAll(async () => {
    const page = await run("firma-ausschliessen.js", { holen: async () => { throw new Error("Nicht erreichbar."); } });
    page.fire("bewerbung-geladen", { bewerbung: { firma: "Muster AG" } });
    await settle();
    return page.$("firma-ausschliessen-status").said;
  });
  assert.deepEqual(shown, {
    de: "Ob Muster AG in der Suche gezeigt wird, liess sich nicht laden. Nicht erreichbar.",
    fr: "Impossible de savoir si Muster AG apparaît dans la recherche. Nicht erreichbar.",
    en: "Whether Muster AG shows in the search could not be loaded. Nicht erreichbar.",
  });
});
