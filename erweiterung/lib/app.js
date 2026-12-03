// Connection to the app over Native Messaging: one port per search, answers matched by id.

export const HOST = 'bewerbungsbegleiter';
// Step 11 of «Sichtbare Schritte» (#409): a missing app is the popup's «App öffnen», not an error text
export const CONNECTION_LOST = 'Verbindung zur App unterbrochen.';

/** The one sentence for a broken way to the app; what the browser said (e.g. „Failed to fetch“) goes to the log. */
export function explain(message) {
  console.warn('Verbindung zur App:', message || 'unbekannt');
  return CONNECTION_LOST;
}

export class AppConnection {
  constructor(runtime = chrome.runtime) {
    this.runtime = runtime;
    this.port = null;
    this.next = 1;
    this.pending = new Map();
  }

  open() {
    if (this.port) return;
    this.port = this.runtime.connectNative(HOST);
    this.port.onMessage.addListener((reply) => {
      const waiting = this.pending.get(reply && reply.id);
      if (!waiting) return;
      this.pending.delete(reply.id);
      if (reply.ok) waiting.resolve(reply.daten);
      else waiting.reject(new Error(reply.fehler || 'Fehler in der App'));
    });
    this.port.onDisconnect.addListener(() => {
      const error = new Error(explain(this.runtime.lastError && this.runtime.lastError.message));
      this.port = null;
      for (const waiting of this.pending.values()) waiting.reject(error);
      this.pending.clear();
    });
  }

  send(message) {
    this.open();
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.port.postMessage({ ...message, id });
    });
  }

  hello() {
    return this.send({ art: 'hallo' });
  }

  request(method, path, data) {
    return this.send({ art: 'anfrage', methode: method, pfad: path, daten: data });
  }

  close() {
    if (this.port) this.port.disconnect();
    this.port = null;
  }
}
