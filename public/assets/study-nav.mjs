// Cross-module navigation helpers for study features (avoids import cycles).
import { topicElement, prefersReducedMotion } from "./dom.mjs";

export const REVIEW_HASH = "#/review";
let pendingRequest = null;

/** Opens the review page and asks it to start a session ({ mode, scope, count, dueOnly }). */
export function requestReview(request) {
  pendingRequest = request;
  if (location.hash === REVIEW_HASH) document.dispatchEvent(new CustomEvent("study:review-request"));
  else location.hash = REVIEW_HASH;
}

export function takeReviewRequest() {
  const request = pendingRequest;
  pendingRequest = null;
  return request;
}

/** Navigates to a section and, when given, expands and scrolls to one topic. */
export function openTopic(sectionHash, track) {
  const reveal = () => {
    const topic = track ? topicElement(track) : null;
    if (!topic) return;
    topic.open = true;
    requestAnimationFrame(() => topic.querySelector(":scope > summary")
      .scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" }));
  };
  const target = `#/${sectionHash}`;
  if (location.hash === target) {
    reveal();
    return;
  }
  window.addEventListener("hashchange", () => requestAnimationFrame(reveal), { once: true });
  location.hash = target;
}
