# Travailler avec votre propre abonnement Claude

Qui a un abonnement chez Anthropic peut utiliser Bewerbungsbegleiter avec Claude, sans invitation et sans clé API. Claude cherche, évalue et prépare des brouillons ; l'app tient le registre, les documents et les brouillons.

## Comment ça marche

Vous travaillez dans Claude, connecté avec votre propre compte. Claude écrit dans l'app sur votre ordinateur par une connexion locale.

Les boutons IA de l'app (par exemple « Évaluer » ou « Créer un brouillon ») ne fonctionnent donc **pas** ainsi. Anthropic [n'autorise pas](https://code.claude.com/docs/en/legal-and-compliance) que d'autres apps envoient des requêtes avec les identifiants d'un abonnement. Ces boutons exigent une invitation ou une [clé API personnelle](installation.fr.md#votre-propre-clé-api-facultatif). Sur cette voie, c'est Claude lui-même qui accomplit les tâches.

## Ce que vous devez savoir

- **Texte en clair :** Claude lit le CV, le profil de recherche, les modules de texte et les candidatures en clair. La pseudonymisation de l'app ne s'applique pas sur cette voie. Les fichiers sous « CV et fichiers » et une lettre de motivation téléversée ne sont pas atteints par la connexion à l'app.
- **Votre contrat :** Votre propre contrat avec Anthropic s'applique, y compris aux États-Unis. Vous réglez dans Claude, dans les paramètres de confidentialité, si vos chats servent à l'entraînement.
- **Âge :** Selon les [conditions d'Anthropic](https://www.anthropic.com/legal/consumer-terms), Claude exige au moins 18 ans. Cette voie ne convient pas aux jeunes en recherche d'une place d'apprentissage ; ils utilisent l'app avec une invitation.
- **Coûts et limites :** L'utilisation compte dans les limites de votre abonnement. Une recherche sur plusieurs portails en consomme beaucoup.
- **Portails :** Claude lit les portails dans votre navigateur. Claude ne lit pas LinkedIn, car LinkedIn interdit l'automatisation et peut restreindre des comptes. Là, vous ouvrez vous-même l'annonce et cliquez dans l'extension du Bewerbungsbegleiter sur « Enregistrer le poste ».

Envoyer, « Enregistrer l'envoi », les connexions et tout ce qui touche à l'ORP restent à vous. La connexion à l'app n'a pas d'outils pour cela. Une fois une candidature envoyée, Claude n'y modifie plus que le mémo, car le justificatif pour l'ORP s'appuie sur ces informations.

**Liens :** « Ouvrir le formulaire » ouvre le lien d'une candidature et y remplit vos informations. C'est pourquoi l'app ne reprend un lien de Claude que pour les portails de la recherche, LinkedIn et les sites que vous avez saisis sous « Rechercher sur d'autres sites ». Pour les autres sites, l'adresse figure dans le mémo. Si elle est correcte, saisissez-la vous-même dans la candidature sous « Lien vers l'annonce ». Si vous enregistrez vous-même une annonce avec « Enregistrer le poste », le lien est toujours inclus.

**Laisser l'app ouverte :** L'app peut rester ouverte pendant que Claude travaille. Ce que Claude écrit apparaît de lui-même après quelques secondes. Ce que vous êtes en train de saisir reste, et à l'enregistrement, l'app ne modifie que les champs que vous avez changés.

**Claude in Chrome :** Les limites ci-dessus valent pour la connexion à l'app. Claude in Chrome pilote le navigateur et n'y est pas lié : il pourrait aussi cliquer dans l'app, par exemple sur « Enregistrer l'envoi ». Les skills demandent à Claude de ne pas utiliser les pages de l'app. C'est une consigne, pas un blocage technique. Ne glissez donc pas l'onglet de l'app dans le [groupe d'onglets de Claude](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome), ne lancez pas Claude in Chrome dans cet onglet et refusez si Claude veut y faire quelque chose. Qui veut valider chaque action soi-même le règle dans les [autorisations de Claude in Chrome](https://support.claude.com/en/articles/12902446-claude-in-chrome-permissions-guide).

**Revenir en arrière :** L'app sauvegarde sous forme de brouillon les modifications de vos textes et du registre ; sous « Brouillons et versions », vous revenez en arrière. Ne sont pas inclus la liste des résultats sur la page « Offres » et les PDF nouvellement créés, qui peuvent être recréés à partir des textes.

## Configurer

Il vous faut un abonnement payant, car [Claude in Chrome](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome) ne fonctionne qu'avec.

1. **Télécharger et lancer l'app**, comme décrit dans le [guide](installation.fr.md). Vous pouvez sauter l'invitation. Il vous faut l'[extension de navigateur du Bewerbungsbegleiter](installation.fr.md#ajouter-lextension-du-navigateur) pour lire les annonces de LinkedIn et d'autres sites.
2. **Importer les skills :** Dans l'app, sous « Paramètres », « IA, budget et langue », choisissez « Abonnement Claude personnel » à « Accès à l'IA » et téléchargez dans la section « Claude avec un abonnement personnel » `einstieg.zip`, `jobsuche.zip` et `bewerbung.zip`. Dans Claude : [Personnaliser, Compétences, « + », Importer une compétence](https://support.claude.com/en/articles/12512180-use-skills-in-claude). Une fois par fichier ; il n'est pas nécessaire de décompresser.
3. **Activer l'accès :** Dans la même section. Lire les remarques, cocher la case, « Activer l'accès ».

   ![Section « Claude avec un abonnement personnel » sous Paramètres, IA, budget et langue, avec les trois skills à télécharger, les remarques avant l'activation et le bouton « Activer l'accès »](bilder/einstellungen-claude.jpg)

4. **Connecter Claude à l'app :** Cliquer sur « Ajouter à Claude Desktop », puis quitter complètement Claude Desktop une fois et le rouvrir. L'app ne modifie que sa propre entrée et met l'ancien fichier de côté. Claude Code au lieu de Desktop : la commande figure sous « Claude Code ou saisie manuelle ». Claude Code lit les skills dans le dossier `~/.claude/skills/` ; décompressez-y les trois fichiers ZIP.
5. **Connecter le navigateur :** Dans Chrome, installer l'extension [Claude in Chrome](https://claude.com/claude-in-chrome) et se connecter. Dans Claude Desktop, sous Paramètres, Personnaliser, Connecteurs, activer l'entrée « Claude in Chrome ». Dans Claude Code : `claude --chrome`.

## Exemple : de la recherche à la candidature

Exemple avec des informations inventées : Erika Beispiel cherche un poste de cuisinière dans la région de Berne.

**Saisir les informations.** Soit dans l'app sous « Mes informations », soit dans Claude :

> Configure-moi dans le Bewerbungsbegleiter. Je cherche un poste de cuisinière dans la région de Berne. Voici mon ancien CV.

Claude demande ce qui manque et enregistre le CV, le profil de recherche, le style et les modules de texte dans l'app. Claude demande l'autorisation pour chaque outil. Vous pouvez l'accorder durablement pour chaque outil.

**Chercher.**

> Cherche de nouveaux postes selon mon profil de recherche et évalue-les.

Claude récupère le plan de recherche dans l'app, lit les portails choisis dans Chrome, transmet les annonces à l'app et les évalue. Les résultats figurent ensuite dans l'app sous « Offres », avec une note et une justification. Si un portail demande une connexion ou un CAPTCHA, c'est à vous de vous en charger.

**Lire une annonce.** Pour LinkedIn et tout autre site : ouvrir soi-même l'annonce, cliquer sur l'icône de l'extension, vérifier le poste et l'entreprise et cliquer sur **Enregistrer le poste**. Cela ne demande pas d'IA. Le poste figure ensuite dans l'app sous « Candidatures », et Claude l'y trouve :

> Évalue le poste chez Muster AG que je viens d'enregistrer.

**Postuler.**

> Postule au poste chez Muster AG : choisir la variante, préparer la lettre de motivation, créer et vérifier les documents.

Claude reprend le poste dans le registre, propose une variante de CV, écrit la lettre de motivation et crée les PDF. Vous lisez les PDF dans l'app sur la page de la candidature, vous envoyez vous-même et cliquez ensuite sur « Enregistrer l'envoi ».

## Erreurs fréquentes

| Message ou observation | Que faire |
|---|---|
| « Der Zugang für Claude ist ausgeschaltet. » (L'accès pour Claude est désactivé.) | Dans l'app, sous « Paramètres », « IA, budget et langue », activez « Abonnement Claude personnel ». |
| Claude ne connaît pas les outils `bewerbungsbegleiter` | Quittez complètement Claude Desktop et rouvrez-le. Vérifiez sous Connecteurs si l'entrée apparaît. |
| « Die Einstellungen von Claude Desktop lassen sich nicht lesen. » (Les paramètres de Claude Desktop ne peuvent pas être lus.) | Complétez le fichier vous-même. Le texte et le chemin figurent sous « Claude Code ou saisie manuelle ». |
| « L'app ne démarre pas. » | Ouvrez l'app à la main et réessayez. |
| L'app a été déplacée | Dans les paramètres avancés, cliquez sur « Renouveler l'entrée dans Claude Desktop ». |
| `save_job` indique `link_gespeichert: false` | L'adresse figure dans le mémo de la candidature. Vérifiez-la et saisissez-la vous-même sous « Lien vers l'annonce ». |
| « Évaluer » dans l'app ou « Évaluer le poste » dans l'extension indique que l'IA n'est pas configurée | Sur cette voie, c'est Claude qui évalue : « Évalue les nouveaux résultats dans l'app. » Dans l'extension, utilisez « Enregistrer le poste ». |

## Désactiver à nouveau

« Désactiver l'accès » bloque immédiatement tous les outils. « Retirer de Claude Desktop » supprime l'entrée. Vous retirez les skills dans Claude sous Personnaliser, Compétences.
