// Entry point: shared behaviour everywhere, plus the module for this page.
import { initSite } from "./site.js";
import { toast } from "./ui.js";

initSite();

const page = document.body.dataset.page;
const modules = { check: "./check.js", report: "./report.js", history: "./history.js", faq: "./faq.js" };
if (modules[page]) {
  import(modules[page]).then((m) => m.init()).catch((err) => {
    console.error("Failed to load page module", err);
    toast({ type: "error", title: "Part of this page didn't load", message: "Please refresh the page. If it keeps happening, check your connection.", duration: 10000 });
  });
}
