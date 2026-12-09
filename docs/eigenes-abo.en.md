# Working with your own Claude subscription

If you have a subscription with Anthropic, you can use Bewerbungsbegleiter with Claude, without an invitation and without an API key. Claude searches, rates and drafts; the app keeps the register, documents and drafts.

## How it works

You work in Claude, signed in with your own account. Claude writes into the app on your computer through a local connection.

The AI buttons in the app (for example “Rate” or “Create draft”) therefore do **not** run this way. Anthropic [does not allow](https://code.claude.com/docs/en/legal-and-compliance) other apps to send requests using the credentials of a subscription. For these buttons you need an invitation or your [own API key](installation.en.md#your-own-api-key-optional). On this route, Claude does the tasks itself.

## What you should know

- **Plain text:** Claude reads CV, search profile, building blocks and applications in plain text. The app's pseudonymisation does not apply on this route. Files under “CV and files” and an uploaded cover letter are not reached by the connection to the app.
- **Your contract:** Your own contract with Anthropic applies, also in the USA. Whether your chats are used for training, you set in Claude under the privacy settings.
- **Age:** According to [Anthropic's terms](https://www.anthropic.com/legal/consumer-terms), Claude requires you to be at least 18. This route does not suit younger apprenticeship seekers; they use the app with an invitation.
- **Cost and limits:** Use counts towards the limits of your subscription. A search across several portals takes a lot of it.
- **Portals:** Claude reads the portals in your browser. Claude does not read LinkedIn, because LinkedIn forbids automation and can restrict accounts. There you open the ad yourself and click “Save job” in the Bewerbungsbegleiter extension.

Sending, “Record as sent”, sign-ins and everything to do with the RAV stay with you. The connection to the app has no tools for them. Once an application has been sent, Claude only changes the note there, because the proof for the RAV rests on these details.

**Links:** “Open the form” opens the link of an application and fills in your details there. That is why the app only accepts a link from Claude for the portals of the search, LinkedIn and pages you have entered under “Search other sites”. For other pages, the address is in the note. If it is right, enter it yourself in the application under “Link to the ad”. If you save an ad yourself with “Save job”, the link is always included.

**Leave the app open:** The app can stay open while Claude works. What Claude writes appears by itself after a few seconds. What you are typing stays as it is, and when saving, the app only changes the fields you changed.

**Claude in Chrome:** The limits above apply to the connection to the app. Claude in Chrome operates the browser and is not bound by them: it could also click in the app, for example on “Record as sent”. The skills tell Claude not to operate the app's pages. That is an instruction, not a technical block. So do not drag the app's tab into [Claude's tab group](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome), do not start Claude in Chrome in that tab, and decline if Claude wants to do something there. If you want to approve every action yourself, set that in the [permissions of Claude in Chrome](https://support.claude.com/en/articles/12902446-claude-in-chrome-permissions-guide).

**Going back:** Changes to your texts and to the register are saved by the app as a draft; under “Drafts and versions” you can go back. Not included are the list of results on the “Jobs” page and newly built PDFs, which can be built again from the texts.

## Set up

You need a paid subscription, because [Claude in Chrome](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome) only runs with one.

1. **Download and start the app**, as described in the [guide](installation.en.md). You can skip the invitation. You need the [Bewerbungsbegleiter browser extension](installation.en.md#add-the-browser-extension) to read ads from LinkedIn and other pages.
2. **Upload skills:** In the app under “Settings”, “AI, budget and language”, choose “Your own Claude subscription” at “Access to the AI” and download `einstieg.zip`, `jobsuche.zip` and `bewerbung.zip` in the section “Claude with your own subscription”. In Claude: [Customize, Skills, “+”, Upload skill](https://support.claude.com/en/articles/12512180-use-skills-in-claude). Once per file; there is no need to unzip.
3. **Turn on access:** In the same section. Read the notes, tick the box, “Turn on access”.

   ![Section “Claude with your own subscription” under Settings, AI, budget and language, with the three skills to download, the notes before turning on and the button “Turn on access”](bilder/einstellungen-claude.jpg)

4. **Connect Claude to the app:** Click “Add to Claude Desktop” and quit Claude Desktop completely once and open it again. The app only changes its own entry and puts the old file next to it. Claude Code instead of Desktop: the command is under “Claude Code or by hand”. Claude Code reads skills from the folder `~/.claude/skills/`; unzip the three ZIP files there.
5. **Connect the browser:** In Chrome, install the [Claude in Chrome](https://claude.com/claude-in-chrome) extension and sign in. In Claude Desktop under Settings, Customize, Connectors, turn on the entry “Claude in Chrome”. In Claude Code: `claude --chrome`.

## Example: from the search to the application

Example with made-up details: Erika Beispiel is looking for a job as a cook in the Bern region.

**Enter your details.** Either in the app under “My details”, or in Claude:

> Set me up in the Bewerbungsbegleiter. I am looking for a job as a cook in the Bern region. Here is my old CV.

Claude asks about what is missing and saves CV, search profile, style and building blocks in the app. Claude asks for permission for each tool. You can allow that permanently per tool.

**Search.**

> Search for new jobs according to my search profile and rate them.

Claude gets the search plan in the app, reads the chosen portals in Chrome, hands the ads to the app and rates them. The results are then in the app under “Jobs”, with a grade and reasons. If a portal asks for a sign-in or a CAPTCHA, that is your task.

**Read in an ad.** For LinkedIn and any other page: open the ad yourself, click the extension's icon, check job and company and click **Save job**. This needs no AI. The job is then in the app under “Applications”, and Claude finds it there:

> Rate the job at Muster AG that I just saved.

**Apply.**

> Apply for the job at Muster AG: choose a variant, draft the cover letter, create and check the documents.

Claude takes the job into the register, suggests a CV variant, writes the cover letter and builds the PDFs. You read the PDFs in the app on the application's page, send them yourself and then click “Record as sent”.

## Common errors

| Message or observation | What helps |
|---|---|
| “Der Zugang für Claude ist ausgeschaltet.” (Access for Claude is turned off.) | In the app under “Settings”, “AI, budget and language”, turn on “Your own Claude subscription”. |
| Claude does not know the tools `bewerbungsbegleiter` | Quit Claude Desktop completely and open it again. Check under Connectors whether the entry appears. |
| “Die Einstellungen von Claude Desktop lassen sich nicht lesen.” (The settings of Claude Desktop cannot be read.) | Add the entry to the file yourself. Text and path are under “Claude Code or by hand”. |
| “The app does not start.” | Open the app by hand and try again. |
| The app was moved | In the advanced settings, click “Renew the entry in Claude Desktop”. |
| `save_job` reports `link_gespeichert: false` | The address is in the application's note. Check it and enter it yourself under “Link to the ad”. |
| “Rate” in the app or “Rate job” in the extension reports that the AI is not set up | On this route Claude rates: “Rate the new results in the app.” In the extension you use “Save job”. |

## Turn it off again

“Turn off access” blocks all tools at once. “Remove from Claude Desktop” deletes the entry. You remove the skills in Claude under Customize, Skills.
