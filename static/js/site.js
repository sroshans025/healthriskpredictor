// Behaviour shared by every page: theme, navigation, menu, preferences, reveals.
import * as store from "./store.js";
import { $, $$, initDropdowns, initModals, toast } from "./ui.js";

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

export function applyTheme() {
  const { theme } = store.getSettings();
  const dark = theme === "dark" || (theme === "system" && darkQuery.matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

function initTheme() {
  applyTheme();
  darkQuery.addEventListener?.("change", () => store.getSettings().theme === "system" && applyTheme());
  $("#theme-toggle")?.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    store.updateSettings({ theme: isDark ? "light" : "dark" });
    applyTheme();
  });
}

function initNav() {
  const nav = $("#nav");
  const hero = $(".hero");
  const update = () => {
    const limit = hero ? hero.offsetHeight - nav.offsetHeight - 10 : 0;
    nav.classList.toggle("is-solid", window.scrollY > Math.max(limit, 10) || !hero);
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);

  const menu = $("#menu");
  const open = $("#menu-open");
  const setMenu = (show) => {
    menu.hidden = !show;
    open.setAttribute("aria-expanded", String(show));
    document.body.classList.toggle("modal-open", show);
    if (show) $("#menu-close").focus(); else open.focus();
  };
  open.addEventListener("click", () => setMenu(true));
  $("#menu-close").addEventListener("click", () => setMenu(false));
  menu.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
}

function initReveal() {
  const items = $$(".reveal");
  // Anything already on screen shows at once; only content below the fold animates.
  // The "js" class (which hides un-revealed items) is added only here, so if
  // scripts fail to run, nothing is ever hidden.
  items.forEach((el) => { if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add("is-visible"); });
  if (!("IntersectionObserver" in window)) { items.forEach((el) => el.classList.add("is-visible")); return; }
  document.documentElement.classList.add("js");
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("is-visible"); io.unobserve(entry.target); }
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  items.forEach((el) => io.observe(el));
}

function initImageFallbacks() {
  $$("img[data-fallback]").forEach((img) => {
    const fail = () => img.closest("picture")?.classList.add("img-failed");
    if (img.complete && img.naturalWidth === 0) fail();
    else img.addEventListener("error", fail, { once: true });
  });
}

export function updateHistoryCount() {
  const n = store.getHistory().length;
  $$("[data-history-count]").forEach((el) => { el.hidden = n === 0; el.textContent = n; });
}

function initSettings() {
  const modal = $("#settings-modal");
  modal.addEventListener("modal:open", () => {
    const s = store.getSettings();
    $$('input[name="pref-theme"]').forEach((r) => { r.checked = r.value === s.theme; });
    $$('input[name="pref-units"]').forEach((r) => { r.checked = r.value === s.units; });
    $("#pref-save").checked = s.saveHistory;
    $("#pref-remember").checked = s.rememberInputs;
  });
  $$('input[name="pref-theme"]').forEach((r) => r.addEventListener("change", () => { store.updateSettings({ theme: r.value }); applyTheme(); }));
  $$('input[name="pref-units"]').forEach((r) => r.addEventListener("change", () => {
    const from = store.getSettings().units;
    store.updateSettings({ units: r.value });
    document.dispatchEvent(new CustomEvent("units:change", { detail: { from, to: r.value } }));
  }));
  $("#pref-save").addEventListener("change", (e) => {
    store.updateSettings({ saveHistory: e.target.checked });
    toast({ type: "info", title: e.target.checked ? "New checks will be saved" : "History saving turned off",
      message: e.target.checked ? "" : "Checks already saved are kept until you clear them." });
  });
  $("#pref-remember").addEventListener("change", (e) => {
    store.updateSettings({ rememberInputs: e.target.checked });
    if (!e.target.checked) store.clearLastInput();
  });
}

export function initSite() {
  initTheme();
  initModals();
  initDropdowns();
  initNav();
  initReveal();
  initImageFallbacks();
  initSettings();
  updateHistoryCount();
}
