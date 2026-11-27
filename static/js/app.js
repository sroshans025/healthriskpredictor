// Entry point: shared behaviour everywhere, plus the module for this page.
import { initSite } from "./site.js";

initSite();

const page = document.body.dataset.page;
const modules = { check: "./check.js", report: "./report.js", history: "./history.js", faq: "./faq.js" };
if (modules[page]) {
  import(modules[page]).then((m) => m.init()).catch((err) => console.error("Failed to load page module", err));
}
