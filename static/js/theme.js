// Applied before first paint to avoid a flash of the wrong theme.
(function () {
  var pref = "system";
  try { pref = (JSON.parse(localStorage.getItem("hrp.settings.v1")) || {}).theme || "system"; } catch (e) { /* storage unavailable */ }
  var dark = pref === "dark" || (pref === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.documentElement.classList.add("js");
})();
