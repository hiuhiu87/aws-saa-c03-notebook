// "Hide answers" mode: masks the descriptive cells of study tables until clicked (active recall).
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";

const MASKED_CELLS = ".study-table tbody td:not(:first-child)";
const buttons = new Set();
let enabled = false;

function setCellFocusability(on) {
  for (const cell of document.querySelectorAll(`.section.active ${MASKED_CELLS}`)) {
    if (on) cell.setAttribute("tabindex", "0");
    else cell.removeAttribute("tabindex");
    cell.classList.remove("revealed");
  }
}

function setRecall(on) {
  enabled = on;
  document.body.classList.toggle("recall-mode", on);
  setCellFocusability(on);
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? t("recallOff") : t("recallOn");
    button.title = on ? t("recallHintOn") : t("recallHintOff");
  }
}

export function recallButton() {
  const button = h("button", { type: "button", class: "study-chip recall-btn", "aria-pressed": "false", onclick: () => setRecall(!enabled) });
  buttons.add(button);
  button.textContent = t("recallOn");
  button.title = t("recallHintOff");
  return button;
}

function revealCell(event) {
  if (!enabled) return;
  const cell = event.target.closest?.(MASKED_CELLS);
  if (!cell || !cell.closest(".section.active")) return;
  if (event.type === "keydown" && event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  cell.classList.toggle("revealed");
}

export function initRecall() {
  document.addEventListener("click", revealCell);
  document.addEventListener("keydown", revealCell);
  // A new section becomes active on navigation: re-apply focusability there.
  document.addEventListener("study:route", () => { if (enabled) setCellFocusability(true); });
}
