// Light/dark theme toggle. theme-init.js applies the saved choice before first paint.
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";

const STORAGE_KEY = "saa-c03-theme";
const THEME_COLORS = { light: "#F7F8FB", dark: "#0B1120" };
const SVG_NS = "http://www.w3.org/2000/svg";
const ICONS = {
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z",
  sun: "M12 4V2m0 20v-2m8-8h2M2 12h2m13.7-5.7 1.4-1.4M4.9 19.1l1.4-1.4m0-11.4L4.9 4.9m14.2 14.2-1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
};

const current = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
let button = null;

function icon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add(`icon-${name}`);
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

function apply(theme) {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
  if (!button) return;
  const label = theme === "dark" ? t("themeLight") : t("themeDark");
  button.setAttribute("aria-label", label);
  button.title = label;
  button.setAttribute("aria-pressed", String(theme === "dark"));
}

export function toggleTheme() {
  const next = current() === "dark" ? "light" : "dark";
  try { localStorage.setItem(STORAGE_KEY, next); } catch (error) { console.warn("[theme] Could not save preference", error); }
  apply(next);
}

export function initTheme() {
  button = h("button", { type: "button", class: "theme-btn", onclick: toggleTheme }, icon("moon"), icon("sun"));
  document.getElementById("searchBtn")?.before(button);
  apply(current());
  // Follow the OS setting until the user picks a theme explicitly.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", event => {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* ignore */ }
    if (!saved) apply(event.matches ? "dark" : "light");
  });
}
