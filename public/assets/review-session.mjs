// Flashcard and quiz session UIs rendered inside the review view.
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";
import { update, getState } from "./study-store.mjs";
import { recordCard, recordAnswer, recordQuiz } from "./study-state.mjs";
import { GRADES, rate, nextInterval, formatInterval } from "./srs.mjs";
import { buildOptions } from "./deck-core.mjs";
import { openTopic } from "./study-nav.mjs";

const GRADE_KEYS = [
  { grade: GRADES.AGAIN, key: "1", label: "gradeAgain", tone: "again" },
  { grade: GRADES.HARD, key: "2", label: "gradeHard", tone: "hard" },
  { grade: GRADES.GOOD, key: "3", label: "gradeGood", tone: "good" },
  { grade: GRADES.EASY, key: "4", label: "gradeEasy", tone: "easy" },
];
let keyboard = null;

/** Session keyboard shortcuts, ignored while typing or with modifier keys. */
function bindKeys(handler) {
  keyboard?.abort();
  keyboard = new AbortController();
  document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.("input,select,textarea")) return;
    if (!document.getElementById("review")?.classList.contains("active")) return;
    if (handler(event.key)) event.preventDefault();
  }, { signal: keyboard.signal });
}
export const unbindKeys = () => { keyboard?.abort(); keyboard = null; };

/** replaceChildren that skips empty slots (null/false) like h() does. */
const show = (root, ...nodes) => root.replaceChildren(...nodes.filter(Boolean));
const contextLine = ctx => [ctx.sectionName, ctx.topicTitle || t("summarySource")].filter(Boolean).join(" › ");
const fieldList = fields => h("dl", { class: "field-list" },
  fields.map(f => [f.label ? h("dt", { text: f.label }) : null, h("dd", { text: f.value })]));
const notesLink = ctx => h("button", { type: "button", class: "link-btn", text: t("openInNotes"), onclick: () => openTopic(ctx.sectionHash, ctx.track) });

function sessionHeader(title, index, total, onExit) {
  return h("div", { class: "session-head" },
    h("div", {}, h("p", { class: "session-kicker", text: title }), h("p", { class: "session-count", text: t("progressOf", Math.min(index + 1, total), total) })),
    h("button", { type: "button", class: "study-chip", text: t("exit"), onclick: onExit }),
    h("div", { class: "progress session-progress", "aria-hidden": "true" }, h("span", { class: "progress-fill", style: `width:${(index / total) * 100}%` })));
}

/** Optional primary action after a lesson-scoped session, e.g. "Got it — next lesson". */
const continueButton = onContinue => onContinue
  ? h("button", { type: "button", class: "study-btn primary", text: onContinue.label, onclick: onContinue.run })
  : null;

function finishScreen(root, { title, lines, actions }) {
  unbindKeys();
  root.replaceChildren(h("div", { class: "session-done" }, h("h2", { text: title, tabindex: -1 }), lines, h("div", { class: "hub-actions" }, actions)));
  root.querySelector("h2").focus?.();
}

export function runCardSession(root, { items, ahead, onExit, onRestart, onContinue }) {
  const queue = [...items];
  const tally = { [GRADES.AGAIN]: 0, [GRADES.HARD]: 0, [GRADES.GOOD]: 0, [GRADES.EASY]: 0 };
  const relearned = new Set();
  let index = 0;
  let revealed = false;

  const grade = value => {
    const card = queue[index];
    const now = Date.now();
    update(s => recordCard(s, card.id, rate(s.cards[card.id], value, now), now));
    tally[value] += 1;
    if (value === GRADES.AGAIN && !relearned.has(card.id)) { relearned.add(card.id); queue.push(card); }
    index += 1;
    revealed = false;
    render();
  };

  const render = () => {
    if (index >= queue.length) {
      finishScreen(root, {
        title: t("cardsDone", index),
        lines: h("ul", { class: "grade-summary" }, GRADE_KEYS.map(g => h("li", { class: `tone-${g.tone}` }, h("strong", { text: String(tally[g.grade]) }), " ", t(g.label)))),
        actions: [continueButton(onContinue),
          h("button", { type: "button", class: `study-btn${onContinue ? "" : " primary"}`, text: t("newSession"), onclick: onRestart }),
          h("button", { type: "button", class: "study-btn", text: t("backHub"), onclick: onExit })],
      });
      return;
    }
    const card = queue[index];
    const cardState = getState().cards[card.id];
    const reveal = () => { revealed = true; render(); };
    show(root,
      sessionHeader(t("modeCards"), index, queue.length, onExit),
      ahead && index === 0 ? h("p", { class: "session-note", text: t("practiceAhead") }) : null,
      h("article", { class: `flashcard${revealed ? " is-revealed" : ""}`, "aria-live": "polite" },
        h("p", { class: "card-context", text: contextLine(card.ctx) }),
        card.hint ? h("p", { class: "card-hint", text: card.hint }) : null,
        h("p", { class: "card-front", text: card.front }),
        revealed ? h("div", { class: "card-back" }, fieldList(card.back)) : null),
      revealed
        ? h("div", { class: "grade-row", role: "group", "aria-label": t("gradePrompt") }, GRADE_KEYS.map(g =>
          h("button", { type: "button", class: `grade-btn tone-${g.tone}`, onclick: () => grade(g.grade) },
            h("span", { class: "grade-label", text: t(g.label) }),
            h("span", { class: "grade-meta" }, h("kbd", { text: g.key }), " ", formatInterval(nextInterval(cardState, g.grade))))))
        : h("div", { class: "grade-row" }, h("button", { type: "button", class: "study-btn primary reveal-btn", onclick: reveal }, t("showAnswer"), " ", h("kbd", { text: "Space" }))),
      h("div", { class: "session-foot" }, notesLink(card.ctx), h("span", { class: "keys-hint", text: t("cardKeys") })));
    root.querySelector(revealed ? ".grade-btn.tone-good" : ".reveal-btn")?.focus({ preventScroll: true });
    bindKeys(key => {
      if (!revealed && (key === " " || key === "Enter")) { reveal(); return true; }
      const match = revealed && GRADE_KEYS.find(g => g.key === key);
      if (match) { grade(match.grade); return true; }
      return false;
    });
  };
  render();
}

function questionLead(q) {
  if (q.kind === "exam") return t("qExam");
  if (q.kind === "column") return t("qColumn");
  if (q.kind === "need") return t("qNeed");
  if (q.kind === "scenario") return q.keyLabel ? t("qScenarioLabelled", q.keyLabel) : t("qScenario");
  return q.keyLabel ? t("qKeyLabelled", q.keyLabel) : t("qKey");
}

/** After answering: what each shown option actually is, correct one first — the "why" behind the answer. */
function explanation(q, options, chosen) {
  const byKey = new Map((q.explain ?? []).map(e => [e.key, e.text]));
  const ordered = [q.answer, ...options.filter(o => o !== q.answer)].filter(o => byKey.get(o));
  if (!ordered.length) return null;
  return h("div", { class: "quiz-explain" },
    h("p", { class: "hub-eyebrow", text: t("whyTitle") }),
    h("ul", {}, ordered.map(option => h("li", { class: option === q.answer ? "is-answer" : option === chosen ? "is-chosen" : "" },
      h("strong", { text: option }), h("span", { text: byKey.get(option) })))));
}

export function runQuizSession(root, { items, onExit, onRestart, onRetry, onContinue }) {
  const missed = [];
  let index = 0;
  let correct = 0;

  const finish = () => {
    update(s => recordQuiz(s, { total: items.length, correct, now: Date.now() }));
    finishScreen(root, {
      title: t("resultScore", correct, items.length),
      lines: missed.length
        ? h("div", { class: "missed" }, h("p", { class: "hub-eyebrow", text: t("missedList") }),
          h("ol", {}, missed.map(q => h("li", {}, h("span", { text: `${q.fields.map(f => f.value).join(" · ")} → ` }), h("strong", { text: q.answer }), " ", notesLink(q.ctx)))))
        : h("p", { class: "session-note", text: t("perfectScore") }),
      actions: [
        continueButton(onContinue),
        missed.length ? h("button", { type: "button", class: `study-btn${onContinue ? "" : " primary"}`, text: t("retryMissed", missed.length), onclick: () => onRetry(missed.map(q => q.id)) }) : null,
        h("button", { type: "button", class: `study-btn${missed.length || onContinue ? "" : " primary"}`, text: t("newSession"), onclick: onRestart }),
        h("button", { type: "button", class: "study-btn", text: t("backHub"), onclick: onExit })],
    });
  };

  const render = () => {
    if (index >= items.length) { finish(); return; }
    const q = items[index];
    const options = buildOptions(q);
    let answered = false;
    const feedback = h("p", { class: "quiz-feedback", role: "status" });
    const next = h("button", { type: "button", class: "study-btn primary", hidden: true, text: index + 1 < items.length ? t("next") : t("finish"), onclick: () => { index += 1; render(); } });
    const choose = (button, option) => {
      if (answered) return;
      answered = true;
      const isRight = option === q.answer;
      if (isRight) correct += 1; else missed.push(q);
      update(s => recordAnswer(s, q.id, isRight, Date.now()));
      for (const b of buttons) {
        b.disabled = true;
        if (b.dataset.option === q.answer) b.classList.add("is-correct");
      }
      if (!isRight) button.classList.add("is-wrong");
      feedback.textContent = isRight ? t("correct") : t("incorrect", q.answer);
      feedback.className = `quiz-feedback ${isRight ? "tone-good" : "tone-again"}`;
      const why = explanation(q, options, option);
      if (why) feedback.after(why);
      next.hidden = false;
      next.focus({ preventScroll: true });
    };
    const buttons = options.map((option, i) => {
      const button = h("button", { type: "button", class: "option-btn" }, h("kbd", { text: String(i + 1) }), h("span", { text: option }));
      button.dataset.option = option;
      button.addEventListener("click", () => choose(button, option));
      return button;
    });
    show(root,
      sessionHeader(t("modeQuiz"), index, items.length, onExit),
      h("article", { class: "quiz-card" },
        h("p", { class: "card-context", text: contextLine(q.ctx) }),
        h("p", { class: "quiz-lead", text: questionLead(q) }),
        fieldList(q.fields),
        h("div", { class: "option-list", role: "group", "aria-label": t("choices") }, buttons),
        feedback),
      h("div", { class: "session-foot" }, next, notesLink(q.ctx), h("span", { class: "keys-hint", text: t("quizKeys") })));
    buttons[0]?.focus({ preventScroll: true });
    bindKeys(key => {
      const n = Number(key);
      if (!answered && n >= 1 && n <= buttons.length) { buttons[n - 1].click(); return true; }
      if (answered && key === "Enter" && document.activeElement !== next) { next.click(); return true; }
      return false;
    });
  };
  render();
}
