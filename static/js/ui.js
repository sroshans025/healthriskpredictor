// Small, dependency-free UI helpers shared across the app.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

export const icon = (name, cls = "") =>
  `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

/** Apply widths/positions declared as data attributes (CSP forbids inline style attributes). */
export function applyStyles(root) {
  $$("[data-w]", root).forEach((el) => { el.style.width = el.dataset.w; });
  $$("[data-left]", root).forEach((el) => { el.style.left = el.dataset.left; });
}

export const debounce = (fn, ms) => {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
};

// ---------- Formatting ----------
export function pct(p) {
  const v = p * 100;
  if (v > 0 && v < 0.1) return "<0.1";
  return v < 10 ? v.toFixed(1) : Math.round(v).toString();
}

const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const shortFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
export const fmtDate = (iso) => dateFmt.format(new Date(iso));
export const fmtTime = (iso) => timeFmt.format(new Date(iso));
export const fmtShort = (iso) => shortFmt.format(new Date(iso));

export function relativeDays(iso) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return fmtDate(iso);
}

export const LEVEL_TEXT = { low: "Low risk", moderate: "Moderate", high: "High risk" };
const LEVEL_ICON = { low: "check-circle", moderate: "alert-triangle", high: "alert-octagon" };
const STATUS_ICON = { good: "check-circle", warning: "alert-triangle", critical: "alert-octagon" };

export const levelPill = (level) =>
  `<span class="pill pill--${level}">${icon(LEVEL_ICON[level])}${LEVEL_TEXT[level]}</span>`;
export const statusPill = (status, text) =>
  `<span class="pill pill--${status}">${icon(STATUS_ICON[status])}${esc(text)}</span>`;

// ---------- Toasts ----------
export function toast({ type = "info", title, message = "", action, duration = 4500 }) {
  const host = $("#toasts");
  if (!host) return;
  const el = document.createElement("div");
  el.className = `toast toast--${type}`;
  el.setAttribute("role", type === "error" ? "alert" : "status");
  const ic = { success: "check-circle", error: "alert-octagon", info: "info" }[type];
  el.innerHTML = `<span class="toast__icon">${icon(ic)}</span>
    <div class="toast__body"><p class="toast__title">${esc(title)}</p>${message ? `<p class="toast__msg">${esc(message)}</p>` : ""}</div>
    ${action ? `<button type="button" class="toast__action">${esc(action.label)}</button>` : ""}
    <button type="button" class="btn btn--icon btn--sm" aria-label="Dismiss">${icon("x", "icon--sm")}</button>`;
  const remove = () => {
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), 250);
  };
  el.querySelector('[aria-label="Dismiss"]').addEventListener("click", remove);
  if (action) {
    el.querySelector(".toast__action").addEventListener("click", () => { action.onClick(); remove(); });
  }
  host.appendChild(el);
  setTimeout(remove, duration);
}

// ---------- Modals (focus trap, Esc, focus return) ----------
let openModalEl = null;
let lastFocus = null;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])';

export function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  if (openModalEl) closeModal();
  lastFocus = document.activeElement;
  modal.hidden = false;
  openModalEl = modal;
  document.body.classList.add("modal-open");
  const first = $$(FOCUSABLE, modal).find((el) => !el.closest("[hidden]") && !el.hasAttribute("data-close-modal"));
  (first || modal.querySelector(".modal__panel")).focus();
  modal.dispatchEvent(new CustomEvent("modal:open"));
}

export function closeModal() {
  if (!openModalEl) return;
  const modal = openModalEl;
  modal.hidden = true;
  openModalEl = null;
  document.body.classList.remove("modal-open");
  modal.dispatchEvent(new CustomEvent("modal:close"));
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}

export function initModals() {
  document.addEventListener("click", (e) => {
    const opener = e.target.closest("[data-open-modal]");
    if (opener) { openModal(opener.dataset.openModal); return; }
    if (e.target.closest("[data-close-modal]")) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (!openModalEl) return;
    if (e.key === "Escape") { e.preventDefault(); closeModal(); return; }
    if (e.key !== "Tab") return;
    const items = $$(FOCUSABLE, openModalEl).filter((el) => !el.closest("[hidden]") && el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}

/** Promise-based confirmation dialog. */
export function confirmDialog({ title, body, confirmLabel = "Delete" }) {
  const modal = $("#confirm-modal");
  if (!modal) return Promise.resolve(window.confirm(body));
  $("#confirm-title").textContent = title;
  $("#confirm-body").textContent = body;
  const ok = $("#confirm-ok");
  ok.textContent = confirmLabel;
  return new Promise((resolve) => {
    let result = false;
    const onOk = () => { result = true; closeModal(); };
    const onClose = () => {
      ok.removeEventListener("click", onOk);
      modal.removeEventListener("modal:close", onClose);
      resolve(result);
    };
    ok.addEventListener("click", onOk);
    modal.addEventListener("modal:close", onClose);
    openModal("confirm-modal");
    ok.focus();
  });
}

// ---------- Tabs (WAI-ARIA pattern with arrow keys) ----------
export function initTabs(tablist, onChange) {
  const tabs = $$('[role="tab"]', tablist);
  const select = (tab, focus = true) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    if (focus) tab.focus();
    onChange?.(tab.id);
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(tab, false));
    tab.addEventListener("keydown", (e) => {
      const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (dir) { e.preventDefault(); select(tabs[(i + dir + tabs.length) % tabs.length]); }
      if (e.key === "Home") { e.preventDefault(); select(tabs[0]); }
      if (e.key === "End") { e.preventDefault(); select(tabs[tabs.length - 1]); }
    });
  });
  return { select: (id) => select(document.getElementById(id), false) };
}

// ---------- Dropdown menus ----------
export function initDropdowns() {
  $$("[data-dropdown]").forEach((dd) => {
    const trigger = $("[data-dropdown-trigger]", dd);
    const menu = $(".dropdown__menu", dd);
    const items = () => $$('[role="menuitem"]', menu);
    const close = (focusTrigger) => {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (focusTrigger) trigger.focus();
    };
    const open = () => {
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      items()[0]?.focus();
    };
    trigger.addEventListener("click", () => (menu.hidden ? open() : close()));
    menu.addEventListener("click", (e) => { if (e.target.closest('[role="menuitem"]')) close(); });
    dd.addEventListener("keydown", (e) => {
      if (menu.hidden) return;
      const list = items();
      const i = list.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); close(true); }
      if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    });
    document.addEventListener("click", (e) => { if (!dd.contains(e.target)) close(); });
  });
}

/** Trigger a file download from in-memory content. */
export function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
