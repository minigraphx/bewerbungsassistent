// Shared by the service worker and the popup. The port must match log_server.py --port.
export const PORT = 31479;
export const BASE = `http://127.0.0.1:${PORT}`;
// Synthetic pairing value: the prototype only checks that the header arrives, nothing is secret here.
export const HEADER_VALUE = "test-kennung:test-geheimnis-404";
// A test scheme, so the real app's bewerbungsbegleiter:// is never touched.
export const LINK = "bewerbungsbegleiter-test://oeffnen";
export const ALARM = "probe";
export const ALARM_MINUTES = 1;
export const KEPT_RESULTS = 30;
export const TIMEOUT_MS = 5000;
