// A page in a headless Chrome this test starts itself, driven over the DevTools protocol with real mouse and keyboard
// input (#585): hover, clicks and Tab set :hover, :focus-within and :focus-visible as a person's input does, which a
// script's click() or focus() does not. Only the browser started here is used, on its own port. Not a test.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROMES = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
export const CHROME = CHROMES.find((candidate) => candidate && existsSync(candidate));
export const SKIP = CHROME ? false : 'no Chrome or Chromium on this computer';
const START_TIMEOUT_MS = 20000;
const CLOSE_TIMEOUT_MS = 10000;
const CLOSE_ID = 0;  // the request ids of a page start at 1, so no page call waits for this answer
const REMOVE_RETRIES = 5;
const REMOVE_RETRY_MS = 100;
const TAB = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 };

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The DevTools address Chrome prints once it listens. */
function devtoolsUrl(chrome) {
  return new Promise((resolve, reject) => {
    let seen = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${seen}`)), START_TIMEOUT_MS);
    chrome.stderr.on('data', (chunk) => {
      seen += chunk;
      const found = /DevTools listening on (ws:\/\/\S+)/.exec(seen);
      if (found) { clearTimeout(timer); resolve(found[1]); }
    });
    chrome.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome ended (${code}): ${seen}`)); });
  });
}

/**
 * Opens `file` in a fresh headless Chrome `width` × `height` px and hands a page handle to `use`; Chrome and its
 * profile are gone afterwards, whatever `use` does.
 */
export async function withPage(file, use, { width = 800, height = 900 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'chrome-page-'));
  const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', `--window-size=${width},${height}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  // 'close' comes once every process holding Chrome's stderr has ended, its helpers as well as the main one
  const closed = new Promise((resolve) => chrome.once('close', resolve));
  let socket;
  try {
    socket = new WebSocket(await devtoolsUrl(chrome));
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let next = 0;
    const waiting = new Map();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      const call = waiting.get(message.id);
      if (!call) return;
      waiting.delete(message.id);
      if (message.error) call.reject(new Error(message.error.message));
      else call.resolve(message.result);
    };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await call('Emulation.setFocusEmulationEnabled', { enabled: true });
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await call('Page.enable');
    await call('Page.navigate', { url: pathToFileURL(file).href });
    const page = {
      /** The value of `expression` in the page, awaited. */
      async evaluate(expression) {
        const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
        return result.value;
      },
      async centre(selector) {
        return page.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
          return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
      },
      async hover(selector) {
        const { x, y } = await page.centre(selector);
        await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      },
      async clickAt(x, y) {
        await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      },
      async click(selector) {
        const { x, y } = await page.centre(selector);
        await page.clickAt(x, y);
      },
      async tab() {
        await call('Input.dispatchKeyEvent', { type: 'keyDown', ...TAB });
        await call('Input.dispatchKeyEvent', { type: 'keyUp', ...TAB });
      },
      /** Emulates a medium (`print`, or '' for the screen) and media features like prefers-reduced-motion. */
      async media(media, features = []) {
        await call('Emulation.setEmulatedMedia', { media, features });
      },
      async screenshot() {
        return Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64');
      },
    };
    const loaded = () => page.evaluate(`location.protocol === 'file:' && document.readyState === 'complete'`).catch(() => false);
    for (let tries = 0; !(await loaded()); tries++) {
      if (tries > START_TIMEOUT_MS / 50) throw new Error('the page did not load');
      await pause(50);
    }
    return await use(page);
  } finally {
    await quit(chrome, socket, closed);
    await rm(profile, { recursive: true, force: true, maxRetries: REMOVE_RETRIES, retryDelay: REMOVE_RETRY_MS });
  }
}

/**
 * Ends Chrome and waits for its helper processes too: on Linux they still wrote to the profile after the main process
 * had ended, so removing it failed with ENOTEMPTY (#585). Browser.close lets Chrome shut its helpers down itself; a kill
 * is only the fallback.
 */
async function quit(chrome, socket, closed) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ id: CLOSE_ID, method: 'Browser.close' }));
  else chrome.kill();
  const fallback = setTimeout(() => chrome.kill('SIGKILL'), CLOSE_TIMEOUT_MS);
  await Promise.race([closed, pause(2 * CLOSE_TIMEOUT_MS)]);
  clearTimeout(fallback);
  socket?.close();
}
