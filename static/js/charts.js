// Hand-built SVG/HTML charts: no chart library needed for two small views.
import { applyStyles, esc, fmtDate, fmtShort, fmtTime, icon, levelPill, pct } from "./ui.js";

export const CONDITIONS = [
  { key: "heart", label: "Heart disease", short: "Heart" },
  { key: "stroke", label: "Stroke", short: "Stroke" },
  { key: "diabetes", label: "Type 2 diabetes", short: "Diabetes" },
];

// ---------------------------------------------------------------------------
// Risk drivers: diverging bars of each factor's effect on the odds
// ---------------------------------------------------------------------------
export function renderDrivers(container, risks) {
  const all = CONDITIONS.flatMap((c) => risks[c.key].drivers);
  const maxAbs = Math.max(0.25, ...all.map((d) => Math.abs(d.impact)));
  container.innerHTML = CONDITIONS.map((c) => {
    const r = risks[c.key];
    const rows = r.drivers.map((d) => {
      const width = `${(Math.abs(d.impact) / maxAbs) * 50}%`;
      const factor = Math.exp(d.impact);
      const text = `${d.label}: ${d.direction} the odds ×${factor.toFixed(2)} compared with the study average`;
      return `<div class="driver" title="${esc(text)}">
          <span class="driver__label">${esc(d.label)}</span>
          <span class="driver__row">
            <span class="driver__track" role="img" aria-label="${esc(text)}"><span class="driver__bar driver__bar--${d.direction}" data-w="${width}"></span></span>
            <span class="driver__value">×${factor.toFixed(2)}</span>
          </span>
        </div>`;
    }).join("");
    return `<section class="driver-block" aria-label="${esc(c.label)} drivers">
        <div class="driver-block__head"><span class="cond cond--${c.key}">${icon(c.key)}</span>${esc(c.label)}${levelPill(r.level)}</div>
        ${rows}
      </section>`;
  }).join("");
  applyStyles(container);
}

// ---------------------------------------------------------------------------
// Trend chart: probability per assessment, one line per condition
// ---------------------------------------------------------------------------
const SVG_NS = "http://www.w3.org/2000/svg";
const NICE = [5, 10, 20, 25, 40, 50, 60, 80, 100];

function el(name, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderTrendLegend(legendEl) {
  legendEl.innerHTML = CONDITIONS.map((c) => `<span><i class="bg-${c.key}"></i>${c.label}</span>`).join("");
}

export function renderTrend(container, entries) {
  container.innerHTML = "";
  const points = entries.slice(-30); // chronological, most recent 30
  if (!points.length) return;

  const width = Math.max(container.clientWidth, 280);
  const height = 260;
  const m = { top: 16, right: 96, bottom: 30, left: 40 };
  const innerW = width - m.left - m.right;
  const innerH = height - m.top - m.bottom;

  const values = points.flatMap((e) => CONDITIONS.map((c) => e.report.risks[c.key].probability * 100));
  const yMax = NICE.find((n) => n >= Math.max(...values) * 1.1) || 100;
  const yStep = [1, 2, 5, 10, 20].find((s) => yMax % s === 0 && yMax / s <= 5);
  // Several assessments on one day: label the x-axis with times instead of dates.
  const span = Date.parse(points[points.length - 1].createdAt) - Date.parse(points[0].createdAt);
  const xLabel = span < 36 * 3600 * 1000 ? fmtTime : fmtShort;
  const x = (i) => m.left + (points.length === 1 ? innerW / 2 : (i * innerW) / (points.length - 1));
  const y = (v) => m.top + innerH - (v / yMax) * innerH;

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, role: "img",
    "aria-label": `Risk trend across ${points.length} assessments. The history table below lists every value.` });

  // grid + y ticks
  for (let v = 0; v <= yMax; v += yStep) {
    svg.appendChild(el("line", { x1: m.left, x2: width - m.right, y1: y(v), y2: y(v), class: v === 0 ? "baseline" : "gridline" }));
    svg.appendChild(el("text", { x: m.left - 8, y: y(v) + 4, "text-anchor": "end", class: "tick" }, `${Math.round(v)}%`));
  }
  // x ticks (at most ~6 labels)
  const step = Math.max(1, Math.ceil(points.length / 6));
  points.forEach((e, i) => {
    if (i % step === 0 || i === points.length - 1) {
      svg.appendChild(el("text", { x: x(i), y: height - 8, "text-anchor": "middle", class: "tick" }, xLabel(e.createdAt)));
    }
  });

  // series
  const showDots = points.length <= 24;
  CONDITIONS.forEach((c) => {
    const ys = points.map((e) => y(e.report.risks[c.key].probability * 100));
    if (points.length > 1) {
      const d = ys.map((yy, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${yy.toFixed(1)}`).join("");
      svg.appendChild(el("path", { d, class: `series s-${c.key}` }));
    }
    ys.forEach((yy, i) => {
      if (showDots || i === ys.length - 1) svg.appendChild(el("circle", { cx: x(i), cy: yy, r: 4, class: `dot s-${c.key}` }));
    });
  });

  // direct end labels, only when they don't collide
  const last = points[points.length - 1];
  const ends = CONDITIONS.map((c) => ({ c, v: last.report.risks[c.key].probability, yy: y(last.report.risks[c.key].probability * 100) }))
    .sort((a, b) => a.yy - b.yy);
  const collide = ends.some((e, i) => i > 0 && e.yy - ends[i - 1].yy < 14);
  if (!collide) {
    ends.forEach(({ c, v, yy }) => svg.appendChild(el("text", { x: x(points.length - 1) + 10, y: yy + 4, class: "end-label" }, `${c.short} ${pct(v)}%`)));
  }

  if (points.length === 1) {
    svg.appendChild(el("text", { x: m.left + innerW / 2, y: m.top + 14, "text-anchor": "middle", class: "single-note" },
      "Run another assessment to see your trend"));
  }

  // hover / keyboard layer
  const cross = el("line", { y1: m.top, y2: m.top + innerH, class: "crosshair", visibility: "hidden" });
  svg.appendChild(cross);
  const hit = el("rect", { x: m.left - 10, y: 0, width: innerW + 20, height, fill: "transparent", tabindex: "0",
    "aria-label": "Use left and right arrow keys to read each assessment" });
  svg.appendChild(hit);
  container.appendChild(svg);

  const tip = document.createElement("div");
  tip.className = "tooltip";
  tip.hidden = true;
  container.appendChild(tip);

  let active = -1;
  const show = (i) => {
    active = i;
    const e = points[i];
    const px = x(i);
    cross.setAttribute("x1", px);
    cross.setAttribute("x2", px);
    cross.setAttribute("visibility", "visible");
    tip.innerHTML = `<p class="tooltip__title">${esc(fmtDate(e.createdAt))}${e.note ? ` · ${esc(e.note)}` : ""}</p>` +
      CONDITIONS.map((c) => `<div class="tooltip__row"><i class="bg-${c.key}"></i>${c.label}<b>${pct(e.report.risks[c.key].probability)}%</b></div>`).join("");
    tip.hidden = false;
    const scale = container.clientWidth / width;
    const topY = Math.min(...CONDITIONS.map((c) => y(e.report.risks[c.key].probability * 100)));
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(px * scale, half), container.clientWidth - half)}px`;
    tip.style.top = `${Math.max(topY * scale, tip.offsetHeight + 8)}px`;
  };
  const hide = () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; };
  const nearest = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * width;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - sx) < Math.abs(x(best) - sx)) best = i; });
    return best;
  };
  hit.addEventListener("pointermove", (ev) => show(nearest(ev.clientX)));
  hit.addEventListener("pointerleave", hide);
  hit.addEventListener("blur", hide);
  hit.addEventListener("focus", () => show(points.length - 1));
  hit.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowRight") { ev.preventDefault(); show(Math.min(points.length - 1, active + 1)); }
    if (ev.key === "ArrowLeft") { ev.preventDefault(); show(Math.max(0, active - 1)); }
    if (ev.key === "Escape") hide();
  });
}
