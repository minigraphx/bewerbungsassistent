// Words of the bar in a tab (design: Erweiterung-Leisten, MIN-369): a bold first line (titel) and a second line (text),
// with Sie or du as in the app. No DOM; used by lib/apply.js, lib/rav.js and the service worker, tested in the tests of those.
// These are the German words; barText gives those of the app's language (#96), French and English in their own files.

import { dayOf, isDu } from './text-set.js';
import { FRENCH } from './bar-text-fr.js';
import { ENGLISH } from './bar-text-en.js';

const pick = (set, sie, du) => (isDu(set) ? du : sie);

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

export const yoursToSend = (set) => pick(set, 'Abschicken bleibt bei Ihnen.', 'Abschicken bleibt bei dir.');

/** „5 Felder ausgefüllt, davon 1 Entwurf der KI. 3 offen, 1 Einwilligung bitte selbst prüfen.“ */
export function filledTitle(merged) {
  const fromAi = [];
  if (merged.entwuerfe) fromAi.push(plural(merged.entwuerfe, 'Entwurf der KI', 'Entwürfe der KI'));
  if (merged.kiDateien) fromAi.push(`${plural(merged.kiDateien, 'Datei', 'Dateien')} von der KI zugeordnet`);
  const first = `${plural(merged.gefuellt, 'Feld', 'Felder')} ausgefüllt${fromAi.length ? `, davon ${fromAi.join(' und ')}` : ''}.`;
  const open = [`${merged.offen} offen`];
  if (merged.einwilligungen) open.push(`${plural(merged.einwilligungen, 'Einwilligung', 'Einwilligungen')} bitte selbst prüfen`);
  if (merged.ki) open.push('die KI sieht sich offene Felder an');
  return `${first} ${open.join(', ')}.`;
}

export const loginBar = (set) => ({
  titel: 'Hier braucht es eine Anmeldung oder ein Konto.',
  text: pick(set, 'Das bleibt bei Ihnen. Danach geht das Ausfüllen weiter.', 'Das bleibt bei dir. Danach geht das Ausfüllen weiter.'),
});

export const noFormBar = (set) => ({
  titel: 'Hier ist kein Formular zu finden.',
  text: pick(set, 'Öffnen Sie das Formular selbst, es wird dann ausgefüllt. Schon abgeschickt? Dann «Abgeschickt? Ja».',
    'Öffne das Formular selbst, es wird dann ausgefüllt. Schon abgeschickt? Dann «Abgeschickt? Ja».'),
});

/** A new address in the tab: the person decides whether to fill here. */
export function newAddressBar(set, entry, host) {
  const names = [entry.firma, entry.stelle].filter(Boolean).join(', ');
  return {
    titel: `Bewerbungsformular erkannt${names ? `: ${names}` : ''}.`,
    text: `Neue Adresse: ${host}. Die Erweiterung füllt aus, was sie weiss. ${yoursToSend(set)}`,
  };
}

/** The folder for the file dialog: the browser does not let the extension choose files. */
export function folderText(set) {
  return pick(set, 'Den Dateidialog öffnet der Browser. Wählen Sie dort diesen Ordner:', 'Den Dateidialog öffnet der Browser. Wähle dort diesen Ordner:');
}

/** After „Abgeschickt? Ja“: what is recorded and the next step, the Job-Room only with RAV. */
export function sentBar(set, rav, now = new Date(), notes = []) {
  const next = rav ? 'Nächster Schritt: im Job-Room eintragen.'
    : `Nächster Schritt: Antwort abwarten. Die App erinnert ${pick(set, 'Sie', 'dich')} ans Nachfragen.`;
  return {
    titel: `Festgehalten: beworben am ${dayOf(now)}. Die abgeschickte Fassung liegt in der App.`,
    text: [next, ...notes].join(' '),
  };
}

export const stoppedBar = () => ({ titel: 'Ausfüllen beendet.', text: 'Die eingetragenen Werte bleiben im Formular.' });

export const aiLimit = (set) => pick(set, 'Für diesen Tab ist die Grenze der KI-Anfragen erreicht. Weitere Felder bleiben bei Ihnen.',
  'Für diesen Tab ist die Grenze der KI-Anfragen erreicht. Weitere Felder bleiben bei dir.');

/** Job-Room: one entry after the other. */
export function ravEntryBar(set, position, total, entry) {
  const day = entry.beworben_am ? `, ${dayOf(new Date(`${entry.beworben_am}T12:00:00`))}` : '';
  return {
    titel: `Eintrag ${position} von ${total}: ${entry.firma}, ${entry.stelle}${day}.`,
    text: pick(set, 'Prüfen Sie den Eintrag. Anmelden und speichern machen Sie selbst; damit geht er ans RAV.',
      'Prüfe den Eintrag. Anmelden und speichern machst du selbst; damit geht er ans RAV.'),
  };
}

/** The visible tab of a search (MIN-370). */
export function watchingBar(set, portal) {
  return {
    titel: `Suche läuft: ${portal}.`,
    text: pick(set, 'Dieser Tab gehört gerade der Suche. Bitte nichts anklicken und nicht schliessen, sonst endet sie. Sie können in einem anderen Tab weiterarbeiten.',
      'Dieser Tab gehört gerade der Suche. Bitte nichts anklicken und nicht schliessen, sonst endet sie. Du kannst in einem anderen Tab weiterarbeiten.'),
  };
}

/** The words of the bar's own buttons and lines (form/bar.js keeps them as its German fallback, word for word). */
const UI = Object.freeze({
  sprache: 'de',
  knoepfe: Object.freeze({
    hier: 'Hier ausfüllen', nicht_hier: 'Nicht hier', ordner: 'Dateien im Ordner zeigen', abgeschickt: 'Abgeschickt? Ja',
    stoppen: 'Nicht mehr ausfüllen', suche_abbrechen: 'Suche abbrechen', rav_ja: 'Eingetragen? Ja', rav_ueberspringen: 'Überspringen',
    rav_stoppen: 'Beenden', rav_formular: 'Zum Formular',
  }),
  legende: Object.freeze(['ausgefüllt', 'offen', 'selbst bestätigen', 'Entwurf der KI, bitte prüfen']),
  kopieren: 'Ordnerpfad kopieren',
  kopiert: 'Kopiert',
  vonHand: 'Bitte von Hand markieren',
  pfadText: 'Den Dateidialog öffnet der Browser. Dort diesen Ordner wählen:',
  imDialog: 'Oder die Dateien von dort ins Formular ziehen. Im Dateidialog hilft auch: Mac ⇧⌘G und Pfad einfügen, Windows Pfad ins Feld „Dateiname“.',
  nachOben: 'Leiste nach oben',
  nachUnten: 'Leiste nach unten',
  schliessen: 'Leiste schliessen',
});

/** The run that enters applications in Job-Room (lib/rav.js). */
const RAV = Object.freeze({
  waiting: 'Warte auf das Formular der Arbeitsbemühungen …',
  noFormTitle: 'Kein Formular für die Arbeitsbemühungen.',
  noForm: 'Bitte bei Job-Room anmelden, falls nötig, und danach „Zum Formular“ drücken. Erscheint es auch dann nicht, hat sich der Job-Room geändert: bitte von Hand eintragen.',
  changed: 'Das Formular im Job-Room sieht anders aus als erwartet, darum wurde nichts ausgefüllt. Bitte von Hand eintragen und selbst speichern, oder überspringen.',
  notRecorded: 'Der Eintrag ist im Job-Room gespeichert, aber in der App nicht vermerkt:',
  failed: (firma, reason) => `${firma}: ${reason}`,
  noted: (firma) => `Vermerkt: ${firma}.`,
  skipped: (firma) => `Übersprungen: ${firma}.`,
  next: (firma) => `Weiter mit ${firma} …`,
  done: (entered, skipped) => ({ titel: `Fertig: ${entered} eingetragen, ${skipped} übersprungen.`, text: 'Die Übersicht in der App zeigt es.' }),
});

const GERMAN = Object.freeze({
  yoursToSend, filledTitle, loginBar, noFormBar, newAddressBar, folderText, sentBar, stoppedBar, aiLimit, ravEntryBar,
  watchingBar, ui: UI, rav: RAV,
});
const LANGUAGES = Object.freeze({ de: GERMAN, fr: FRENCH, en: ENGLISH });

/** The words of the bars in the app's language; German for any other or none. */
export function barText(language) {
  return Object.hasOwn(LANGUAGES, language || '') ? LANGUAGES[language] : GERMAN;
}
