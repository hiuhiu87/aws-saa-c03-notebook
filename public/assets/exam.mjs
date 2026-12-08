// Mock exam UI: timed 65-question paper with flags, a question grid and a scored result screen.
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";
import { getDeck } from "./deck.mjs";
import { update } from "./study-store.mjs";
import { recordAnswer, recordExam } from "./study-state.mjs";
import { buildOptions } from "./deck-core.mjs";
import { buildExam, scoreExam, formatClock, EXAM_MINUTES, EXAM_QUESTIONS, PASS_SCORE } from "./exam-core.mjs";
import { EXAM_DOMAINS } from "./scenario-bank.mjs";
import { openTopic } from "./study-nav.mjs";

const TICK_MS = 1000;
const LOW_TIME_MS = 10 * 60 * 1000;
const WEAK_LIMIT = 6;
let current = null;
let timer = null;
let keys = null;

export const hasActiveExam = () => Boolean(current);

function stopListeners() {
  clearInterval(timer);
  timer = null;
  keys?.abort();
  keys = null;
}

function newExam() {
  const items = buildExam(getDeck().questions).map(q => ({ ...q, options: buildOptions(q) }));
  return { items, answers: {}, flags: new Set(), index: 0, deadline: Date.now() + EXAM_MINUTES * 60 * 1000 };
}

function submit(root, onExit, { timedOut = false } = {}) {
  const exam = current;
  if (!exam) return;
  current = null;
  stopListeners();
  const now = Date.now();
  const result = scoreExam(exam.items, exam.answers);
  update(state => recordExam(
    exam.items.reduce((acc, q) => recordAnswer(acc, q.id, exam.answers[q.id] === q.answer, now), state),
    { total: result.total, correct: result.correct, score: result.score, domains: result.domains, now }));
  renderResult(root, exam, result, { timedOut, onExit });
}

const percent = ({ correct, total }) => (total ? Math.round((correct / total) * 100) : 0);

function domainRows(domains) {
  return h("ul", { class: "exam-domains" }, Object.keys(EXAM_DOMAINS).map(domain => {
    const bucket = domains[domain];
    const pct = percent(bucket);
    return h("li", {},
      h("span", { class: "exam-domain-name", text: t(`domainExam_${domain}`) }),
      h("span", { class: "exam-domain-meta", text: `${bucket.correct}/${bucket.total} · ${pct}%` }),
      h("span", { class: "progress", "aria-hidden": "true" }, h("span", { class: `progress-fill${pct >= 72 ? "" : " alt"}`, style: `width:${pct}%` })));
  }));
}

function wrongList(exam) {
  const wrong = exam.items.filter(q => exam.answers[q.id] !== q.answer);
  if (!wrong.length) return null;
  return h("details", { class: "review-panel exam-wrong" },
    h("summary", { text: `${t("examReview")} (${t("examMissedCount", wrong.length)})` }),
    h("ol", {}, wrong.map(q => h("li", {},
      h("p", { class: "card-context", text: q.ctx.sectionName }),
      h("p", { class: "exam-q", text: q.fields.map(f => f.value).join(" · ") }),
      exam.answers[q.id] ? h("p", { class: "tone-again", text: `✗ ${exam.answers[q.id]}` }) : null,
      h("p", { class: "tone-good", text: `✓ ${q.answer}` }),
      q.explain?.find(e => e.key === q.answer) ? h("p", { class: "exam-why", text: q.explain.find(e => e.key === q.answer).text }) : null,
      h("button", { type: "button", class: "link-btn", text: t("openInNotes"), onclick: () => openTopic(q.ctx.sectionHash, q.ctx.track) })))));
}

function renderResult(root, exam, result, { timedOut, onExit }) {
  const weak = result.weakSections.slice(0, WEAK_LIMIT);
  root.replaceChildren(...[
    h("header", { class: "review-head" }, h("h1", { text: t("examTitle"), tabindex: -1 })),
    timedOut ? h("p", { class: "callout", text: t("examTimeUp") }) : null,
    h("section", { class: `review-panel exam-score ${result.passed ? "is-pass" : "is-fail"}` },
      h("p", { class: "exam-badge", text: result.passed ? t("examPassed") : t("examFailed") }),
      h("p", { class: "exam-big", text: t("examScore", result.score) }),
      h("p", { class: "empty-note", text: t("examScoreNote", result.correct, result.total) })),
    h("section", { class: "review-panel" }, h("h2", { text: t("examDomains") }), domainRows(result.domains)),
    weak.length ? h("section", { class: "review-panel" }, h("h2", { text: t("examWeak") }),
      h("ul", { class: "link-list" }, weak.map(s => h("li", {},
        h("button", { type: "button", class: "link-btn", text: s.sectionName, onclick: () => openTopic(s.sectionHash, null) }),
        h("span", { class: "list-meta", text: t("examMissedCount", s.count) }))))) : null,
    wrongList(exam),
    h("div", { class: "hub-actions" },
      h("button", { type: "button", class: "study-btn primary", text: t("examStart"), onclick: () => runExam(root, { onExit, fresh: true }) }),
      h("button", { type: "button", class: "study-btn", text: t("backHub"), onclick: onExit })),
  ].filter(Boolean));
  window.scrollTo(0, 0);
  root.querySelector("h1").focus?.({ preventScroll: true });
}

function gridButton(exam, i, go) {
  const q = exam.items[i];
  const classes = ["grid-q", exam.answers[q.id] ? "is-answered" : "", exam.flags.has(q.id) ? "is-flagged" : "", exam.index === i ? "is-current" : ""];
  return h("button", { type: "button", class: classes.filter(Boolean).join(" "), text: String(i + 1),
    "aria-label": t("examQuestion", i + 1, exam.items.length), "aria-current": exam.index === i ? "step" : null, onclick: () => go(i) });
}

function renderQuestion(root, onExit) {
  const exam = current;
  const q = exam.items[exam.index];
  const total = exam.items.length;
  const answered = Object.keys(exam.answers).length;
  // Animate only when the question changes, not when an answer or flag re-renders it.
  const isSameQuestion = exam.renderedIndex === exam.index;
  exam.renderedIndex = exam.index;
  const go = i => { exam.index = Math.max(0, Math.min(total - 1, i)); renderQuestion(root, onExit); };
  const choose = option => { exam.answers[q.id] = option; renderQuestion(root, onExit); };
  const toggleFlag = () => {
    if (exam.flags.has(q.id)) exam.flags.delete(q.id); else exam.flags.add(q.id);
    renderQuestion(root, onExit);
  };
  const trySubmit = () => {
    const missing = total - Object.keys(exam.answers).length;
    if (missing && !confirm(t("examConfirm", missing))) return;
    submit(root, onExit);
  };
  const leave = () => {
    if (!confirm(t("examExitConfirm"))) return;
    current = null;
    stopListeners();
    onExit();
  };
  const options = q.options.map((option, i) => h("button", {
    type: "button", class: `option-btn${exam.answers[q.id] === option ? " is-selected" : ""}`,
    "aria-pressed": String(exam.answers[q.id] === option), onclick: () => choose(option),
  }, h("kbd", { text: String(i + 1) }), h("span", { text: option })));
  root.replaceChildren(
    h("div", { class: "session-head exam-head" },
      h("div", {}, h("p", { class: "session-kicker", text: t("examTitle") }),
        h("p", { class: "session-count", text: `${t("examQuestion", exam.index + 1, total)} · ${t("examAnswered", answered, total)}` })),
      h("p", { class: "exam-clock", role: "timer", "aria-label": t("examTimeLeft") }),
      h("button", { type: "button", class: "study-chip", text: t("examExit"), onclick: leave })),
    h("article", { class: `quiz-card${isSameQuestion ? " no-anim" : ""}` },
      h("p", { class: "card-context", text: q.ctx.sectionName }),
      h("p", { class: "quiz-lead", text: t("qExam") }),
      h("p", { class: "exam-q", text: q.fields.map(f => (f.label ? `${f.label}: ${f.value}` : f.value)).join(" · ") }),
      h("div", { class: "option-list", role: "group", "aria-label": t("choices") }, options)),
    h("div", { class: "exam-nav" },
      h("button", { type: "button", class: "study-btn", text: t("examPrev"), disabled: exam.index === 0, onclick: () => go(exam.index - 1) }),
      h("button", { type: "button", class: `study-chip${exam.flags.has(q.id) ? " is-on" : ""}`, "aria-pressed": String(exam.flags.has(q.id)),
        text: exam.flags.has(q.id) ? `⚑ ${t("examFlagged")}` : `⚐ ${t("examFlag")}`, onclick: toggleFlag }),
      exam.index + 1 < total
        ? h("button", { type: "button", class: "study-btn primary", text: t("examNext"), onclick: () => go(exam.index + 1) })
        : h("button", { type: "button", class: "study-btn primary", text: t("examSubmit"), onclick: trySubmit })),
    h("details", { class: "review-panel exam-grid-panel", open: matchMedia("(min-width: 760px)").matches },
      h("summary", { text: t("examGrid") }),
      h("div", { class: "exam-grid" }, exam.items.map((_, i) => gridButton(exam, i, go))),
      h("button", { type: "button", class: "study-btn", text: t("examSubmit"), onclick: trySubmit })));
  tick(root, onExit);
  bindExamKeys(root, onExit, { choose: n => q.options[n] && choose(q.options[n]), go, toggleFlag });
}

function tick(root, onExit) {
  const left = current ? current.deadline - Date.now() : 0;
  if (current && left <= 0) { submit(root, onExit, { timedOut: true }); return; }
  const clock = root.querySelector(".exam-clock");
  if (!clock) return;
  clock.textContent = formatClock(left);
  clock.classList.toggle("is-low", left < LOW_TIME_MS);
}

function bindExamKeys(root, onExit, actions) {
  keys?.abort();
  keys = new AbortController();
  document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.("input,select,textarea")) return;
    if (!root.classList.contains("active") || !current) return;
    const n = Number(event.key);
    if (n >= 1 && n <= 4) actions.choose(n - 1);
    else if (event.key === "ArrowRight") actions.go(current.index + 1);
    else if (event.key === "ArrowLeft") actions.go(current.index - 1);
    else if (event.key.toLowerCase() === "f") actions.toggleFlag();
    else return;
    event.preventDefault();
  }, { signal: keys.signal });
}

/** Starts a new exam, or resumes the one in progress unless fresh is set. */
export function runExam(root, { onExit, fresh = false }) {
  stopListeners();
  if (fresh || !current) current = newExam();
  if (!current.items.length) { current = null; onExit(); return; }
  renderQuestion(root, onExit);
  timer = setInterval(() => tick(root, onExit), TICK_MS);
  window.scrollTo(0, 0);
}

/** Leaves the exam view without discarding the exam (e.g. navigating away); the clock keeps running. */
export const pauseExamView = () => { keys?.abort(); keys = null; };

/** Review-hub panel: start/resume and the history of past scores. */
export function examPanel(state, onStart) {
  const history = [...state.examHistory].reverse().slice(0, 5);
  return h("section", { class: "review-panel exam-panel" },
    h("h2", { text: t("examTitle") }),
    h("p", { class: "empty-note", text: t("examLead", EXAM_QUESTIONS, EXAM_MINUTES) }),
    h("button", { type: "button", class: "study-btn primary", text: hasActiveExam() ? t("examResume") : t("examStart"), onclick: () => onStart({ mode: "exam" }) }),
    h("p", { class: "hub-eyebrow", text: t("examHistory") }),
    history.length
      ? h("ul", { class: "exam-history" }, history.map(entry => h("li", { class: entry.score >= PASS_SCORE ? "tone-good" : "tone-again" },
        h("strong", { text: String(entry.score) }), " ", h("span", { text: `${entry.correct}/${entry.total} · ${new Date(entry.ts).toLocaleDateString()}` }))))
      : h("p", { class: "empty-note", text: t("examNone") }));
}
