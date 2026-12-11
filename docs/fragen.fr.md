# Questions fréquentes

Cette page explique exactement ce que l'app remplace avant l'envoi à l'IA, où cela atteint ses limites, pourquoi le portail ictjobs est activé ou désactivé et si plusieurs personnes peuvent utiliser l'app. Les exemples sont inventés.

- [Que voit l'IA de moi ?](#que-voit-lia-de-moi-)
- [Que remplace l'app ?](#que-remplace-lapp-)
- [Quelles graphies reconnaît-elle ?](#quelles-graphies-reconnaît-elle-)
- [Que ne reconnaît-elle pas ?](#que-ne-reconnaît-elle-pas-)
- [Qu'est-ce qui reste volontairement ?](#quest-ce-qui-reste-volontairement-)
- [Que se passe-t-il si quelque chose reste malgré tout dans le texte ?](#que-se-passe-t-il-si-quelque-chose-reste-malgré-tout-dans-le-texte-)
- [Est-ce valable aussi avec votre propre clé ou votre propre abonnement Claude ?](#est-ce-valable-aussi-avec-votre-propre-clé-ou-votre-propre-abonnement-claude-)
- [Pourquoi ictjobs est-il activé ou désactivé ?](#pourquoi-ictjobs-est-il-activé-ou-désactivé-)
- [Comment activer ou désactiver ictjobs ?](#comment-activer-ou-désactiver-ictjobs-)
- [Pour les places d'apprentissage](#pour-les-places-dapprentissage)
- [Plusieurs personnes peuvent-elles utiliser l'app ?](#plusieurs-personnes-peuvent-elles-utiliser-lapp-)

## Que voit l'IA de moi ?

Avant qu'un texte parte à l'IA, l'app remplace vos informations personnelles par des espaces réservés. « Léa Müller-Brändli, 079 123 45 67 » devient « {{NAME}}, {{PHONE}} ». Dans la réponse, l'app remet vos informations. L'IA apprend ainsi ce que vous savez faire, mais pas qui vous êtes.

Cela vaut pour chaque appel à l'IA, par exemple pour l'évaluation des résultats, le brouillon et la vérification de la lettre de motivation, l'aide dans les formulaires de candidature et la lecture de vos informations à partir d'un fichier. Si, sur **Régler la recherche**, l'IA propose des raisons à partir des offres sous **Ne convient pas**, elle ne reçoit que le titre, l'entreprise, le lieu et le taux d'activité de ces offres, rien sur vous. Elle ne reçoit pas les offres sous **Pas maintenant**. Si, sous **Créer le CV**, elle propose des entrées et un profil en bref pour une offre, elle ne reçoit que le texte de l'offre, les entrées choisies avec leur période, l'entreprise ou l'école et leurs points clés, et les phrases de votre profil en bref, avec des espaces réservés comme partout.

## Que remplace l'app ?

À partir de vos informations sous Mes informations :

- votre nom, aussi le prénom et le nom de famille séparément, les autres prénoms et chaque partie d'un nom double
- l'adresse, le NPA, le téléphone, l'e-mail, le site web, les liens de profil et les noms d'utilisateur qu'ils contiennent, la date de naissance
- les noms de vos références, même plusieurs dans un champ, reliés par « und », « et » ou « and »
- vos initiales pour le dossier, tirées du champ prévu à cet effet (les mêmes lettres ailleurs, par exemple IT ou HR, restent) et le nom de fichier de votre logo ; le logo lui-même ne part jamais à l'IA

À partir de la candidature et de la lettre de motivation :

- la personne de contact de l'entreprise avec son e-mail et son numéro de téléphone
- les destinataires dans la lettre de motivation qui commencent par une formule d'appel comme « Frau », « Herr », « Madame », « Monsieur » ou « Mr »

Dans l'annonce et dans d'autres textes qui partent à l'IA :

- les adresses e-mail et les numéros de téléphone
- les noms après une formule d'appel, par exemple « Frau Petra Meier » ou « Madame Claire Exemple », même avec « Dr » ou « Prof » entre les deux. Comptent comme formules d'appel, en allemand, « Frau » et « Herr », en français « Madame », « Mademoiselle », « Monsieur », « Mme », « Mlle » et « M. », en anglais « Mr », « Mrs », « Ms », « Mx » et « Miss », les abréviations françaises et anglaises aussi avec un point, comme « Mme. » ou « Mr. ». Une formule d'appel sans nom comme « Madame, Monsieur, » ou « Monsieur le Directeur » et des fins de titre comme « M. Sc. » restent.
- les noms après une formule d'appel française ou anglaise, même en majuscules comme « MONSIEUR JEAN EXEMPLE », les noms après « Docteur » ou « Maître » et, dans les textes en français et en anglais, après « Dr » seul, ainsi qu'une deuxième personne qui suit avec « et » ou « and », comme dans « Mme Claire Exemple et Jean Modèle »
- les noms dans une adresse e-mail personnelle comme petra.meier@…, mais pas les boîtes génériques comme info@, jobs@ ou recrutement@

La rue et la localité dans l'annonce restent, en allemand comme en français et en anglais : une adresse de travail dans une annonce est publique, et la localité compte pour le trajet.

Si vous lisez vos informations à partir d'un fichier, l'app reconnaît en plus dans ces documents la rue et le numéro, le NPA avec la localité, la date de naissance, le lieu d'origine, l'état civil, la nationalité, le numéro AVS et les liens, et les remplace eux aussi par des espaces réservés avant que le texte parte à l'IA. Cela vaut aussi pour les documents en français et en anglais, par exemple après « né le », « date de naissance », « born » ou « date of birth », pour « état civil » ou « nationality » et pour des adresses comme « 12 rue de l'Exemple », « 12 Baker Street », « F-74000 Annecy » ou « London NW1 6XE ». Elle y reconnaît les noms d'autres personnes comme dans l'annonce.

## Quelles graphies reconnaît-elle ?

- la casse et les espaces supplémentaires
- la forme avec s : « Müller-Brändlis Lebenslauf »
- un autre ordre comme « Brändli Léa » ou un espace à la place du trait d'union comme « Müller Brändli », parce que chaque partie est remplacée séparément
- les noms sans umlauts ni accents : « Mueller-Braendli », « Lea Muller-Brandli »
- les numéros de téléphone dans toutes les graphies suisses : « 0791234567 », « +41 79 123 45 67 », « +41 (0)79 123 45 67 », « 0041 79 123 45 67 », même avec des points ou des barres obliques comme « 079.123.45.67 » ou « 079/123 45 67 »
- la date de naissance sous la forme « 3.3.1994 », « 03.03.94 », « 1994-03-03 », « 3. März 1994 » ou « 3. Mär. 1994 », en français et en anglais aussi « 3 mars 1994 », « 3 March 1994 » ou « March 3, 1994 »
- les liens avec ou sans https:// et www : « lea-beispiel.ch », « http://lea-beispiel.ch/ »

## Que ne reconnaît-elle pas ?

- les surnoms, les formes abrégées et les fautes de frappe comme « Lele » ou « Müler »
- l'initiale dans « L. Müller-Brändli » : le nom de famille est remplacé, le « L. » reste
- les parties de nom de moins de trois lettres lorsqu'elles sont seules, par exemple « Li » ; dans le nom complet, elles sont remplacées aussi
- les formes de date comme « 03/03/1994 » ou « März 1994 »
- les noms d'autres personnes sans formule d'appel, par exemple « Peter Meier » dans un certificat de travail. Saisissez donc la personne de contact d'une entreprise dans le champ Personne de contact de la candidature.

Conseil : saisissez votre nom sous Mes informations exactement comme dans votre CV. L'app ne peut remplacer que ce qui y est saisi correctement.

## Qu'est-ce qui reste volontairement ?

Les employeurs, les formations, les fonctions, les années et le nom de votre lieu de domicile. L'IA en a besoin pour évaluer les offres et préparer des brouillons de lettres de motivation.

Les NPA de 1900 à 2099 ressemblent à des années et restent donc eux aussi, afin que les années du CV restent lisibles.

## Que se passe-t-il si quelque chose reste malgré tout dans le texte ?

Peu avant l'envoi, l'app vérifie le texte une seconde fois, avec ses propres règles. Si elle trouve encore une adresse e-mail, un numéro de téléphone ou l'une de vos valeurs, elle n'envoie rien. Elle retrouve alors votre nom et d'autres valeurs d'au moins dix lettres aussi lorsqu'ils sont écrits d'un seul tenant et sans umlauts ni accents, par exemple « LeaMuellerBraendli ».

Vous voyez alors un message comme celui-ci :

> Des données personnelles seraient parties à l'IA (e-mail, nom) ; rien n'a été envoyé.

Entre parenthèses figure le type d'information trouvée, jamais la valeur elle-même. Retirez l'information du texte, ou saisissez-la correctement sous Mes informations, puis réessayez.

## Est-ce valable aussi avec votre propre clé ou votre propre abonnement Claude ?

Avec une clé personnelle d'Anthropic, l'app remplace exactement de la même façon que via le service IA de l'app.

Avec votre propre abonnement Claude, Claude travaille lui-même avec vos fichiers et les lit en clair ; les espaces réservés n'existent pas sur cette voie. Plus d'informations dans le [guide de l'abonnement personnel](eigenes-abo.fr.md).

## Pourquoi ictjobs est-il activé ou désactivé ?

Sur ictjobs, on ne trouve que des postes de l'informatique. Qui cherche dans l'artisanat ou les soins n'y trouve rien. Pour la recherche de places d'apprentissage, ictjobs n'existe pas.

Tant que vous n'avez pas choisi vous-même les portails, l'app examine vos termes de recherche :

- Si un terme de recherche évoque l'informatique, par exemple « Software-Entwickler », « Data Engineer » ou « Informatiker », ictjobs est activé.
- Si aucun ne l'évoque, ictjobs est désactivé. Des termes comme « Administration », « Datenschutz », « Systemgastronomie » ou « Testfahrer » ne comptent pas comme informatique.
- Sans termes de recherche, ictjobs est activé, de même si aucun autre portail ne serait activé.
- Si votre profil de recherche exclut ictjobs, il reste désactivé.

Sous la coche, une phrase explique en général pourquoi ictjobs est activé ou désactivé en ce moment.

## Comment activer ou désactiver ictjobs ?

Sous Offres › Régler la recherche › Où cherchez-vous ?, cochez ou décochez ictjobs. Dès le premier changement, votre choix vaut pour tous les portails, même si vos termes de recherche changent plus tard ; l'app ne bascule alors plus rien d'elle-même. Au moins un portail reste activé, sinon la recherche ne trouve rien.

## Pour les places d'apprentissage

Tout ce qui est écrit plus haut vaut pour toi. En plus, pour la recherche de places d'apprentissage, l'app remplace aussi les noms de tes écoles. Cela vaut aussi tant qu'aucun profil de recherche n'existe. La recherche se fait sur LENA et yousty, ictjobs n'existe pas ici.

## Plusieurs personnes peuvent-elles utiliser l'app ?

Oui. Chaque personne a son propre dossier de données avec CV, lettres de motivation et candidatures. Le plus simple est que chaque personne ait son propre compte utilisateur sur l'ordinateur et y configure l'app. Elle a alors aussi son propre accès à l'IA.

Si plusieurs personnes partagent un compte utilisateur, elles passent, sous Paramètres › Données et sauvegarde › Configuration : dossier de données, extension et IA, au dossier de l'autre personne. L'accès à l'IA appartient toutefois au compte utilisateur, pas au dossier de données : tout le monde utilise alors le même accès et le même budget IA, même avec une clé API personnelle. Comment se fait le changement et ce que vous terminez avant, le guide l'explique sous [Plusieurs personnes](installation.fr.md#plusieurs-personnes).
