// Client-side persistence. Health data stays in this browser only.

const KEYS = { history: "hrp.history.v1", settings: "hrp.settings.v1", last: "hrp.lastInput.v1" };
const MAX_ENTRIES = 200;
export const DEFAULT_SETTINGS = { theme: "system", units: "mgdl", saveHistory: true, rememberInputs: false };

const memory = new Map(); // fallback when localStorage is blocked (e.g. private mode)

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return memory.has(key) ? memory.get(key) : fallback;
  }
}

function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    if (value === null) memory.delete(key); else memory.set(key, value);
    return false;
  }
}

// ---------- Settings ----------
export const getSettings = () => ({ ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) });
export function updateSettings(patch) {
  const next = { ...getSettings(), ...patch };
  write(KEYS.settings, next);
  return next;
}

// ---------- Last inputs ----------
export const getLastInput = () => read(KEYS.last, null);
export const setLastInput = (input) => write(KEYS.last, input);
export const clearLastInput = () => write(KEYS.last, null);

// ---------- History ----------
const isEntry = (e) => e && typeof e.id === "string" && e.input && e.report && e.createdAt;

export function getHistory() {
  const list = read(KEYS.history, []);
  return Array.isArray(list) ? list.filter(isEntry) : [];
}

function saveHistory(list) {
  return write(KEYS.history, list.slice(0, MAX_ENTRIES));
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export function addEntry(input, report) {
  const entry = { id: newId(), createdAt: new Date().toISOString(), note: "", input, report };
  const list = getHistory();
  list.unshift(entry);
  const persisted = saveHistory(list);
  return { entry, persisted };
}

export function updateEntry(id, patch) {
  const list = getHistory();
  const i = list.findIndex((e) => e.id === id);
  if (i === -1) return null;
  list[i] = { ...list[i], ...patch };
  saveHistory(list);
  return list[i];
}

export function removeEntry(id) {
  const list = getHistory();
  const i = list.findIndex((e) => e.id === id);
  if (i === -1) return null;
  const [removed] = list.splice(i, 1);
  saveHistory(list);
  return { removed, index: i };
}

export function restoreEntry(entry, index) {
  const list = getHistory();
  list.splice(Math.min(index, list.length), 0, entry);
  saveHistory(list);
}

export const clearHistory = () => write(KEYS.history, []);

// ---------- Latest unsaved report (when history saving is off) ----------
export function setSessionReport(state) {
  try { sessionStorage.setItem("hrp.session.v1", JSON.stringify(state)); } catch { memory.set("session", state); }
}
export function getSessionReport() {
  try { return JSON.parse(sessionStorage.getItem("hrp.session.v1")); } catch { return memory.get("session") || null; }
}
