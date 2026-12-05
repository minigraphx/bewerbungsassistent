// The ad on a LinkedIn page without structured data (#495). Signed in, LinkedIn has no JobPosting, and the text of the
// page holds the result list, applicant statistics, the section about the company and its posts. Their titles and
// companies would confuse the rating, the checks for duplicates and the cover letter, so only the head of the ad and its
// description are kept. Read from the text rather than from LinkedIn's class names, which change often.

const HEADINGS = ['details zum jobangebot', 'about the job', "à propos de l'offre d'emploi", "informazioni sull'offerta di lavoro"];
// The button under a shortened or an opened description.
const END_LINES = ['mehr anzeigen', 'weniger anzeigen', 'show more', 'show less', 'see more', 'see less', 'afficher plus',
  'afficher moins', 'voir plus', 'voir moins', 'mostra di più', 'mostra altro', 'mostra meno'];
// The section that follows the description, for a page without the button.
const NEXT_SECTIONS = ['über das unternehmen', 'about the company', "à propos de l'entreprise", "informazioni sull'azienda"];
// «… mehr» on its own line or at the end of the last line of a shortened description.
const INLINE_END = /\s*(?:…|\.\.\.)\s*(?:mehr|more|plus|altro)$/i;
const PLACE_SIGN = ' · ';

const key = (line) => line.trim().replace(/[’`]/g, "'").toLowerCase();

function descriptionEnd(lines, from) {
  for (let at = from; at < lines.length; at += 1) {
    const line = lines[at].trim();
    if (END_LINES.includes(key(line)) || NEXT_SECTIONS.includes(key(line))) return { at, last: '' };
    if (INLINE_END.test(line)) return { at, last: line.replace(INLINE_END, '') };
  }
  return null;
}

/**
 * Title, company and the line with place and date. The title is the last one above the description, not the one in the
 * list. The place line stands right under it and names a date or the number of applicants; labels such as «Promoted by
 * hirer · …» use « · » too, but without a number.
 */
function head(lines, heading, title, company) {
  const wanted = key(title);
  let at = heading - 1;
  while (at >= 0 && key(lines[at]) !== wanted) at -= 1;
  const next = at < 0 ? '' : lines.slice(at + 1, heading).map((line) => line.trim()).find(Boolean) || '';
  const place = next.includes(PLACE_SIGN) && /\d/.test(next) ? next : '';
  return [title, company, place].map((part) => part.trim()).filter(Boolean);
}

/** Head and description of the open ad, or '' when the page text does not show where the description starts and ends. */
export function linkedinAdText(text, title, company) {
  const lines = String(text || '').split('\n');
  const heading = lines.findIndex((line) => HEADINGS.includes(key(line)));
  if (heading < 0) return '';
  const end = descriptionEnd(lines, heading + 1);
  if (!end) return '';
  const description = [...lines.slice(heading + 1, end.at), end.last].map((line) => line.trim()).filter(Boolean);
  if (!description.length) return '';
  return `${head(lines, heading, title, company).join('\n')}\n\n${[lines[heading].trim(), ...description].join('\n')}`;
}
