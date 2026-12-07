// The words of the bars in French (#96), the same parts as the German ones in bar-text.js: vous with Sie, tu with du,
// as the app's French catalog speaks. A no-break space goes before «:», «;» and «?» and inside « », and French
// agrees in number with 0 and 1 in the singular. No DOM; tested in tests/page-languages.test.mjs.

import { dayOf, isDu } from './text-set.js';

const NBSP = String.fromCharCode(0xa0); // a char code, so no file holds the raw character
const pick = (set, vous, tu) => (isDu(set) ? tu : vous);
const count = (n, one, many) => `${n} ${n < 2 ? one : many}`;
const quoted = (text) => `«${NBSP}${text}${NBSP}»`;

const yoursToSend = (set) => pick(set, "L'envoi reste entre vos mains.", "L'envoi reste entre tes mains.");

function filledTitle(merged) {
  const fromAi = [];
  if (merged.entwuerfe) fromAi.push(count(merged.entwuerfe, "brouillon de l'IA", "brouillons de l'IA"));
  if (merged.kiDateien) fromAi.push(`${count(merged.kiDateien, 'fichier attribué', 'fichiers attribués')} par l'IA`);
  const first = `${count(merged.gefuellt, 'champ rempli', 'champs remplis')}${fromAi.length ? `, dont ${fromAi.join(' et ')}` : ''}.`;
  const open = [`${merged.offen} à compléter`];
  if (merged.einwilligungen) open.push(`${count(merged.einwilligungen, 'case', 'cases')} de consentement à vérifier soi-même`);
  if (merged.ki) open.push("l'IA examine les champs à compléter");
  return `${first} ${open.join(', ')}.`;
}

const loginBar = (set) => ({
  titel: 'Ici, il faut se connecter ou créer un compte.',
  text: pick(set, "C'est à vous de le faire. Ensuite, le remplissage reprend.", "C'est à toi de le faire. Ensuite, le remplissage reprend."),
});

const noFormBar = (set) => ({
  titel: 'Aucun formulaire trouvé ici.',
  text: `${pick(set, 'Ouvrez le formulaire vous-même', 'Ouvre le formulaire toi-même')}, il sera alors rempli. Déjà envoyé${NBSP}? Alors ${quoted(`Envoyée${NBSP}? Oui`)}.`,
});

function newAddressBar(set, entry, host) {
  const names = [entry.firma, entry.stelle].filter(Boolean).join(', ');
  return {
    titel: `Formulaire de candidature détecté${names ? `${NBSP}: ${names}` : ''}.`,
    text: `Nouvelle adresse${NBSP}: ${host}. L'extension remplit ce qu'elle connaît. ${yoursToSend(set)}`,
  };
}

const folderText = (set) => `Le navigateur ouvre la boîte de dialogue de fichiers. ${pick(set, 'Choisissez-y', 'Choisis-y')} ce dossier${NBSP}:`;

function sentBar(set, rav, now = new Date(), notes = []) {
  const next = rav ? `Prochaine étape${NBSP}: saisir dans Job-Room.`
    : `Prochaine étape${NBSP}: attendre la réponse. L'app ${pick(set, 'vous', 'te')} rappelle de relancer l'entreprise.`;
  return {
    titel: `Consigné${NBSP}: candidature envoyée le ${dayOf(now)}. La version envoyée se trouve dans l'app.`,
    text: [next, ...notes].join(' '),
  };
}

const stoppedBar = () => ({ titel: 'Remplissage arrêté.', text: 'Les valeurs saisies restent dans le formulaire.' });

const aiLimit = (set) => `Pour cet onglet, la limite des requêtes à l'IA est atteinte. Les autres champs restent à remplir par ${pick(set, 'vous', 'toi')}.`;

function ravEntryBar(set, position, total, entry) {
  const day = entry.beworben_am ? `, ${dayOf(new Date(`${entry.beworben_am}T12:00:00`))}` : '';
  return {
    titel: `Entrée ${position} sur ${total}${NBSP}: ${entry.firma}, ${entry.stelle}${day}.`,
    text: pick(set, `Vérifiez l'entrée. Vous vous connectez et enregistrez vous-même${NBSP}; c'est ainsi qu'elle part à l'ORP.`,
      `Vérifie l'entrée. Tu te connectes et enregistres toi-même${NBSP}; c'est ainsi qu'elle part à l'ORP.`),
  };
}

function watchingBar(set, portal) {
  return {
    titel: `Recherche en cours${NBSP}: ${portal}.`,
    text: `Cet onglet est utilisé par la recherche. Merci de ne cliquer sur rien et de ne pas le fermer, sinon elle s'arrête. ${pick(set, 'Vous pouvez', 'Tu peux')} continuer dans un autre onglet.`,
  };
}

const UI = Object.freeze({
  sprache: 'fr',
  knoepfe: Object.freeze({
    hier: 'Remplir ici', nicht_hier: 'Pas ici', ordner: 'Afficher les fichiers dans un dossier', abgeschickt: `Envoyée${NBSP}? Oui`,
    stoppen: 'Arrêter de remplir', suche_abbrechen: 'Annuler la recherche', rav_ja: `Saisie${NBSP}? Oui`, rav_ueberspringen: 'Passer',
    rav_stoppen: 'Terminer', rav_formular: 'Vers le formulaire',
  }),
  legende: Object.freeze(['rempli', 'à compléter', 'à confirmer soi-même', "brouillon de l'IA, à vérifier"]),
  kopieren: 'Copier le chemin du dossier',
  kopiert: 'Copié',
  vonHand: 'Merci de le sélectionner à la main',
  pfadText: `Le navigateur ouvre la boîte de dialogue de fichiers. Y choisir ce dossier${NBSP}:`,
  imDialog: `Ou glisser les fichiers de là dans le formulaire. Dans la boîte de dialogue de fichiers, cela aide aussi${NBSP}: sur Mac ⇧⌘G et coller le chemin, sous Windows coller le chemin dans le champ ${quoted('Nom du fichier')}.`,
  nachOben: 'Barre vers le haut',
  nachUnten: 'Barre vers le bas',
  schliessen: 'Fermer la barre',
});

const RAV = Object.freeze({
  waiting: "En attente du formulaire des recherches d'emploi…",
  noFormTitle: "Aucun formulaire pour les recherches d'emploi.",
  noForm: `Se connecter à Job-Room si nécessaire, puis appuyer sur ${quoted('Vers le formulaire')}. S'il n'apparaît toujours pas, Job-Room a changé${NBSP}: merci de saisir à la main.`,
  changed: "Le formulaire de Job-Room n'a pas l'aspect attendu, rien n'a donc été rempli. Merci de saisir à la main et d'enregistrer soi-même, ou de passer.",
  notRecorded: `L'entrée est enregistrée dans Job-Room, mais pas notée dans l'app${NBSP}:`,
  failed: (firma, reason) => `${firma}${NBSP}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`, // lower case after a colon
  noted: (firma) => `Noté${NBSP}: ${firma}.`,
  skipped: (firma) => `Passé${NBSP}: ${firma}.`,
  next: (firma) => `Suite avec ${firma}…`,
  done: (entered, skipped) => ({
    titel: `Terminé${NBSP}: ${count(entered, 'saisie', 'saisies')}, ${count(skipped, 'passée', 'passées')}.`,
    text: "L'aperçu dans l'app le montre.",
  }),
});

export const FRENCH = Object.freeze({
  yoursToSend, filledTitle, loginBar, noFormBar, newAddressBar, folderText, sentBar, stoppedBar, aiLimit, ravEntryBar,
  watchingBar, ui: UI, rav: RAV,
});
