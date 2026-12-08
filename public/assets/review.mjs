// Review page controller (#/review): switches between the dashboard and a running session.
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";
import { getDeck } from "./deck.mjs";
import { getState, subscribe } from "./study-store.mjs";
import { selectCards, selectQuestions } from "./session-core.mjs";
import { renderReviewHub } from "./review-hub.mjs";
import { runCardSession, runQuizSession, unbindKeys } from "./review-session.mjs";
import { takeReviewRequest, openTopic } from "./study-nav.mjs";
import { runExam, pauseExamView } from "./exam.mjs";
import { completeLesson, nextAfter, lessonFor } from "./lessons.mjs";

let root = null;
let showingHub = false;

function showHub() {
  unbindKeys();
  showingHub = true;
  renderReviewHub(root, getState(), startSession);
  window.scrollTo(0, 0);
}

function emptySession() {
  root.replaceChildren(h("div", { class: "session-done" },
    h("h2", { text: t("emptySession") }),
    h("button", { type: "button", class: "study-btn primary", text: t("backHub"), onclick: showHub })));
}

/** After practising one lesson, offer to mark it learned and move on along the path. */
function lessonContinuation(request) {
  if (request.scope?.type !== "topic") return null;
  const { track } = request.scope;
  return { label: nextAfter(track) ? t("gotItNext") : t("gotItFinish"), run: () => completeLesson(track) };
}

function startSession(request) {
  showingHub = false;
  window.scrollTo(0, 0);
  if (request.mode === "exam") { runExam(root, { onExit: showHub }); return; }
  const { cards, questions } = getDeck();
  const state = getState();
  const restart = () => startSession({ ...request, ids: null });
  const onContinue = lessonContinuation(request);
  const lesson = request.scope?.type === "topic" ? lessonFor(request.scope.track) : null;
  const onExit = lesson ? () => openTopic(lesson.hash, lesson.track) : showHub;
  if (request.mode === "cards") {
    const { items, ahead } = selectCards(cards, state, request, Date.now());
    if (!items.length) { emptySession(); return; }
    runCardSession(root, { items, ahead, onExit, onRestart: restart, onContinue });
    return;
  }
  const items = selectQuestions(questions, state, request);
  if (!items.length) { emptySession(); return; }
  runQuizSession(root, { items, onExit, onRestart: restart, onRetry: ids => startSession({ ...request, ids }), onContinue });
}

function onRoute({ detail }) {
  const active = detail.hash === "review";
  root.classList.toggle("active", active);
  for (const link of document.querySelectorAll(".page-tabs a, #reviewBtn")) {
    const isReviewLink = link.id === "reviewBtn" || link.getAttribute("href") === "#/review";
    if (isReviewLink === active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (!active) { unbindKeys(); pauseExamView(); return; }
  const request = takeReviewRequest();
  if (request) startSession(request);
  else showHub();
}

export function initReview() {
  root = h("section", { id: "review", class: "review-view", "aria-label": t("reviewTitle") });
  document.querySelector(".wrap").append(root);
  document.addEventListener("study:route", onRoute);
  document.addEventListener("study:review-request", () => {
    const request = takeReviewRequest();
    if (request) startSession(request);
  });
  subscribe(() => { if (showingHub && root.classList.contains("active")) renderReviewHub(root, getState(), startSession); });
}
