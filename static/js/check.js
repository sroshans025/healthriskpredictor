// The four-step check: validate each step, review, score, save, open the report.
import { ApiError, predict } from "./api.js";
import * as store from "./store.js";
import { $, $$, closeModal, statusPill, toast } from "./ui.js";
import { convertTyped, fromMg, isMmol, toMg, unitLabel } from "./units.js";

const NUMERIC = {
  age: { label: "Age", min: 18, max: 100, int: true },
  systolic: { label: "Systolic pressure", min: 70, max: 250, int: true },
  diastolic: { label: "Diastolic pressure", min: 40, max: 150, int: true },
  cholesterol: { label: "Cholesterol", min: 80, max: 600, lab: true },
  glucose: { label: "Glucose", min: 40, max: 600, lab: true },
  bmi: { label: "BMI", min: 10, max: 70 },
};
const CHOICES = { gender: "Please choose one.", smoking: "Please choose one." };
const STEPS = { 1: ["age", "gender"], 2: ["systolic", "diastolic", "cholesterol", "glucose"], 3: ["bmi", "smoking"] };
const ALL = [...STEPS[1], ...STEPS[2], ...STEPS[3]];
const LABELS = { age: "Age", gender: "Sex", systolic: "Systolic", diastolic: "Diastolic", cholesterol: "Cholesterol",
  glucose: "Fasting glucose", bmi: "BMI", smoking: "Smoking" };
const HINTS = {
  mgdl: { cholesterol: "Healthy below 200 mg/dL", glucose: "Healthy 70 to 99 mg/dL" },
  mmol: { cholesterol: "Healthy below 5.2 mmol/L", glucose: "Healthy 3.9 to 5.5 mmol/L" },
};
const EXAMPLE = { age: 52, gender: "female", systolic: 138, diastolic: 86, cholesterol: 215, glucose: 104, bmi: 28.4, smoking: "no" };

let form;
let step = 1;
let reached = 1;
const touched = new Set();

// ---------------------------------------------------------------------------
const readRaw = (name) => (CHOICES[name]
  ? form.querySelector(`input[name="${name}"]:checked`)?.value || ""
  : form.elements[name].value.trim());

function validate(name) {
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
    if (readRaw("systolic") !== "" && Number.isFinite(sys) && num >= sys) return "Should be lower than the systolic value.";
  }
  return "";
}

function showError(name, message) {
  const field = $(`.field[data-field="${name}"]`);
  $(`#${name}-error`).textContent = message;
  field.classList.toggle("has-error", Boolean(message));
  field.classList.toggle("is-valid", !message && readRaw(name) !== "");
  $$("input", field).forEach((input) => {
    if (message) { input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", `${name}-error`); }
    else input.removeAttribute("aria-invalid");
  });
}

function validateFields(names) {
  const results = names.map((n) => [n, validate(n)]);
  results.forEach(([n, m]) => { touched.add(n); showError(n, m); });
  return results.find(([, m]) => m)?.[0] || null;
}

const focusField = (name) => {
  const input = $(`.field[data-field="${name}"] input`);
  input?.focus({ preventScroll: true });
  input?.scrollIntoView({ block: "center", behavior: "smooth" });
};

// ---------------------------------------------------------------------------
function goTo(n, { focus = true } = {}) {
  step = n;
  reached = Math.max(reached, n);
  $$("[data-step]").forEach((fs) => { fs.hidden = Number(fs.dataset.step) !== n; });
  $$("[data-step-tab]").forEach((li) => {
    const i = Number(li.dataset.stepTab);
    if (i === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    li.classList.toggle("is-done", i < n || (i < reached && i !== n));
  });
  $("#wizard-progress").style.width = `${(n / 4) * 100}%`;
  $("#step-back").hidden = n === 1;
  $("#step-next").hidden = n === 4;
  $("#submit-btn").hidden = n !== 4;
  $("#fill-example").hidden = n === 4;
  $("#form-error").hidden = true;
  if (n === 4) renderReview();
  if (focus) {
    const top = form.getBoundingClientRect().top + window.scrollY - 110;
    if (window.scrollY > top) window.scrollTo({ top, behavior: "smooth" });
    const first = n === 4 ? $("#submit-btn") : $(`[data-step="${n}"] input`);
    setTimeout(() => first?.focus({ preventScroll: true }), 50);
  }
}

function next() {
  const bad = validateFields(STEPS[step]);
  if (bad) { focusField(bad); return; }
  goTo(step + 1);
}

function renderReview() {
  const shown = {
    age: `${readRaw("age")} years`,
    gender: readRaw("gender") === "male" ? "Male" : "Female",
    systolic: `${readRaw("systolic")} mmHg`,
    diastolic: `${readRaw("diastolic")} mmHg`,
    cholesterol: `${readRaw("cholesterol")} ${unitLabel()}`,
    glucose: `${readRaw("glucose")} ${unitLabel()}`,
    bmi: readRaw("bmi"),
    smoking: readRaw("smoking") === "yes" ? "Yes" : "No",
  };
  const list = $("#review-list");
  list.innerHTML = "";
  ALL.forEach((name) => {
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = LABELS[name];
    const dd = document.createElement("dd");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = shown[name];
    btn.setAttribute("aria-label", `Change ${LABELS[name].toLowerCase()}, currently ${shown[name]}`);
    btn.addEventListener("click", () => {
      const target = Number(Object.keys(STEPS).find((k) => STEPS[k].includes(name)));
      goTo(target, { focus: false });
      focusField(name);
    });
    dd.appendChild(btn);
    row.append(dt, dd);
    list.appendChild(row);
  });
}

// ---------------------------------------------------------------------------
function collect() {
  const v = {};
  for (const [name, spec] of Object.entries(NUMERIC)) {
    const mg = toMg(name, Number(readRaw(name)));
    v[name] = spec.int ? Math.round(mg) : Math.round(mg * 10) / 10;
  }
  v.gender = readRaw("gender");
  v.smoking = readRaw("smoking");
  return v;
}

function fill(input) {
  for (const name of Object.keys(NUMERIC)) {
    if (input[name] !== undefined) form.elements[name].value = NUMERIC[name].lab ? fromMg(name, input[name]) : input[name];
  }
  for (const name of Object.keys(CHOICES)) {
    const radio = form.querySelector(`input[name="${name}"][value="${input[name]}"]`);
    if (radio) radio.checked = true;
  }
  ALL.forEach((n) => { touched.add(n); showError(n, validate(n)); });
}

function applyUnits(from, to) {
  if (from && to && from !== to) {
    ["cholesterol", "glucose"].forEach((name) => {
      const raw = readRaw(name);
      if (raw !== "" && Number.isFinite(Number(raw))) form.elements[name].value = convertTyped(name, Number(raw), from, to);
    });
  }
  const units = isMmol() ? "mmol" : "mgdl";
  $$('input[name="units"]').forEach((r) => { r.checked = r.value === units; });
  $$("[data-unit]").forEach((el) => { el.textContent = unitLabel(); });
  $$("[data-hint]").forEach((el) => { el.textContent = HINTS[units][el.dataset.hint]; });
  $("#glucose").placeholder = units === "mmol" ? "5.3" : "95";
  $("#cholesterol").placeholder = units === "mmol" ? "4.9" : "190";
  ["cholesterol", "glucose"].forEach((n) => touched.has(n) && showError(n, validate(n)));
  if (step === 4) renderReview();
}

async function submit() {
  const bad = validateFields(ALL);
  if (bad) {
    goTo(Number(Object.keys(STEPS).find((k) => STEPS[k].includes(bad))), { focus: false });
    focusField(bad);
    return;
  }
  const btn = $("#submit-btn");
  btn.disabled = true;
  btn.classList.add("is-loading");
  const loading = $("#loading-screen");
  loading.hidden = false;
  const settings = store.getSettings();
  try {
    const [data] = await Promise.all([predict(collect()), new Promise((r) => setTimeout(r, 700))]);
    const { input, ...report } = data;
    if (settings.rememberInputs) store.setLastInput(input);
    const createdAt = new Date().toISOString();
    let target = null;
    if (settings.saveHistory) {
      const { entry, persisted } = store.addEntry(input, report);
      if (persisted) target = `/report?id=${encodeURIComponent(entry.id)}`;
    }
    if (!target && store.setSessionReport({ input, report, createdAt })) target = "/report?session=1";
    // Storage fully blocked (some private modes): carry the answers in the link and re-score there.
    if (!target) target = `/report?v=${encodeURIComponent(btoa(JSON.stringify(input)))}`;
    window.location.assign(target);
  } catch (err) {
    loading.hidden = true;
    btn.disabled = false;
    btn.classList.remove("is-loading");
    if (err instanceof ApiError && err.fields) {
      Object.entries(err.fields).forEach(([n, m]) => $(`#${n}-error`) && showError(n, m));
      const first = ALL.find((n) => err.fields[n]);
      if (first) { goTo(Number(Object.keys(STEPS).find((k) => STEPS[k].includes(first))), { focus: false }); focusField(first); }
      toast({ type: "error", title: "Please check the highlighted answers", message: err.message });
    } else {
      const msg = $("#form-error");
      msg.textContent = err.message || "Something went wrong. Please try again.";
      msg.hidden = false;
      toast({ type: "error", title: "We couldn't work out your results", message: err.message });
    }
  }
}

// ---------------------------------------------------------------------------
const BMI_CATS = [[18.5, "Underweight", "warning"], [25, "Healthy weight", "good"], [30, "Overweight", "warning"], [Infinity, "Obesity", "critical"]];

function initBmi() {
  let value = null;
  const system = () => $('input[name="bmi-system"]:checked').value;
  const compute = () => {
    let m; let kg;
    if (system() === "metric") { m = Number($("#bmi-cm").value) / 100; kg = Number($("#bmi-kg").value); }
    else { m = (Number($("#bmi-ft").value) * 12 + Number($("#bmi-in").value || 0)) * 0.0254; kg = Number($("#bmi-lb").value) * 0.45359237; }
    value = m > 0.9 && m < 2.6 && kg > 20 && kg < 350 ? Math.round((kg / (m * m)) * 10) / 10 : null;
    if (value !== null && (value < 10 || value > 70)) value = null;
    const out = $("#bmi-result");
    if (value === null) out.innerHTML = '<span class="muted">Enter a realistic height and weight</span>';
    else {
      const [, cat, status] = BMI_CATS.find(([limit]) => value < limit);
      out.innerHTML = `<span class="bmi-result__value">${value.toFixed(1)}</span>${statusPill(status, cat)}`;
    }
    $("#bmi-apply").disabled = value === null;
  };
  $$('input[name="bmi-system"]').forEach((r) => r.addEventListener("change", () => {
    $$("#bmi-modal [data-system]").forEach((g) => { g.hidden = g.dataset.system !== system(); });
    compute();
  }));
  $("#bmi-form").addEventListener("input", compute);
  $("#bmi-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (value === null) return;
    $("#bmi").value = value.toFixed(1);
    touched.add("bmi");
    showError("bmi", validate("bmi"));
    closeModal();
    $("#bmi").focus();
  });
}

// ---------------------------------------------------------------------------
export function init() {
  form = $("#vitals-form");
  form.addEventListener("submit", (e) => { e.preventDefault(); if (step === 4) submit(); else next(); });
  $("#step-next").addEventListener("click", next);
  $("#step-back").addEventListener("click", () => goTo(step - 1));
  $$("[data-step-tab]").forEach((li) => li.addEventListener("click", () => {
    const n = Number(li.dataset.stepTab);
    if (n <= reached) goTo(n);
  }));
  form.addEventListener("input", (e) => {
    const name = e.target.name;
    if (!name || name === "units") return;
    if (touched.has(name)) showError(name, validate(name));
    if (name === "systolic" && touched.has("diastolic")) showError("diastolic", validate("diastolic"));
  });
  form.addEventListener("change", (e) => {
    const name = e.target.name;
    if (name === "units") {
      const from = store.getSettings().units;
      store.updateSettings({ units: e.target.value });
      applyUnits(from, e.target.value);
    } else if (CHOICES[name]) { touched.add(name); showError(name, validate(name)); }
  });
  form.addEventListener("focusout", (e) => {
    const name = e.target.name;
    if (NUMERIC[name] && readRaw(name) !== "") { touched.add(name); showError(name, validate(name)); }
  });
  // Enter in a text field moves forward rather than submitting early.
  form.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT" && step < 4) { e.preventDefault(); next(); }
  });
  document.addEventListener("units:change", (e) => applyUnits(e.detail.from, e.detail.to));
  $("#fill-example").addEventListener("click", () => {
    fill(EXAMPLE);
    goTo(4);
    toast({ type: "info", title: "Example values filled in", message: "Replace them with your own readings for a personal result." });
  });
  initBmi();
  applyUnits();
  const settings = store.getSettings();
  const last = settings.rememberInputs ? store.getLastInput() : null;
  if (last) { fill(last); reached = 4; }
  // Restore state if the browser kept it (back button after viewing a report).
  window.addEventListener("pageshow", () => {
    $("#loading-screen").hidden = true;
    $("#submit-btn").disabled = false;
    $("#submit-btn").classList.remove("is-loading");
  });
  goTo(1, { focus: false });
}
