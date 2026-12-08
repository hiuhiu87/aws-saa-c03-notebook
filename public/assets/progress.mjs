// Learning layer inside the handbook: lesson footers, section intros, card progress and the home page.
import { SECTIONS } from "./catalog.mjs";
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";
import { getDeck, countFor } from "./deck.mjs";
import { getState, update, subscribe } from "./study-store.mjs";
import { toggleLearned, toggleBookmark, setLast, setNote } from "./study-state.mjs";
import { STAGES } from "./learning-path.mjs";
import { getPath, lessonFor, nextAfter, sectionLessons, completeLesson } from "./lessons.mjs";
import { requestReview, openTopic } from "./study-nav.mjs";
import { recallButton } from "./recall.mjs";
import { renderHome, progressBar } from "./home-hub.mjs";

const LESSON_QUIZ_SIZE = 5;
const POSITION_DEBOUNCE_MS = 400;
const NOTE_DEBOUNCE_MS = 500;
const topicControls = new Map();
const sectionIntros = new Map();

const topicsOf = section => [...(document.getElementById(section.el)?.querySelectorAll(".content details.topic[data-track]") ?? [])];
const learnedIn = (hash, state) => sectionLessons(hash).filter(l => l.track in state.learned).length;
const stageOfSection = hash => STAGES.find(stage => stage.sections.includes(hash));

/** Personal note per lesson, saved (debounced) into the study state and included in exports. */
function noteBox(track) {
  const status = h("span", { class: "note-status", role: "status" });
  const area = h("textarea", { class: "note-input", rows: 3, maxlength: 5000, placeholder: t("notesPlaceholder"), "aria-label": t("notesTitle") });
  let timer = 0;
  area.addEventListener("input", () => {
    status.textContent = "";
    clearTimeout(timer);
    timer = setTimeout(() => {
      update(s => setNote(s, track, area.value));
      status.textContent = t("notesSaved");
    }, NOTE_DEBOUNCE_MS);
  });
  const box = h("details", { class: "lesson-note" }, h("summary", {}, "📝 ", t("notesTitle"), " ", status), area);
  return { box, area };
}

/** Footer at the end of every lesson: self-check, then "got it — next lesson". */
function decorateTopic(topic) {
  const { track } = topic.dataset;
  const lesson = lessonFor(track);
  const { cards, questions } = getDeck();
  const nCards = countFor(cards, track);
  const nQuestions = countFor(questions, track);
  const scope = { type: "topic", track };
  const next = nextAfter(track);
  const nextBtn = h("button", { type: "button", class: "study-btn primary next-btn", onclick: () => completeLesson(track) });
  const learnedBtn = h("button", { type: "button", class: "study-chip learn-btn", onclick: () => update(s => toggleLearned(s, track, Date.now())) });
  const bookmarkBtn = h("button", { type: "button", class: "study-chip mark-btn", onclick: () => update(s => toggleBookmark(s, track, Date.now())) });
  const note = noteBox(track);
  const footer = h("div", { class: "lesson-foot", role: "group", "aria-label": t("studyActions") },
    h("p", { class: "lesson-meta" },
      lesson ? h("span", { class: "lesson-num", text: t("lessonNumber", lesson.number, getPath().length) }) : null,
      lesson ? h("span", { text: t("readingTime", lesson.minutes) }) : null),
    h("p", { class: "lesson-prompt", text: nQuestions ? t("lessonPromptQuiz") : t("lessonPrompt") }),
    h("div", { class: "lesson-actions" },
      nQuestions ? h("button", { type: "button", class: "study-btn", onclick: () => requestReview({ mode: "quiz", scope, count: LESSON_QUIZ_SIZE }) },
        t("lessonQuiz", Math.min(LESSON_QUIZ_SIZE, nQuestions))) : null,
      nextBtn),
    next ? h("p", { class: "lesson-next", text: t("upNext", next.title) }) : null,
    h("div", { class: "lesson-secondary" },
      nCards ? h("button", { type: "button", class: "study-chip ghost", text: t("topicCards", nCards), onclick: () => requestReview({ mode: "cards", scope }) }) : null,
      bookmarkBtn, learnedBtn),
    note.box);
  topic.querySelector(":scope > .body")?.append(footer);
  topicControls.set(track, { topic, learnedBtn, bookmarkBtn, nextBtn, hasNext: Boolean(next), note });
}

/** Intro under each section title: where it sits in the path, length, and a clear start button. */
function decorateSection(section) {
  const sectionEl = document.getElementById(section.el);
  const title = sectionEl?.querySelector(":scope > h1");
  const actions = sectionEl?.querySelector(".sec-actions");
  if (!title || !actions) return;
  const stage = stageOfSection(section.hash);
  const lessons = sectionLessons(section.hash);
  const minutes = lessons.reduce((sum, l) => sum + l.minutes, 0);
  const status = h("div", { class: "intro-progress" });
  const start = h("button", { type: "button", class: "study-btn primary" });
  const intro = h("div", { class: "section-intro" },
    h("div", { class: "intro-meta" },
      stage ? h("span", { class: "stage-tag", text: t("stageLabel", STAGES.indexOf(stage) + 1, t(`stage_${stage.id}`)) }) : null,
      h("span", { text: t("sectionLength", lessons.length, minutes) })),
    status,
    h("div", { class: "intro-actions" }, start),
    h("p", { class: "intro-hint", text: t("sectionHint") }));
  title.after(intro);
  actions.prepend(recallButton(), h("button", { type: "button", class: "study-chip ghost", text: t("sectionQuiz"),
    onclick: () => requestReview({ mode: "quiz", scope: { type: "section", hash: section.hash } }) }));
  sectionIntros.set(section.hash, { status, start, lessons });
}

function paintTopics(state) {
  for (const [track, { topic, learnedBtn, bookmarkBtn, nextBtn, hasNext, note }] of topicControls) {
    const text = state.notes[track] ?? "";
    if (document.activeElement !== note.area && note.area.value !== text) {
      note.area.value = text;
      if (text) note.box.open = true;
    }
    const learned = track in state.learned;
    const marked = track in state.bookmarks;
    topic.classList.toggle("is-learned", learned);
    topic.classList.toggle("is-bookmarked", marked);
    learnedBtn.hidden = !learned;
    learnedBtn.textContent = t("unmarkLearned");
    bookmarkBtn.setAttribute("aria-pressed", String(marked));
    bookmarkBtn.textContent = marked ? t("bookmarked") : t("bookmark");
    const nextLabel = hasNext ? (learned ? t("goNext") : t("gotItNext")) : (learned ? t("finishPath") : t("gotItFinish"));
    nextBtn.textContent = nextLabel;
  }
}

function paintSections(state) {
  for (const [hash, { status, start, lessons }] of sectionIntros) {
    const done = learnedIn(hash, state);
    status.replaceChildren(h("span", { text: t("learnedCount", done, lessons.length) }), progressBar(done, lessons.length, t("learnedCount", done, lessons.length)));
    const target = lessons.find(l => !(l.track in state.learned));
    if (!target) {
      start.textContent = t("sectionReview");
      start.onclick = () => requestReview({ mode: "quiz", scope: { type: "section", hash }, count: 10 });
    } else {
      start.textContent = done ? t("sectionContinue", target.title) : t("sectionStart");
      start.onclick = () => openTopic(hash, target.track);
    }
  }
}

/** Adds a learned-progress bar to each home card (cards are re-rendered by app.mjs on filter). */
export function paintCardProgress(state = getState()) {
  for (const card of document.querySelectorAll(".card[data-hash]")) {
    const total = sectionLessons(card.dataset.hash).length;
    const done = learnedIn(card.dataset.hash, state);
    card.classList.toggle("is-complete", total > 0 && done === total);
    const foot = card.querySelector(".card-foot");
    foot.querySelector(".card-progress")?.remove();
    foot.append(h("span", { class: "card-progress" }, h("span", { text: t("learnedCount", done, total) }), progressBar(done, total, t("learnedCount", done, total))));
  }
}

function trackPosition() {
  let timer = 0;
  document.addEventListener("toggle", event => {
    const topic = event.target;
    if (!topic.matches?.("details.topic[data-track]") || !topic.open) return;
    // Debounced so "Expand all" (many toggles at once) writes a single position.
    clearTimeout(timer);
    timer = setTimeout(() => {
      const hash = location.hash.replace("#/", "");
      if (getState().last?.track === topic.dataset.track || !SECTIONS.some(s => s.hash === hash)) return;
      update(s => setLast(s, { hash, track: topic.dataset.track, now: Date.now() }));
    }, POSITION_DEBOUNCE_MS);
  }, true);
}

function refresh(state) {
  paintTopics(state);
  paintSections(state);
  paintCardProgress(state);
  renderHome(state);
}

export function initProgress() {
  getPath(); // measure reading time before footers add their own text
  for (const section of SECTIONS) {
    topicsOf(section).forEach(decorateTopic);
    decorateSection(section);
  }
  trackPosition();
  subscribe(refresh);
  refresh(getState());
}
