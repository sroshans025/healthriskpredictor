// Report page: render a saved (or session) result, what-if simulator and notes.
import { predict } from "./api.js";
import { CONDITIONS, renderDrivers } from "./charts.js";
import * as store from "./store.js";
import { $, $$, LEVEL_TEXT, applyStyles, debounce, esc, fmtDate, fmtTime, icon, levelPill, pct, statusPill, toast } from "./ui.js";
import { TARGETS, fromMg, isMmol, labDisplay } from "./units.js";

const HEADLINES = {
  low: "Your estimated risks are low.",
  moderate: "Some risks are worth watching.",
  high: "Some risks need attention.",
};
const REC_ICON = { urgent: "alert-octagon", high: "alert-triangle", medium: "info", low: "check-circle" };
let state = null; // { entryId, input, report, createdAt }

async function load() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("v")) {
    // Answers carried in the link because this browser blocks storage: score them again.
    try {
      const vitals = JSON.parse(atob(params.get("v")));
      const { input, ...report } = await predict(vitals);
      return { entryId: null, input, report, createdAt: new Date().toISOString() };
    } catch {
      return null;
    }
  }
  const history = store.getHistory();
  if (params.get("id")) {
    const entry = history.find((e) => e.id === params.get("id"));
    return entry ? { entryId: entry.id, input: entry.input, report: entry.report, createdAt: entry.createdAt } : null;
  }
  if (params.get("session")) {
    const s = store.getSessionReport();
    return s ? { entryId: null, ...s } : null;
  }
  const latest = history[0];
  return latest ? { entryId: latest.id, input: latest.input, report: latest.report, createdAt: latest.createdAt } : null;
}

function listNames(keys) {
  const names = keys.map((k) => CONDITIONS.find((c) => c.key === k).label.replace("Type 2 diabetes", "diabetes").toLowerCase());
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// ---------------------------------------------------------------------------
function renderHero() {
  const { summary } = state.report;
  const flagged = summary.flagged_indicators;
  const title = summary.overall_level === "low" && flagged ? "Low estimated risk, with numbers to watch." : HEADLINES[summary.overall_level];
  $("#page-title").textContent = title;
  const elevated = summary.elevated_conditions;
  const flaggedText = flagged ? ` ${flagged} of your 5 measurements ${flagged === 1 ? "is" : "are"} outside the healthy range.` : " All five measurements are in the healthy range.";
  const first = elevated.length ? `Your estimated risk of ${listNames(elevated)} is above the low-risk range.` : "All three estimates are in the low-risk range.";
  $(".hero__lede").textContent = first + flaggedText;
  $("#report-sub").textContent = first;
  $("#report-date").textContent = `Checked ${fmtDate(state.createdAt)} at ${fmtTime(state.createdAt)}`;
  document.title = `${title.replace(/\.$/, "")} — your report`;
}

function renderRisks() {
  const { risks } = state.report;
  $("#risk-cards").innerHTML = CONDITIONS.map(({ key }) => {
    const r = risks[key];
    const [lo, hi] = r.thresholds;
    const rel = r.relative_risk;
    const relText = rel >= 1.15 ? `${rel.toFixed(1)}× the study average of ${pct(r.baseline)}%`
      : rel <= 0.87 ? `Below the study average of ${pct(r.baseline)}%` : `About the study average of ${pct(r.baseline)}%`;
    const warn = r.outside_training_range.length
      ? `<p class="risk-card__warn">${icon("alert-triangle")}${esc(r.outside_training_range.join(", "))} outside the range this model was trained on, so treat this as approximate.</p>` : "";
    return `<article class="risk-card risk-card--${r.level}" aria-label="${esc(r.label)}: ${pct(r.probability)} percent, ${LEVEL_TEXT[r.level]}">
        <div class="risk-card__top"><span class="cond cond--${key}">${icon(key)}</span>${esc(r.label)}</div>
        <div class="risk-card__value">${pct(r.probability)}<small>%</small></div>
        ${levelPill(r.level)}
        <div class="meter" aria-hidden="true">
          <span class="meter__fill meter__fill--${r.level}" data-w="${Math.max(1.5, r.probability * 100)}%"></span>
          <span class="meter__tick" data-left="${lo * 100}%"></span><span class="meter__tick" data-left="${hi * 100}%"></span>
        </div>
        <p class="risk-card__foot">${esc(relText)}</p>${warn}
      </article>`;
  }).join("");
  $$("#risk-cards [data-left]").forEach((el) => { el.style.left = el.dataset.left; });
  requestAnimationFrame(() => requestAnimationFrame(() => applyStyles($("#risk-cards"))));
}

function renderIndicators() {
  const units = isMmol() ? "mmol" : "mgdl";
  $("#indicators").innerHTML = state.report.indicators.map((i) => {
    let value = i.value;
    let target = i.target;
    if (i.key === "glucose" || i.key === "cholesterol") {
      value = labDisplay(i.key, state.input[i.key]);
      target = TARGETS[units][i.key];
    }
    return `<li class="indicator">
      <span class="indicator__name">${esc(i.label)}<span class="indicator__target">Target: ${esc(target)}</span></span>
      <span class="indicator__value">${esc(value)}</span>
      ${statusPill(i.status, i.category)}
    </li>`;
  }).join("");
}

function renderRecs() {
  $("#recommendations").innerHTML = state.report.recommendations.map((r) => `
    <li class="rec rec--${r.priority}">
      <span class="rec__icon">${icon(REC_ICON[r.priority])}</span>
      <div><p class="rec__title">${esc(r.title)}</p><p class="rec__body">${esc(r.body)}</p></div>
    </li>`).join("");
  // Put guides for elevated conditions first.
  const grid = $("#read-more");
  const elevated = state.report.summary.elevated_conditions;
  [...elevated].reverse().forEach((k) => { const tile = $(`[data-guide="${k}"]`, grid); if (tile) grid.prepend(tile); });
}

// ---------------------------------------------------------------------------
const WHATIF = [
  { key: "systolic", label: "Systolic pressure", min: 90, max: 200, step: 1, unit: "mmHg" },
  { key: "diastolic", label: "Diastolic pressure", min: 50, max: 120, step: 1, unit: "mmHg" },
  { key: "cholesterol", label: "Total cholesterol", min: 120, max: 350, step: 1, lab: true },
  { key: "glucose", label: "Fasting glucose", min: 60, max: 300, step: 1, lab: true },
  { key: "bmi", label: "BMI", min: 16, max: 45, step: 0.1 },
];
let sim = null;
let controller = null;

function buildWhatIf() {
  sim = { ...state.input };
  $("#whatif-controls").innerHTML = WHATIF.map((c) => {
    const min = Math.min(c.min, state.input[c.key]);
    const max = Math.max(c.max, state.input[c.key]);
    return `<div class="range">
      <div class="range__head"><label for="wi-${c.key}">${c.label}</label><span class="range__value" id="wi-${c.key}-value"></span></div>
      <input type="range" id="wi-${c.key}" data-key="${c.key}" min="${min}" max="${max}" step="${c.step}" value="${state.input[c.key]}">
      <div class="range__scale"><span>${c.lab ? fromMg(c.key, min) : min}</span><span>${c.lab ? fromMg(c.key, max) : max}</span></div>
    </div>`;
  }).join("") + `<div class="range"><span class="range__head" id="wi-smoking-label">Smoking</span>
      <div class="segmented segmented--sm" role="radiogroup" aria-labelledby="wi-smoking-label">
        <label><input type="radio" name="wi-smoking" value="no" ${state.input.smoking === "no" ? "checked" : ""}><span>Non-smoker</span></label>
        <label><input type="radio" name="wi-smoking" value="yes" ${state.input.smoking === "yes" ? "checked" : ""}><span>Smoker</span></label>
      </div></div>`;
  $$('#whatif-controls input[type="range"]').forEach(updateRange);
  renderSim(state.report.risks);
}

function updateRange(input) {
  const c = WHATIF.find((w) => w.key === input.dataset.key);
  const v = Number(input.value);
  $(`#wi-${c.key}-value`).textContent = c.lab ? labDisplay(c.key, v) : `${c.key === "bmi" ? v.toFixed(1) : v}${c.unit ? ` ${c.unit}` : ""}`;
  input.style.setProperty("--fill", `${((v - input.min) / (input.max - input.min)) * 100}%`);
}

function renderSim(simRisks) {
  const base = state.report.risks;
  $("#whatif-results").innerHTML = CONDITIONS.map(({ key, label }) => {
    const now = simRisks[key].probability;
    const was = base[key].probability;
    const diff = (now - was) * 100;
    const cls = Math.abs(diff) < 0.05 ? "flat" : diff < 0 ? "down" : "up";
    const text = cls === "flat" ? "No change" : `${cls === "down" ? "↓" : "↑"} ${Math.abs(diff).toFixed(1)} pts`;
    return `<div class="wi-card">
      <div class="wi-card__top"><span class="cond cond--${key}">${icon(key)}</span>${label}${levelPill(simRisks[key].level)}</div>
      <div class="wi-card__nums"><span class="wi-card__now">${pct(now)}%</span><span class="wi-card__was">from ${pct(was)}%</span><span class="delta delta--${cls}">${text}</span></div>
      <div class="meter" aria-hidden="true"><span class="meter__fill meter__fill--${simRisks[key].level}" data-w="${Math.max(1.5, now * 100)}%"></span></div>
    </div>`;
  }).join("");
  applyStyles($("#whatif-results"));
}

const runSim = debounce(async () => {
  controller?.abort();
  controller = new AbortController();
  const box = $("#whatif-results");
  box.classList.add("is-updating");
  try {
    renderSim((await predict(sim, controller.signal)).risks);
  } catch (err) {
    if (err.code !== "cancelled") toast({ type: "error", title: "Couldn't update the what-if", message: err.message });
  } finally {
    box.classList.remove("is-updating");
  }
}, 220);

function initWhatIf() {
  $("#whatif-controls").addEventListener("input", (e) => {
    const input = e.target;
    if (input.type === "range") {
      let v = Number(input.value);
      if (input.dataset.key === "systolic" && v <= sim.diastolic) { v = sim.diastolic + 1; input.value = v; }
      if (input.dataset.key === "diastolic" && v >= sim.systolic) { v = sim.systolic - 1; input.value = v; }
      sim[input.dataset.key] = v;
      updateRange(input);
    } else if (input.name === "wi-smoking") {
      sim.smoking = input.value;
    }
    runSim();
  });
  $("#whatif-reset").addEventListener("click", buildWhatIf);
}

// ---------------------------------------------------------------------------
function initNote() {
  const row = $("#note-row");
  if (!state.entryId) { row.hidden = true; return; }
  const entry = store.getHistory().find((e) => e.id === state.entryId);
  $("#report-note").value = entry?.note || "";
  const save = debounce((value) => {
    store.updateEntry(state.entryId, { note: value.trim().slice(0, 80) });
    $("#note-status").textContent = "Saved";
  }, 450);
  $("#report-note").addEventListener("input", (e) => { $("#note-status").textContent = ""; save(e.target.value); });
}

export async function init() {
  state = await load();
  if (!state) {
    $("#page-title").textContent = "No report yet";
    $(".hero__lede").textContent = "Run a check and your results will appear here.";
    $("#report-missing").hidden = false;
    return;
  }
  $("#report").hidden = false;
  renderHero();
  renderRisks();
  renderIndicators();
  renderDrivers($("#drivers"), state.report.risks);
  renderRecs();
  buildWhatIf();
  initWhatIf();
  initNote();
  $("#print-btn").addEventListener("click", () => window.print());
  document.addEventListener("units:change", () => { renderIndicators(); buildWhatIf(); });
}
