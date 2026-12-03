// The popup's words for «App öffnen» (#409, G130; steps 7–11 of «Sichtbare Schritte» in
// docs/design/erweiterung-lokal.md) in the app's languages. The language is the one the app last named; before any
// app answered, the browser's. No DOM; tested in tests/app-start.test.mjs.

export const LANGUAGES = ['de', 'fr', 'en'];
const BROWSER_NAMES = { chrome: 'Chrome', edge: 'Edge' }; // product names, the same in every language
// French puts a no-break space inside its quotes; written as a char code so no file holds the raw character
const NB = String.fromCharCode(0xa0);

const WORDS = {
  de: {
    checking: 'wird geprüft …',
    connected: 'verbunden',
    notConnected: 'nicht verbunden',
    closedTitle: 'Die App ist nicht geöffnet',
    openButton: 'App öffnen',
    unpairedTitle: 'Noch nicht mit der App verbunden',
    unpairedText: 'Die App ist offen, die Erweiterung aber noch nicht mit ihr verbunden.',
    connectButton: 'Verbinden',
    browserAsks: '{browser} fragt dann, ob es den Bewerbungsbegleiter öffnen darf. Bitte erlauben.',
    alwaysAllow: 'Mit dem Häkchen bei «… immer erlauben» fragt {browser} künftig nicht mehr. Die Erweiterung heisst dort «chrome-extension://…».',
    waiting: 'Die App wird geöffnet …',
    silent: 'Die App hat sich nicht gemeldet.',
    win: 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Startmenü.',
    mac: 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Dock oder den Ordner Programme.',
    linux: 'Bitte den Bewerbungsbegleiter selbst öffnen, etwa über das Anwendungsmenü.',
  },
  fr: {
    checking: 'vérification…',
    connected: 'connectée',
    notConnected: 'non connectée',
    closedTitle: "L'app n'est pas ouverte",
    openButton: "Ouvrir l'app",
    unpairedTitle: "Pas encore connectée à l'app",
    unpairedText: "L'app est ouverte, mais l'extension n'y est pas encore connectée.",
    connectButton: 'Connecter',
    browserAsks: "{browser} demande ensuite s'il peut ouvrir Bewerbungsbegleiter. Merci d'autoriser.",
    alwaysAllow: `Avec la case «${NB}Toujours autoriser…${NB}», {browser} ne demandera plus. L'extension y figure sous «${NB}chrome-extension://…${NB}».`,
    waiting: "Ouverture de l'app…",
    silent: "L'app ne s'est pas manifestée.",
    win: "Merci d'ouvrir Bewerbungsbegleiter directement, par exemple depuis le menu Démarrer.",
    mac: "Merci d'ouvrir Bewerbungsbegleiter directement, par exemple depuis le Dock ou le dossier Applications.",
    linux: "Merci d'ouvrir Bewerbungsbegleiter directement, par exemple depuis le menu des applications.",
  },
  en: {
    checking: 'checking…',
    connected: 'connected',
    notConnected: 'not connected',
    closedTitle: 'The app is not open',
    openButton: 'Open the app',
    unpairedTitle: 'Not connected to the app yet',
    unpairedText: 'The app is open, but the extension is not connected to it yet.',
    connectButton: 'Connect',
    browserAsks: '{browser} then asks whether it may open Bewerbungsbegleiter. Please allow it.',
    alwaysAllow: 'With the box “Always allow…” ticked, {browser} stops asking. The extension is named “chrome-extension://…” there.',
    waiting: 'Opening the app…',
    silent: 'The app did not respond.',
    win: 'Please open Bewerbungsbegleiter yourself, for example from the Start menu.',
    mac: 'Please open Bewerbungsbegleiter yourself, for example from the Dock or the Applications folder.',
    linux: 'Please open Bewerbungsbegleiter yourself, for example from the applications menu.',
  },
};

/** The app's language when it named one, else the browser's when the app has it, else German. */
export function popupLanguage(appLanguage, browserLanguage = '') {
  if (LANGUAGES.includes(appLanguage)) return appLanguage;
  const browser = String(browserLanguage || '').slice(0, 2).toLowerCase();
  return LANGUAGES.includes(browser) ? browser : 'de';
}

export function browserLabel(browser) {
  return BROWSER_NAMES[browser] || BROWSER_NAMES.chrome;
}

/** The words of the start in this language, with the browser's name filled in. */
export function startWords(language, browser) {
  const words = WORDS[language] || WORDS.de;
  const name = browserLabel(browser);
  return Object.fromEntries(Object.entries(words).map(([key, text]) => [key, text.replace('{browser}', name)]));
}

/** How to open the app by hand on this system (chrome.runtime.getPlatformInfo().os); Linux for the rest. */
export function systemHint(words, os) {
  if (os === 'win') return words.win;
  if (os === 'mac') return words.mac;
  return words.linux;
}
