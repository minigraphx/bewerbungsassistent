// Popup of the #404 prototype: triggers the worker's probe and the two ways of opening the test link.
import { BASE } from "./config.js";

const list = document.getElementById("liste");

function line(result) {
  const outcome = result.ok ? `Status ${result.status}` : `FEHLER ${result.error ?? `Status ${result.status}`}`;
  return `${result.at.slice(11, 19)} · ${result.via} · ${result.kind} · Alter ${result.age}s · ${outcome}`;
}

function show(results) {
  const items = (Array.isArray(results) ? results : []).map((result) => {
    const item = document.createElement("li");
    item.textContent = line(result);
    if (!result.ok) {
      item.className = "fehler";
    }
    return item;
  });
  list.replaceChildren(...items);
}

function note(text) {
  const item = document.createElement("li");
  item.textContent = text;
  item.className = "fehler";
  list.prepend(item);
}

document.getElementById("info").textContent = `ID ${chrome.runtime.id} · Server ${BASE}`;

chrome.storage.local.get("results").then((stored) => show(stored.results));

document.getElementById("anfrage").addEventListener("click", async () => {
  const answer = await chrome.runtime.sendMessage({ type: "probe" });
  if (answer?.error) {
    note(answer.error);
    return;
  }
  show(answer);
});

document.getElementById("tabs").addEventListener("click", async () => {
  const answer = await chrome.runtime.sendMessage({ type: "open-tabs-create" });
  if (!answer?.ok) {
    note(`Neuer Tab: ${answer?.error ?? "keine Antwort"}`);
  }
});

document.getElementById("fenster").addEventListener("click", async () => {
  const answer = await chrome.runtime.sendMessage({ type: "link", via: "window-open" });
  const opened = window.open(answer.link, "_blank");
  if (!opened) {
    note("window.open: kein Fenster (vom Browser blockiert?)");
  }
});
