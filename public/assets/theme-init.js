// Runs before first paint (render-blocking on purpose) so the dark theme never flashes light.
(function () {
  try {
    var saved = localStorage.getItem("saa-c03-theme");
    var dark = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    if (dark) document.documentElement.dataset.theme = "dark";
  } catch (error) { /* storage blocked: keep the light default */ }
})();
