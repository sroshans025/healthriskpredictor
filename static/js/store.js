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

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** True when this browser lets us keep data between pages (false in some private modes). */
export function storageAvailable() {
  try {
    localStorage.setItem("hrp.probe", "1");
    localStorage.removeItem("hrp.probe");
    return true;
  } catch {
    return false;
  }
}

// ---------- Settings ----------
const VALID = { theme: ["system", "light", "dark"], units: ["mgdl", "mmol"] };
export function getSettings() {
  const saved = read(KEYS.settings, {});
  const s = { ...DEFAULT_SETTINGS, ...(isObject(saved) ? saved : {}) };
  // Ignore anything tampered with or left over from older versions.
  for (const [k, allowed] of Object.entries(VALID)) if (!allowed.includes(s[k])) s[k] = DEFAULT_SETTINGS[k];
  for (const k of ["saveHistory", "rememberInputs"]) if (typeof s[k] !== "boolean") s[k] = DEFAULT_SETTINGS[k];
  return s;
}
export function updateSettings(patch) {
  const next = { ...getSettings(), ...patch };
  write(KEYS.settings, next);
  return next;
}

// ---------- Last inputs ----------
export const getLastInput = () => { const v = read(KEYS.last, null); return isObject(v) ? v : null; };
export const setLastInput = (input) => write(KEYS.last, input);
export const clearLastInput = () => write(KEYS.last, null);

// ---------- History ----------
// Only well-formed entries are used, so a corrupted or hand-edited item can't break a page.
const CONDITION_KEYS = ["heart", "stroke", "diabetes"];
const isEntry = (e) => isObject(e) && typeof e.id === "string"
  && !Number.isNaN(Date.parse(e.createdAt))
  && isObject(e.input) && ["age", "systolic", "diastolic", "cholesterol", "glucose", "bmi"].every((k) => Number.isFinite(e.input[k]))
  && isObject(e.report) && isObject(e.report.risks) && isObject(e.report.summary)
  && Array.isArray(e.report.indicators) && Array.isArray(e.report.recommendations)
  && CONDITION_KEYS.every((k) => isObject(e.report.risks[k]) && Number.isFinite(e.report.risks[k].probability)
    && Array.isArray(e.report.risks[k].drivers));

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
  try { sessionStorage.setItem("hrp.session.v1", JSON.stringify(state)); return true; } catch { return false; }
}
export function getSessionReport() {
  try {
    const s = JSON.parse(sessionStorage.getItem("hrp.session.v1"));
    return isObject(s) && isEntry({ id: "session", ...s }) ? s : null;
  } catch { return null; }
}
