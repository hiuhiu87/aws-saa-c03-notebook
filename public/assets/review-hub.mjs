// Review dashboard: stats, session builder, activity heatmap, mastery, weak spots and backup.
import { SECTIONS } from "./catalog.mjs";
import { h } from "./dom.mjs";
import { t } from "./i18n.mjs";
import { getDeck } from "./deck.mjs";
import { exportJson, importJson, resetProgress } from "./study-store.mjs";
import { streak, recentAccuracy, dayKey } from "./study-state.mjs";
import { selectCards, selectQuestions, cardStats } from "./session-core.mjs";
import { openTopic } from "./study-nav.mjs";
import { getPath } from "./lessons.mjs";
import { examPanel } from "./exam.mjs";

const DOMAINS = ["security", "compute", "storage", "database", "network", "ops"];
const COUNTS = [10, 20, 40];
const HEATMAP_WEEKS = 12;
const HEAT_LEVELS = [1, 4, 10, 20];
const LIST_LIMIT = 8;
const DAY_MS = 86_400_000;

export function parseScope(value) {
  const [type, arg] = value.split(":");
  if (type === "domain") return { type, id: arg };
  if (type === "section") return { type, hash: arg };
  return { type };
}

function statTile(value, label, tone = "") {
  return h("div", { class: `stat-tile ${tone}` }, h("strong", { text: value }), h("span", { text: label }));
}

function renderStats(state, now) {
  const { cards, topics } = getDeck();
  const stats = cardStats(cards, state, now);
  const learned = topics.filter(topic => topic.track in state.learned).length;
  const accuracy = recentAccuracy(state.quizHistory);
  return h("div", { class: "stat-grid" },
    statTile(`${learned}/${topics.length}`, t("statLearned")),
    statTile(String(stats.due), t("statDue"), stats.due ? "tone-hard" : ""),
    statTile(`${stats.mastered}/${stats.total}`, t("statMastered"), "tone-good"),
    statTile(String(streak(state.activity, now)), t("statStreak")),
    statTile(accuracy === null ? "—" : `${Math.round(accuracy * 100)}%`, t("statAccuracy")));
}

function scopeSelect() {
  const option = (value, label) => h("option", { value, text: label });
  return h("select", { id: "reviewScope", name: "scope" },
    option("all", t("scopeAll")), option("bookmarked", t("scopeBookmarked")),
    option("learned", t("scopeLearned")), option("wrong", t("scopeWrong")),
    h("optgroup", { label: t("scopeDomains") }, DOMAINS.map(id => option(`domain:${id}`, t(`domain_${id}`)))),
    h("optgroup", { label: t("scopeSections") }, SECTIONS.map(s => option(`section:${s.hash}`, s.name))));
}

function renderBuilder(state, onStart) {
  const { cards, questions } = getDeck();
  const radio = (value, label, checked) => h("label", { class: "seg" },
    h("input", { type: "radio", name: "mode", value, checked }), h("span", { text: label }));
  const scope = scopeSelect();
  const count = h("select", { id: "reviewCount", name: "count" }, COUNTS.map(n => h("option", { value: n, text: String(n), selected: n === 20 })));
  const dueOnly = h("input", { type: "checkbox", name: "dueOnly", id: "reviewDueOnly" });
  const available = h("p", { class: "builder-available", "aria-live": "polite" });
  const form = h("form", { class: "builder" },
    h("fieldset", { class: "seg-group" }, h("legend", { text: t("modeLabel") }), radio("cards", t("modeCards"), true), radio("quiz", t("modeQuiz"), false)),
    h("label", { class: "field" }, h("span", { text: t("scopeLabel") }), scope),
    h("label", { class: "field" }, h("span", { text: t("countLabel") }), count),
    h("label", { class: "check dueonly-field" }, dueOnly, h("span", { text: t("dueOnly") })),
    available,
    h("button", { type: "submit", class: "study-btn primary", text: t("start") }));

  const read = () => ({
    mode: form.elements.mode.value,
    scope: parseScope(scope.value),
    count: Number(count.value),
    dueOnly: dueOnly.checked,
  });
  const refresh = () => {
    const request = read();
    const isCards = request.mode === "cards";
    form.querySelector(".dueonly-field").hidden = !isCards;
    scope.querySelector('[value="wrong"]').disabled = isCards;
    if (isCards && request.scope.type === "wrong") scope.value = "all";
    const size = isCards
      ? selectCards(cards, state, { ...read(), count: Infinity }, Date.now()).items.length
      : selectQuestions(questions, state, { ...read(), count: Infinity }).length;
    available.textContent = t("availableItems", size);
    form.querySelector('[type="submit"]').disabled = size === 0;
  };
  // Practise what has been studied: default to learned topics as soon as there are any.
  if (Object.keys(state.learned).length) scope.value = "learned";
  form.addEventListener("change", refresh);
  form.addEventListener("submit", event => { event.preventDefault(); onStart(read()); });
  refresh();
  return form;
}

function heatLevel(count) {
  return HEAT_LEVELS.filter(threshold => count >= threshold).length;
}

function renderHeatmap(state, now) {
  const today = new Date(now);
  const start = now - ((HEATMAP_WEEKS - 1) * 7 + today.getDay()) * DAY_MS;
  const cells = [];
  let activeDays = 0;
  for (let ts = start; dayKey(ts) <= dayKey(now); ts += DAY_MS) {
    const count = state.activity[dayKey(ts)] ?? 0;
    if (count) activeDays += 1;
    cells.push(h("span", { class: `heat-cell lvl-${heatLevel(count)}`, title: t("heatCell", dayKey(ts), count) }));
  }
  return h("figure", { class: "heatmap" },
    h("div", { class: "heat-grid", role: "img", "aria-label": t("heatSummary", activeDays, HEATMAP_WEEKS) }, cells),
    h("figcaption", {}, h("span", { text: t("heatSummary", activeDays, HEATMAP_WEEKS) }),
      h("span", { class: "heat-legend", "aria-hidden": "true" }, t("less"), [0, 1, 2, 3, 4].map(l => h("span", { class: `heat-cell lvl-${l}` })), t("more"))));
}

function renderMastery(state, now) {
  const { cards, topics } = getDeck();
  return h("ul", { class: "mastery-list" }, SECTIONS.map(section => {
    const sectionTopics = topics.filter(topic => topic.sectionHash === section.hash);
    const learned = sectionTopics.filter(topic => topic.track in state.learned).length;
    const stats = cardStats(cards.filter(card => card.ctx.sectionHash === section.hash), state, now);
    const pct = sectionTopics.length ? Math.round((learned / sectionTopics.length) * 100) : 0;
    const cardPct = stats.total ? Math.round((stats.seen / stats.total) * 100) : 0;
    return h("li", {},
      h("button", { type: "button", class: "mastery-row", onclick: () => openTopic(section.hash, null) },
        h("span", { class: "mastery-name", text: section.name }),
        h("span", { class: "mastery-meta", text: t("masteryMeta", learned, sectionTopics.length, stats.seen, stats.total) }),
        h("span", { class: "mastery-bars", "aria-hidden": "true" },
          h("span", { class: "progress" }, h("span", { class: "progress-fill", style: `width:${pct}%` })),
          h("span", { class: "progress thin" }, h("span", { class: "progress-fill alt", style: `width:${cardPct}%` })))));
  }));
}

function topicLinkList(items, empty) {
  if (!items.length) return h("p", { class: "empty-note", text: empty });
  return h("ul", { class: "link-list" }, items.map(({ ctx, label, meta }) => h("li", {},
    h("button", { type: "button", class: "link-btn", text: label, onclick: () => openTopic(ctx.sectionHash, ctx.track) }),
    meta ? h("span", { class: "list-meta", text: meta }) : null)));
}

function renderWeakSpots(state, onStart) {
  const { questions, topics } = getDeck();
  const missed = questions.filter(q => q.id in state.wrong);
  const byTopic = new Map();
  for (const q of missed) {
    const key = q.ctx.track ?? `summary:${q.ctx.sectionHash}`;
    const entry = byTopic.get(key) ?? { ctx: q.ctx, label: q.ctx.topicTitle || `${q.ctx.sectionName} · ${t("summarySource")}`, misses: 0 };
    byTopic.set(key, { ...entry, misses: entry.misses + state.wrong[q.id].count });
  }
  const weak = [...byTopic.values()].sort((a, b) => b.misses - a.misses).slice(0, LIST_LIMIT)
    .map(entry => ({ ...entry, meta: t("missCount", entry.misses) }));
  const marked = topics.filter(topic => topic.track in state.bookmarks).slice(0, LIST_LIMIT * 2)
    .map(ctx => ({ ctx, label: ctx.topicTitle, meta: ctx.sectionName }));
  return h("div", { class: "review-columns" },
    h("section", { class: "review-panel" }, h("h2", { text: t("weakTopics") }), topicLinkList(weak, t("emptyWrong")),
      missed.length ? h("button", { type: "button", class: "study-btn", text: t("drillWrong", missed.length), onclick: () => onStart({ mode: "quiz", scope: { type: "wrong" }, count: 20 }) }) : null),
    h("section", { class: "review-panel" }, h("h2", { text: t("bookmarkList") }), topicLinkList(marked, t("emptyBookmarks")),
      marked.length ? h("button", { type: "button", class: "study-btn", text: t("reviewBookmarks"), onclick: () => onStart({ mode: "cards", scope: { type: "bookmarked" }, count: 20 }) }) : null));
}

function renderBackup() {
  const status = h("p", { class: "backup-status", role: "status" });
  const fileInput = h("input", { type: "file", accept: "application/json,.json", hidden: true });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      importJson(await file.text());
      status.textContent = t("importOk");
    } catch (error) {
      console.warn("[study] Import failed", error);
      status.textContent = t("importFail", error.message);
    }
    fileInput.value = "";
  });
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportJson()], { type: "application/json" }));
    h("a", { href: url, download: `aws-saa-c03-progress-${dayKey(Date.now())}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return h("section", { class: "review-panel backup" },
    h("h2", { text: t("backup") }), h("p", { class: "empty-note", text: t("storageNote") }),
    h("div", { class: "hub-actions" },
      h("button", { type: "button", class: "study-chip", text: t("exportBtn"), onclick: download }),
      h("button", { type: "button", class: "study-chip", text: t("importBtn"), onclick: () => fileInput.click() }),
      h("button", { type: "button", class: "study-chip danger", text: t("resetBtn"), onclick: () => { if (confirm(t("resetConfirm"))) resetProgress(); } })),
    fileInput, status);
}

function renderNotes(state) {
  const { topics } = getDeck();
  const noted = topics.filter(topic => topic.track in state.notes).slice(0, LIST_LIMIT * 2);
  return h("section", { class: "review-panel" }, h("h2", { text: t("notesList") }),
    noted.length
      ? h("ul", { class: "link-list notes-list" }, noted.map(ctx => h("li", {},
        h("button", { type: "button", class: "link-btn", text: ctx.topicTitle, onclick: () => openTopic(ctx.sectionHash, ctx.track) }),
        h("span", { class: "list-meta note-preview", text: state.notes[ctx.track] }))))
      : h("p", { class: "empty-note", text: t("notesEmpty") }));
}

/** Reviewing before studying is frustrating — point newcomers to lesson 1 first. */
function newcomerCallout(state) {
  const first = getPath()[0];
  if (Object.keys(state.learned).length || !first) return null;
  return h("div", { class: "callout" },
    h("div", {}, h("strong", { text: t("reviewNewTitle") }), h("p", { text: t("reviewNewLead") })),
    h("button", { type: "button", class: "study-btn primary", text: t("startLesson", 1), onclick: () => openTopic(first.hash, first.track) }));
}

export function renderReviewHub(root, state, onStart) {
  const now = Date.now();
  root.replaceChildren(...[
    h("header", { class: "review-head" }, h("h1", { text: t("reviewTitle") }), h("p", { text: t("reviewLead") })),
    newcomerCallout(state),
    renderStats(state, now),
    h("div", { class: "review-columns" }, examPanel(state, onStart), renderNotes(state)),
    h("div", { class: "review-columns wide" },
      h("section", { class: "review-panel" }, h("h2", { text: t("builderTitle") }), renderBuilder(state, onStart)),
      h("section", { class: "review-panel" }, h("h2", { text: t("heatTitle") }), renderHeatmap(state, now))),
    renderWeakSpots(state, onStart),
    h("section", { class: "review-panel" }, h("h2", { text: t("masteryTitle") }), renderMastery(state, now)),
    renderBackup()].filter(Boolean));
}

