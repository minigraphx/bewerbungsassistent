// The shared values of the typed code (#470, G137; docs/design/erweiterung-lokal.md, «Code zum Eintippen»): WebCrypto,
// as the extension will use it (#471), computes K and the proofs alike with bewerbungen/code_pairing.py. Values invented.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const VALUES = JSON.parse(readFileSync(new URL('./kopplung-werte.json', import.meta.url), 'utf8'));
const SHARED = VALUES.code;
const encoder = new TextEncoder();
const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
const bytesOf = (text) => Uint8Array.from(text.match(/../g), (pair) => parseInt(pair, 16));

async function derive(code, salz) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array([...encoder.encode('bewerbungsbegleiter-code:v1:'), ...bytesOf(salz)]);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: SHARED.runden }, base, 256);
}

async function mac(key, message) {
  const imported = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', imported, encoder.encode(message)));
}

test('WebCrypto derives K from code and salt as the app does', async () => {
  assert.equal(hex(await derive(SHARED.code, SHARED.salz)), SHARED.schluessel);
});

test('WebCrypto computes beweis, nachweis and siegel of each port as the app does', async () => {
  const key = bytesOf(SHARED.schluessel);
  for (const at of SHARED.ports) {
    assert.equal(await mac(key, `bewerbungsbegleiter-code-app:${at.port}:${VALUES.zufall}:${SHARED.kennung}`), at.beweis);
    assert.equal(await mac(key, `bewerbungsbegleiter-code-erweiterung:${at.port}:${SHARED.kennung}:${VALUES.geheimnis}`),
      at.nachweis);
    assert.equal(await mac(key, `bewerbungsbegleiter-code-bestaetigung:${at.port}:${SHARED.kennung}:${VALUES.bestaetigung}`),
      at.siegel);
  }
});
