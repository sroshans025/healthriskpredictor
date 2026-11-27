// Live search over the FAQ: filters questions and opens matches.
import { $, $$, debounce } from "./ui.js";

export function init() {
  const input = $("#faq-search");
  const items = $$(".qa");
  const groups = $$(".faq__group");
  input.addEventListener("input", debounce(() => {
    const q = input.value.trim().toLowerCase();
    items.forEach((qa) => {
      const match = !q || qa.textContent.toLowerCase().includes(q);
      qa.hidden = !match;
      qa.open = Boolean(q) && match;
    });
    groups.forEach((g) => { g.hidden = !$$(".qa", g).some((qa) => !qa.hidden); });
    $("#faq-empty").hidden = items.some((qa) => !qa.hidden);
  }, 120));
}
