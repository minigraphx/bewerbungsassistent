// Prototype for #404: does a service-worker request to 127.0.0.1 arrive without preflight and without a
// Local Network Access prompt, and which Origin does it carry? The log server records what arrives; this
// worker records what the browser let through, so a blocked request shows up here even when the server saw nothing.
import { ALARM, ALARM_MINUTES, BASE, HEADER_VALUE, KEPT_RESULTS, LINK, TIMEOUT_MS } from "./config.js";

// Evaluated each time the browser starts this worker; "age" in a request tells whether an alarm woke a sleeping worker.
const WORKER_STARTED = Date.now();

const KINDS = Object.freeze([
  { kind: "get-ohne-header", method: "GET", headers: {} },
  { kind: "get-mit-header", method: "GET", headers: { "X-Erweiterung": HEADER_VALUE } },
  { kind: "post-json-mit-header", method: "POST", headers: { "X-Erweiterung": HEADER_VALUE, "Content-Type": "application/json" } },
]);

function errorText(error) {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

async function send(spec, via) {
  const age = Math.round((Date.now() - WORKER_STARTED) / 1000);
  const url = `${BASE}/probe?via=${encodeURIComponent(via)}&kind=${spec.kind}&age=${age}`;
  const init = {
    method: spec.method,
    headers: spec.headers,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...(spec.method === "POST" ? { body: JSON.stringify({ via, kind: spec.kind }) } : {}),
  };
  const base = { at: new Date().toISOString(), via, kind: spec.kind, age };
  try {
    const response = await fetch(url, init);
    const text = await response.text();
    return { ...base, ok: response.ok, status: response.status, body: text.slice(0, 200) };
  } catch (error) {
    return { ...base, ok: false, status: 0, error: errorText(error) };
  }
}

async function remember(results) {
  const stored = await chrome.storage.local.get("results");
  const previous = Array.isArray(stored.results) ? stored.results : [];
  const kept = [...results, ...previous].slice(0, KEPT_RESULTS);
  await chrome.storage.local.set({ results: kept });
  return kept;
}

async function probe(via) {
  const results = [];
  for (const spec of KINDS) {
    results.push(await send(spec, via));
  }
  return remember(results);
}

function browserName() {
  const brands = navigator.userAgentData?.brands ?? [];
  return brands.some((brand) => brand.brand === "Microsoft Edge") ? "edge" : "chrome";
}

function linkFor(via) {
  return `${LINK}?browser=${browserName()}&via=${encodeURIComponent(via)}`;
}

function ensureAlarm() {
  chrome.alarms.create(ALARM, { periodInMinutes: ALARM_MINUTES });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm();
  probe("installiert");
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
  probe("browserstart");
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) {
    probe("alarm");
  }
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || typeof message?.type !== "string") {
    return false;
  }
  if (message.type === "probe") {
    probe("popup").then(reply, (error) => reply({ error: errorText(error) }));
    return true;
  }
  if (message.type === "open-tabs-create") {
    chrome.tabs.create({ url: linkFor("tabs-create") }).then(
      (tab) => reply({ ok: true, tab: tab?.id ?? null }),
      (error) => reply({ ok: false, error: errorText(error) }),
    );
    return true;
  }
  if (message.type === "link") {
    reply({ link: linkFor(message.via ?? "popup") });
    return false;
  }
  return false;
});
