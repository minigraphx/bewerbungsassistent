// Notes and error messages in the app's language (#96). The scripts in a page and the service worker write them in
// German; the German text is the key, as in the app's catalog, and {name} stands for a value. Translated where the
// words leave the service worker: in a bar of a tab, and in the answer to the app, the popup or a page of the
// extension. A text the app wrote is in its language already and finds no key. Tested in tests/page-text.test.mjs.

import { barText } from './bar-text.js';

const NBSP = String.fromCharCode(0xa0); // a char code, so no file holds the raw character
const quoted = (text) => `«${NBSP}${text}${NBSP}»`;
// A value with this name is a reason, so it is looked up as well. In French a reason after a colon starts in lower
// case (UI/UX, #96), but only a sentence of this list: a reason the app wrote keeps its letters («PDF introuvable»,
// «Claude …»), and so does a first word with capitals inside or a name (verifier's second reject).
const REASON = 'fehler';
const ORDINARY_FIRST_WORD = /^\p{Lu}[\p{Ll}'’]*(?=[\s,.:;!?]|$)/u;
const NAMES = new Set(['Claude', 'Anthropic', 'Bewerbungsbegleiter']);
function reasonIn(text, language) {
  const translated = translatePage(text, language);
  if (language !== 'fr' || translated === text) return translated;
  const first = translated.match(ORDINARY_FIRST_WORD);
  return first && !NAMES.has(first[0]) ? translated.charAt(0).toLowerCase() + translated.slice(1) : translated;
}

export const PAGE_TEXTS = Object.freeze({
  // Notes of the scripts in a form and in Job-Room
  'PLZ / Ort bitte aus der Liste wählen.': { fr: `NPA / localité${NBSP}: merci de choisir dans la liste.`, en: 'Postcode / town: please choose from the list.' },
  'Für diese Art von Bewerbung gehört die Adresse der Firma dazu: bitte ergänzen.': {
    fr: `Pour ce type de candidature, l'adresse de l'entreprise est nécessaire${NBSP}: merci de la compléter.`,
    en: "This kind of application needs the company's address: please add it.",
  },
  'Für eine elektronische Bewerbung braucht es E-Mail oder Link: bitte ergänzen.': {
    fr: `Une candidature électronique demande un e-mail ou un lien${NBSP}: merci de compléter.`,
    en: 'An electronic application needs an email or a link: please add one.',
  },
  'Pensum bitte selbst wählen.': { fr: "Merci de choisir le taux d'activité soi-même.", en: 'Please choose the workload yourself.' },
  'Falls nach dem Absagegrund gefragt wird: bitte selbst wählen.': {
    fr: `Si le motif du refus est demandé${NBSP}: merci de le choisir soi-même.`, en: 'If the reason for the rejection is asked: please choose it yourself.',
  },
  '„{name}“ passt nicht in dieses Feld.': { fr: `${quoted('{name}')} ne convient pas à ce champ.`, en: '“{name}” does not fit this field.' },
  'Ein Feld für nur eine Datei: bitte selbst wählen.': { fr: `Un champ pour un seul fichier${NBSP}: merci de choisir soi-même.`, en: 'A field for one file only: please choose yourself.' },
  '„{name}“ ist {mb} MB gross. Manche Formulare nehmen weniger.': {
    fr: `${quoted('{name}')} fait {mb}${NBSP}Mo. Certains formulaires acceptent moins.`, en: '“{name}” is {mb} MB. Some forms take less.',
  },
  'Datei nicht hochgeladen: {fehler}': { fr: `Fichier non téléversé${NBSP}: {fehler}`, en: 'File not uploaded: {fehler}' },
  'KI-Hilfe: {fehler}': { fr: `Aide de l'IA${NBSP}: {fehler}`, en: 'AI help: {fehler}' },
  'Datei nicht erhalten': { fr: 'Fichier non reçu', en: 'File not received' },
  'Keine Antwort': { fr: 'Pas de réponse', en: 'No response' },
  // Error messages of the service worker
  'Die Datei ist zu gross.': { fr: 'Le fichier est trop volumineux.', en: 'The file is too large.' },
  'Die Felder fehlen.': { fr: 'Les champs manquent.', en: 'The fields are missing.' },
  'Dieser Tab gehört nicht mehr zum Bewerben.': { fr: 'Cet onglet ne fait plus partie de la candidature.', en: 'This tab is no longer part of the application.' },
  'Dieser Tab gehört nicht zum Bewerben.': { fr: 'Cet onglet ne fait pas partie de la candidature.', en: 'This tab is not part of the application.' },
  'Bitte in der App nochmals auf „Bewerben“ klicken.': {
    fr: `Merci de cliquer encore une fois sur ${quoted('Postuler')} dans l'app.`, en: 'Please click “Apply” in the app again.',
  },
  'Die Seite lädt nicht.': { fr: 'La page ne se charge pas.', en: 'The page does not load.' },
  'Die App läuft nicht.': { fr: "L'app ne tourne pas.", en: 'The app is not running.' },
  'Das Inserat fehlt.': { fr: "L'annonce manque.", en: 'The ad is missing.' },
  'Es läuft schon eine Prüfung bei kununu.': { fr: 'Une vérification sur kununu est déjà en cours.', en: 'A kununu check is already running.' },
  'Die Firma fehlt.': { fr: "L'entreprise manque.", en: 'The company is missing.' },
  'Der Firmenname fehlt.': { fr: "Le nom de l'entreprise manque.", en: 'The company name is missing.' },
  'Nur die App und das Popup dürfen die Suche starten.': {
    fr: "Seuls l'app et le popup de l'extension peuvent lancer la recherche.", en: "Only the app and the extension's popup may start the search.",
  },
  'Verbindung zur App unterbrochen.': { fr: "Connexion à l'app interrompue.", en: 'Connection to the app lost.' },
  'Fehler in der App': { fr: "Erreur dans l'app", en: 'Error in the app' },
  'Die App antwortet mit Fehler {code}.': { fr: "L'app répond avec l'erreur {code}.", en: 'The app answers with error {code}.' },
  'Anpassung für das Portal nicht geladen': { fr: 'Adaptation pour le portail non chargée', en: 'Adapter for the portal not loaded' },
  'Keine Antwort aus dem Tab': { fr: "Pas de réponse de l'onglet", en: 'No response from the tab' },
  'Während einer Suche holt die Erweiterung keine Inserate. Nach der Suche bitte nochmals „Alle prüfen“ drücken.': {
    fr: `Pendant une recherche, l'extension ne récupère pas d'annonces. Après la recherche, merci d'appuyer encore une fois sur ${quoted('Tout évaluer')}.`,
    en: 'During a search the extension does not fetch ads. After the search, please press “Rate all” again.',
  },
  'Es läuft schon ein Durchgang fürs RAV; der Tab ist jetzt vorn.': {
    fr: `Une saisie pour l'ORP est déjà en cours${NBSP}; son onglet est maintenant au premier plan.`, en: 'A run for the RAV is already going; its tab is now in front.',
  },
  'Bitte zuerst Bewerbungen ankreuzen.': { fr: "Merci de cocher d'abord des candidatures.", en: 'Please tick applications first.' },
  // What the native host answers when it cannot reach the app (desktop/native_host.py); the app's own messages come in
  // its language
  'Die App startet nicht. Bitte den Bewerbungsbegleiter von Hand öffnen.': {
    fr: "L'app ne démarre pas. Merci d'ouvrir Bewerbungsbegleiter à la main.", en: 'The app does not start. Please open Bewerbungsbegleiter yourself.',
  },
  'Die App antwortet nicht.': { fr: "L'app ne répond pas.", en: 'The app is not responding.' },
  'Unerwarteter Fehler in der App, Details im Protokoll.': {
    fr: "Erreur inattendue dans l'app, détails dans le journal.", en: 'Unexpected error in the app, details in the log.',
  },
  'Antwort zu gross': { fr: 'Réponse trop volumineuse', en: 'Response too large' },
  'Unbekannte Nachricht': { fr: 'Message inconnu', en: 'Unknown message' },
  'Die Anfrage hat eine unbekannte Form.': { fr: 'La requête a une forme inconnue.', en: 'The request has an unknown form.' },
  'Diese Anfrage ist für die Erweiterung nicht erlaubt.': {
    fr: "Cette requête n'est pas autorisée pour l'extension.", en: 'This request is not allowed for the extension.',
  },
});

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The keys with values, each as a pattern that finds the values in a German text. */
const TEMPLATES = Object.entries(PAGE_TEXTS).filter(([german]) => /\{\w+\}/.test(german)).map(([german, words]) => {
  const names = german.match(/\{\w+\}/g).map((name) => name.slice(1, -1));
  const pattern = new RegExp(`^${german.split(/\{\w+\}/).map(escape).join('(.+?)')}$`, 's');
  return { pattern, names, words };
});

/**
 * A note or an error message in `language` (fr, en); German, an unknown language and a text without a key stay as they are.
 * @param {string|undefined} text
 * @param {string|null|undefined} language
 * @returns {string|undefined}
 */
export function translatePage(text, language) {
  if (typeof text !== 'string' || (language !== 'fr' && language !== 'en')) return text;
  if (Object.hasOwn(PAGE_TEXTS, text)) return PAGE_TEXTS[text][language];
  for (const { pattern, names, words } of TEMPLATES) {
    const found = text.match(pattern);
    if (!found) continue;
    return names.reduce((result, name, index) => {
      const value = name === REASON ? reasonIn(found[index + 1], language) : found[index + 1];
      return result.replace(`{${name}}`, () => value);
    }, words[language]);
  }
  return text;
}

/**
 * A bar as it goes to the tab: its notes and error lines in the app's language, and the words of its own buttons.
 * @param {object} balken  see form/bar.js
 * @param {string|null|undefined} language
 */
export function forPage(balken, language) {
  const translated = Object.fromEntries(['titel', 'text'].filter((key) => key in balken).map((key) => [key, translatePage(balken[key], language)]));
  return {
    ...balken,
    ...translated,
    ...(Array.isArray(balken.hinweise) ? { hinweise: balken.hinweise.map((note) => translatePage(note, language)) } : {}),
    worte: barText(language).ui,
  };
}
