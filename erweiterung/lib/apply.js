// Forms in tabs (MIN-346): the extension opens what the person chose in the app, fills it, reports the state and
// records a dispatch only after the person pressed the button. Tab, app and storage come from outside, for the tests.

import { barText } from './bar-text.js';

export const ALL_PAGES = { origins: ['<all_urls>'] };
const FOLLOW_WAIT_MS = 1500;
const MAX_PARTS = 60;
const NOT_THIS_TAB = 'Dieser Tab gehört nicht mehr zum Bewerben.';
export const MAX_AI_ROUNDS = 8; // a page can show new fields without end; every call costs money

export function hostOf(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? hostname : null;
  } catch {
    return null;
  }
}

/** The same site: „www.firma.ch“, „firma.ch“ and „jobs.firma.ch“. Nothing wider: „co.uk“ is not one site. */
export function sameSite(host, other) {
  const a = host.replace(/^www\./, '');
  const b = other.replace(/^www\./, '');
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

/** All frames of a tab together. */
export function mergeReports(frames) {
  const reports = Object.values(frames || {});
  const sum = (key) => reports.reduce((total, r) => total + (Number(r[key]) || 0), 0);
  return {
    felder: sum('felder'), gefuellt: sum('gefuellt'), offen: sum('offen'), einwilligungen: sum('einwilligungen'),
    entwuerfe: sum('entwuerfe'), kiDateien: sum('kiDateien'), ki: sum('ki'),
    anmeldung: reports.some((r) => r.anmeldung),
    hinweise: [...new Set(reports.flatMap((r) => (Array.isArray(r.hinweise) ? r.hinweise : [])))],
  };
}

/** The bar after a report: „5 Felder ausgefüllt, davon 1 Entwurf der KI. 3 offen, …“ and whose the sending is (MIN-369). */
export function describeReport(merged, set, language) {
  const words = barText(language);
  if (merged.anmeldung) return { ...words.loginBar(set), aufmerksamkeit: true, knoepfe: ['stoppen'] };
  if (!merged.felder) return { ...words.noFormBar(set), aufmerksamkeit: true, knoepfe: ['abgeschickt', 'ordner', 'stoppen'] };
  return { titel: words.filledTitle(merged), text: words.yoursToSend(set), hinweise: merged.hinweise, farben: true,
           knoepfe: ['abgeschickt', 'ordner', 'stoppen'] };
}

/** The same question on a reloaded page or in the next step: refs change, what the page shows does not. */
function fieldKey(field) {
  return JSON.stringify([field.art, field.label, field.name, field.hinweis, field.einzeilig, field.laenge]);
}

function forKeptFields(fields, kept) {
  const zuordnung = {};
  const entwuerfe = {};
  const dateien = {};
  for (const field of fields) {
    const known = kept[fieldKey(field)];
    if (known && known.schluessel) zuordnung[field.ref] = known.schluessel;
    if (known && known.text) entwuerfe[field.ref] = known.text;
    if (known && known.datei) dateien[field.ref] = known.datei;
  }
  return { zuordnung, entwuerfe, dateien };
}

export class ApplyRun {
  /**
   * @param {object} deps
   * @param {(method: string, path: string, data?: object) => Promise<any>} deps.ask  request to the app
   * @param {object} deps.tabs  blank, navigate, activate, url, inject, fill, follow, bar, end, permissionPage
   * @param {{get: () => Promise<object>, set: (forms: object) => Promise<void>}} deps.store  tabs of this run
   * @param {{get: () => Promise<object|null>, set: (request: object|null) => Promise<void>}} deps.pending  a run waiting for the access
   * @param {() => Promise<boolean>} deps.hasPermission
   * @param {(ms: number) => Promise<void>} deps.sleep
   * @param {() => Promise<string|null>} [deps.language]  the app's language for the bars (#96); German without one
   */
  constructor({ ask, tabs, store, pending, hasPermission, sleep, language = async () => null }) {
    Object.assign(this, { ask, tabs, store, pending, hasPermission, sleep, language });
    this.queue = Promise.resolve();
    this.starting = false;
  }

  /** Changes of the list one after the other, so answers of several frames do not overwrite each other. */
  change(fn) {
    const step = this.queue.then(async () => {
      const forms = await this.store.get();
      const { next, result } = fn(forms);
      if (next !== forms) await this.store.set(next);
      return result;
    });
    this.queue = step.catch(() => {});
    return step;
  }

  updateTab(tabId, fn) {
    return this.change((forms) => {
      const entry = forms[tabId];
      if (!entry) return { next: forms, result: null };
      const updated = fn(entry);
      return { next: { ...forms, [tabId]: updated }, result: updated };
    });
  }

  removeTab(tabId) {
    return this.change((forms) => {
      const { [tabId]: entry, ...rest } = forms;
      return { next: entry ? rest : forms, result: entry || null };
    });
  }

  async entry(tabId) {
    return (await this.store.get())[tabId] || null;
  }

  /** The choice in the app: the app checks it, and only its own links are opened. */
  async start(request) {
    if (this.starting) return { laeuft: true };
    this.starting = true;
    try {
      return await this.startChecked(request);
    } finally {
      this.starting = false;
    }
  }

  async startChecked({ ids, bestaetigt }) {
    const answer = await this.ask('POST', '/api/bewerben/start', { ids, bestaetigt: bestaetigt === true });
    if (!answer.bereit.length) return answer;
    if (!(await this.hasPermission())) {
      await this.pending.set({ ids, bestaetigt }); // the question can outlast the service worker
      await this.tabs.permissionPage();
      return { berechtigung: true };
    }
    const speech = { textsatz: answer.textsatz, rav: answer.rav !== false };
    for (const [position, application] of answer.bereit.entries()) await this.open({ ...application, ...speech }, position === 0);
    return { geoeffnet: answer.bereit.length };
  }

  async resume() {
    const waiting = await this.pending.get();
    await this.pending.set(null);
    if (!waiting) throw new Error('Bitte in der App nochmals auf „Bewerben“ klicken.');
    return this.start(waiting);
  }

  async open(application, active) {
    const forms = await this.store.get();
    const known = Object.entries(forms).find(([, entry]) => entry.id === application.id);
    if (known) {
      await this.tabs.activate(Number(known[0]));
      return;
    }
    // First the empty tab: then the list knows it before the form has loaded.
    const tabId = await this.tabs.blank(active);
    const entry = { id: application.id, firma: application.firma, stelle: application.stelle, textsatz: application.textsatz,
                    rav: application.rav, hosts: [], frames: {}, gefolgt: false, ausgefuellt: false };
    await this.change((current) => ({ next: { ...current, [tabId]: entry }, result: null }));
    // Before the form can ask for files: the app forgets here what an earlier form of this application got.
    await this.ask('POST', '/api/bewerben/stand', { id: application.id, stand: 'geoeffnet' });
    await this.tabs.navigate(tabId, application.link);
  }

  /** A page of a listed tab has loaded. On a new address the person decides first: tabs can be used for anything. */
  async loaded(tabId, url) {
    const host = hostOf(url);
    if (!host) return;
    const entry = await this.updateTab(tabId, (current) => {
      const known = !current.hosts.length || current.hosts.some((h) => sameSite(h, host));
      return { ...current, frames: {}, hosts: known ? [...new Set([...current.hosts, host])] : current.hosts,
               fremd: known ? null : host };
    });
    if (!entry) return;
    try {
      const documents = await this.tabs.inject(tabId);
      const words = barText(await this.language());
      if (entry.fremd) await this.tabs.bar(tabId, { ...words.newAddressBar(entry.textsatz, entry, host), knoepfe: ['hier', 'nicht_hier', 'abgeschickt'] });
      else await this.fill(tabId, entry, documents, true);
    } catch (error) {
      await this.reportFailure(tabId, host, error);
    }
  }

  /** A failure on a page the tab has left says nothing: the next page has its own turn. */
  async reportFailure(tabId, host, error) {
    const current = await this.tabs.url(tabId).catch(() => null);
    if (hostOf(current) === host) await this.showError(tabId, error);
  }

  async fillHere(tabId) {
    const entry = await this.updateTab(tabId, (current) => ({
      ...current, hosts: current.fremd ? [...new Set([...current.hosts, current.fremd])] : current.hosts, fremd: null,
    }));
    if (!entry) return;
    try {
      await this.fill(tabId, entry, await this.tabs.inject(tabId), false);
    } catch (error) {
      await this.showError(tabId, error);
    }
  }

  /** A frame was built after the page had loaded: same check of the address, then only the new frames have work. */
  async frameLoaded(tabId) {
    const entry = await this.entry(tabId);
    if (!entry || entry.fremd) return;
    const host = hostOf(await this.tabs.url(tabId));
    if (!host || !entry.hosts.includes(host)) return;
    try {
      await this.fill(tabId, entry, await this.tabs.inject(tabId), false);
    } catch (error) {
      await this.reportFailure(tabId, host, error);
    }
  }

  /** The values go only to the documents that were checked: a page that leaves meanwhile gets nothing. */
  async fill(tabId, entry, documents, mayFollow) {
    const { werte, dateien, ki } = await this.ask('GET', '/api/bewerben/daten', { id: entry.id });
    const results = await this.tabs.fill(tabId, documents, werte, dateien, ki === true);
    const frames = Object.fromEntries(results.filter((r) => r.result).map((r) => [r.frameId, r.result]));
    const updated = await this.updateTab(tabId, (current) => ({ ...current, frames: { ...current.frames, ...frames } }));
    if (!updated) return;
    if (mayFollow && await this.followIfNoForm(tabId, updated, documents)) return;
    await this.publish(tabId);
  }

  /** Only the ad? Follow „Jetzt bewerben“ once, if the page has not built its form by then. The page names the link, so a
   * new address behind it waits for the person like any other. */
  async followIfNoForm(tabId, entry, documents) {
    const merged = mergeReports(entry.frames);
    if (entry.gefolgt || merged.felder || merged.anmeldung) return false;
    await this.sleep(FOLLOW_WAIT_MS);
    const current = await this.entry(tabId);
    if (!current || mergeReports(current.frames).felder) return false;
    const target = await this.tabs.follow(tabId, documents);
    await this.updateTab(tabId, (e) => ({ ...e, gefolgt: true }));
    if (target.url && hostOf(target.url)) {
      await this.tabs.navigate(tabId, target.url);
      return true;
    }
    return Boolean(target.geklickt);
  }

  /** A frame found something new, e.g. the next step of a form. */
  async frameReport(tabId, frameId, bericht) {
    if (!bericht || typeof bericht !== 'object') return;
    const entry = await this.updateTab(tabId, (current) => ({ ...current, frames: { ...current.frames, [frameId]: bericht } }));
    if (entry) await this.publish(tabId);
  }

  async publish(tabId) {
    const entry = await this.entry(tabId);
    if (!entry) return;
    const merged = mergeReports(entry.frames);
    if (merged.gefuellt && !entry.ausgefuellt) {
      // Not reached the app? The next report tries again.
      const reached = await this.ask('POST', '/api/bewerben/stand', { id: entry.id, stand: 'ausgefuellt' }).then(() => true, () => false);
      if (reached) await this.updateTab(tabId, (current) => ({ ...current, ausgefuellt: true }));
    }
    const language = await this.language();
    const view = describeReport(merged, entry.textsatz, language);
    const notes = [...new Set([...(view.hinweise || []), ...(entry.ordnerHinweise || [])])];
    const folder = entry.ordner ? { pfad: entry.ordner, pfadText: barText(language).folderText(entry.textsatz) } : {};
    await this.tabs.bar(tabId, { ...view, ...(notes.length ? { hinweise: notes } : {}), ...folder });
  }

  /** A file of the application of this tab, whole: the extension asks for it in parts below the host's limit. */
  async file(tabId, key) {
    const entry = await this.entry(tabId);
    if (!entry || entry.fremd) throw new Error(NOT_THIS_TAB);
    const part = (teil) => this.ask('GET', '/api/bewerben/datei', { id: entry.id, schluessel: key, teil: String(teil) });
    const first = await part(0);
    if (first.teile > MAX_PARTS) throw new Error('Die Datei ist zu gross.');
    let daten = first.daten;
    for (let teil = 1; teil < first.teile; teil += 1) daten += (await part(teil)).daten;
    return { name: first.name, typ: first.typ, daten };
  }

  /** One more call for this tab, or false at the limit; counted before the call, frames ask at the same time. */
  reserveAiRound(tabId) {
    return this.change((forms) => {
      const entry = forms[tabId];
      const rounds = (entry && entry.kiRunden) || 0;
      if (!entry || rounds >= MAX_AI_ROUNDS) return { next: forms, result: false };
      return { next: { ...forms, [tabId]: { ...entry, kiRunden: rounds + 1 } }, result: true };
    });
  }

  /** Asks the app about fields it has not seen for this tab. What the AI left open stays open, unless a step failed. */
  async learnFields(tabId, entry, fresh) {
    const answer = await this.ask('POST', '/api/bewerben/felder', { id: entry.id, felder: fresh });
    const notes = Array.isArray(answer.hinweise) ? answer.hinweise : [];
    const learned = fresh.map((field) => [fieldKey(field), {
      schluessel: answer.zuordnung && answer.zuordnung[field.ref], text: answer.entwuerfe && answer.entwuerfe[field.ref],
      datei: answer.dateien && answer.dateien[field.ref],
    }]).filter(([, found]) => !answer.wiederholen || found.schluessel || found.text || found.datei);
    const updated = await this.updateTab(tabId, (current) => ({
      ...current, kiAntworten: { ...current.kiAntworten, ...Object.fromEntries(learned) },
      kiHinweise: answer.wiederholen ? current.kiHinweise : [...new Set([...(current.kiHinweise || []), ...notes])],
    }));
    return { kept: (updated && updated.kiAntworten) || {}, known: (updated && updated.kiHinweise) || [], notes };
  }

  /** Help of the AI for open fields of a frame; the frame fills them itself. */
  async assist(tabId, felder) {
    const entry = await this.entry(tabId);
    if (!entry || entry.fremd) throw new Error(NOT_THIS_TAB);
    if (!Array.isArray(felder)) throw new Error('Die Felder fehlen.');
    const known = entry.kiAntworten || {};
    const notes = entry.kiHinweise || []; // a warning about the page stays true after a reload
    const fresh = felder.filter((field) => !Object.hasOwn(known, fieldKey(field)));
    if (!fresh.length) return { ...forKeptFields(felder, known), hinweise: notes };
    if (!(await this.reserveAiRound(tabId))) return { ...forKeptFields(felder, known), hinweise: [...notes, barText(await this.language()).aiLimit(entry.textsatz)] };
    const learned = await this.learnFields(tabId, entry, fresh);
    return { ...forKeptFields(felder, learned.kept), hinweise: [...new Set([...learned.known, ...learned.notes])] };
  }

  /** The files in a folder of the file manager, for what the extension could not place. The path stays in the bar. */
  async openFolder(tabId) {
    const entry = await this.entry(tabId);
    if (!entry || entry.fremd) throw new Error(NOT_THIS_TAB);
    const known = await this.ask('POST', '/api/bewerben/ordner', { id: entry.id }).then(
      (answer) => ({ ordner: answer.ordner, ordnerHinweise: Array.isArray(answer.hinweise) ? answer.hinweise : [] }),
      (error) => ({ ordnerHinweise: [error.message] }),
    );
    await this.updateTab(tabId, (current) => ({ ...current, ...known }));
    await this.publish(tabId);
  }

  /** The person said it is sent. */
  async sent(tabId) {
    const entry = await this.entry(tabId);
    if (!entry) return;
    try {
      const answer = await this.ask('POST', '/api/bewerben/abgeschickt', { id: entry.id });
      await this.removeTab(tabId);
      const words = barText(await this.language());
      await this.tabs.end(tabId, words.sentBar(entry.textsatz, entry.rav !== false, new Date(), answer.hinweise || []));
    } catch (error) {
      await this.showError(tabId, error);
    }
  }

  async stop(tabId) {
    if (await this.removeTab(tabId)) await this.tabs.end(tabId, barText(await this.language()).stoppedBar());
  }

  async closed(tabId) {
    await this.removeTab(tabId);
  }

  async showError(tabId, error) {
    await this.tabs.bar(tabId, { titel: error.message, fehler: true, aufmerksamkeit: true, knoepfe: ['stoppen'] }).catch(() => {});
  }
}
