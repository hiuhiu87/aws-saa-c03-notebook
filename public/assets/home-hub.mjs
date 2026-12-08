// Home page guidance: a single "what to do next" hero and the six-stage roadmap.
import { SECTIONS } from "./catalog.mjs";
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";
import { getDeck } from "./deck.mjs";
import { getPath, sectionLessons } from "./lessons.mjs";
import { DAILY_GOAL, STAGES, nextLesson, stageSummary, learnedToday } from "./learning-path.mjs";
import { streak, dueRevisits, completeRevisit } from "./study-state.mjs";
import { update } from "./study-store.mjs";
import { isDue } from "./srs.mjs";
import { requestReview, openTopic, REVIEW_HASH } from "./study-nav.mjs";

const QUICK_QUIZ_SIZE = 10;
const DUE_SESSION_SIZE = 30;
const REVISIT_LIMIT = 5;
const HOWTO_STEPS = ["read", "check", "next", "review"];

export function progressBar(value, total, label, extraClass = "") {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return h("div", { class: `progress ${extraClass}`, role: "progressbar", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": value, "aria-label": label },
    h("span", { class: "progress-fill", style: `width:${pct}%` }));
}

const stageIndex = id => STAGES.findIndex(stage => stage.id === id) + 1;
const stageLabel = id => t("stageLabel", stageIndex(id), t(`stage_${id}`));
const sectionName = hash => SECTIONS.find(s => s.hash === hash)?.name ?? hash;

function howTo(compact) {
  return h("ol", { class: `howto${compact ? " compact" : ""}` }, HOWTO_STEPS.map((step, i) => h("li", {},
    h("span", { class: "howto-num", "aria-hidden": "true", text: String(i + 1) }),
    h("span", {}, h("strong", { text: t(`howto_${step}_title`) }), h("span", { class: "howto-desc", text: t(`howto_${step}_desc`) })))));
}

function lessonButton(lesson, labelKey) {
  return h("button", { type: "button", class: "study-btn primary hero-btn", onclick: () => openTopic(lesson.hash, lesson.track) },
    h("span", { class: "btn-kicker", text: t(labelKey, lesson.number) }),
    h("span", { class: "btn-label", text: lesson.title }));
}

function newcomerHero(path) {
  const first = path[0];
  return h("div", { class: "hero is-new" },
    h("div", { class: "hero-copy" },
      h("p", { class: "hub-eyebrow", text: t("heroNewEyebrow") }),
      h("h2", { class: "hero-title", text: t("heroNewTitle") }),
      h("p", { class: "hero-lead", text: t("heroNewLead", path.length, STAGES.length) }),
      first ? h("div", { class: "hero-cta" }, lessonButton(first, "startLesson"),
        h("span", { class: "hero-meta", text: t("lessonMeta", first.sectionName, first.minutes) })) : null,
      h("p", { class: "hero-note", text: t("heroNewNote") })),
    h("div", { class: "hero-side" }, h("p", { class: "hub-eyebrow", text: t("howtoTitle") }), howTo(false)));
}

function statLine(label, value, bar) {
  return h("div", { class: "hero-stat" }, h("div", { class: "hero-stat-head" }, h("span", { text: label }), h("strong", { text: value })), bar);
}

function returningHero(path, state, now) {
  const next = nextLesson(path, state.learned);
  const learnedCount = path.filter(l => l.track in state.learned).length;
  const today = learnedToday(state.learned, now);
  const due = getDeck().cards.filter(card => isDue(state.cards[card.id], now)).length;
  const days = streak(state.activity, now);
  const copy = next
    ? [h("p", { class: "hub-eyebrow", text: t("heroNextEyebrow", stageLabel(next.stage)) }),
      h("h2", { class: "hero-title", text: next.title }),
      h("p", { class: "hero-lead", text: t("lessonMetaNumbered", next.number, path.length, next.sectionName, next.minutes) }),
      h("div", { class: "hero-cta" }, lessonButton(next, "continueLesson"))]
    : [h("p", { class: "hub-eyebrow", text: t("heroDoneEyebrow") }),
      h("h2", { class: "hero-title", text: t("heroDoneTitle", path.length) }),
      h("p", { class: "hero-lead", text: t("heroDoneLead") })];
  const extra = h("div", { class: "hub-actions" },
    due ? h("button", { type: "button", class: "study-btn", text: t("reviewDue", due),
      onclick: () => requestReview({ mode: "cards", scope: { type: "all" }, dueOnly: true, count: DUE_SESSION_SIZE }) }) : null,
    h("button", { type: "button", class: "study-btn", text: t("quizLearned", QUICK_QUIZ_SIZE),
      onclick: () => requestReview({ mode: "quiz", scope: { type: "learned" }, count: QUICK_QUIZ_SIZE }) }),
    h("button", { type: "button", class: "study-btn", text: t("examStart"), onclick: () => requestReview({ mode: "exam" }) }));
  return h("div", { class: "hero" },
    h("div", { class: "hero-copy" }, copy, extra),
    h("div", { class: "hero-side" },
      statLine(t("dailyGoal"), t("dailyGoalValue", Math.min(today, DAILY_GOAL), DAILY_GOAL), progressBar(Math.min(today, DAILY_GOAL), DAILY_GOAL, t("dailyGoal"), "goal")),
      statLine(t("pathProgress"), `${learnedCount}/${path.length}`, progressBar(learnedCount, path.length, t("pathProgress"))),
      h("div", { class: "hero-mini" },
        h("span", {}, h("strong", { text: String(days) }), " ", t("statStreak")),
        h("span", {}, h("strong", { text: String(due) }), " ", t("statDue"))),
      h("details", { class: "howto-toggle" }, h("summary", { text: t("howtoTitle") }), howTo(true)),
      h("a", { class: "hub-link", href: REVIEW_HASH, text: t("openReview") })));
}

/** Lessons due for spaced re-reading (1/3/7/21/60 days after being learned). */
function revisitPanel(path, state, now) {
  const due = dueRevisits(state, now).map(track => path.find(l => l.track === track)).filter(Boolean);
  if (!due.length) return null;
  const shown = due.slice(0, REVISIT_LIMIT);
  return h("section", { class: "revisit", "aria-labelledby": "revisitTitle" },
    h("div", { class: "block-head" }, h("h2", { id: "revisitTitle", text: t("revisitTitle") }), h("p", { text: t("revisitLead") })),
    h("ul", { class: "revisit-list" }, shown.map(lesson => h("li", {},
      h("div", { class: "revisit-copy" }, h("strong", { text: lesson.title }), h("span", { class: "list-meta", text: t("lessonMeta", lesson.sectionName, lesson.minutes) })),
      h("div", { class: "revisit-actions" },
        h("button", { type: "button", class: "study-chip", text: t("revisitOpen"), onclick: () => openTopic(lesson.hash, lesson.track) }),
        h("button", { type: "button", class: "study-chip ghost", text: t("revisitDone"), onclick: () => update(s => completeRevisit(s, lesson.track, Date.now())) }))))),
    due.length > shown.length ? h("p", { class: "list-meta", text: t("revisitMore", due.length - shown.length) }) : null);
}

function stageItem(stage, state) {
  const sections = stage.sections.filter(hash => SECTIONS.some(s => s.hash === hash));
  const statusText = stage.status === "done" ? t("stageDone") : stage.status === "current" ? t("stageCurrent") : t("stageTodo");
  return h("li", { class: `stage is-${stage.status}` },
    h("span", { class: "stage-marker", "aria-hidden": "true", text: stage.status === "done" ? "✓" : String(stageIndex(stage.id)) }),
    h("div", { class: "stage-body" },
      h("div", { class: "stage-head" },
        h("h3", { text: stageLabel(stage.id) }),
        h("span", { class: "stage-status", text: statusText })),
      h("p", { class: "stage-goal", text: t(`stage_${stage.id}_goal`) }),
      h("p", { class: "stage-meta", text: t("stageMeta", stage.learned, stage.total, Math.round(stage.minutes)) }),
      progressBar(stage.learned, stage.total, stageLabel(stage.id)),
      h("ul", { class: "stage-sections" }, sections.map(hash => {
        const lessons = sectionLessons(hash);
        const done = lessons.filter(l => l.track in state.learned).length;
        const target = lessons.find(l => !(l.track in state.learned)) ?? lessons[0];
        return h("li", {}, h("button", { type: "button", class: `section-pill${done === lessons.length && lessons.length ? " is-done" : ""}`,
          onclick: () => openTopic(hash, target?.track ?? null) },
        h("span", { text: sectionName(hash) }), h("span", { class: "pill-count", text: `${done}/${lessons.length}` })));
      }))));
}

function roadmap(path, state) {
  const minutes = path.reduce((sum, l) => sum + l.minutes, 0);
  return [
    h("div", { class: "block-head" },
      h("h2", { text: t("roadmapTitle") }),
      h("p", { text: t("roadmapLead", STAGES.length, path.length, Math.round(minutes / 60)) })),
    h("ol", { class: "stage-list" }, stageSummary(path, state.learned).map(stage => stageItem(stage, state))),
  ];
}

function ensureContainers() {
  const home = document.getElementById("home");
  if (!home || document.getElementById("studyHub")) return;
  const head = home.querySelector(".home-head");
  const hub = h("section", { id: "studyHub", class: "study-hub", "aria-label": t("hubTitle") });
  const map = h("section", { id: "roadmap", class: "roadmap", "aria-labelledby": "roadmapTitle" });
  const browse = h("div", { class: "block-head browse-head" }, h("h2", { text: t("browseTitle") }), h("p", { text: t("browseLead") }));
  head?.after(hub, map, browse);
}

export function renderHome(state) {
  ensureContainers();
  const hub = document.getElementById("studyHub");
  const map = document.getElementById("roadmap");
  if (!hub || !map) return;
  const path = getPath();
  const isNewcomer = !path.some(l => l.track in state.learned);
  const now = Date.now();
  hub.replaceChildren(...[isNewcomer ? newcomerHero(path) : returningHero(path, state, now), revisitPanel(path, state, now)].filter(Boolean));
  map.replaceChildren(...roadmap(path, state));
  map.querySelector("h2")?.setAttribute("id", "roadmapTitle");
}
