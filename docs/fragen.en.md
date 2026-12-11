# Frequently asked questions

Here you will find exactly what the app replaces before sending to the AI, where that reaches its limits, why the portal ictjobs is on or off, and whether several people can use the app. The examples are made up.

- [What does the AI see of me?](#what-does-the-ai-see-of-me)
- [What does the app replace?](#what-does-the-app-replace)
- [Which spellings does it recognise?](#which-spellings-does-it-recognise)
- [What does it not recognise?](#what-does-it-not-recognise)
- [What stays on purpose?](#what-stays-on-purpose)
- [What happens if something stays in the text anyway?](#what-happens-if-something-stays-in-the-text-anyway)
- [Does this also apply with your own key or your own Claude subscription?](#does-this-also-apply-with-your-own-key-or-your-own-claude-subscription)
- [Why is ictjobs on or off?](#why-is-ictjobs-on-or-off)
- [How do I turn ictjobs on or off?](#how-do-i-turn-ictjobs-on-or-off)
- [For apprenticeships](#for-apprenticeships)
- [Can several people use the app?](#can-several-people-use-the-app)

## What does the AI see of me?

Before a text goes to the AI, the app replaces your personal details with placeholders. “Léa Müller-Brändli, 079 123 45 67” becomes “{{NAME}}, {{PHONE}}”. In the answer, the app puts your details back in. So the AI learns what you can do, but not who you are.

This applies to every call to the AI, for example when rating the results, when drafting and checking the cover letter, when helping in application forms and when reading your details from a file. If the AI suggests reasons on **Set up search** from the jobs under **Does not fit**, it only gets the title, company, place and workload of those jobs, nothing about you. It does not get the jobs under **Not now**. If it suggests stages and a short profile for a job under **Create CV**, it only gets the job text, the chosen stages with their dates, company or school and their bullet points, and the sentences of your short profile, with placeholders as everywhere.

## What does the app replace?

From your details under My details:

- your name, also first and last name on their own, further first names and each part of a double name
- address, postcode, telephone, email, website, profile links and the user names in them, date of birth
- the names of your referees, also several in one field, joined by “und”, “et” or “and”
- your own initials for the application file from the field for them (the same letters elsewhere, such as IT or HR, stay) and the file name of your logo; the logo itself never goes to the AI

From the application and the cover letter:

- the company's contact person with their email and telephone number
- recipients in the cover letter that begin with a form of address such as “Frau”, “Herr”, “Madame”, “Monsieur” or “Mr”

In the job ad and in other texts that go to the AI:

- email addresses and telephone numbers
- names after a form of address, such as “Frau Petra Meier” or “Madame Claire Exemple”, also with “Dr” or “Prof” in between. The forms of address that count are “Frau” and “Herr”, in French “Madame”, “Mademoiselle”, “Monsieur”, “Mme”, “Mlle” and “M.”, in English “Mr”, “Mrs”, “Ms”, “Mx” and “Miss”, the French and English short forms also with a full stop such as “Mme.” or “Mr.”. A form of address without a name such as “Madame, Monsieur,” or “Monsieur le Directeur” and endings such as “M. Sc.” stay.
- names after a French or English form of address also in capitals such as “MONSIEUR JEAN EXEMPLE”, names after “Docteur” or “Maître” and, in French and English texts, after “Dr” alone, as well as a second person following with “et” or “and”, as in “Mme Claire Exemple et Jean Modèle”
- names in a personal email address such as petra.meier@…, but not mailboxes such as info@, jobs@ or recrutement@

Street and place in the job ad stay, in German as in French and English: a work address in a job ad is public, and the place matters for the commute.

If you read your details from a file, the app also recognises street and house number, postcode with place, date of birth, place of origin, marital status, nationality, AHV number and links in these documents, and replaces them with placeholders too before the text goes to the AI. This also applies to documents in French and English, for example after “né le”, “date de naissance”, “born” or “date of birth”, for “état civil” or “nationality” and for addresses such as “12 rue de l'Exemple”, “12 Baker Street”, “F-74000 Annecy” or “London NW1 6XE”. It recognises names of other people there as in the job ad.

## Which spellings does it recognise?

- upper and lower case and extra spaces
- the form with s: “Müller-Brändlis Lebenslauf”
- a different order such as “Brändli Léa” or a space instead of the hyphen such as “Müller Brändli”, because each part is replaced on its own
- names without umlauts or accents: “Mueller-Braendli”, “Lea Muller-Brandli”
- telephone numbers in every Swiss spelling: “0791234567”, “+41 79 123 45 67”, “+41 (0)79 123 45 67”, “0041 79 123 45 67”, also with dots or slashes such as “079.123.45.67” or “079/123 45 67”
- the date of birth as “3.3.1994”, “03.03.94”, “1994-03-03”, “3. März 1994” or “3. Mär. 1994”, in French and English also as “3 mars 1994”, “3 March 1994” or “March 3, 1994”
- links with or without https:// and www: “lea-beispiel.ch”, “http://lea-beispiel.ch/”

## What does it not recognise?

- nicknames, short forms and typos such as “Lele” or “Müler”
- the initial in “L. Müller-Brändli”: the surname is replaced, the “L.” stays
- name parts under three letters when they stand alone, such as “Li”; within the full name they are replaced too
- date forms such as “03/03/1994” or “März 1994”
- names of other people without a form of address, such as “Peter Meier” in a reference letter. So enter a company's contact person in the Contact person field of the application.

Tip: Enter your name under My details exactly as it appears in your CV. The app can only replace what is entered correctly there.

## What stays on purpose?

Employers, training, roles, years and the name of your place of residence. The AI needs them to assess jobs and draft cover letters.

Postcodes from 1900 to 2099 look like years and therefore stay as well, so that the years in the CV stay readable.

## What happens if something stays in the text anyway?

Just before sending, the app checks the text a second time, with its own rules. If it still finds an email address, a telephone number or one of your values, it sends nothing. It also finds your name and other values with at least ten letters when they are written together and without umlauts or accents, such as “LeaMuellerBraendli”.

You then see a message like this:

> Personal details would have gone to the AI (email, name); nothing was sent.

In the brackets is the kind of detail that was found, never the value itself. Remove the detail from the text, or enter it correctly under My details, and try again.

## Does this also apply with your own key or your own Claude subscription?

With your own key from Anthropic, the app replaces exactly as it does through the app's AI service.

With your own Claude subscription, Claude itself works with your files and reads them in plain text; there are no placeholders on this route. More on this in the [guide to your own subscription](eigenes-abo.en.md).

## Why is ictjobs on or off?

On ictjobs there are only jobs in IT. If you are looking in a trade or in care, you will find nothing there. For the apprenticeship search there is no ictjobs.

Until you have chosen the portals yourself, the app looks at your search terms:

- If a search term sounds like IT, such as “Software-Entwickler”, “Data Engineer” or “Informatiker”, ictjobs is on.
- If none does, ictjobs is off. Terms such as “Administration”, “Datenschutz”, “Systemgastronomie” or “Testfahrer” do not count as IT.
- With no search terms, ictjobs is on, and likewise if no other portal would be on.
- If your search profile excludes ictjobs, it stays off.

Under the tick there is usually one sentence on why ictjobs is on or off right now.

## How do I turn ictjobs on or off?

Under Jobs › Set up search › Where do you search? set or remove the tick at ictjobs. From the first change on, your choice applies to all portals, even if your search terms change later; the app then no longer switches anything by itself. At least one portal stays on, otherwise the search finds nothing.

## For apprenticeships

Everything above applies to you. In addition, for the apprenticeship search the app also replaces the names of your schools. This also applies while there is no search profile yet. The search runs on LENA and yousty; there is no ictjobs here.

## Can several people use the app?

Yes. Each person has their own data folder with CV, cover letters and applications. The simplest way is for each person to have their own user account on the computer and set up the app there. Then they also have their own access to the AI.

If several people share one user account, they switch under Settings › Data and backup › Setup: data folder, extension and AI to the other person's folder. But access to the AI belongs to the user account, not to the data folder: everyone then uses the same access and the same AI budget, even with their own API key. How the switch works and what you finish beforehand is in the guide under [Several people](installation.en.md#several-people).
