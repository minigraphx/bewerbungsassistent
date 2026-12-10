// Job-Room's list of work efforts with «Absage» rows grey and last (#585, UI/UX ruling of 10.12.2026): styles only,
// declared as a content script on job-room.ch with no script and no new permission. Laid out by a real headless Chrome
// (tests/chrome-page.mjs) on an invented copy of the list markup (tests/fixtures/work-efforts-list.mjs), driven with
// real mouse and keyboard input. Nothing here talks to Job-Room.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SKIP, pause, withPage } from './chrome-page.mjs';
import { listHtml } from './fixtures/work-efforts-list.mjs';

const CSS_FILE = 'jobroom-work-efforts.css';
const JOBROOM = 'https://www.job-room.ch/*';
const PERMISSIONS = ['activeTab', 'nativeMessaging', 'scripting', 'storage'];
const HOSTS = ['https://www.job-room.ch/*', 'https://www.jobs.ch/*', 'https://www.jobscout24.ch/*', 'https://ictjobs.ch/*',
  'https://www.ictjobs.ch/*', 'https://www.berufsberatung.ch/*', 'https://www.yousty.ch/*', 'https://www.kununu.com/*',
  'http://127.0.0.1/*'];
const DIMMED_OPACITY = 0.7;
// Longer than the 0.2 s transition, so a measured opacity is the settled one
const SETTLE_MS = 400;
const DOM_ORDER = ['d-e1', 'e1', 'd-e2', 'e2', 'd-e3', 'e3', 'd-e4', 'e4', 'd-end'];
const AT_REST = ['d-e1', 'e1', 'd-e3', 'e3', 'd-e2', 'e2', 'd-e4', 'e4', 'd-end'];

const manifest = () => JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const cssPath = new URL(`../${CSS_FILE}`, import.meta.url);

const READ = `(() => {
  const look = (node) => { const s = getComputedStyle(node);
    return { opacity: Number(s.opacity), filter: s.filter, transition: s.transitionDuration, order: s.order }; };
  const nodes = [...document.querySelectorAll('.collapse-panel > *')];
  return {
    order: nodes.map((node) => ({ id: node.id, top: node.getBoundingClientRect().top })).sort((a, b) => a.top - b.top)
      .map((node) => node.id),
    looks: Object.fromEntries(nodes.map((node) => [node.id, look(node)])),
    active: document.activeElement.id,
    outside: look(document.getElementById('outside')),
  };
})()`;

/** The list with the extension's styles in Chrome, handed to `use` with `read()` for order, looks and focus. */
async function onList(use, options) {
  const folder = mkdtempSync(join(tmpdir(), 'jobroom-efforts-'));
  try {
    const file = join(folder, 'list.html');
    writeFileSync(file, listHtml(readFileSync(cssPath, 'utf8'), options));
    return await withPage(file, (page) => use(page, async () => { await pause(SETTLE_MS); return page.evaluate(READ); }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const dimmed = (look) => Math.abs(look.opacity - DIMMED_OPACITY) < 0.01 && /grayscale\(1\)/.test(look.filter);
const plain = (look) => look.opacity === 1 && look.filter === 'none';

test('the styles reach Job-Room as a content script without a script, at the start of the page', () => {
  const entries = manifest().content_scripts.filter((entry) => entry.matches.includes(JOBROOM));
  assert.equal(entries.length, 1, 'one content script for Job-Room');
  assert.deepEqual(entries[0], { matches: [JOBROOM], css: [CSS_FILE], run_at: 'document_start' });
  assert.ok(existsSync(cssPath), `${CSS_FILE} is in the extension`);
});

test('the extension asks for no permission it did not have before', () => {
  assert.deepEqual(manifest().permissions, PERMISSIONS);
  assert.deepEqual(manifest().host_permissions, HOSTS);
});

test('the styles set only order, opacity, filter and transition, load nothing and never hide', () => {
  const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /url\(|@import|content\s*:|display\s*:\s*none|visibility/);
  const properties = new Set([...css.matchAll(/([a-z-]+)\s*:\s*[^;{}]+;/g)].map((found) => found[1]));
  // display and flex-direction make the panel a column, which `order` needs
  assert.deepEqual([...properties].sort(), ['display', 'filter', 'flex-direction', 'opacity', 'order', 'transition']);
});

test('at rest «Absage» rows are grey and last with their divider, the others keep their order', { skip: SKIP }, async () => {
  await onList(async (page, read) => {
    const rest = await read();
    assert.deepEqual(rest.order, AT_REST);
    assert.ok(dimmed(rest.looks.e2) && dimmed(rest.looks.e4), `«Absage» rows are grey (${JSON.stringify(rest.looks.e2)})`);
    assert.ok(plain(rest.looks.e1) && plain(rest.looks.e3), 'the other rows look as before');
    assert.ok(plain(rest.outside), 'nothing outside the panel changes');
  });
});

test('a grey row is fully opaque under the pointer and stays where it is', { skip: SKIP }, async () => {
  await onList(async (page, read) => {
    await page.hover('#e2 .effort');
    const hovered = await read();
    assert.equal(hovered.looks.e2.opacity, 1);
    assert.deepEqual(hovered.order, AT_REST);
  });
});

test('clicking «Absage» greys the row at once, and it moves only when the focus leaves it', { skip: SKIP }, async () => {
  await onList(async (page, read) => {
    await page.click('#e1-no');
    const clicked = await read();
    assert.equal(clicked.active, 'e1-no', 'the click put the focus on the radio');
    assert.match(clicked.looks.e1.filter, /grayscale\(1\)/, 'the row is grey at once');
    assert.equal(clicked.looks.e1.opacity, 1, 'and fully opaque while the focus is in it');
    assert.deepEqual(clicked.order, AT_REST, 'it keeps its place under the pointer, and a click does not reorder the list');
    await page.click('#outside');
    const left = await read();
    assert.deepEqual(left.order, ['d-e3', 'e3', 'd-e1', 'e1', 'd-e2', 'e2', 'd-e4', 'e4', 'd-end'], 'it moves once the focus leaves');
    assert.ok(dimmed(left.looks.e1));
    await page.click('#e2-open');
    const back = await read();
    assert.ok(plain(back.looks.e2), `a row switched back from «Absage» looks as before at once (${JSON.stringify(back)})`);
  });
});

test('with keyboard focus in the list the rows stand in Job-Room\'s own order', { skip: SKIP }, async () => {
  await onList(async (page, read) => {
    await page.tab();
    const tabbed = await read();
    assert.equal(tabbed.active, 'e1-open', 'Tab went into the list');
    assert.deepEqual(tabbed.order, DOM_ORDER, 'what is seen matches the focus order');
    // Tab stops once per radio group, at its checked radio
    await page.tab();
    const inGrey = await read();
    assert.equal(inGrey.active, 'e2-no');
    assert.equal(inGrey.looks.e2.opacity, 1, 'the grey row with the focus is fully opaque');
    assert.deepEqual(inGrey.order, DOM_ORDER);
  });
});

test('a panel without a closing divider keeps its rows in place apart from the «Absage» ones', { skip: SKIP }, async () => {
  await onList(async (page, read) => {
    const rest = await read();
    assert.deepEqual(rest.order, AT_REST.filter((id) => id !== 'd-end'));
  }, { end: false });
});

test('the change of look is animated, except with reduced motion', { skip: SKIP }, async () => {
  await onList(async (page, read) => {
    assert.notEqual((await read()).looks.e2.transition, '0s');
    await page.media('', [{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    assert.equal(await page.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`), true);
    assert.equal((await read()).looks.e2.transition, '0s');
  });
});

test('in print the list is Job-Room\'s own: order, opacity and colour', { skip: SKIP }, async () => {
  await onList(async (page, read) => {
    await page.media('print');
    const printed = await read();
    assert.deepEqual(printed.order, DOM_ORDER);
    for (const [id, look] of Object.entries(printed.looks)) assert.ok(plain(look), `${id} prints as it is`);
  });
});
