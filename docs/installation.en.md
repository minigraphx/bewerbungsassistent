# Guide

Bewerbungsbegleiter is an app for your computer. It searches Swiss job portals for jobs that suit you and assesses each one. For the jobs you choose, it prepares a draft CV and cover letter and fills in the company's application form. For each application it shows the next step, and it helps with the record for the RAV.

What matters stays with you: you choose the jobs, adapt the cover letter to the company, approve it and send the application yourself. The time you save on searching and formatting goes into your application.

Your documents stay on your computer, not on someone else's server.

Looking for an apprenticeship? The app is set up for you by an adult who is your parent or legal guardian. What is different for you is under [For apprenticeships](#for-apprenticeships).

**Jump to**

- [Quick start for applications](#quick-start-for-applications)
- [Set up once](#set-up-once)
  - [What you need](#what-you-need)
  - [Install the app](#install-the-app)
  - [Set up the app](#set-up-the-app)
  - [Add the browser extension](#add-the-browser-extension)
  - [At the end of the setup](#at-the-end-of-the-setup)
- [Working with the app](#working-with-the-app)
  - [Enter your details](#enter-your-details)
  - [Search for jobs and apply](#search-for-jobs-and-apply)
  - [Create a CV for a job](#create-a-cv-for-a-job)
  - [What the search brings](#what-the-search-brings)
  - [Check search terms](#check-search-terms)
  - [Exclude a word from “Does not fit”](#exclude-a-word-from-does-not-fit)
  - [Reasons from “Does not fit” by the AI](#reasons-from-does-not-fit-by-the-ai)
  - [Exclude a point of the assessment](#exclude-a-point-of-the-assessment)
  - [Companies and kununu](#companies-and-kununu)
  - [Use ready-made files](#use-ready-made-files)
  - [For apprenticeships](#for-apprenticeships)
- [When needed](#when-needed)
  - [Updates](#updates)
  - [Several people](#several-people)
  - [Data folder](#data-folder)
  - [Remove the app](#remove-the-app)
  - [On Linux](#on-linux)
  - [For experienced users](#for-experienced-users)
  - [Common errors](#common-errors)
  - [Help](#help)

## Quick start for applications

This is how you get from installing to your first application. Each step points to the details further down.

1. **Install and set up the app.** Download the app from the [Download the app](laden.html) page and start it. The **Setup** page asks what you are looking for and whether you are registered with the RAV. The AI is not a step of the setup: with **Set up AI** you redeem your invitation code for the AI, if you have one, with a budget of CHF 5 a month. You can also do this later, when you need it. More under [Install the app](#install-the-app) and [Set up the app](#set-up-the-app).

   ![Setup page with the two steps Looking for and Extension, the choice between Job and Apprenticeship, the Set up AI link and the line with the data folder; on the left the app's sidebar; at the top right the language choice Deutsch, Français, English](bilder/en/einrichtung-start.jpg)

2. **Add the browser extension.** In the setup, click the button for your browser's store and there click **Add to Chrome** or **Get**. After that the app carries on by itself. More under [Add the browser extension](#add-the-browser-extension).

   ![Extension step of the setup with the button Add from the Chrome Web Store, the link Open in Edge Add-ons and the bar Waiting for the extension](bilder/en/einrichtung-erweiterung.jpg)

3. **Enter your details.** Under **My details**, drag your current CV, references, certificates and earlier cover letters onto the area **Drag files here**, or click **Choose files**. The app sorts each file itself; if the type is wrong, change it in the file's row. Under **Prefill** it says how many files go to the AI and roughly what that costs and how long it takes. Then click **Prefill**: the AI fills in the next steps, and you check everything. Where almost everyone gives the same answer, a default is already filled in. Finally, click **Apply details**. More under [Enter your details](#enter-your-details).

   ![My details page at the start, right after adding: the steps on the left, on the right the card Prefill from your documents with an area Drag files here and the button Choose files, below it four files, each with its type to change and remove and the note “Recognised by its name” or, for the scan, “Not recognised for sure, please check”: CV, reference, certificate or diploma and a reference as an image with the note that it stays on the computer; at the bottom the button Prefill and below it the line “3 files will go to the AI. About CHF 0.09 and 1 minute.”, then what is left in the budget and which file does not go to the AI](bilder/en/angaben.jpg)

4. **Search for jobs and choose one.** Click **Jobs** and then **Search now**. The extension searches the portals, and the AI assesses each result. For a job you like, click **Prepare application**; the application opens. More under [Search for jobs and apply](#search-for-jobs-and-apply).

   ![Jobs page with the tab New, the list of results with their grades and on the right the AI's assessment of the chosen result with the buttons Prepare application, Save, Not now and Does not fit](bilder/en/treffer.jpg)

5. **Create the documents and send them.** With **Create CV** you put together a CV for this job in the application; this is optional. Then click **Create documents**; the AI drafts the cover letter. Read it, adapt it to the company with **Edit the cover letter** and click **Approve**. With **Open the form** the extension fills in the company's form. You check it and send the application yourself. How the CV for a job is created is described under [Create a CV for a job](#create-a-cv-for-a-job). More under [Search for jobs and apply](#search-for-jobs-and-apply) and [Use ready-made files](#use-ready-made-files).

   ![Page of an application with the stage Saved and a down arrow at the top right, the six steps from Job to Record, the card Next step: Read and approve the cover letter, and the opened part CV for this job: under 1 · Content the box AI suggestions for this job after clicking Get proposals, with two ticked recommendations and their reason, next to it the preview of the CV with the number of pages; on the right End the application, Job details, Note and History](bilder/en/bewerbung.jpg)

## Set up once

You need these chapters only once. They also apply if you are setting up the app for your child, who is looking for an apprenticeship.

### What you need

- a computer with Windows, macOS or Linux,
- the Chrome or Edge browser,
- for the AI support, an invitation code. It is free and brings a budget of CHF 5 a month, which renews on the first of the month. You request the code by email while codes are available; the address is on the [Help](https://bewerbungsbegleiter.ch/hilfe.html#kontakt) page. When a month's budget is used up, the AI works again from the first of the next month; the app tells you the date. Without a code, the search, the documents and sending still work. If you have your own Claude subscription or your own API key, you can do without a code (see [For experienced users](#for-experienced-users)).

### Install the app

You download the app on the [Download the app](laden.html) page, for Windows, macOS or Linux. On Linux it works a little differently, see [On Linux](#on-linux).

On macOS the app carries the project's own signature, not one from Apple. For that reason macOS opens it for the first time only once you confirm it in the system settings. The app accepts updates only if they carry exactly this signature. On Windows the app is not signed, so Windows (SmartScreen) warns you the first time you start it. Both warnings are to be expected, and you confirm them only once. Open the part for your computer below.

<details>
<summary>For computers with Windows</summary>

1. Download the setup file for Windows and open it. If the browser warns you when downloading, keep the file.
2. If “Windows protected your PC” appears: click **More info**, then **Run anyway**. The app is not signed on Windows, which is why SmartScreen shows this warning.
3. Go through the installation. It does not need administrator rights. Afterwards the app is in the Start menu.

The app opens in your browser with the “Setup” page.

</details>

<details>
<summary>For Mac computers with macOS</summary>

1. Download the ZIP file for macOS and open it in the Finder.
2. **Drag the app into the “Applications” folder.** Otherwise later updates do not work.
3. Open the app there. macOS warns you and does not open it, because its signature is not from Apple.
4. Open **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to the app.

You need this only the first time you open it. Updates carry the same signature, so macOS does not ask again afterwards.

The app opens in your browser with the “Setup” page.

</details>

### Set up the app

The app runs in your browser, but only on your computer. On the left is the sidebar with **Today**, **Jobs** and **Applications**, below it under **My documents** the pages **My details** and **CV and files**, and right at the bottom **Settings**. Below that you change the language of the app: **Deutsch**, **Français** or **English**; in a narrow window the choice is under **Menu**. You quit the app under **Settings**, **About the app**, with **Quit**. If you close the last tab of the app, it quits by itself after a minute. If a search or an AI task is running, it waits until that is finished.

The setup has two short steps and takes about three minutes in all. Step 1 is here, step 2 is under [Add the browser extension](#add-the-browser-extension). The AI is not a step: you set it up with **Set up AI** whenever you like (see [Set up AI](#set-up-ai)). You can change each step later; you find the page under **Settings**, **Data and backup**, with the link **Setup: data folder, extension and AI**.

#### Step 1: What are you looking for?

![Setup page with the two steps Looking for and Extension, the choice between Job and Apprenticeship, the Set up AI link and the line with the data folder; on the left the app's sidebar; at the top right the language choice Deutsch, Français, English](bilder/en/einrichtung-start.jpg)

Choose **A job** or **An apprenticeship**, how the app should address you and whether you are registered with the RAV. **No** is preselected; with **Yes** the app helps you enter your job search efforts in the Job-Room.

At the bottom it shows where your documents are kept: the data folder with your CV, your cover letters and your applications. The suggestion under “Documents” usually fits. You choose a different folder with **Change** and **Choose folder…**. Then click **Continue**; the app creates the folder.

For apprenticeships: choose **An apprenticeship**, even if you are setting up the app for your child.

#### Details from a file

If your Downloads folder contains a file from the starter template or from Claude whose name begins with “einstieg”, the setup shows the step **File** with this file after step 1. Click **Import**, or **Skip** if you would rather enter your details under **My details**. If the file is somewhere else, you find the import at the bottom of the page under **Advanced**, **Import file**; you choose the file there with **Choose file…**.

If a search profile, style profile or building blocks are already in the data folder, the app asks for each file whether it stays. This works as described under [Enter your details](#enter-your-details), and you finish with **Import with this choice**.

#### Set up AI

![Window Set up AI above the Setup page, with the choice between invitation code with a budget of CHF 5 a month, your own Claude subscription and your own key from Anthropic, the field for the invitation code and the button Close](bilder/en/einrichtung-ki.jpg)

You set up the AI in a window above the page. It opens when you click **Set up AI** at the top of the setup, when you use an AI function before the AI is set up, and when you open an invitation link.

First read the privacy policy and consent: the app is for adults, and without consent no texts go to the AI. You can withdraw your consent at any time under **Settings**, **AI, budget and language**.

For apprenticeships: the app is set up by an adult who is a parent or legal guardian; they confirm this in the consent.

Then you choose the way to the AI:

- **Invitation code:** free, with a budget of CHF 5 a month (see [What you need](#what-you-need)). Enter the code and click **Redeem invitation**. If you received an invitation link, one click on it is enough; the window opens, and the code is redeemed after the consent.
- **Your own Claude subscription:** the steps for this are under **Settings**; the window leads you there with **Set up in the settings** (see [For experienced users](#for-experienced-users)).
- **Your own key from Anthropic:** if you have your own API key, you confirm the notices, paste in the key and click **Check and save** (see [For experienced users](#for-experienced-users)).

Once the AI is set up, you close the window with **Continue**. Without a code you close it with **Close**; the search, the documents and sending still work then. Either way you are back where you were.

What the app uses the AI for, you choose under **Settings**, **AI, budget and language**, in the first card **Use the AI**: **On** for all features, **Off** for none, so nothing goes to the AI, and **Custom**. With **Custom** you switch each feature on or off under **Advanced**, **AI features**; **Choose features** leads there. If you switch a feature there while **On** or **Off** applies, the choice moves to **Custom**. If you later choose **Custom** again, the features are as you last set them. With **Off**, your consent stays in place. Where a switched-off feature would have its button, a line such as “The AI is off for “Rating jobs”.” stands instead, with the link **Change in the settings**, which leads straight to that feature's box. With **Off**, one line at the top of the page names what is missing without the AI.

### Add the browser extension

This is step 2 of the setup. The extension searches for jobs in your browser and fills in application forms; it never sends them. It also reads in, on a click, the ad you currently have open, for example on LinkedIn or a company's careers page: open the ad, click its icon, **Save job**.

In Microsoft Edge and Google Chrome the extension comes from the store. The app recognises your browser and shows the button for its store; you find the other store as a link below it. Open the part for your browser below. After that the app carries on by itself.

**The app's browser:** the app opens in your computer's default browser. If that is a browser other than Chrome or Edge, such as Firefox, Safari or Brave, under **Settings**, **Browser and extension**, at **App browser** choose the browser with the extension: **Google Chrome** or **Microsoft Edge** (on Linux **Google Chrome or Chromium**). The choice applies from the next time you open the app, even if you open the app while it is already running, or click an invitation link. You cannot choose a browser that the app does not find on your computer; next to it it says “not found on this computer”. If the chosen browser cannot be started, the app opens in the default browser and says so at the top of the first page.

![Extension step of the setup with the button Add from the Chrome Web Store, the link Open in Edge Add-ons, the collapsed part Not working? and the bar Waiting for the extension with the note that it carries on by itself](bilder/en/einrichtung-erweiterung.jpg)

<details>
<summary>For Microsoft Edge</summary>

1. In the app, click **Add from Edge Add-ons** (in another browser: the link **Open in Edge Add-ons**). The [entry at Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mcbcijjbklfeffbollnemgkgnabnmfmp) opens.
2. Click **Get** and confirm.

Done: “The extension is ready” appears in the app by itself.

</details>

<details>
<summary>For Google Chrome</summary>

1. In the app, click **Add from the Chrome Web Store** (in Edge: the link **Open in the Chrome Web Store**). The [entry in the Chrome Web Store](https://chromewebstore.google.com/detail/bewerbungsbegleiter/nopiegcdnjpkekgfakgglegkeifpmopo) opens.
2. Click **Add to Chrome** and confirm.

Done: “The extension is ready” appears in the app by itself.

</details>

<details>
<summary>Load without a store: if the store does not work</summary>

In that case you load the extension once by hand, in Chrome or Edge. The steps are in the app under **Not working?**:

1. Click **Open in Chrome** or **Open in Edge**. The extensions page and the extension's folder open.
2. Switch on **Developer mode**: at the top right in Chrome, on the left in Edge.
3. Drag the extension's folder, which the app has opened, onto the extensions page. If that does not work: choose **Load unpacked** and select the folder. The **Copy** button next to the path helps with this: on the Mac you paste the path into the selection window with Cmd+Shift+G, on Windows into the address bar at the top, on Linux with Ctrl+L.

![Chrome's extensions page with Developer mode switched on, the button Load unpacked and the loaded extension](bilder/en/chrome-erweiterungen.jpg)

The extension is then in the list, and “The extension is ready” appears in the app by itself.

</details>

#### Load the extension as a ZIP file

Most of the time you do not need this: from the store or with **Load without a store**, the extension stays up to date by itself. The ZIP file is for anyone who prefers to download the extension directly from the website. It is one file for Chrome and Edge; you find the link on the website on the **Download the app** page, below the buttons for the stores. It belongs to the latest version of the app; if your app is older, update the app first (see [Updates](#updates)).

1. Download the ZIP file and unpack it: on Windows with a right-click and **Extract All**, on the Mac with a double-click, on Linux in the file manager. Put the unpacked folder in a permanent place, for example in your user folder. It should stay there: the browser loads the extension from this folder every time it starts.
2. Open the extensions page, `chrome://extensions` in Chrome, `edge://extensions` in Edge, and switch on **Developer mode**: at the top right in Chrome, on the left in Edge.
3. Choose **Load unpacked** and select the unpacked folder.

The extension is then in the list, and “The extension is ready” appears in the app by itself. Leave Developer mode switched on.

**This copy does not update by itself**, neither through a store nor through the app. When a new version of the app comes out, download the ZIP file of that version, unpack it as in step 1 and on the extensions page choose **Load unpacked** with the new folder. It replaces the old one; you can delete the old one afterwards.

### At the end of the setup

If something is still open, such as the AI or the extension, **Almost done** appears at the end, with one line for each open item and a button such as **Set up AI** or **Load the extension**. You can also do this later. If everything is ready, it says **All set up**. With **Enter my details** you carry on.

## Working with the app

Are you looking for an apprenticeship? What is different for you is under [For apprenticeships](#for-apprenticeships).

### Enter your details

Under **My details** you enter your CV and search profile, in about 20 minutes. You drag all your existing documents together onto the area **Drag files here** or choose them with **Choose files**: your current CV, references, certificates and diplomas, earlier cover letters, as PDF, Word, text or image. The app sorts each file only by its name and file type, without the AI; each row says **Recognised by its name** or **Not recognised for sure, please check**. If the type is wrong, choose the right one in the row, for example **Certificate or diploma** instead of **Reference or report**; with **Remove** you take a file out again. Images and old Word files (.doc) stay on your computer, and the AI does not read them. Under the **Prefill** button the app says, without the AI and after every change to the files, how many files go to the AI and roughly what that costs and how long it takes, for example “2 files will go to the AI. About CHF 0.04 and 1 minute.”. With an invitation code the amount is in CHF, together with what is left in the month's budget afterwards; with your own key it is in USD. Files that do not go to the AI, or only in part, are listed below with the reason. While files are still being uploaded or the app is still estimating, **Prefill** waits; if the month's AI budget is used up, the line says so and from which date the AI works again. Only when you click **Prefill** does anything go to the AI: it makes suggestions from the remaining files, and you check each one. Where almost everyone gives the same answer, a default is already filled in, which you can change: place of residence and place in the date like your place, workload 80–100%, start by arrangement, and for the cover letter the first choice each time. In the last step, **Apply**, you click **Apply details**. Only after that do your details count for the search.

You can change your details at any time in the same place. The page then shows your current CV. What it does not show, for example your photo, stays as it is when you apply. That way nothing you have already refined is lost.

**Tags** determine where an entry appears: without tags it appears in every CV, with tags only in the variants for jobs with one of these tags. You can give tags to jobs, individual activities, skills, projects, teaching activities and certificates. The page suggests the tags you already use; you simply type new ones. Tags are optional.

**Levels** for skills and languages are also optional and apply only to the dossier: for a skill you choose 1 to 6, for a language A1 to C2, and with **no rating** you remove it again. If an entry in an area has a level, the dossier shows a graphic there, and entries without a level appear neutral in it. With no levels at all, there is no graphic.

**Languages:** you choose the **App language** at the bottom of the sidebar, at the top of the **Setup** page or under **Settings**, **AI, budget and language**, at **Language**. There, under **I apply in**, you also choose the languages in which you apply. If you choose the language in the setup before the data folder is fixed, the app takes it over into that folder; if an app language is already saved there, that one applies, and the setup says so. As long as you have not chosen anything, the app suggests the languages that your CV lists as fluent or better, otherwise German. The suggestion applies until you change a tick. The app is available in German, French and English.

For the job search there are also the sections **Projects** and **Teaching & training** and a field for your own website. For education and certificates you can write a ready-made sentence under **Custom text**; it appears in the CV instead of the individual details.

If a search profile, style profile or building blocks already exist, the app asks, when you apply, for each file whether it stays. **Keep** is preselected. If you choose **Replace**, the page first shows the differences: lines with − are dropped, lines with + are added. Finally, click **Apply with this choice**. The old version is kept as a draft, and the CV takes in your details in any case.

### Search for jobs and apply

1. **Search**: Click **Jobs** on the left and then **Search now**. The extension searches the portals in your browser and only when you start the search. With no cantons chosen, it searches all of Switzerland; jobs near your home then come first. It always searches the **Niches** without a place, so across all of Switzerland; with cantons chosen, it keeps only the jobs in those cantons, in your places or with remote work, meaning that the title or ad mentions, for example, **remote**, **Homeoffice 100 %** (home office) or **ortsunabhängig** (location-independent). Whether remote work counts follows your search profile: if it says **Remote: nein** (remote: no), it does not count, and the app filters out such jobs outside the region; with **Remote: ja** (remote: yes) or without this entry, it counts. You decide otherwise on **Set up search** under **Advanced**, **Niches** with the switch **Keep niche results outside the region when the ad mentions remote work**; below it the page says whether it follows the search profile or your choice, and **As in the search profile** takes your choice back. On **Set up search** it is in the **Region and workload** card under **Niches**. If the search cannot be started yet, the reason is shown directly under the button, for example **Complete My details first.** At the top, one line summarises the settings: search terms, region and number of portals. With **Change** or **Set up search** you open the **Set up search** page and choose the portals there under **Where do you search?** You change region, workload, what you do not want to see and the title filter under **Advanced** there as well: **Change** in the card opens the fields, **Save** applies from the next search, and the earlier version is kept as a draft. If your terms do not suit IT, ictjobs is switched off at the start. jobscout24 searches the whole canton of each of your postcodes, once per term across all these cantons together; one postcode per canton is enough. If the app knows no canton for a postcode, for example because it does not exist, jobscout24 does not search there, and on **Jobs** you see, for example, **jobscout24: The app knows no canton for the postcode 9999 and so does not search there.** If you choose one or more regions in the **Region and workload** card under **Regions for jobscout24**, jobscout24 searches in the cantons of those regions instead, and your postcodes stay saved in case you choose no region any more. The search runs through all your search terms and places, per portal in stages of at most 30 searches with a one-minute pause in between, so that the portals do not get everything at once. Before a long search, the text under **Search now** says how many searches and stages there are and roughly how long it takes; during the search, the page shows which portal it is searching with which search term and place, and at which search and stage it is. Per portal, one run fetches at most 150 new ads; the rest comes with the next search. Your search terms are on **Set up search** under **Which jobs suit you?**: you enter your own under **Add your own search term** and click **Add**. If you removed a term by mistake, **Undo** in the message puts it back in its place. The search goes through your terms from top to bottom, the most important first; a new term goes to the end. To change the order, drag a term to its place by the dots on the left, or move it with the arrows next to it, also with the keyboard. The new order applies from the next search, and the earlier version is kept as a draft. What each term and each place brought in the latest search runs is on the same page (see [What the search brings](#what-the-search-brings)).
2. **Decide**: New results are under **New**. If a result has no grade yet, **Rate** lets the AI assess how well it suits you; **Rate all** above the list does this for all of them, with the estimated cost next to it. While it runs, the box says which ad the extension is currently fetching and which jobs the AI is currently rating. For the chosen result, click **Prepare application**: the app creates the application and opens it. **Save** creates it with the status **Saved** without opening it; the message **Saved.** leads to it with **Open the application**. **Does not fit** takes the result out of **New** and puts it under the tab **Does not fit**. From these jobs the app suggests what the search leaves out in future. **Not now** is for a job that fits but that does not work out right now: it goes under the tab **Not now**, and the app learns nothing from it for the search. After **Save**, **Not now** and **Does not fit**, the message offers **Undo** until you move on. It puts the result back where it was. If **Save** created an application for it, **Undo** removes the application only as long as nothing else has been done with it; otherwise the application stays, and the message says so. In a narrow window, where the details are under the list, **↑ Back to the list** at the top of the details takes you back to the chosen result in the list. If it is advertised again, the new ad appears under **New**, with your own stars and, in the line, something like **previously set aside on 19.10.**; it gets an AI grade like any new result. In the details, **Set aside before** appears above the buttons with the day and the AI's grade from back then, and **View the earlier job** shows the old result. It stays under **Not now**, with **Advertised again on …** and **Open the new ad**. Your latest decision counts: if you put the new ad under **Does not fit**, the job no longer comes under **New** even if it is advertised yet again. Under **Not now** and **Does not fit**, **Restore** brings a result back to **New**, and the other button puts it in the other tab. Both tabs sort the results by the day of your decision, the newest first, under **This week**, **Last week** and **Earlier**. Results that became an application are under **In applications**, each with its status from **Applications**, for example **Applied** or **Rejection**. **Show** under the list displays the closed ones. The app recognises a job not only by the link but also by company, title, place and workload. If a job from your applications comes back with a new ad, it does not appear under **New**, and the application gets the new ad. A job under **Does not fit** that comes back stays there, with its grade; under its title it says, for example, **Advertised again on 18.11. The job stays under “Does not fit”.** After such a search run, a line above the list says how many ads the app already knew. If the same ad appears several times on one portal, it is a single result; **The same ad 4 more times on jobs.ch** opens the other links. For an ad from a recruiter, the app does not know the company: if it suspects a job from your applications behind it, the result says **maybe the same job**, and the details lead to that application. You decide whether it is the same. To save several at once, use **Save all from grade …** under the list: choose the grade, the app first says which results these are, and saves them only when you confirm. Results without a grade and results under **Not now** or **Does not fit** stay as they are.
3. **To apply**: **Today** shows what is next to do, and the **Applications** page shows the next step of each application. Open an application. If the job came back with a new ad, **Advertised again** appears at the top with the day and **Open the new ad**; the original link and the saved job text stay. In **Applications**, this appears for open applications in the line under the title, for example **advertised again on 18.11.** Under **CV** you choose the variant or use **Create CV** to create a CV for this job (see [Create a CV for a job](#create-a-cv-for-a-job)). Under **Create and check documents** you choose whether the documents are created as **Cover letter and CV**, two PDFs as given, or as a **Dossier**. With a dossier, one line summarises design, mark and colour as well as welcome and thanks; **Design the dossier** opens a window for this with a preview of the cover page. Under **For this application** you choose the design, under **Design per page** one for individual pages, plus welcome and thanks; this only applies with **Apply**, and **Cancel** asks **Discard changes?** if you have changed texts. Mark and colour under **For all dossiers** apply to all dossiers and are saved immediately. Then click **Create documents**. If a cover letter is still missing, the AI first drafts one; this can take up to a minute. The draft is a starting point: read it, adapt it to the job and the company with **Edit the cover letter**, and then click **Approve**. Each paragraph has its own field; below it, it says roughly how many lines it needs. With **Save** the new text applies and the approval is lifted; **Recreate the documents** rebuilds the PDFs. You change recipient, place and date with **Edit as text (for experienced users)**. The app checks the created PDFs under **Create and check documents**: how full the last page is, whether a heading stands alone at the end of a page, and whether text runs over the margin or over other text. Each finding names the document and the page and has a button **Leave as is**; the form only opens once you have looked at and confirmed every finding. What is in order is folded away below, for example **6 checks passed**. If the CV is too long even when set as tightly as possible, the finding says how many lines too many there are, and instead of **Leave as is** there are cuts to tick below it, for example **3 bullet points from “Position, Company” (2015–2018)** or a whole section; the first one is already ticked. **Recreate shortened** recreates the CV and the dossier without what is ticked, **Allow three pages** allows three pages. Both apply only to this application: My details and variants stay as they are. As long as the CV is too long, the check does not say how full its last page is; that page is dropped anyway. If the CV is still too long afterwards, the app reports **Shortened and recreated. The CV is still too long; the next cut is ticked.**, and the finding comes back with the next cut ticked. If three pages are allowed and the CV is still too long without any cut left, the finding says how many lines too many there are. You can then shorten further with **Create CV**, only for this application, or under **My details**, for all. The finding only has **Leave as is**; the form only opens once you have clicked it. After the last cut, the app reports **Shortened and recreated. The CV is still too long; to shorten it further, use “Create CV” or “My details”.** What has been left out is under **CV**, after **Create CV** and **Adapt CV**, at **Left out for this application**, and **Restore** takes it back in. If you have allowed three pages, the line **Three pages allowed, only for this application.** with **Back to two pages** appears below it. With **Back to two pages** at **Three pages allowed**, the limit of two pages applies again. If the cover letter is longer than one page, the app sets it as tightly as possible so that you can see how much is still too much. The finding says how many lines it is and has two buttons: **Shorten in the cover letter** leads to the step **Cover letter**, where **Longest paragraph** appears above the longest paragraph; **Edit the cover letter** right next to it opens the text. **Shorten in the cover letter** opens the text with the cursor in the longest paragraph. After shortening, click **Create documents** again. **Leave as is** uses the cover letter as it is. Only you shorten it. For each document, a tile shows the first page and below it how many pages it has. If the app changed the layout so that no page stays almost empty and the page count is kept, a few words say how, for example **1 page · set slightly tighter**, **2 pages · set slightly more loosely** or **2 pages · set as tightly as possible**; for the dossier with the part, for example **7 pages · CV set slightly tighter**. A cover letter that is too long stays set as tightly as possible, for example **2 pages · set as tightly as possible**. A CV that is too long stays set as tightly as possible, like a cover letter that is too long, for example **5 pages · set as tightly as possible**. For both, the finding above says how much too long it is. **Open as PDF** shows the whole PDF, and a link leads to where you change it: **Adapt for this job** to choose the CV variant, for your own PDF **Change in CV and files**, **Edit the cover letter** for the cover letter and **Design the dossier** for the dossier. After creating, the chosen format is shown as a single line above the attachments, for example **Format: dossier, Seal**; **Change format** shows the tiles again. The attachments are in one line; **Change attachments** opens the list of certificates, and **Save selection** keeps the choice. Then **Open the form** opens the company's form, and the extension fills it in. If you already have a finished CV, creating one is not needed (see [Use ready-made files](#use-ready-made-files)).

![Section Create and check documents after Create documents: in yellow the finding CV: 3 pages, at most 2 allowed, with about 14 lines too long, below it under Leave out for this application four cuts to tick, the first one ticked, 3 bullet points from “Datenanalystin, Aare Versicherungen AG” (2013–2015), then the buttons Recreate shortened and Allow three pages and the sentence that My details and variants stay as they are, below it folded away 6 checks passed, one tile each for CV and cover letter with the first page and below it the number of pages, for the CV 3 pages · set as tightly as possible, for the cover letter 1 page · set slightly tighter, with Open as PDF and the link to change it, below that the line Format: Cover letter and CV with Change format, at the very bottom the line of attachments with Change attachments](bilder/en/pruefung.jpg)

You always send an application yourself.

**Language of the documents:** If you apply in more than one language (under **Settings**, **AI, budget and language**), the line under the title of an application says in which language the CV and cover letter are made, for example **Documents in French, matching the ad**. The app suggests the language of the ad; it recognises it on your computer, without AI. **Change** shows your application languages, and a click on one saves it for the CV, the cover letter and the AI's draft. If there is already a cover letter, headings and date follow at once and the text stays as it is: the app says, for example, **The cover letter is still in German.** with **Draft again in French** and **Change it myself**; the change cancels an approval. With only one application language, the line only appears when the ad is in another language, with the link **Change application languages**.

**Change the status:** At the top right of an application's page is its status, for example **Applied**, with a small arrow pointing down. A click on it opens the list of all statuses; the current one has a tick. With the arrow keys you choose another one, Esc closes the list. A click on a status saves it immediately without the page reloading, and the **Next step** card and **End the application** follow it. For **Interview**, the app asks for the day of the interview; **Save** keeps it. **Withdrawn** and **Discarded** need two clicks: after the first, it says, for example, **Really withdraw? Click again**. If an application is closed, the card says, for example, **Closed: rejection on 06.12.2026.**, and **Reopen** makes it open again.

As long as you are waiting for a reply, the card **Interview** has **Rejection** and **Offer**; the company's reply is thus recorded with one click. If the interview is in the past, the card asks **How did the interview go?** with **No answer yet**, **Another interview**, **Offer** and **Rejection**, as on **Today**. After every change of status, whether in the list or with a button on the card, **Undo** stands next to the status for 8 seconds; a click restores the previous status, with its data. You change the status only here at the top; it is not in the window **Edit details**. If you are registered with the RAV, then after sending, **Job-Room: not entered yet** appears next to the status with the button **Mark as entered**; in a narrow window the button is below it. Click it when you have entered the application in the Job-Room; after that it says, for example, **Job-Room: entered on 06.12.2026**, and **Undo** takes this back for 8 seconds. In Job-Room, the extension shows rejections in the list of work efforts in grey and at the bottom; it changes nothing in the entries themselves.

![Upper part of the page of an application for Business Analyst at Muster Bank AG, on the left the sidebar: at the top right the status Applied with an arrow pointing down, the list open with Saved, To apply, Applied with a tick, Interview, Rejection, Offer, Discarded and Withdrawn, next to it Job-Room: entered on 27.11.2026; below it the Next step card: Wait for the reply, “If there's no reply by 10.12.2026, follow up.”, with the buttons Interview, Rejection and Offer and the link To the applications](bilder/en/bewerbung-stand.jpg)

**Change the status in the list:** On the **Applications** page, the status of each row is the same button with an arrow, with the same statuses, the day for **Interview** and two clicks for **Withdrawn** and **Discarded**. The row then stays where it was, even if the new status belongs to another tab; the row then says under the status, for example, **Now under “Closed”**, and the numbers at the tabs are correct immediately. It only moves to its new place when you change the tab, the search or the sorting. For 8 seconds, **Undo** stands in the row; a click restores the previous status, with its data. The row's tick and **Discard ticked** stay as they are.

**Delete an application:** An application that you have not sent yet, for example a duplicate entry, you delete on **Applications** with the grey × at the end of its row; in a narrow window it is at the top right of its card. The row asks **Really delete?**: **Delete** removes the application, **Keep** or Esc leaves it. After that, in its place it says, for example, **Deleted: Data Analyst, Fiktiv Versicherung AG.**, for 8 seconds with **Undo**, which brings it back with its files; the numbers at the tabs are correct immediately. On the application's page, the link **Delete application** is under **End the application** for this. A sent application has no × and cannot be deleted; for the job search it counts as a work effort; you end it with **Withdraw**. What is deleted stays under **Drafts and versions**, and if the application came from a result, that result is then under **Not now**, unless another application belongs to the same job.

![Applications page, the sidebar on the left, tab All with four applications and the columns Job and company, Status, Grade, Next step, Due, Added and Status changed. For each application not yet sent there is a grey × at the end of the row. The second row, a duplicate entry Netzplaner:in at Beispiel Energie AG, has a red background and asks Really delete? It leaves the list and the counts and stays under Drafts., on the right the buttons Delete and Keep. The row with Applied at the top and the one with Rejection at the bottom have no ×.](bilder/en/bewerbungen-loeschen.jpg)

**Go to the next application with the same status:** On the page of an open application (**Saved**, **To apply**, **Applied** or **Interview**), at the top right, on the line with **Applications ›**, it says, for example, **2 of 5 · Next in “To apply” ›**; in a narrow window it is below. The link leads to the next application with the same status, in the order in which you last sorted and searched the list on **Applications**, even if you opened the application via **Today**; with no sorting of your own, in the order the list shows by itself. The status you started with applies: if you change an application's status on the way, for example to **Applied**, the link still goes on to the next one in **To apply**. For the last one it says **No more in “To apply”** with the link **Back to the list**; if it is the only one in its status, nothing is shown there. With the browser's back button you get to the application before.

### Create a CV for a job

On an application's page, under **CV**, you use **Create CV** to put together a CV specifically for this job. The app builds it from your details under **My details**; you choose separately what it contains and how it looks. This is optional: without it, the CV chosen under **CV variant** applies.

![Page of an application with the section CV for this job open: under 1 · Content the box AI suggestions for this job after clicking Get proposals, with two ticked recommendations and their reason, View the text sent to the AI and the line AI proposal applied: 2 recommendations; beside it Preview · 1 page with the first page of the CV, View large and Open as PDF](bilder/en/bewerbung.jpg)

1. **Content:** The entries are arranged by section, such as experience, education and training, projects and certificates. With the tick you decide which of them go into this CV, with the arrows their order within the section. **Job title** and **Profile summary** come from your details; here you shorten and rearrange them for the job. You change the details themselves under **My details**.

   **AI suggestions for this job:** Once the AI is set up and the job ad text is saved, **Get proposals** is there; nothing goes to the AI when you open it. Beside it you see roughly what it costs and how long it takes, and **View the text sent to the AI** shows beforehand exactly the text that would go to the AI. After the click, the AI suggests which entries to drop, which to bring forward and how the profile summary gets shorter, and the suggestion is applied straight away. Without a tick, a recommendation no longer counts as a whole. Above it are at most five recommendations with a tick, each with a short reason, such as **“Kleines Spiel in Godot”: leave out, “datenatlas”: move to the front**. If you remove the tick, that recommendation no longer counts as a whole; what you changed yourself stays. The AI only rearranges and shortens: it gets only the job ad text, the chosen entries and the sentences of your profile summary, and the app accepts nothing that is not in your details. It is saved only with **Use this CV**. Without AI, **Turn on AI** is there instead, without a job ad text a note with **To the job ad text**; otherwise everything is as above. If the AI budget for the month is used up, **Get proposals** is locked, and the line beside it says from which date the AI works again. If there is already a saved CV for this application, **Ask for new proposals** fetches new suggestions; even then it is saved only with **Use this CV**.
2. **Appearance:** **Two columns** puts photo and contact details in the header and the content in two columns, **One column** puts everything plainly one below the other, without a photo. The tick **With photo** decides whether this CV shows your photo; the default is what is set under **CV and files** at **Show in the CV**. **Change colour and mark** opens the choice of a mark made from your initials, small in the footer of every page, and a colour for lines and headings; below it you see what is chosen, such as **Mark: Ring · Colour: Burgundy**. The defaults are **No mark** and **Matching the design**; the CV then looks as it did before. Your logo as a mark is available as soon as you have uploaded one under **Design the dossier**. The choice applies only to this application; other CVs stay as they are. A dossier has design, colour and mark from **Design the dossier**; it takes the photo from here.

   ![Part 2 · Appearance in CV for this job: Two columns chosen, With photo ticked, beside it Change colour and mark, below it the line Mark: Ring · Colour: Burgundy; open the marks No mark, Ring, Block, Intertwined, Line and Dot, each with a short sentence, Your logo locked with the note to upload a logo first; below it the colours with Matching the design (Slate blue) across the full width and Burgundy chosen; at the bottom the note that the choice applies only to this application; beside it Preview · 1 page with photo and burgundy lines](bilder/en/lebenslauf-aussehen.jpg)

   **Preview:** Beside the choices, on a phone directly above **Use this CV**, the app shows the first page of the CV as it builds it, and above it the number of pages, such as **Preview · 2 pages**. It follows every change to entries, order, job title, profile summary and appearance as soon as you pause briefly. **View large** shows all pages large, **Open as PDF** the preview as a PDF. Nothing is saved by this, and nothing goes to the AI. If no entry is ticked or My details contains something the app cannot read, what to do is shown instead of the preview.
3. **Save:** Under **Name of the version** the app suggests the job and the company. Click **Use this CV**. The CV is then a version of its own: it applies to this application, can be chosen under **CV variant** like any variant, and your details stay as they are. If you open **Create CV** again later, **Use this CV** replaces this version. **Cancel** closes the section without saving anything.

This is something different from **Choose appearance** on the **CV and files** page: there you choose the design for all new CVs that the app builds from your details, and new applications take it over. What you choose with **Create CV** for an application applies only to that one job. CVs that have already been created stay as they are in both cases.

### What the search brings

On **Set up search**, under **Which jobs suit you?**, each search term shows what it brought in the last 3 search runs, such as **36 searches · 40 results · 5 new · 3 grade 4 and up · 12 filtered out**. A search is one query on a portal with one term and one place, a search run is everything that runs after a click on **Search now**. **New** are the results the app found for the first time in that period, **grade 4 and up** those of them that the AI rated 4 or better, and **filtered out** the titles that the title filter did not let through. If the search finds a job through several terms, it counts for each. If a term brought no result in 3 search runs or all its results were filtered out, by the title filter or without a required word, **unproductive** is shown beside it; this way you see which terms you could remove or change. **Where a term finds nothing** below the list names every term that came up empty on a portal in every search, such as **“Lernbegleiter” on ictjobs: 18 searches in 3 search runs, no result.** You can restrict such a term in the search profile to the portals where it finds something, as described under [Edit the search profile by hand](#edit-the-search-profile-by-hand); the list then shows something like **only jobs.ch, Job-Room** for it (the page shows the portal's name, the search profile its short form such as `job-room`), and the announcement before a long search run counts only the searches that really run.

If a broad term brings many jobs from other occupations, you can give it required words, such as **Berufsbildner (nur mit Informatik, ICT, Plattform)**: type it like that under **Add your own search term**, or write it in the search profile, as described under [Edit the search profile by hand](#edit-the-search-profile-by-hand). Below the term you then see **Required words: Informatik, ICT, Plattform**, for a term restricted to portals in the same line, such as **only jobs.ch, Job-Room · Required words: Informatik, ICT**. A job that came only through this term and whose title and ad mention none of the words is not kept by the app; the term's line counts it, such as **· 18 without a required word**, and **Filtered out without a required word (18)** below the list names the term with the number of its results and up to 3 titles as examples, such as **“Berufsbildner”: 18 results, for example “Koch/Köchin EFZ – Berufsbildner/in”, …** If a job also came through another term, it stays. The app does not load such an ad again at the next search run, unless you change the required words.

If a term appears twice in the search profile, such as in the **core list** and among the **niches**, or if one term is entirely contained in another, such as **Kursleiter Informatik** in **Kursleiter**, **Searched twice** below the list shows each such pair with the searches it costs per search run, such as **“Kursleiter” is listed twice: in the core list and among the niches.** For a contained term it also says how many of its jobs also came through the broader term. A term that is in the core list and in a line such as **Nur jobs.ch, Job-Room** is also doubled: it then runs on all portals anyway. With one click you remove an entry, for example with **Remove from the niches**; the message says how many searches the next search run saves, and **Undo** brings the entry back. With **Keep both** everything stays as it is, and the app does not ask again about this pair. If the app searches a portal such as **ictjobs** only because of this entry, the note says that it drops out without it. The app removes nothing by itself. This note does not exist for the apprenticeship search.

In the card **Region and workload**, **What the places bring** shows the same per portal and place, such as **jobs.ch, Aarau: 24 searches · 30 results · 4 new · 2 grade 4 and up**, here too with **unproductive** if a place brought no result in 3 search runs or all its results were filtered out, by the title filter, without a required word or outside the region. Searches without a place are shown there as **jobs.ch, no place**, the **niches** of all portals together in one line, such as **No place (niches): 30 searches · 15 results · 4 new · 1 grade 4 and up · 31 outside the region**; in **Where a term finds nothing** a niche term is followed by **(niche)**. **Outside the region** means: the job came only through the niches, it lies outside your cantons and places, and neither title nor ad mentions remote work. The app does not keep such jobs; below the line it says where most of them were, such as **Outside the region, not remote: Luzern 12, St. Gallen 7, Lugano 4, 8 other**. If the switch **Keep niche results outside the region when the ad mentions remote work** under **Advanced**, **Niches** is off, because you switched it off or because your search profile says **Remote: nein**, remote does not count: the app then filters out every such job outside your cantons and places, and the line reads **Outside the region: …**. The app does not load such an ad again at the next search run, unless you change cantons or places or the switch is on again. If the app is not sure of the canton of a place, such as Buchs or Wil, it keeps the job, likewise with several places if one of them lies in the region, and if the only place given is **Homeoffice**, **Remote** or **Schweiz**. Without chosen cantons and in the apprenticeship search this does not apply. Results from search runs before version 0.3.3 count as **Not specified**: the app did not record back then which term they came through. In the apprenticeship search the figures are per occupation; the app does not show the places there, because the search covers the area around your home.

jobs.ch also searches the whole canton for every place. If two of your places for jobs.ch are in the same canton, the card **Region and workload** says so at the later place, with the searches it costs per search run, such as **Aarau and Baden are both in the canton of Aargau.** With **Remove Baden** the app takes the place out of the line; the message says how many searches the next search run saves, and **Undo** brings it back; with **Keep** it stays, and the app does not ask again about it. The note exists only for places whose canton the app knows for certain, so not for a name that exists in several cantons, such as Buchs or Wil.

The title filter under **Advanced** checks every title before the app reads the ad. A term matches as a whole word and also as the beginning or end of a longer word, never in the middle: **Software** matches **Softwareentwickler**, **Bildung** matches **Erwachsenenbildung**, **Praktikum** matches **Sommerpraktikum**. If a term is to match only as a whole word, write **(ganzes Wort)** after it (German for “whole word”), such as **Sales (ganzes Wort)**: it then filters out **Sales Manager** but not **Salesforce-Entwickler**. For a group with a slash the addition applies to every term, so **Intern/Trainee (ganzes Wort)** applies to both. Terms of at most three letters such as **KI** or **PhD** always match only as a whole word. What the filter did in the last search run is shown under **Titles that fit** and **Titles that do not fit**: per term something like **8 titles let through, for example “…”, “…”**, with at most 3 examples, and at the end how many titles were filtered out without a matching term. The examples come only from your own last search run; before the first one, **Examples come after the next search run.** is shown. In the card **What you don't want to see**, **What the title filter filtered out** under **In the title** leads straight there.

### Check search terms

If a term from the title filter lets through many results that do not fit, **Jobs** shows the note **One term lets a lot of unsuitable jobs through** above the list. The app counts this itself, without AI: as soon as at least 30 results have a grade, it checks whether one term alone brings many of them in and most of them have a grade below 4. The note names the term, the figures and examples. With **Hide** it does not come back for this term.

**Have the search terms checked**, in the note or under **Set up search**, asks the AI for a suggestion. Beside it you see roughly what that costs. If the AI budget for the month is used up, **Have the search terms checked** cannot be chosen; beside it you see from which date the AI works again. Under **What goes to the AI?**, **View the text** shows exactly the text that would be sent, without sending it. The AI gets your search profile, your CV with placeholders for name, address and contacts, as well as the title and grade of the rated results, titles of filtered-out jobs and figures for every search term, no ad texts. For now this exists only in the job search.

While the AI works, **What the app counted** is already shown at the top: what each search term brought in the last 3 search runs, counted by the app, not by the AI. Only terms with a label are listed. **unproductive** means the term brought no result in these 3 search runs, or all were filtered out, by the title filter or because they mention no required word, such as **“E-Learning-Autor” unproductive: 36 searches, no result.**; if results were filtered out, the line says why, such as **“Berufsbildner” unproductive: 3 searches, 24 results, all filtered out: 6 by the title filter, 18 without a required word.** **overlapping** means all its jobs also came through other terms, such as **“Kursleiter Informatik” overlapping: 14 jobs, all also found through “Kursleiter”.** The app counts results at every search, so a job that turns up several times counts several times; it counts jobs only once. If no term has a label, **Every search term brought results of its own in the last 3 search runs.** is shown there. Under **All search terms with numbers** you see all terms with searches, results, filtered-out results (by the title filter, without a required word or outside the region), jobs only through this term and jobs with grade 4 and up, then the **niches**, each with **(niche)** after the name, such as **Lernatelier (niche)**, and with the number of their results outside the region, such as **Lernatelier (niche) · 9 outside the region**; these count among the filtered-out ones. The niches are counted the same way but get no label. The figures exist only after 3 search runs since version 0.3.3; until then the app says how many there are so far and marks nothing.

The AI suggests changes: replace a term that is too general with more precise ones, add a missing search term or exclude a word from unsuitable titles. With the figures it can also remove a term, such as **Remove “E-Learning-Autor”**, merge two terms, such as **Merge “Kursleiter Informatik” into “Kursleiter”**, move a term to the **niches**, which search without a place, or search it only on certain portals, such as **Search “Lernbegleiter” only on jobs.ch, Job-Room**. For the AI the figures are evidence, not orders: a rare term of a search direction that matters to you may stay. It never simply suggests removing a term with the label **overlapping**, at most merging it. The term's label is also shown on the change's card. When moving to the niches and when restricting to portals, no term is added and none dropped; the card therefore has a single switch, such as **Lernbegleiter, to the niches**, which when switched off **stays**. **How the app will search afterwards** then also shows the niches and the lines such as **Nur jobs.ch, Job-Room**. Under **AI proposals** every change is a card with a tick, a reason and evidence; a link shows the results the evidence rests on. You switch every term on or off with one click, also with the keyboard: in the card, a new term is marked **new**, a term that the change removes **removed**; if you switch it off, **stays** is shown there. The card's tick switches all its terms together; if only some are switched on, **Partly applied** is shown. Below, under **Current terms**, are all the other terms of your search, by area, all switched on at first; whatever you switch off is removed when you apply. **How the app will search afterwards** shows the result. Figures and limits follow your choice at once. If there would be too many terms, the line under the button says how many you still have to switch off, such as **Please switch off 3 more**, and **To the current terms** leads there. If your search from earlier already has more terms than allowed, there just must not be more. Only what you apply with **Apply selection** is changed; until then the search profile stays as it is. If the suggestion does not suit you, write under **Suggest again** what should be different; your text goes to the AI with the suggestion.

After applying, **Undo** brings back the previous state, as long as nobody else has changed the search profile. The state before every change also stays under **Drafts and versions**; you open the page on **CV and files** with **View earlier versions**.

### Exclude a word from “Does not fit”

If at least three jobs under **Does not fit** have the same word in the title, **Set up search** suggests under **What you don't want to see** to exclude it, such as: **Under “Does not fit”, 3 jobs have “Aussendienst” in the title.** Below it says how many jobs that are not under **Does not fit** also have the word in the title. The app counts this itself, without AI and without cost. Jobs under **Not now** never count as jobs that do not fit. It never suggests words from **Titles that fit**. **Stop showing “Aussendienst”** puts the word under **In the title**; this applies from the next search, and the earlier state is kept as a draft. **View the 3 jobs** shows exactly these jobs on **Jobs**. **Not now** sets the suggestion aside until more jobs under **Does not fit** have the word. Without one of these clicks nothing changes. This exists only in the job search.

### Reasons from “Does not fit” by the AI

Under **What you don't want to see** on **Set up search** there is **Reasons from “Does not fit”**. From three jobs under **Does not fit**, **Have reasons suggested** asks the AI to find reasons that several of them share, such as the workload, the place of work, a word in the title or an area such as “retail”. Beside it you see roughly what that costs and, with an invitation code, what is left of the month's budget afterwards. If the budget may not be enough for it, it says instead how much is still left in the budget; the button stays. The AI gets only title, company, place and workload of the jobs under **Does not fit**: no CV, no search profile, nothing about you. Under **What goes to the AI?**, **View the text** shows exactly the text that would be sent, without sending it. Only jobs under **Does not fit** that the search profile does not yet exclude are counted: jobs whose title has a word under **In the title** do not count, nor do jobs under **Not now**. With fewer than three such jobs it only says from when it works; then nothing goes to the AI. After a run the button reads **Ask for new proposals**.

Each suggestion names the exclusion, where it goes (**In the title** or **In the ad**), the reason and the jobs under **Does not fit** it rests on, such as **From 3 jobs under “Does not fit”:** with title, company, place and workload. The app shows only suggestions that rest on at least two of your jobs under **Does not fit**, and none that are already excluded or hit words from **Titles that fit**. **Apply** enters the exclusion; the earlier state is kept as a draft. **In the title** applies from the next search, **In the ad** from the next assessment. **Undo** in the suggestion removes exactly this entry again. If you enter the same exclusion elsewhere or remove it, for example with **Change**, the suggestion shows this right away. Until you click **Apply**, the search profile stays as it is. If the AI is not set up yet, **Set up AI** opens; if the AI budget for the month is used up, the message says from which date the AI works again. This exists only in the job search.

### Exclude a point of the assessment

In **The AI's assessment**, under every point at **What is missing or uncertain**, there is the button **Don't show again**. One click shows, right at the point, what the app enters on **Set up search** under **What you don't want to see**: if a word of the point appears in the job's title, such as “Pikettdienst” (on-call duty), it suggests this word **In the title**; otherwise the point up to the first comma or semicolon **In the ad**. The app picks this itself, without AI and without cost. You choose the place, change the entry and click **Add**; with **Cancel** or the Esc key everything stays as it is. **In the title** applies from the next search, **In the ad** is read by the AI as an exclusion at every further assessment; but the job still appears in the list. If something does not work, the reason is shown in the form above the buttons. **Undo** in the confirmation that appears in place of the form removes exactly this entry again; the state before also stays as a draft. If a point is already excluded, **Excluded** is shown instead of the button. This exists only in the job search.

![The AI's assessment on the Jobs page with the form open under the point “Pikettdienst (on-call duty) every four weeks”: Where to add it? with In the title and In the ad, the field What should not appear with the suggestion Pikettdienst and the buttons Add and Cancel](bilder/en/ausschluss-uebernehmen.jpg)

### Companies and kununu

On **Jobs**, in the tab **Companies** beside **New**, **In applications**, **Not now** and **Does not fit**, every company from your results and applications is listed, along with what kununu says about it. In the apprenticeship search the tab is called **Host companies**.

On kununu, current and former employees rate their company, and for host companies apprentices do too. 5 is the best value, 1 the worst. The values come from these employees, not from the app. Below 10 reviews a value says little; the app then writes “not very telling”. After 90 days it counts as out of date, and the app offers **Re-check**. The app's grade is something different: it says how well a job fits your details.

The app asks kununu only when you click **Check**, never by itself. Only the company name goes to kununu; your details stay on this computer. With the extension, the app reads the value and number of reviews in a tab and enters them. Without the extension, **Check** opens the company on kununu in a new tab, and you read the value there yourself.

In the list of results the value is shown as **kununu 3.8 of 5** after the company name, dashed for few reviews. Beside the result, a line shows value, reviews and date, with **View on kununu** or **Check now**. **Check now** does the same as **Check** in the tab **Companies**.

If no value can be read, for example because kununu shows a check page, the tab stays open. Then click **Type in the value** in the tab **Companies**; every company without a value and every company whose value is older than 90 days has the button. Enter the value and the number of reviews as they appear on kununu, and click **Save**.

You decide yourself which kununu page belongs to a company:

- If kununu finds several companies, click **Choose the matching one**. Place and number of reviews help with choosing. Choose the right one and click **Assign**. If none matches, choose **None of them matches**.
- If kununu does not find the company, search yourself with **Search on kununu**. Open the company on kununu and copy the link from the address bar. In the app click **Assign by hand**, paste the link and click **Assign**. Links from kununu.com/ch, kununu.com/de and kununu.de work. After that, **Check** reads the values from this page.

Under **To clarify** the tab shows the companies where a choice is still open or where the check did not work.

### Use ready-made files

If you already have a CV, references or a cover letter as a finished file, the app uses them as they are. Open the part below that suits you.

<details>
<summary>CV and references: if you already have them as PDF</summary>

On the **CV and files** page (on the left under **My documents**), under **Your CV** you choose where it comes from. The default is **The app creates it**: from your details, in the design that you set with **Choose appearance**. If you have a finished PDF, click **I use my own PDF** and then **Choose PDF**. It is used as it is and applies to all applications for which no variant is chosen.

Under **References, reports and certificates** you drag your files in or click **Choose files**, as PDF, JPG or PNG. The app assigns each file a type by its name: **Reference or report** (employment references and school reports), **Diploma** or **Certificate**. If the type is wrong, choose the right one in the row. References go along when a form is filled in; which certificates and diplomas go along, the app suggests per application, and you choose. With **Remove** you take a file out; it stays under **Earlier versions**. The files do not go to the AI.

![Page CV and files: at the top Your CV with the choice between The app creates it and I use my own PDF and the buttons View, Choose appearance and Edit content; below it References, reports and certificates with a reference, a diploma and a certificate, each with the type to choose and Remove; on the right Photo and Earlier versions](bilder/en/meine-dateien.jpg)

For the form to also fill in name, address and contact, it still needs the details under **My details**. Without them these fields stay empty, and you enter them yourself.

</details>

<details>
<summary>Your own cover letter: if you wrote it yourself</summary>

You upload your own cover letter as a PDF on the application's page, under **Own cover letter**. It applies only to this application and instead of a draft. As long as it applies, the AI neither drafts nor checks a cover letter there; you compare the content with the ad yourself. If you remove the file, the draft applies again.

</details>

<details>
<summary>If an upload field in the form stays empty</summary>

If a form has only one field for a file, the app builds one combined PDF from them. If you have chosen a dossier for the application, it is the dossier, with the supporting documents behind it; forms with their own fields for CV and cover letter still get the individual files. If an upload field stays empty anyway, click **Show files in a folder** in the bar or on the application's page. The app then puts all the application's files into a folder, opens it and names the path. From there you drag the file into the form. Or you paste the path into the file dialog: on a Mac with ⇧⌘G, on Windows in the “File name” field. The app cannot steer the file dialog directly into this folder; the browser does not allow it.

If you replace a file while a form is open, the form keeps the earlier version. Reload the form so that it gets the current one. Do not swap the file there by hand: with “Sent? Yes”, the app records what the form got from it.

</details>

### For apprenticeships

The app is set up by an adult who is your parent or legal guardian. They install everything exactly as described above, choose **An apprenticeship** in the setup and confirm this in the consent for the AI. Feel free to join in, especially for the computer's warnings.

After that, the following is different:

1. Under **My details** you choose the **Apprenticeship search**. The questions guide you through everything that is needed.
2. The page with your results is called **Apprenticeships**. Don't know yet which occupation suits you? On **Apprenticeships** you open **Set up search**; there the AI can suggest occupations under **Have the AI suggest occupations**. If the consent is still missing, it says **The AI is still off.** A click on **Turn on AI** shows the text about it. What you have written stays, and after **Agree** the suggestions come. You decide which ones you add to your search. An occupation you already know, you enter yourself under **Add your own occupation**, with EFZ or EBA. If you removed an occupation by mistake, **Undo** brings it back. The search goes through your occupations from top to bottom, the most important first; a new occupation goes to the end. To change the order, drag an occupation to its place by the dots on the left, or move it with the arrows next to it, also with the keyboard. The order is also the priority of your occupations: this is how they are listed under **My details**, and this is how the AI reads them when it assesses. The new order applies from the next search, and the earlier version is kept as a draft.
3. Under **Set up search** you also choose whether you are looking for apprenticeships, trial apprenticeships or both. The extension then searches on LENA (berufsberatung.ch) and yousty. Under **Where do you search?** you can switch one of them off. You change your place of residence, radius and cantons there under **Region and workload** with **Change**.

You always send your application yourself.

## When needed

### Updates

**App:** If there is a new version, the app asks when it starts, in a window. Click **Install**, or click **Later** and carry on working. A notice then appears at the top with **Update now**, and the app asks again the next time it starts. With **Check for updates** under **Settings**, **About the app**, the app looks for a new version straight away, except in the version from the Microsoft Store, which gets its updates through the Store. When you **Quit**, the new version installs itself in the background, and it runs the next time you start the app. Your data and settings are kept. On Linux you update by hand, see [On Linux](#on-linux).

**Pre-releases:** New versions sometimes come first for trying out. If you want to test them, switch on **Offer pre-releases as updates** under **Settings**, **Advanced**, **Pre-releases**. Pre-releases may still have errors. By default you only get released versions.

**Extension:** If you installed it from the store, the browser keeps the extension up to date itself. If you loaded the app's folder under **Load without a store**, the app brings the new version with it, and the extension reloads itself as soon as the app is running and no search or form is open. You do not have to do anything. Developer mode must stay switched on for this. If the **Setup** page still shows a different version, open `chrome://extensions` or `edge://extensions` and click **Reload** on the extension. This is also needed once when you move to the first version with this feature. A copy from the ZIP file does not update itself; how to renew it is described under [Load the extension as a ZIP file](#load-the-extension-as-a-zip-file).

<details>
<summary>Moving from version 0.2.10 or older: if your app is still called Bewerbungsassistent</summary>

Up to version 0.2.10 the app was technically called “Bewerbungsassistent”. From there it does not update itself: it only shows the link for downloading. Download the new version by hand once and install it as described under [Install the app](#install-the-app). After that it works by itself again.

On the first start, the new version takes over your settings, the data folder and the access to the AI. The Mac may ask once for your keychain password. If you decline, redeem your invitation again. An old app that is still open is closed in the process.

What remains to be done by hand:

- **Mac:** Delete the old app “Bewerbungsassistent” from “Applications”. Windows removes the old version itself.
- **Extension:** Remove the old extension on the browser's extensions page and add the new one, as described under [Add the browser extension](#add-the-browser-extension).
- **Your own Claude subscription:** Download the three skills in the app again and replace them in Claude, and restart Claude Desktop once. If you have added the app to Claude Code: `claude mcp remove bewerbungsassistent` and run the command from the settings again.

Invitation links that begin with `bewerbungsassistent://` no longer open the app. In that case, enter the code in the app.

</details>

### Several people

Several people can use the app on the same computer. Each person has their own data folder with CV, cover letters and applications.

The simplest way is for each person to have their own user account on the computer and set up the app there. They then also have their own access to the AI.

If you share one user account, switch between the people like this:

1. Under **Settings**, **Data and backup**, click **Setup: data folder, extension and AI**.
2. In the **Looking for** step, click **Change** next to the data folder.
3. With **Choose folder…**, choose the other person's folder. The app then says “The folder already holds application data; it stays in use.” For a new person, choose a new, empty folder.
4. Click **Continue**. The documents in a folder that already exists stay as they are.

The app now works with this person's documents. A new person then enters their details under **My details**. The consent belongs to the data folder: before the first use of the AI, each person gives their own.

Before you switch, finish whatever is still open: a running search, tabs with application forms and entries you have started in the Job-Room. Otherwise what comes out of them may end up with the wrong person.

The access to the AI belongs to the computer's user account, not to the data folder. On the same account, both people therefore use the same access and the same AI budget. This also applies to an API key of your own.

### Data folder

Everything you enter in the app is stored as an ordinary file in your data folder. You can open the files with any text editor, send the PDFs or take everything into another program. You can see which folder it is in the setup, in the **Looking for** step; you reach it under **Settings**, **Data and backup**.

**Before you change a file by hand:** First create a copy of the whole folder under **Settings**, **Data and backup**, with **Create backup**. The app can no longer read a file with an error in it. It is safer to change texts in the app under **Settings**, **Data and backup**, **For experienced users: edit the contents as text**: there the app checks every change, and the old version is kept as a draft.

Which files are there and what they contain is described under [What is in the data folder](#what-is-in-the-data-folder).

### Remove the app

When you remove it, everything the app created outside the data folder on this computer goes: settings and log, the access to the AI in the keychain, also an API key of your own, the connection to the browser extension, the opening of invitation links and the entry in Claude Desktop, on Linux also the entry in the menu. The backup of the Claude settings that the app created before its first entry is deleted in the process. For a new setup you then need an invitation code or your own key again. The data folder with your details and applications always stays. None of this is needed for an update.

**Windows, installed with the installer file:** In the Start menu, right-click Bewerbungsbegleiter and choose **Uninstall**, or uninstall under **Settings**, **Apps**. The clean-up runs by itself; the message at the end says that the data folder stays and where you remove the extension.

**Windows from the Microsoft Store, Mac and Linux (AppImage):** In the app, click **Remove the app…** under **Settings**, **Advanced**. The window lists what goes; you confirm with **Remove the app**. The page then shows what has been removed, and the app closes. If the page names a part under **Not removed**, start the app again, choose your data folder again in the **Setup** and click **Remove the app…** again under **Settings**, **Advanced**. You then delete the app itself like this:

- **Microsoft Store:** In the Start menu, right-click Bewerbungsbegleiter and choose **Uninstall**.
- **Mac:** Drag Bewerbungsbegleiter from the “Applications” folder to the Bin.
- **Linux:** Delete the AppImage file you start the app with.

**Browser extension:** You remove the extension in Chrome or Edge under **Extensions**.

**Data folder:** It stays where it is (see [Data folder](#data-folder)). If you no longer need it, delete it yourself; otherwise a new setup takes it over.

### On Linux

#### Install

The current Ubuntu LTS is supported. Linux Mint is built on it and is checked as well. On other systems such as Fedora, Debian or Arch the app usually runs too, but without a guarantee.

1. Download the AppImage file and put it in a fixed folder, for example “Programs” in your user folder. The file should stay there: at start-up the app registers itself under this path, for the invitation link and the extension.
2. Make the file executable: in the file manager, allow “Run as program” under **Properties**, or in the terminal with `chmod +x` and the name of the file.
3. Double-click the file. After that, Bewerbungsbegleiter is also in the application menu.

The app opens in your browser with the “Setup” page. For the extension you need Chrome or Edge as a package from the manufacturer's site, not as a Snap or Flatpak (more under [Errors that only occur on Linux](#errors-that-only-occur-on-linux)).

#### Update

On Linux the app does not install itself: click **Download the new version**, put the new AppImage file in place of the old one and make it executable. Your data and settings are kept.

#### Errors that only occur on Linux

| Message or problem | What helps |
|---|---|
| The AppImage does not start, and a notice about FUSE appears | On Ubuntu and Mint `sudo apt install fuse3`, on Arch `sudo pacman -S fuse3`, on Fedora `sudo dnf install fuse3`. Then open the file again. |
| The extension does not find the app | Chrome or Edge are probably running as a Snap or Flatpak, such as Ubuntu's Chromium. Such browsers may not start programs outside. Install Chrome or Edge as a `.deb` package from Google's or Microsoft's site and then restart the app once. |
| “The AI access could not be stored in the system keychain” | The app stores the access to the AI only in encrypted form, in the system keychain. Ubuntu and Mint have one. On lightweight desktops it is sometimes missing: install the GNOME keyring (`gnome-keyring`) or KWallet, log in again and open the invitation link once more. |
| “The selection dialog needs zenity or kdialog” | Type the path into the field below, or install `zenity` (`sudo apt install zenity`). |

### For experienced users

Here is what most people never need: two ways to the AI without an invitation code, the files in the data folder and how to edit the search profile by hand. Both ways are optional; the invitation code alone is enough for the app to work.

#### Your own Claude subscription (optional)

If you have a subscription with Anthropic, you can also work in Claude and have the result written into the app, without an invitation. The app's AI buttons do not work this way. More in the guide [Working with your own Claude subscription](eigenes-abo.en.md).

#### Your own API key (optional)

Your own key is worth it if you want to use more AI than the budget of your invitation code allows per month, or if the search is to read additional sites. This only works with your own key.

This is what changes:

- The AI calls go straight to the Claude API, no longer through the app's AI service. Names and other personal details are replaced before sending in this case too.
- You bear the costs yourself. Anthropic bills you directly.
- Your own contract with Anthropic applies to the processing, also in the USA.

<details>
<summary>Get a key from Anthropic</summary>

Even with a Claude subscription you need an account in the Console for this, because Anthropic bills the API [separately from the subscription](https://support.claude.com/en/articles/9876003-i-have-a-paid-claude-subscription-pro-max-team-or-enterprise-plans-why-do-i-have-to-pay-separately-to-use-the-claude-api-and-console).

1. Open an account or sign in at the [Claude Console](https://platform.claude.com/).
2. Buy credit under [Billing](https://platform.claude.com/settings/billing). The API runs [prepaid](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage): once the credit is used up, it stops until you top up. You do not have to switch on automatic top-up; without it, the credit is your upper limit.
3. Create a key under [API keys](https://platform.claude.com/settings/keys) and copy it.

Treat the key like a password: whoever has it can use the AI at your expense. Do not pass it on and do not send it by email. If it ever does fall into the wrong hands, delete it in the Console.

</details>

<details>
<summary>Enter the key in the app</summary>

![Section Your own API key under Settings, AI, budget and language, with the notes, the tick box, the field for the key and the button Check and save](bilder/en/einstellungen-schluessel.jpg)

1. Under **Settings**, **AI, budget and language**, choose **Your own Anthropic key** at **Access to the AI**. The section **Your own API key** appears below it.
2. Read the notes and tick the box.
3. Paste the key and click **Check and save**.

The app checks the key with a small, free call. This check says nothing about the credit: if it is missing, you only notice at the first call to the AI. The key is then stored only in your computer's keychain, never in the data folder and never in the browser extension.

What the AI has cost per month is shown on the same page under **Costs in …** with the current month, for example **Costs in November**. This is the app's own note. What counts is Anthropic's bill.

</details>

<details>
<summary>Search other sites</summary>

With a saved key, this section appears on **Jobs**, **Set up search**, in the card **Where do you search?** below the portals; the link **Set up search** next to the key leads there. Here you enter sites that the search should also look at, for example a company's open jobs.

![Card Where do you search? on Set up search: at the top the portals with tick boxes, below them Search other sites with two invented addresses, the buttons Save sites and Allow access in the extension and the message Saved](bilder/en/einstellungen-seiten.jpg)

1. Under **Addresses**, enter at most five addresses, one per line. Simply copy the address from the browser's address bar, for example `https://www.beispiel.ch/stellen`.
2. Click **Save sites**.
3. Click **Allow access in the extension**. The extension opens a page of its own. There you click **Give permission** and confirm the browser's question. This is needed once.

From the next search on, the sites are included. If a site has a search field, the app searches there with the terms from your search profile. Otherwise it reads the jobs that are on the page. If it finds nothing, open the page with the open jobs in the browser and enter its address.

Per site and run, the search reads at most ten pages of results and thirty ads, with pauses in between. If a site asks for a sign-in or a CAPTCHA, the search skips it. The app does not do this for you.

**LinkedIn** forbids automation and may restrict or block accounts. If you enter LinkedIn as a site, this risk is yours. Other portals too set out in their terms what automation is allowed. Check this before you enter a portal.

</details>

<details>
<summary>Remove key</summary>

Under **Settings**, **AI, budget and language**, **Your own Anthropic key**, click **Remove key**. After that the app runs through the app's AI service again, and the extension gives up its access to all sites. The other sites are then no longer searched.

At Anthropic the key remains. If you no longer need it, delete it in the Console too.

</details>

#### What is in the data folder

Everything you enter in the app is stored as an ordinary file in the [data folder](#data-folder). Open the part that interests you below.

<details>
<summary>Your basics</summary>

- `cv.yaml` – your CV with all details: person, jobs, education, skills, languages. The app changes it under **My details**, and the image crop under **CV and files**, **Photo**, **Adjust the crop**. Outside the app it is a text file in YAML format following the JSON Resume schema, which other programs for CVs also know.
- Your photo, for example `foto.jpg` – the file named in `cv.yaml` under `basics.image`. It remains an ordinary image. If you did not give a photo at the start, upload it under **CV and files** with **Add photo**, as JPG or PNG. The app then stores it as `foto.jpg` or `foto.png`, without the details about camera, place and time that a photo otherwise carries.
- `fotos/` and `fotos.yaml` – further photos, if you upload more than one under **CV and files**, and the list of all photos with their crop. Under **Your photos** you choose with **Use** which photo is active; new CVs and dossiers use this one. What is already created or sent keeps its photo. A photo that is not active can be removed with **Delete**; it stays under **Drafts and versions**.
- `logos/` – your own logo for the dossier, if you choose one in an application under **Design the dossier**, **For all dossiers**. The choice of mark, colour and logo is stored in `cv.yaml` (`x-zeichen`, `x-akzent`, `x-logo`). The logo never goes to the AI.
- `suchprofil.md` – what you are looking for: occupations and search terms, region, portals, exclusions. The app changes it under **My details** and on **Jobs** under **Set up search**. A text in Markdown format, readable in any editor.
- `anschreiben/stil.md` – your style profile: how your cover letters should sound. `anschreiben/bausteine.md` – your text blocks: sentences and examples that the AI may use in cover letters. Both are created under **My details** and can be changed under **Content as text**.
- `jobs/<name>.yaml` and `varianten.yaml` – variants of the CV for particular jobs and their tags. They are created with **Create CV** in an application (see [Create a CV for a job](#create-a-cv-for-a-job)) or with Claude; they can be changed under **Content as text**.
- `einrichtung.yaml` – your choice from the first step of the setup: job or apprenticeship, Sie or du, RAV.
- `sprachen.yaml` – the language of the app and the languages in which you apply, chosen under **Settings**, **AI, budget and language**, at **Language**, or with the language choice in the sidebar or on the **Setup** page. If the file is missing, German applies and the suggestion from your CV.
- `ki-einstellungen.yaml` – which features the app uses the AI for: all of them, none, or only those you have not turned off. If the file is missing, the AI is on for all features; if the app cannot read it, it sends nothing to the AI. Turning the AI off leaves your consent as it is.
- `aussehen.yaml` – the design of your CV, chosen on the **CV and files** page with **Choose appearance**: Two columns (default) or One column. New CVs are created in this design; what is already created or sent stays as it is. A dossier has its own design, chosen in the application under **Design the dossier**.
- `unterlagen.yaml` – whether your CV may have three pages instead of two, if you switch on **Allow three pages for the CV** under **Settings**, **Advanced**, and whether it shows your photo, if you switch off **Show in the CV** at the photo under **CV and files**. When switched off, new CVs and dossiers are created without a photo; what is already created or sent keeps its photo.
- `einwilligung.json` – when you agreed to the use of the AI and to which version of the text.
- `uebersetzungen.yaml` – which translations in the CV have already been checked, only as checksums, without text. The skill `bewerbung` of Claude writes it.

</details>

<details>
<summary>Your applications</summary>

- `bewerbungen.yaml` – the register of all applications: company, job, status, dates, notes. The app changes it on the **Applications** page, on the page of each application and when you **Save** a job. Outside the app it is a list in YAML that can be transferred into a table.
- `bewerbungen/<id>/` – one folder per application:
  - `bewerbungen/<id>/stelle.md` – the text of the ad, saved when you **Save** or when you save the ad with the extension.
  - `bewerbungen/<id>/anschreiben.yaml` – your cover letter, drafted and changed on the application's page.
  - `bewerbungen/<id>/lebenslauf.pdf` and `bewerbungen/<id>/anschreiben.pdf` – the documents that **Create documents** builds. You can send these PDFs directly, for example by email.
  - `bewerbungen/<id>/dossier.pdf` – the dossier with cover page, cover letter and CV, if you chose **Dossier** under **Create and check documents**. As the design you choose Seal, Grid or Register under **Design the dossier**, or one per page under **Design per page**, and save it with **Apply**. Cover letter and CV also lie next to it individually, in the design of their page. The dossier's line names which mark and which accent colour it shows. You change both in the same window under **For all dossiers**: Ring, Block, Intertwined (only with two letters), Line or Dot with your initials, or with **Choose logo** your own logo as PNG, JPG or SVG up to 5 MB. As the colour there are **Matching the design**, seven colours, **From the logo** and a custom colour; if one is too light, the app suggests a darker one with **Apply suggestion**. Each choice applies at once to all dossiers you create afterwards; **Back to default** sets both back to the design.
  - `bewerbungen/<id>/dossier.yaml` – if present, the further pages of the dossier such as welcome, thanks and key figures. The AI drafts the welcome and thanks under **Design the dossier** with **Draft with the AI**; you adapt them there and save them with **Apply**. Without text, the page for it is left out.
  - `bewerbungen/<id>/zertifikate.zip` – the certificates chosen for this application.
  - `bewerbungen/<id>/eigenes-anschreiben.pdf` – a cover letter that you uploaded yourself under **Own cover letter**.
  - `bewerbungen/<id>/freigabe.yaml` – that you approved the cover letter with **Approve**. Every change to the cover letter cancels the approval.
  - `bewerbungen/<id>/pruefung-ki.json` – the result of the last check by the AI (**Check content**).
  - `bewerbungen/<id>/pruefung-bestaetigt.yaml` – which messages of the check on the typesetting of the PDFs you confirmed under **Create and check documents** with **Leave as is**, for example an almost empty last page. Only as checksums, without text. A newly created PDF needs a new confirmation, and only after that does a form open.
  - `bewerbungen/<id>/kuerzungen.yaml` – what you left out for this application with **Recreate shortened** and whether you allowed three pages with **Allow three pages**. It applies only to the CV and the dossier of this application; My details and the variants stay as they are.
  - `bewerbungen/<id>/pdf-sprache.txt` – in which language the app last created the CV and cover letter of this application. If you choose another language of the documents at the top of the page, the PDFs count as out of date until the next **Create documents**.
  - `bewerbungen/<id>/an-formular/` – what an open application form received from the app, including `unterlagen.pdf` and `nachweise.pdf` when the app combines files into one PDF. The folder disappears on sending.
  - `bewerbungen/<id>/zum-hochladen/` – all files of the application for uploading by hand, created with **Show files in a folder**. It too disappears on sending.
- `versendet/` – every version you sent, exactly once. The app stores it with **Record as sent** or **Sent? Yes**. Here you can later find what a company received.

</details>

<details>
<summary>Your files and documents</summary>

- `dokumente/` – your originals, unchanged:
  - `dokumente/lebenslauf.pdf` – your finished CV, uploaded under **CV and files** with **I use my own PDF**.
  - `dokumente/zeugnisse/` and `dokumente/zertifikate/` – references and certificates from **My details** and **CV and files**. Diplomas are kept with the certificates.
  - `dokumente/arten.yaml` – which files among the certificates are diplomas, as you set it on **CV and files**.
  - `dokumente/lebenslauf-bisher/` and `dokumente/anschreiben-bisher/` – earlier CVs and cover letters that you uploaded under **My details**. The AI reads suggestions from them.
  - `dokumente/angaben-stand.json` – your saved progress under **My details**, until you apply the details.
  - `dokumente/einstieg.json` and `dokumente/neu.yaml` – a file with details that was read in (Setup, step **File** or **Advanced**) and the list of documents from it that have not yet been applied.

</details>

<details>
<summary>Search, history and technical files</summary>

- `suche/` – the job search under **Jobs**: `suche/treffer.yaml` with the results and their ratings, `suche/texte/` with the texts of the ads, `suche/letzte-suche.yaml` with the last run per portal, `suche/suchlaeufe.yaml` with every search of the last 3 search runs and what it brought, also with examples for the title filter, `suche/suchlauf-offen.yaml` with the filtered-out titles of the running search run, `suche/titelfilter-offen.yaml` with the titles that the title filter checked in the running search run, `suche/wieder-offen.yaml` with the number of already known ads in the running search run, `suche/gleiche-offen.yaml` with the further links of the same ad, until its text is there, `suche/ohne-pflichtbezug.yaml` with the links of the ads without a required word, so that the next search does not fetch them again, `suche/ausserhalb-region.yaml` likewise with the links of the ads from the niches that were outside the region, and `suche/einstellungen.yaml` with the settings of the page. If you want to transfer the results into a table, you will find them here.
- `firmen.yaml` – what the app knows about the companies from results and applications at kununu: the matched kununu page, score, number of reviews and when it was checked. It is created on **Jobs** in the tab **Companies**.
- `firmen-ausgeschlossen.yaml` – the companies whose ads the search no longer shows, one name per line. It is created with **Stop showing this company** on a result, an application or in the tab **Companies**, and **Show this company again** takes a company out again there; you change it under **Set up search**, **What you don't want to see**.
- `.entwuerfe/` – every earlier state of your files, with `.entwuerfe/index.yaml` as the index. The app shows them under **Drafts and versions**, reachable on **CV and files** with **View earlier versions**. From here you bring back an old state.
- `.ki/nutzung.jsonl` – what the AI cost and when, without contents. The app shows it under **Settings**, **AI, budget and language**, split by task.
- `.sicherung.yaml` – when you last made a backup, for the reminder.
- `.build/` – intermediate states while building the PDFs. You may delete the folder; the app creates it again.
- `.git/` and `.gitignore` – if Git is installed on the computer, the app also records every sending as a version. The `.gitignore` tells Git what does not belong in it, for example `dokumente/` and `suche/`.

Finder and Explorer usually do not show folders and files that start with a dot. On the Mac you show them with ⇧⌘., on Windows in Explorer under **View**, **Show**, **Hidden items**.

</details>

#### Edit the search profile by hand

The search profile `suchprofil.md` is a text in Markdown format. The search reads lines of the form `- Bezeichnung: Wert` (label: value), for example in the section `## Titelfilter`:

- `- Positiv: Software, Entwickler/Developer, Daten/Data, KI`
- `- Ausschluss: Praktikum, Werkstudent, Sales (ganzes Wort), Intern/Trainee (ganzes Wort)`

You separate entries with a comma; terms with a slash form a group. A term also matches as the beginning or end of a word, and with `(ganzes Wort)` after the entry only as a whole word, in a group for every term. Terms of at most three letters always match only as a whole word. The app leaves the addition in place when it changes the line. Make a backup first as described under [What is in the data folder](#what-is-in-the-data-folder); it is safer to change the title filter on **Set up search** under **Advanced**.

In the section `## Keywords`, a line such as `- Nur jobs.ch, job-room: Lernbegleiter, Kursleiter` restricts these terms to the portals named; without such a line the app searches every term on all portals. You write the portals as in the table under `## Portale und Rhythmus`, so `job-room`, `jobs.ch`, `jobscout24` or `ictjobs`, separated by commas; upper and lower case do not matter. There may be several such lines. The **Niches** cannot be restricted. If a line names a portal that the app does not know, for example `- Nur Aarau: …`, the app searches the terms in it on all portals and says so on **Set up search**; it likewise searches everywhere a term that is also in the `Kernliste`. On **Set up search**, below the term it says where it searches, for example **only jobs.ch, Job-Room**; if only some of its portals are switched off, it says for example **only jobs.ch, ictjobs · ictjobs switched off**; if all its portals are switched off, it says **switched off**, and the term runs in no search. The app still searches your own sites under **Other pages** with all terms. If you remove a term there, it also disappears from its line; a new term always goes into the `Kernliste`, and **My details** leaves the line as it is.

Also under `## Keywords`, a bracket such as `Berufsbildner (nur mit Informatik, ICT, Plattform)` directly after a term gives it required words: the portals receive only `Berufsbildner`, and for a job that came only through this term, the app keeps it only if its title or its ad names one of the words, compared as with the title filter. You separate the words with commas; for a group with a slash they apply to every term. This works in the `Kernliste`, in the **Niches** and in every other line under `## Keywords`, not in the numbered Suchrichtungen. If the same term appears in another line without a bracket, no required words apply. The app leaves the bracket with the term when it changes the list, and **My details** shows it under **Search terms (optional, one per line)** with the term on one line.

Besides the `Kernliste`, the **Niches** and the `Nur` lines, the app under `## Keywords` also searches groups of your own such as `- Ergänzend: Data Engineer, E-Learning`: a short label of at most four words, then a colon with a space and the terms separated by commas, without sentences. On **Set up search**, below such a term it says where it comes from, for example **from “Ergänzend”**. The app takes other lines for notes and does not search their words: a line without `: ` after the label, a label that begins with a word such as `Notiz`, `gestrichen`, `alt`, `später` or `vielleicht`, a line with sentences or a semicolon, a label with more than four words and an entry with more than six words. So it is best to write notes with `- Notiz: …`. A colon in the middle of a word belongs to the word: `Informatiker:in`, `Fachmann:frau`, `Informatiker*in` and `Informatiker_in` are one term each, just like `Informatiker/in`; the portals receive the form with a slash, and in the search profile your spelling stays. If there are such lines, **Set up search** shows below the list of terms, folded away, for example **2 lines under Keywords are not searched**, with the reason for each line and the button **Add to the core list**: it takes the terms of the line into the `Kernliste`, like **Add** does for a term of your own, and the note stays as it is. If there is no `Kernliste`, the button is called **Add as search directions**, and each term becomes a search direction of its own; if there is a group of your own, for example **Add to “Ergänzend”**. For a line with sentences the button is missing; if all terms of a line are already searched, the reason says **all already searched**.

In the section `## Region`, a line such as `- Regionen (jobscout24): Region Bern (BE/FR/SO), Homeoffice / Remote` chooses the regions of jobscout24, separated by commas. Write the names as jobscout24 shows them, with or without the cantons in brackets; upper and lower case do not matter. The app writes the names as they appear on **Set up search** under **Regions for jobscout24**. With such a line, jobscout24 searches once per term in the cantons of all the regions named; if the line names **Homeoffice / Remote** or **Ausland**, jobscout24 searches all of Switzerland. The line `- PLZ (jobscout24): …` then does not apply, but stays in place; without a region, jobscout24 again searches in the cantons of this postcode. A region that jobscout24 does not know is left out by the app, and it says so on **Jobs**. **My details** leaves the line as it is.

The **Niches** under `## Keywords` (`- Nischen (ohne Ort suchen): …`) follow the cantons in the line `- Kantone (job-room): …`: with cantons chosen, of the jobs that came only through the niches the app keeps only those in these cantons, at the places of the lines `- Wohnort` or `- Orte (jobs.ch, …)` and in the area of your postcode or with remote in the title or in the ad; without cantons it keeps all. Whether remote counts here is said by the line `- Remote: …`: if it starts with `nein` (or `no`, `non`, `kein`, `keine`), it does not count; with `ja`, another value or without the line, it counts. The AI reads the lines `- Pendelgrenze: …` and `- Remote: …` when assessing; with `- Remote: ja` it takes nothing off for the place of a job outside the region that mentions remote. Your own choice is in the line `- Nischen mit Remote ausserhalb der Region: …` under `- Remote: …` and comes before the search profile: `aussortieren` does not let remote count, `behalten` lets it count; if it says something else, the search profile applies. The app writes `aussortieren` when you switch off the switch under **Advanced**, **Niches**, and `behalten` when you switch it on although your search profile rules out remote. If you switch it on where the search profile allows remote, or click **As in the search profile**, it takes the line out. **My details** leaves the line as it is.

### Common errors

#### At start-up

| Message or problem | What helps |
|---|---|
| “This page only opens from the app” | You opened the address by hand or in another browser. Open Bewerbungsbegleiter from its icon, even if it is already running. Other accounts on the same computer cannot reach your data this way. |
| Windows blocks the file, and **Run anyway** is missing | [Smart App Control](https://support.microsoft.com/en-gb/windows/smart-app-control-frequently-asked-questions-285ea03d-fa88-4d56-882e-6698afdb7003) is probably active. It blocks unsigned programs, and according to Microsoft there is no exception for individual programs. The app then runs only if you switch it off in Windows Security. This applies to all programs; decide this deliberately, for young people as a parent or legal guardian. |
| macOS does not open the app the first time | The app carries the project's own signature, not one from Apple. Open **System Settings → Privacy & Security** and click **Open Anyway** next to the app. This is needed only once. |
| “The signature of the new version does not match; update cancelled.” (macOS) | The update does not carry the project's signature, so the app does not install it. Your version keeps running as before. Try again later; if the message comes back, download the new version from the page [Download the app](laden.html) and report it under [Help](#help). |
| “This version does not recognise the app's signature; please download the new version by hand.” (macOS) | Your version is older than the first one with the project's signature. Download the new version once from the page [Download the app](laden.html) and install it as under [Install the app](#install-the-app). After that it works by itself again. |
| “Move the app to the Applications folder first” (macOS) | Quit the app, drag it into the “Applications” folder and start it from there. |
| “The data folder … was not found” | If it is on a USB stick, plug it in and reload the page. Or choose another folder. |
| The app's page no longer responds | Restart the app. Your data is kept. |

#### With the AI

| Message or problem | What helps |
|---|---|
| “No connection to the AI. Is the computer connected to the internet?” | Check your internet connection and try again. |
| “Before the AI is used for the first time, your consent is needed” | The app opens the window [Set up AI](#set-up-ai) with the text of the consent. You can also give consent under **Settings**, **AI, budget and language**, section **Consent**: **Turn on AI** shows the text for it. |
| “The AI is still off.” | Next to it, click **Turn on AI**: the app shows the text of the consent, and after **Agree** the AI is on. You can do this on an application's page, at the suggestions on **Set up search** (page **Jobs** or **Apprenticeships**) and under **Settings**, **AI, budget and language**, section **Consent**; what you wrote at the suggestions stays. |
| “The AI is not set up yet.” | The app opens the window [Set up AI](#set-up-ai). There, redeem the invitation code, or choose your own Claude subscription or your own key. |
| “Access to the AI is no longer valid.” | Your invitation code is no longer valid. Request a new invitation code as described under [Help](#help) and redeem it under **Settings**, **AI, budget and language**, **Invitation code**. With your own key, check it in the [Console](https://platform.claude.com/settings/keys). |
| “The AI budget for … is used up.” | The budget of the invitation code applies per month. The message names the day from which the AI works again: the first of the next month. Everything else keeps working. |
| “That does not look like an API key.” | Paste the whole key from the Console, with nothing before or after it. |
| “This key is not valid.” | Check in the [Console](https://platform.claude.com/settings/keys) whether it still exists, or create a new one. Nothing was saved. |
| “The credit at Anthropic is no longer enough.” | Top up under [Billing](https://platform.claude.com/settings/billing), or remove your own key. |

#### With the extension

| Message or problem | What helps |
|---|---|
| “The search needs the browser extension.” | The extension has not been added or is switched off. Go to [Add the browser extension](#add-the-browser-extension), or turn it on in the browser's extensions page. |
| “The extension is not responding. Please reload the page.” | Reload the app's page. This happens when the extension was reloaded or updated. If that does not help, check on the extension page whether it is switched on. |
| “The extension has no search running. Please click ‘Search now’ again, or else reload the page.” | The search was interrupted, and the page no longer waits for it. What has already arrived in the app stays. Click **Search now** again; if that does not help, reload the page. |

#### When applying

| Message or problem | What helps |
|---|---|
| “Please look first under ‘Create and check documents’ and confirm with ‘Leave as is’.” | The check found something in the typesetting of a PDF; before it, it says what and on which page. Open the application and, under **Create and check documents**, look at the document named with **Open as PDF**. If it is fine as it is, click **Leave as is** at the finding. Otherwise change the text and click **Create documents** again; the app checks the new PDFs again. |
| “Please shorten first under ‘Create and check documents’ or allow three pages.” | Even set as tightly as possible, the CV is longer than allowed. Open the application, tick under **Create and check documents** at the finding what should be left out for this application, and click **Recreate shortened**, or click **Allow three pages**. |

### Help

What the app replaces before sending to the AI and why ictjobs is on or off is explained in the [frequently asked questions](fragen.en.md).

If you get stuck, write to us via the page [Help and contact](https://bewerbungsbegleiter.ch/hilfe.html#kontakt). There you also request an invitation code: by email, as long as there are codes.
