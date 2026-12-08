// Global keyboard shortcuts: j/k lessons, n complete lesson, r review, t theme, / search, ? help.
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";
import { getState } from "./study-store.mjs";
import { getPath, lessonFor, completeLesson } from "./lessons.mjs";
import { openTopic, REVIEW_HASH } from "./study-nav.mjs";
import { toggleTheme } from "./theme.mjs";
import { openSearch } from "./search.mjs";

const SHORTCUTS = [
  ["j", "shortcutNext"], ["k", "shortcutPrev"], ["n", "shortcutDone"],
  ["/", "shortcutSearch"], ["r", "shortcutReview"], ["t", "shortcutTheme"], ["?", "shortcutHelp"],
];
let dialog = null;

const isTyping = target => Boolean(target.closest?.("input, textarea, select, [contenteditable]"));
const onSection = () => Boolean(document.querySelector(".section.active"));

/** The lesson the reader is on: an open topic in the visible section, else the last position. */
function currentLesson() {
  const open = [...document.querySelectorAll(".section.active details.topic[data-track][open]")];
  const visible = open.find(topic => topic.getBoundingClientRect().bottom > 0) ?? open[0];
  return lessonFor(visible?.dataset.track ?? getState().last?.track ?? "");
}

function step(offset) {
  const path = getPath();
  const lesson = currentLesson();
  const index = lesson ? path.indexOf(lesson) + offset : 0;
  const target = path[Math.max(0, Math.min(path.length - 1, index))];
  if (target) openTopic(target.hash, target.track);
}

function showHelp() {
  if (!dialog) {
    dialog = h("dialog", { class: "shortcuts-dialog", "aria-labelledby": "shortcutsTitle" },
      h("h2", { id: "shortcutsTitle", text: t("shortcutsTitle") }),
      h("dl", {}, SHORTCUTS.map(([key, label]) => [h("dt", {}, h("kbd", { text: key })), h("dd", { text: t(label) })])),
      h("form", { method: "dialog" }, h("button", { class: "study-btn primary", text: t("shortcutsClose") })));
    document.body.append(dialog);
  }
  if (!dialog.open) dialog.showModal();
}

const ACTIONS = {
  j: () => onSection() && (step(1), true),
  k: () => onSection() && (step(-1), true),
  n: () => {
    const lesson = onSection() && currentLesson();
    if (lesson) completeLesson(lesson.track);
    return Boolean(lesson);
  },
  "/": () => { openSearch(); return true; },
  r: () => { location.hash = REVIEW_HASH; return true; },
  t: () => { toggleTheme(); return true; },
  "?": () => { showHelp(); return true; },
};

export function initShortcuts() {
  document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || isTyping(event.target)) return;
    if (dialog?.open) return;
    // Exams and review sessions own the keyboard while they run.
    if (document.getElementById("review")?.classList.contains("active") && document.querySelector("#review .session-head")) return;
    const action = ACTIONS[event.key];
    if (action?.()) event.preventDefault();
  });
}
