// History page: stats, trend chart, searchable/sortable/paginated table, export.
import { CONDITIONS, renderTrend, renderTrendLegend } from "./charts.js";
import { updateHistoryCount } from "./site.js";
import * as store from "./store.js";
import { $, $$, LEVEL_TEXT, confirmDialog, debounce, download, esc, fmtDate, fmtTime, icon, levelPill, pct, relativeDays, toast } from "./ui.js";
import { labDisplay } from "./units.js";

const PAGE_SIZE = 8;
const view = { query: "", filter: "all", sort: "date-desc", page: 1 };

function searchable(e) {
  return [fmtDate(e.createdAt), e.note, LEVEL_TEXT[e.report.summary.overall_level], ...e.report.indicators.map((i) => i.category)]
    .join(" ").toLowerCase();
}

function visible(entries) {
  const q = view.query.trim().toLowerCase();
  const [field, dir] = view.sort.split("-");
  return entries
    .filter((e) => (view.filter === "all" || e.report.summary.overall_level === view.filter) && (!q || searchable(e).includes(q)))
    .sort((a, b) => {
      const va = field === "date" ? Date.parse(a.createdAt) : a.report.risks[field].probability;
      const vb = field === "date" ? Date.parse(b.createdAt) : b.report.risks[field].probability;
      return dir === "asc" ? va - vb : vb - va;
    });
}

function renderStats(entries) {
  const [latest, prev] = entries;
  const tiles = [`<div class="stat"><p class="stat__label">${icon("clock", "icon--sm")}Checks saved</p>
      <p class="stat__value">${entries.length}</p><p class="stat__sub">Last: ${esc(relativeDays(latest.createdAt))}</p></div>`];
  CONDITIONS.forEach(({ key, label }) => {
    const now = latest.report.risks[key].probability;
    let sub = "First check";
    if (prev) {
      const d = (now - prev.report.risks[key].probability) * 100;
      const cls = Math.abs(d) < 0.05 ? "flat" : d < 0 ? "down" : "up";
      sub = cls === "flat" ? '<span class="delta delta--flat">No change</span> since last'
        : `<span class="delta delta--${cls}">${cls === "down" ? "↓" : "↑"} ${Math.abs(d).toFixed(1)} pts</span> since last`;
    }
    tiles.push(`<div class="stat"><p class="stat__label"><span class="cond cond--${key}">${icon(key)}</span>${label}</p>
      <p class="stat__value">${pct(now)}%</p><p class="stat__sub">${sub}</p></div>`);
  });
  $("#history-stats").innerHTML = tiles.join("");
}

function renderTable(entries) {
  const list = visible(entries);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  view.page = Math.min(view.page, pages);
  const slice = list.slice((view.page - 1) * PAGE_SIZE, view.page * PAGE_SIZE);
  $("#history-rows").innerHTML = slice.map((e) => {
    const r = e.report.risks;
    const when = esc(fmtDate(e.createdAt));
    return `<tr>
      <td class="table__date">${when}<span class="table__time">${esc(fmtTime(e.createdAt))}</span></td>
      <td class="table__note" title="${esc(e.note)}">${e.note ? esc(e.note) : '<span class="muted">—</span>'}</td>
      <td class="num">${e.input.systolic}/${e.input.diastolic}</td>
      <td class="num">${esc(labDisplay("glucose", e.input.glucose))}</td>
      <td class="num">${e.input.bmi}</td>
      <td class="num">${pct(r.heart.probability)}%</td>
      <td class="num">${pct(r.stroke.probability)}%</td>
      <td class="num">${pct(r.diabetes.probability)}%</td>
      <td>${levelPill(e.report.summary.overall_level)}</td>
      <td><div class="row-actions">
        <a class="tool" href="/report?id=${encodeURIComponent(e.id)}" aria-label="Open report from ${when}" title="Open report">${icon("eye")}</a>
        <button type="button" class="tool" data-delete="${esc(e.id)}" aria-label="Delete check from ${when}" title="Delete">${icon("trash")}</button>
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

function render() {
  const entries = store.getHistory();
  updateHistoryCount();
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
  if (!entries.length) { toast({ type: "info", title: "Nothing to export yet" }); return; }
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
    download(`health-risk-history-${stamp}.csv`, `﻿${[header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")}`, "text/csv;charset=utf-8");
  }
  toast({ type: "success", title: "Export downloaded", message: `${entries.length} check${entries.length === 1 ? "" : "s"} exported.` });
}

export function init() {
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
    const del = e.target.closest("[data-delete]");
    if (!del) return;
    const res = store.removeEntry(del.dataset.delete);
    if (!res) return;
    render();
    toast({ type: "info", title: "Check deleted", action: { label: "Undo", onClick: () => { store.restoreEntry(res.removed, res.index); render(); } } });
  });
  $$("[data-export]").forEach((btn) => btn.addEventListener("click", () => exportHistory(btn.dataset.export)));
  $("#clear-history").addEventListener("click", async () => {
    const count = store.getHistory().length;
    const ok = await confirmDialog({
      title: "Delete all history?",
      body: `This permanently removes ${count} saved check${count === 1 ? "" : "s"} from this browser. You may want to export them first.`,
      confirmLabel: "Delete all",
    });
    if (!ok) return;
    store.clearHistory();
    render();
    toast({ type: "success", title: "History cleared" });
  });
  document.addEventListener("units:change", render);
  let width = $("#trend-chart").clientWidth;
  const onResize = debounce(() => {
    const w = $("#trend-chart").clientWidth;
    if (w && w !== width) { width = w; render(); }
  }, 120);
  if ("ResizeObserver" in window) new ResizeObserver(onResize).observe($("#trend-chart"));
  else window.addEventListener("resize", onResize);
  render();
}
