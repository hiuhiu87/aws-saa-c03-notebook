// Builds the learning path from the rendered handbook (titles, reading time) once per page load.
import { SECTIONS } from "./catalog.mjs";
import { buildPath, lessonAfter } from "./learning-path.mjs";
import { getState, update } from "./study-store.mjs";
import { toggleLearned } from "./study-state.mjs";
import { openTopic, REVIEW_HASH } from "./study-nav.mjs";
import { topicElement } from "./dom.mjs";

let cache = null;

const countWords = el => (el?.textContent.match(/\S+/g) ?? []).length;

function readSections() {
  return SECTIONS.map(section => {
    const sectionEl = document.getElementById(section.el);
    const topics = [...(sectionEl?.querySelectorAll(".content details.topic[data-track]") ?? [])].map(topicEl => ({
      track: topicEl.dataset.track,
      title: topicEl.querySelector(":scope > summary .t-title")?.textContent.trim() || topicEl.dataset.track,
      words: countWords(topicEl.querySelector(":scope > .body")),
    }));
    return { hash: section.hash, name: section.name, topics };
  });
}

export function getPath() {
  cache ??= buildPath(readSections());
  return cache;
}

export const lessonFor = track => getPath().find(lesson => lesson.track === track) ?? null;
export const nextAfter = track => lessonAfter(getPath(), track);
export const sectionLessons = hash => getPath().filter(lesson => lesson.hash === hash);

/** Marks a lesson learned (if needed), folds it away and opens the next lesson in the path. */
export function completeLesson(track) {
  if (!(track in getState().learned)) update(s => toggleLearned(s, track, Date.now()));
  const current = topicElement(track);
  if (current) current.open = false;
  const next = nextAfter(track);
  if (next) openTopic(next.hash, next.track);
  else location.hash = REVIEW_HASH;
}
