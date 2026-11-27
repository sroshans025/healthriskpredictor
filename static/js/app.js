import { ApiError, predict } from "./api.js";
import { CONDITIONS, renderDrivers, renderTrend, renderTrendLegend } from "./charts.js";
import * as store from "./store.js";
import {
  $, $$, LEVEL_TEXT, applyStyles, closeModal, confirmDialog, debounce, download, esc, fmtDate, fmtTime,
  icon, initDropdowns, initModals, initTabs, levelPill, pct, relativeDays, statusPill, toast,
} from "./ui.js";

// ---------------------------------------------------------------------------
// Field definitions (canonical units: mg/dL)
// ---------------------------------------------------------------------------
const NUMERIC = {
  age: { label: "Age", min: 18, max: 100, int: true },
  systolic: { label: "Systolic pressure", min: 70, max: 250, int: true },
  diastolic: { label: "Diastolic pressure", min: 40, max: 150, int: true },
  cholesterol: { label: "Cholesterol", min: 80, max: 600, lab: true },
  glucose: { label: "Glucose", min: 40, max: 600, lab: true },
  bmi: { label: "BMI", min: 10, max: 70 },
};
const CHOICES = { gender: "Please choose an option.", smoking: "Please choose an option." };
const ALL_FIELDS = [...Object.keys(NUMERIC), ...Object.keys(CHOICES)];
const MMOL = { glucose: 18.016, cholesterol: 38.67 };
const HINTS = {
  mgdl: { cholesterol: "Healthy below 200 mg/dL", glucose: "Healthy 70 – 99 mg/dL" },
  mmol: { cholesterol: "Healthy below 5.2 mmol/L", glucose: "Healthy 3.9 – 5.5 mmol/L" },
};
const EXAMPLE = { age: 52, gender: "female", systolic: 138, diastolic: 86, cholesterol: 215, glucose: 104, bmi: 28.4, smoking: "no" };

let settings = store.getSettings();
const unitLabel = () => (settings.units === "mmol" ? "mmol/L" : "mg/dL");
const toMg = (field, v) => (settings.units === "mmol" && MMOL[field] ? v * MMOL[field] : v);
const fromMg = (field, v) => (settings.units === "mmol" && MMOL[field] ? +(v / MMOL[field]).toFixed(1) : +(+v).toFixed(field === "bmi" ? 1 : 0));
const labDisplay = (field, mg) => `${fromMg(field, mg)} ${unitLabel()}`;

// Current report on screen
let current = null; // { entryId, input, report, createdAt }

// ---------------------------------------------------------------------------
// Theme & settings
// ---------------------------------------------------------------------------
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const dark = settings.theme === "dark" || (settings.theme === "system" && darkQuery.matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

function initTheme() {
  applyTheme();
  darkQuery.addEventListener?.("change", () => settings.theme === "system" && applyTheme());
  $("#theme-toggle")?.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    settings = store.updateSettings({ theme: isDark ? "light" : "dark" });
    applyTheme();
  });
}

function initSettings() {
  const modal = $("#settings-modal");
  if (!modal) return;
  modal.addEventListener("modal:open", () => {
    $$('input[name="pref-theme"]').forEach((r) => { r.checked = r.value === settings.theme; });
    $$('input[name="pref-units"]').forEach((r) => { r.checked = r.value === settings.units; });
    $("#pref-save").checked = settings.saveHistory;
    $("#pref-remember").checked = settings.rememberInputs;
  });
  $$('input[name="pref-theme"]').forEach((r) => r.addEventListener("change", () => {
    settings = store.updateSettings({ theme: r.value });
    applyTheme();
  }));
  $$('input[name="pref-units"]').forEach((r) => r.addEventListener("change", () => setUnits(r.value)));
  $("#pref-save").addEventListener("change", (e) => {
    settings = store.updateSettings({ saveHistory: e.target.checked });
    toast({ type: "info", title: e.target.checked ? "New assessments will be saved" : "History saving turned off",
      message: e.target.checked ? "" : "Existing history is kept until you clear it." });
  });
  $("#pref-remember").addEventListener("change", (e) => {
    settings = store.updateSettings({ rememberInputs: e.target.checked });
    if (!e.target.checked) store.clearLastInput();
  });
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
function initNav() {
  const nav = $(".nav");
  const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const toggle = $("#nav-toggle");
  const links = $("#nav-links");
  const setOpen = (open) => {
    links.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    toggle.querySelector("use").setAttribute("href", open ? "#i-x" : "#i-menu");
  };
  toggle.addEventListener("click", () => setOpen(!links.classList.contains("is-open")));
  links.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });

  const sections = ["assess", "history", "method"].map((id) => document.getElementById(id)).filter(Boolean);
  if (!sections.length || !("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver((items) => {
    items.forEach((item) => {
      if (!item.isIntersecting) return;
      $$("[data-nav]").forEach((a) => a.classList.toggle("is-active", a.dataset.nav === item.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach((s) => observer.observe(s));
}

function initImageFallbacks() {
  $$("img[data-fallback]").forEach((img) => {
    const fail = () => img.closest("picture")?.classList.add("img-failed");
    if (img.complete && img.naturalWidth === 0) fail();
    else img.addEventListener("error", fail, { once: true });
  });
}

// ---------------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------------
const form = () => $("#vitals-form");
const fieldEl = (name) => $(`.field[data-field="${name}"]`);
const touched = new Set();

function readRaw(name) {
  if (CHOICES[name]) return form().querySelector(`input[name="${name}"]:checked`)?.value || "";
  return form().elements[name].value.trim();
}

function validateField(name) {
  const raw = readRaw(name);
  if (CHOICES[name]) return raw ? "" : CHOICES[name];
  const spec = NUMERIC[name];
  if (raw === "") return `${spec.label} is required.`;
  const num = Number(raw);
  if (!Number.isFinite(num)) return `${spec.label} must be a number.`;
  const mg = toMg(name, num);
  if (mg < spec.min - 1e-6 || mg > spec.max + 1e-6) {
    const lo = spec.lab ? fromMg(name, spec.min) : spec.min;
    const hi = spec.lab ? fromMg(name, spec.max) : spec.max;
    return `Enter a value between ${lo} and ${hi}${spec.lab ? ` ${unitLabel()}` : ""}.`;
  }
  if (name === "diastolic") {
    const sys = Number(readRaw("systolic"));
    if (Number.isFinite(sys) && readRaw("systolic") !== "" && num >= sys) return "Should be lower than the systolic value.";
  }
  return "";
}

function showError(name, message) {
  const f = fieldEl(name);
  if (!f) return;
  const err = $(`#${name}-error`);
  err.textContent = message;
  f.classList.toggle("has-error", Boolean(message));
  f.classList.toggle("is-valid", !message && readRaw(name) !== "");
  $$("input", f).forEach((input) => {
    if (message) {
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", `${name}-error`);
    } else {
      input.removeAttribute("aria-invalid");
    }
  });
}

function updateProgress() {
  const done = ALL_FIELDS.filter((n) => readRaw(n) !== "").length;
  $("#form-progress").style.width = `${(done / ALL_FIELDS.length) * 100}%`;
  $("#form-progress-label").textContent = `${done} of ${ALL_FIELDS.length} completed`;
}

function collectVitals() {
  const v = {};
  for (const [name, spec] of Object.entries(NUMERIC)) {
    const mg = toMg(name, Number(readRaw(name)));
    v[name] = spec.int ? Math.round(mg) : Math.round(mg * 10) / 10;
  }
  v.gender = readRaw("gender");
  v.smoking = readRaw("smoking");
  return v;
}

function fillForm(input) {
  for (const name of Object.keys(NUMERIC)) {
    if (input[name] !== undefined) form().elements[name].value = NUMERIC[name].lab ? fromMg(name, input[name]) : input[name];
  }
  for (const name of Object.keys(CHOICES)) {
    const radio = form().querySelector(`input[name="${name}"][value="${input[name]}"]`);
    if (radio) radio.checked = true;
  }
  ALL_FIELDS.forEach((n) => { touched.add(n); showError(n, validateField(n)); });
  updateProgress();
}

function setUnits(units) {
  if (units !== "mgdl" && units !== "mmol") return;
  const prev = settings.units;
  if (prev !== units && form()) {
    // Convert any values already typed so nothing silently changes meaning.
    ["cholesterol", "glucose"].forEach((name) => {
      const raw = readRaw(name);
      if (raw === "" || !Number.isFinite(Number(raw))) return;
      const mg = prev === "mmol" ? Number(raw) * MMOL[name] : Number(raw);
      form().elements[name].value = units === "mmol" ? (mg / MMOL[name]).toFixed(1) : Math.round(mg);
    });
  }
  settings = store.updateSettings({ units });
  $$('input[name="units"], input[name="pref-units"]').forEach((r) => { r.checked = r.value === units; });
  $$("[data-unit]").forEach((el) => { el.textContent = unitLabel(); });
  $$("[data-hint]").forEach((el) => { el.textContent = HINTS[units][el.dataset.hint]; });
  $$("#cholesterol, #glucose").forEach((input) => { input.placeholder = units === "mmol" ? (input.id === "glucose" ? "5.3" : "4.9") : (input.id === "glucose" ? "95" : "190"); });
  ["cholesterol", "glucose"].forEach((n) => touched.has(n) && showError(n, validateField(n)));
  if (current) { renderIndicators(current.report.indicators); buildWhatIf(); }
  renderHistory();
}

function setLoading(on) {
  const btn = $("#submit-btn");
  btn.disabled = on;
  btn.classList.toggle("is-loading", on);
  $("#results").setAttribute("aria-busy", String(on));
}

function showState(name) {
  $$("#results [data-state]").forEach((el) => { el.hidden = el.dataset.state !== name; });
}

const isNarrow = () => window.matchMedia("(max-width: 1080px)").matches;

async function submit() {
  ALL_FIELDS.forEach((n) => touched.add(n));
  const errors = ALL_FIELDS.map((n) => [n, validateField(n)]);
  errors.forEach(([n, m]) => showError(n, m));
  const firstBad = errors.find(([, m]) => m);
  if (firstBad) {
    const target = fieldEl(firstBad[0]).querySelector("input");
    target.focus();
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }

  const vitals = collectVitals();
  const previous = current ? "report" : "empty";
  setLoading(true);
  showState("loading");
  if (isNarrow()) $("#results").scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const [data] = await Promise.all([predict(vitals), new Promise((r) => setTimeout(r, 350))]);
    const { input, ...report } = data;
    let entryId = null;
    let persisted = true;
    if (settings.saveHistory) {
      const saved = store.addEntry(input, report);
      entryId = saved.entry.id;
      persisted = saved.persisted;
    }
    if (settings.rememberInputs) store.setLastInput(input);
    showReport({ entryId, input, report, createdAt: new Date().toISOString() });
    renderHistory();
    toast({
      type: "success", title: "Your report is ready",
      message: !settings.saveHistory ? "History saving is off, so this report wasn't saved."
        : persisted ? "Saved to your history on this device." : "Your browser blocked storage, so history will reset when you leave.",
    });
  } catch (err) {
    if (err instanceof ApiError && err.fields) {
      Object.entries(err.fields).forEach(([n, m]) => showError(n, m));
      showState(previous);
      toast({ type: "error", title: "Please check the highlighted fields", message: err.message });
    } else {
      $("#error-message").textContent = err.message || "Something went wrong.";
      showState("error");
      toast({ type: "error", title: "Analysis failed", message: err.message });
    }
  } finally {
    setLoading(false);
  }
}

function initForm() {
  const f = form();
  if (!f) return;
  f.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
  f.addEventListener("input", (e) => {
    const name = e.target.name;
    if (name === "units") return;
    if (touched.has(name)) showError(name, validateField(name));
    if (name === "systolic" && touched.has("diastolic")) showError("diastolic", validateField("diastolic"));
    updateProgress();
  });
  f.addEventListener("change", (e) => {
    const name = e.target.name;
    if (name === "units") { setUnits(e.target.value); return; }
    if (CHOICES[name]) { touched.add(name); showError(name, validateField(name)); updateProgress(); }
  });
  f.addEventListener("focusout", (e) => {
    const name = e.target.name;
    if (!NUMERIC[name] || readRaw(name) === "") return;
    touched.add(name);
    showError(name, validateField(name));
  });
  f.addEventListener("reset", () => {
    setTimeout(() => {
      touched.clear();
      ALL_FIELDS.forEach((n) => showError(n, ""));
      $$('input[name="units"]').forEach((r) => { r.checked = r.value === settings.units; });
      updateProgress();
    });
  });
  $("#fill-example").addEventListener("click", () => {
    fillForm(EXAMPLE);
    toast({ type: "info", title: "Example values filled in", message: "Replace them with your own readings for a personal result." });
  });
  $("#retry-btn").addEventListener("click", submit);

  setUnits(settings.units);
  const last = settings.rememberInputs ? store.getLastInput() : null;
  if (last) fillForm(last);
  updateProgress();
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
const HEADLINES = {
  low: "Your estimated risks are low",
  moderate: "Some risks are worth watching",
  high: "Some risks need attention",
};
const REC_ICON = { urgent: "alert-octagon", high: "alert-triangle", medium: "info", low: "check-circle" };
let tabs = null;

function listNames(keys) {
  const names = keys.map((k) => CONDITIONS.find((c) => c.key === k).label.replace("Type 2 diabetes", "diabetes").toLowerCase());
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function showReport(state) {
  current = state;
  const { report, createdAt } = state;
  const { summary, risks } = report;

  $("#report-date").textContent = `Report · ${fmtDate(createdAt)}, ${fmtTime(createdAt)}`;
  const elevated = summary.elevated_conditions;
  const flagged = summary.flagged_indicators;
  const flaggedText = flagged ? ` ${flagged} of your 5 measurements ${flagged === 1 ? "is" : "are"} outside the healthy range.` : "";
  $("#report-headline").textContent = summary.overall_level === "low" && flagged
    ? "Low estimated risk, with numbers to watch" : HEADLINES[summary.overall_level];
  const sub = elevated.length
    ? `Estimated risk of ${listNames(elevated)} is above the low-risk range.${flaggedText}`
    : `All three estimates are in the low-risk range.${flaggedText}`;
  $("#report-sub").textContent = `${sub[0].toUpperCase()}${sub.slice(1)}`;

  // note
  const noteRow = $("#note-row");
  noteRow.hidden = !state.entryId;
  const entry = state.entryId ? store.getHistory().find((e) => e.id === state.entryId) : null;
  $("#report-note").value = entry?.note || "";
  $("#note-status").textContent = "";

  // risk cards
  $("#risk-cards").innerHTML = CONDITIONS.map(({ key }) => {
    const r = risks[key];
    const [lo, hi] = r.thresholds;
    const rel = r.relative_risk;
    const relText = rel >= 1.15 ? `${rel.toFixed(1)}× the study average (${pct(r.baseline)}%)`
      : rel <= 0.87 ? `Below the study average of ${pct(r.baseline)}%` : `About the study average of ${pct(r.baseline)}%`;
    const warn = r.outside_training_range.length
      ? `<p class="risk-card__warn">${icon("alert-triangle")}${esc(r.outside_training_range.join(", "))} outside the range this model was trained on — treat as approximate.</p>` : "";
    return `<article class="risk-card" aria-label="${esc(r.label)}: ${pct(r.probability)} percent, ${LEVEL_TEXT[r.level]}">
        <div class="risk-card__top"><span class="cond-icon cond-icon--${key}">${icon(key)}</span>${esc(r.label)}</div>
        <div class="risk-card__value">${pct(r.probability)}<small>%</small></div>
        ${levelPill(r.level)}
        <div class="meter" aria-hidden="true">
          <span class="meter__fill meter__fill--${r.level}" data-w="${Math.max(1.5, r.probability * 100)}%"></span>
          <span class="meter__tick" data-left="${lo * 100}%"></span><span class="meter__tick" data-left="${hi * 100}%"></span>
        </div>
        <p class="risk-card__foot">${esc(relText)}</p>${warn}
      </article>`;
  }).join("");
  // let the meters animate from 0
  $$("#risk-cards [data-left]").forEach((el) => { el.style.left = el.dataset.left; });
  requestAnimationFrame(() => requestAnimationFrame(() => applyStyles($("#risk-cards"))));

  renderIndicators(report.indicators);

  $("#recommendations").innerHTML = report.recommendations.map((r) => `
    <li class="rec rec--${r.priority}">
      <span class="rec__icon">${icon(REC_ICON[r.priority])}</span>
      <div><p class="rec__title">${esc(r.title)}</p><p class="rec__body">${esc(r.body)}</p></div>
    </li>`).join("");

  renderDrivers($("#drivers"), risks);
  buildWhatIf();
  tabs?.select("tab-overview");
  showState("report");
}

function renderIndicators(indicators) {
  $("#indicators").innerHTML = indicators.map((i) => {
    let value = i.value;
    if (i.key === "glucose" && current) value = labDisplay("glucose", current.input.glucose);
    if (i.key === "cholesterol" && current) value = labDisplay("cholesterol", current.input.cholesterol);
    let target = i.target;
    if (settings.units === "mmol" && i.key === "glucose") target = "3.9–5.5 mmol/L";
    if (settings.units === "mmol" && i.key === "cholesterol") target = "Below 5.2 mmol/L";
    return `<li class="indicator">
      <span class="indicator__name">${esc(i.label)}<span class="indicator__target">Target: ${esc(target)}</span></span>
      <span class="indicator__value">${esc(value)}</span>
      ${statusPill(i.status, i.category)}
    </li>`;
  }).join("");
}

function initReport() {
  const tablist = $(".tabs");
  if (!tablist) return;
  tabs = initTabs(tablist);
  $("#print-btn").addEventListener("click", () => window.print());
  $("#new-btn").addEventListener("click", () => {
    form().reset();
    $("#assess").scrollIntoView({ behavior: "smooth" });
    setTimeout(() => $("#age").focus({ preventScroll: true }), 400);
  });
  const saveNote = debounce((value) => {
    if (!current?.entryId) return;
    store.updateEntry(current.entryId, { note: value.trim().slice(0, 80) });
    $("#note-status").textContent = "Saved";
    renderHistory();
  }, 450);
  $("#report-note").addEventListener("input", (e) => { $("#note-status").textContent = ""; saveNote(e.target.value); });
}

// ---------------------------------------------------------------------------
// What-if simulator
// ---------------------------------------------------------------------------
const WHATIF = [
  { key: "systolic", label: "Systolic pressure", min: 90, max: 200, step: 1, unit: "mmHg" },
  { key: "diastolic", label: "Diastolic pressure", min: 50, max: 120, step: 1, unit: "mmHg" },
  { key: "cholesterol", label: "Total cholesterol", min: 120, max: 350, step: 1, lab: true },
  { key: "glucose", label: "Fasting glucose", min: 60, max: 300, step: 1, lab: true },
  { key: "bmi", label: "BMI", min: 16, max: 45, step: 0.1, unit: "" },
];
let whatIf = null;
let whatIfController = null;

function buildWhatIf() {
  if (!current) return;
  whatIf = { ...current.input };
  const controls = $("#whatif-controls");
  controls.innerHTML = WHATIF.map((c) => {
    const min = Math.min(c.min, current.input[c.key]);
    const max = Math.max(c.max, current.input[c.key]);
    return `<div class="range">
      <div class="range__head"><label for="wi-${c.key}">${c.label}</label><span class="range__value" id="wi-${c.key}-value"></span></div>
      <input type="range" id="wi-${c.key}" data-key="${c.key}" min="${min}" max="${max}" step="${c.step}" value="${current.input[c.key]}">
      <div class="range__scale"><span>${c.lab ? fromMg(c.key, min) : min}</span><span>${c.lab ? fromMg(c.key, max) : max}</span></div>
    </div>`;
  }).join("") + `<div class="range"><span class="range__head" id="wi-smoking-label">Smoking</span>
      <div class="segmented segmented--sm" role="radiogroup" aria-labelledby="wi-smoking-label">
        <label><input type="radio" name="wi-smoking" value="no" ${current.input.smoking === "no" ? "checked" : ""}><span>Non-smoker</span></label>
        <label><input type="radio" name="wi-smoking" value="yes" ${current.input.smoking === "yes" ? "checked" : ""}><span>Smoker</span></label>
      </div></div>`;
  $$('input[type="range"]', controls).forEach(updateRangeLabel);
  renderWhatIfResults(current.report.risks);
}

function updateRangeLabel(input) {
  const c = WHATIF.find((w) => w.key === input.dataset.key);
  const v = Number(input.value);
  $(`#wi-${c.key}-value`).textContent = c.lab ? labDisplay(c.key, v) : `${c.key === "bmi" ? v.toFixed(1) : v}${c.unit ? ` ${c.unit}` : ""}`;
  input.style.setProperty("--fill", `${((v - input.min) / (input.max - input.min)) * 100}%`);
}

function renderWhatIfResults(simRisks) {
  const base = current.report.risks;
  $("#whatif-results").innerHTML = CONDITIONS.map(({ key, label }) => {
    const now = simRisks[key].probability;
    const was = base[key].probability;
    const diff = (now - was) * 100;
    const cls = Math.abs(diff) < 0.05 ? "flat" : diff < 0 ? "down" : "up";
    const deltaText = cls === "flat" ? "No change" : `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)} pts`;
    return `<div class="wi-card">
      <div class="wi-card__top"><span class="cond-icon cond-icon--${key}">${icon(key)}</span>${label}${levelPill(simRisks[key].level)}</div>
      <div class="wi-card__nums"><span class="wi-card__now">${pct(now)}%</span><span class="wi-card__was">from ${pct(was)}%</span>
        <span class="delta delta--${cls}">${cls === "down" ? "↓ " : cls === "up" ? "↑ " : ""}${deltaText}</span></div>
      <div class="meter" aria-hidden="true"><span class="meter__fill meter__fill--${simRisks[key].level}" data-w="${Math.max(1.5, now * 100)}%"></span></div>
    </div>`;
  }).join("");
  applyStyles($("#whatif-results"));
}

const runWhatIf = debounce(async () => {
  whatIfController?.abort();
  whatIfController = new AbortController();
  const results = $("#whatif-results");
  results.classList.add("is-updating");
  try {
    const data = await predict(whatIf, whatIfController.signal);
    renderWhatIfResults(data.risks);
  } catch (err) {
    if (err.code !== "cancelled") toast({ type: "error", title: "Couldn't update the simulation", message: err.message });
  } finally {
    results.classList.remove("is-updating");
  }
}, 220);

function initWhatIf() {
  const controls = $("#whatif-controls");
  if (!controls) return;
  controls.addEventListener("input", (e) => {
    const input = e.target;
    if (input.type === "range") {
      let v = Number(input.value);
      // Keep the pair physiologically valid: systolic must exceed diastolic.
      if (input.dataset.key === "systolic" && v <= whatIf.diastolic) { v = whatIf.diastolic + 1; input.value = v; }
      if (input.dataset.key === "diastolic" && v >= whatIf.systolic) { v = whatIf.systolic - 1; input.value = v; }
      whatIf[input.dataset.key] = v;
      updateRangeLabel(input);
    } else if (input.name === "wi-smoking") {
      whatIf.smoking = input.value;
    }
    runWhatIf();
  });
  $("#whatif-reset").addEventListener("click", buildWhatIf);
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------
const PAGE_SIZE = 8;
const view = { query: "", filter: "all", sort: "date-desc", page: 1 };

function searchable(e) {
  const bp = e.report.indicators.find((i) => i.key === "blood_pressure");
  return [fmtDate(e.createdAt), e.note, LEVEL_TEXT[e.report.summary.overall_level], bp?.category,
    ...e.report.indicators.map((i) => i.category)].join(" ").toLowerCase();
}

function visibleEntries(entries) {
  const q = view.query.trim().toLowerCase();
  let list = entries.filter((e) => (view.filter === "all" || e.report.summary.overall_level === view.filter)
    && (!q || searchable(e).includes(q)));
  const [field, dir] = view.sort.split("-");
  list = list.slice().sort((a, b) => {
    const va = field === "date" ? Date.parse(a.createdAt) : a.report.risks[field].probability;
    const vb = field === "date" ? Date.parse(b.createdAt) : b.report.risks[field].probability;
    return dir === "asc" ? va - vb : vb - va;
  });
  return list;
}

function renderStats(entries) {
  const latest = entries[0];
  const prev = entries[1];
  const tiles = [`<div class="card stat"><p class="stat__label">${icon("clock", "icon--sm")}Assessments</p>
      <p class="stat__value">${entries.length}</p><p class="stat__sub">Last: ${esc(relativeDays(latest.createdAt))}</p></div>`];
  CONDITIONS.forEach(({ key, label }) => {
    const now = latest.report.risks[key].probability;
    let sub = "First assessment";
    if (prev) {
      const d = (now - prev.report.risks[key].probability) * 100;
      const cls = Math.abs(d) < 0.05 ? "flat" : d < 0 ? "down" : "up";
      sub = cls === "flat" ? `<span class="delta delta--flat">No change</span> since last`
        : `<span class="delta delta--${cls}">${cls === "down" ? "↓" : "↑"} ${Math.abs(d).toFixed(1)} pts</span> since last`;
    }
    tiles.push(`<div class="card stat"><p class="stat__label"><span class="cond-icon cond-icon--${key}">${icon(key, "icon--sm")}</span>${label}</p>
      <p class="stat__value">${pct(now)}%</p><p class="stat__sub">${sub}</p></div>`);
  });
  $("#history-stats").innerHTML = tiles.join("");
}

function renderTable(entries) {
  const list = visibleEntries(entries);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  view.page = Math.min(view.page, pages);
  const slice = list.slice((view.page - 1) * PAGE_SIZE, view.page * PAGE_SIZE);

  $("#history-rows").innerHTML = slice.map((e) => {
    const r = e.report.risks;
    return `<tr>
      <td class="table__date">${esc(fmtDate(e.createdAt))}<span class="table__time">${esc(fmtTime(e.createdAt))}</span></td>
      <td class="table__note" title="${esc(e.note)}">${e.note ? esc(e.note) : '<span class="muted">—</span>'}</td>
      <td class="num">${e.input.systolic}/${e.input.diastolic}</td>
      <td class="num">${esc(labDisplay("glucose", e.input.glucose))}</td>
      <td class="num">${e.input.bmi}</td>
      <td class="num">${pct(r.heart.probability)}%</td>
      <td class="num">${pct(r.stroke.probability)}%</td>
      <td class="num">${pct(r.diabetes.probability)}%</td>
      <td>${levelPill(e.report.summary.overall_level)}</td>
      <td><div class="row-actions">
        <button type="button" class="btn btn--icon" data-view="${esc(e.id)}" aria-label="View report from ${esc(fmtDate(e.createdAt))}" title="View report">${icon("eye")}</button>
        <button type="button" class="btn btn--icon" data-delete="${esc(e.id)}" aria-label="Delete assessment from ${esc(fmtDate(e.createdAt))}" title="Delete">${icon("trash")}</button>
      </div></td>
    </tr>`;
  }).join("");
  $("#history-noresults").hidden = list.length > 0;

  const pag = $("#history-pagination");
  if (list.length <= PAGE_SIZE) {
    pag.innerHTML = list.length ? `<span>Showing ${list.length} of ${entries.length}</span>` : "";
    return;
  }
  const start = (view.page - 1) * PAGE_SIZE + 1;
  const end = Math.min(view.page * PAGE_SIZE, list.length);
  const buttons = Array.from({ length: pages }, (_, i) => i + 1)
    .filter((p) => p === 1 || p === pages || Math.abs(p - view.page) <= 1)
    .reduce((acc, p, i, arr) => {
      if (i && p - arr[i - 1] > 1) acc.push('<span class="muted">…</span>');
      acc.push(`<button type="button" class="page-btn" data-page="${p}" ${p === view.page ? 'aria-current="page"' : ""}>${p}</button>`);
      return acc;
    }, []);
  pag.innerHTML = `<span>Showing ${start}–${end} of ${list.length}</span>
    <div class="pagination__pages">
      <button type="button" class="page-btn" data-page="${view.page - 1}" ${view.page === 1 ? "disabled" : ""} aria-label="Previous page">${icon("chevron-left")}</button>
      ${buttons.join("")}
      <button type="button" class="page-btn" data-page="${view.page + 1}" ${view.page === pages ? "disabled" : ""} aria-label="Next page">${icon("chevron-right")}</button>
    </div>`;
}

function renderHistory() {
  if (!$("#history")) return;
  const entries = store.getHistory();
  const badge = $("#nav-history-count");
  badge.hidden = entries.length === 0;
  badge.textContent = entries.length;
  $("#history-empty").hidden = entries.length > 0;
  $("#history-content").hidden = entries.length === 0;
  if (!entries.length) return;
  renderStats(entries);
  renderTrend($("#trend-chart"), entries.slice().reverse());
  renderTable(entries);
}

function csvCell(value) {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formulas
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportHistory(format) {
  const entries = store.getHistory();
  if (!entries.length) { toast({ type: "info", title: "Nothing to export yet", message: "Run an assessment first." }); return; }
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "json") {
    const data = entries.map(({ id, createdAt, note, input, report }) => ({
      id, createdAt, note, input,
      risks: Object.fromEntries(CONDITIONS.map(({ key }) => [key, { probability: report.risks[key].probability, level: report.risks[key].level }])),
      indicators: report.indicators.map(({ key, value, category }) => ({ key, value, category })),
    }));
    download(`health-risk-history-${stamp}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), entries: data }, null, 2), "application/json");
  } else {
    const header = ["date", "note", "age", "sex", "systolic_mmHg", "diastolic_mmHg", "cholesterol_mg_dL", "glucose_mg_dL", "bmi", "smoker",
      "heart_risk_pct", "stroke_risk_pct", "diabetes_risk_pct", "overall_level", "blood_pressure_category"];
    const rows = entries.map((e) => [
      e.createdAt, e.note, e.input.age, e.input.gender, e.input.systolic, e.input.diastolic, e.input.cholesterol, e.input.glucose,
      e.input.bmi, e.input.smoking, ...CONDITIONS.map(({ key }) => (e.report.risks[key].probability * 100).toFixed(1)),
      e.report.summary.overall_level, e.report.indicators[0].category,
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    download(`health-risk-history-${stamp}.csv`, `﻿${csv}`, "text/csv;charset=utf-8");
  }
  toast({ type: "success", title: "Export downloaded", message: `${entries.length} assessment${entries.length === 1 ? "" : "s"} exported.` });
}

function initHistory() {
  if (!$("#history")) return;
  renderTrendLegend($("#trend-legend"));
  $("#history-search").addEventListener("input", debounce((e) => { view.query = e.target.value; view.page = 1; renderTable(store.getHistory()); }, 150));
  $("#history-filter").addEventListener("change", (e) => { view.filter = e.target.value; view.page = 1; renderTable(store.getHistory()); });
  $("#history-sort").addEventListener("change", (e) => { view.sort = e.target.value; view.page = 1; renderTable(store.getHistory()); });
  $("#history-pagination").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    view.page = Number(btn.dataset.page);
    renderTable(store.getHistory());
  });
  $("#history-rows").addEventListener("click", (e) => {
    const viewBtn = e.target.closest("[data-view]");
    const delBtn = e.target.closest("[data-delete]");
    if (viewBtn) {
      const entry = store.getHistory().find((x) => x.id === viewBtn.dataset.view);
      if (!entry) return;
      showReport({ entryId: entry.id, input: entry.input, report: entry.report, createdAt: entry.createdAt });
      $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
      $("#results").focus({ preventScroll: true });
    }
    if (delBtn) {
      const res = store.removeEntry(delBtn.dataset.delete);
      if (!res) return;
      if (current?.entryId === res.removed.id) { current.entryId = null; $("#note-row").hidden = true; }
      renderHistory();
      toast({ type: "info", title: "Assessment deleted", action: { label: "Undo", onClick: () => { store.restoreEntry(res.removed, res.index); renderHistory(); } } });
    }
  });
  $$("[data-export]").forEach((btn) => btn.addEventListener("click", () => exportHistory(btn.dataset.export)));
  $("#clear-history").addEventListener("click", async () => {
    const count = store.getHistory().length;
    if (!count) { toast({ type: "info", title: "History is already empty" }); return; }
    const ok = await confirmDialog({
      title: "Delete all history?",
      body: `This permanently removes ${count} saved assessment${count === 1 ? "" : "s"} from this browser. Consider exporting first.`,
      confirmLabel: "Delete all",
    });
    if (!ok) return;
    store.clearHistory();
    if (current) { current.entryId = null; $("#note-row").hidden = true; }
    renderHistory();
    toast({ type: "success", title: "History cleared" });
  });
  let width = $("#trend-chart").clientWidth;
  new ResizeObserver(debounce(() => {
    const w = $("#trend-chart").clientWidth;
    if (w && w !== width) { width = w; renderHistory(); }
  }, 120)).observe($("#trend-chart"));
  renderHistory();
}

// ---------------------------------------------------------------------------
// BMI calculator
// ---------------------------------------------------------------------------
const BMI_CATS = [[18.5, "Underweight", "warning"], [25, "Healthy weight", "good"], [30, "Overweight", "warning"], [Infinity, "Obesity", "critical"]];

function initBmi() {
  const modal = $("#bmi-modal");
  if (!modal) return;
  let value = null;
  const system = () => $('input[name="bmi-system"]:checked').value;
  const compute = () => {
    let m; let kg;
    if (system() === "metric") {
      m = Number($("#bmi-cm").value) / 100;
      kg = Number($("#bmi-kg").value);
    } else {
      m = (Number($("#bmi-ft").value) * 12 + Number($("#bmi-in").value || 0)) * 0.0254;
      kg = Number($("#bmi-lb").value) * 0.45359237;
    }
    value = m > 0.9 && m < 2.6 && kg > 20 && kg < 350 ? Math.round((kg / (m * m)) * 10) / 10 : null;
    if (value !== null && (value < 10 || value > 70)) value = null;
    const out = $("#bmi-result");
    if (value === null) {
      out.innerHTML = '<span class="muted">Enter a realistic height and weight</span>';
    } else {
      const [, cat, status] = BMI_CATS.find(([limit]) => value < limit);
      out.innerHTML = `<span class="bmi-result__value">${value.toFixed(1)}</span>${statusPill(status, cat)}`;
    }
    $("#bmi-apply").disabled = value === null;
  };
  $$('input[name="bmi-system"]').forEach((r) => r.addEventListener("change", () => {
    $$("[data-system]", modal).forEach((g) => { g.hidden = g.dataset.system !== system(); });
    compute();
  }));
  $("#bmi-form").addEventListener("input", compute);
  $("#bmi-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (value === null) return;
    const input = $("#bmi");
    input.value = value.toFixed(1);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    touched.add("bmi");
    showError("bmi", validateField("bmi"));
    closeModal();
    input.focus();
  });
}

// ---------------------------------------------------------------------------
initTheme();
initModals();
initDropdowns();
initNav();
initImageFallbacks();
initSettings();
initForm();
initReport();
initWhatIf();
initHistory();
initBmi();
