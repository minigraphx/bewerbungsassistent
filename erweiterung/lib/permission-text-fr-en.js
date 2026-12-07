// The page that asks for access to all pages in French and English (#96), the same parts as the German words in
// permission-text.js: vous with Sie and tu with du in French; English speaks the same to everyone. `duJob` is a job
// search with du, `du` one for an apprenticeship.

const NBSP = String.fromCharCode(0xa0); // a char code, so no file holds the raw character
const quoted = (text) => `«${NBSP}${text}${NBSP}»`;

const FRENCH_FORMS = {
  sie: {
    question: `L'extension peut-elle remplir des formulaires de candidature${NBSP}?`,
    text: "Les formulaires de candidature se trouvent sur les sites des entreprises, souvent dans des cadres intégrés. Pour pouvoir les remplir, l'extension a besoin, une seule fois, de votre autorisation pour tous les sites.",
    does: [`remplir des formulaires dans des onglets que vous ouvrez dans l'app avec ${quoted('Ouvrir le formulaire')}`, 'marquer les champs à compléter'],
    foot: "Ensuite, le navigateur la demande encore une fois lui-même. Vous pouvez retirer l'autorisation à tout moment dans les paramètres de l'extension.",
    refused: "Sans cette autorisation, l'extension ne remplit aucun formulaire. Postuler reste possible à la main.",
  },
  du: {
    question: `L'extension peut-elle remplir des formulaires de candidature${NBSP}?`,
    text: "Les formulaires de candidature se trouvent sur les sites des entreprises, souvent dans des cadres intégrés. Pour pouvoir les remplir, l'extension a besoin, une seule fois, de ton autorisation pour tous les sites.",
    does: [`remplir des formulaires dans des onglets que tu ouvres dans l'app avec ${quoted('Ouvrir le formulaire')}`, 'marquer les champs à compléter'],
    foot: "Ensuite, le navigateur la demande encore une fois lui-même. Tu peux retirer l'autorisation à tout moment dans les paramètres de l'extension.",
    refused: "Sans cette autorisation, l'extension ne remplit aucun formulaire. Postuler reste possible à la main.",
  },
};

const frenchSearchTu = (what, read) => ({
  question: `L'extension peut-elle chercher sur tes autres sites${NBSP}?`,
  text: `Tu as ajouté des pages carrière dans les paramètres avancés. Pour pouvoir y trouver des ${what}, l'extension a besoin de ton autorisation. Le navigateur la demande pour tous les sites${NBSP}; seuls les tiens sont utilisés.`,
  does: [`lire les ${read} sur tes sites quand tu lances la recherche`, 'remplir des formulaires de candidature quand tu le demandes'],
  foot: "Ensuite, le navigateur la demande encore une fois lui-même. Si tu retires ta clé API personnelle, l'extension rend l'autorisation.",
  refused: "Sans cette autorisation, l'extension continue de chercher seulement sur les portails.",
});

const FRENCH_SEARCH = {
  sie: {
    question: `L'extension peut-elle chercher sur vos autres sites${NBSP}?`,
    text: `Vous avez ajouté des pages carrière dans les paramètres avancés. Pour pouvoir y trouver des postes, l'extension a besoin de votre autorisation. Le navigateur la demande pour tous les sites${NBSP}; seuls les vôtres sont utilisés.`,
    does: ["lire les offres d'emploi sur vos sites quand vous lancez la recherche", 'remplir des formulaires de candidature quand vous le demandez'],
    foot: "Ensuite, le navigateur la demande encore une fois lui-même. Si vous retirez votre clé API personnelle, l'extension rend l'autorisation.",
    refused: "Sans cette autorisation, l'extension continue de chercher seulement sur les portails.",
  },
  du: frenchSearchTu("places d'apprentissage", "places d'apprentissage"),
  duJob: frenchSearchTu('postes', "offres d'emploi"),
};

export const FRENCH = {
  forms: FRENCH_FORMS,
  search: FRENCH_SEARCH,
  never: ['envoyer quoi que ce soit', 'confirmer des consentements', 'se connecter ou lire des mots de passe'],
  page: {
    sprache: 'fr',
    title: `Bewerbungsbegleiter${NBSP}: autorisation`,
    doesTitle: "Ce qu'elle y fait",
    neverTitle: "Ce qu'elle ne fait jamais",
    allow: "Donner l'autorisation",
    refuse: 'Ne pas autoriser',
    allowedSearch: "Autorisé. Les autres sites s'ajoutent à la prochaine recherche.",
    failed: (reason) => `Cela n'a pas fonctionné${NBSP}: ${reason}`,
  },
};

const ENGLISH_FORMS = {
  question: 'May the extension fill in application forms?',
  text: "Application forms are on the companies' sites, often in embedded frames. To fill them in, the extension needs your permission for all sites, once.",
  does: ['fill in forms in tabs you open from the app with “Open the form”', 'mark open fields'],
  foot: "The browser then asks once more on its own. You can take the permission back at any time in the extension's settings.",
  refused: 'Without this permission, the extension fills in no forms. Applying still works by hand.',
};

const englishSearch = (what) => ({
  question: 'May the extension search your further sites?',
  text: `You added career pages in the advanced settings. To find ${what} there, the extension needs your permission. The browser asks for all sites to do so; only yours are used.`,
  does: [`read ${what === 'jobs' ? 'job ads' : what} on your sites when you start the search`, 'fill in application forms when you ask it to'],
  foot: 'The browser then asks once more on its own. If you remove your personal API key, the extension gives the permission back.',
  refused: 'Without this permission, the extension keeps searching only on the portals.',
});

export const ENGLISH = {
  forms: { sie: ENGLISH_FORMS, du: ENGLISH_FORMS },
  search: { sie: englishSearch('jobs'), du: englishSearch('apprenticeships'), duJob: englishSearch('jobs') },
  never: ['send anything', 'confirm consents', 'sign in or read passwords'],
  page: {
    sprache: 'en',
    title: 'Bewerbungsbegleiter: permission',
    doesTitle: 'What it does there',
    neverTitle: 'What it never does',
    allow: 'Give permission',
    refuse: "Don't allow",
    allowedSearch: 'Allowed. The further sites join the next search.',
    failed: (reason) => `That did not work: ${reason}`,
  },
};
