// Chooses which flashcards / questions go into a review session. Pure; rng and clock are injected.
import { isDue, isMastered } from "./srs.mjs";
import { shuffle } from "./deck-core.mjs";

export const DEFAULT_COUNT = 20;
/** Scenario-style questions resemble the real exam, so they are drawn more often than plain recall. */
export const KIND_WEIGHTS = Object.freeze({ exam: 10, scenario: 8, need: 8, column: 5, key: 1 });

/** Weighted random order without replacement (Efraimidis–Spirakis). */
export function weightedOrder(items, weightOf, rng = Math.random) {
  return items
    .map(item => ({ item, score: Math.log(Math.max(rng(), Number.EPSILON)) / Math.max(weightOf(item), Number.EPSILON) }))
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item);
}

/** scope: {type:"all"|"domain"|"section"|"topic"|"bookmarked"|"learned"|"wrong", id?, hash?, track?} */
export function matchesScope(ctx, scope, state) {
  switch (scope?.type) {
    case "all": return true;
    case "domain": return ctx.domain === scope.id;
    case "section": return ctx.sectionHash === scope.hash;
    case "topic": return ctx.track === scope.track;
    case "bookmarked": return Boolean(ctx.track) && ctx.track in state.bookmarks;
    case "learned": return Boolean(ctx.track) && ctx.track in state.learned;
    default: return false;
  }
}

/** Due cards first (oldest first), then unseen cards; if neither exists, "practice ahead" on the soonest. */
export function selectCards(cards, state, { scope, count = DEFAULT_COUNT, dueOnly = false }, now, rng = Math.random) {
  const pool = cards.filter(card => matchesScope(card.ctx, scope, state));
  const dueAt = card => state.cards[card.id]?.due ?? Infinity;
  const due = pool.filter(card => isDue(state.cards[card.id], now)).sort((a, b) => dueAt(a) - dueAt(b));
  if (dueOnly) return { items: due.slice(0, count), ahead: false };
  const fresh = shuffle(pool.filter(card => !state.cards[card.id]), rng);
  const picked = [...due, ...fresh].slice(0, count);
  if (picked.length) return { items: picked, ahead: false };
  const ahead = [...pool].sort((a, b) => dueAt(a) - dueAt(b)).slice(0, count);
  return { items: ahead, ahead: ahead.length > 0 };
}

/** Random questions in scope. "wrong" scope = most-missed first; explicit ids replay a set. */
export function selectQuestions(questions, state, { scope, count = DEFAULT_COUNT, ids = null }, rng = Math.random) {
  if (ids) {
    const wanted = new Set(ids);
    return shuffle(questions.filter(q => wanted.has(q.id)), rng);
  }
  if (scope?.type === "wrong") {
    return questions
      .filter(q => q.id in state.wrong)
      .sort((a, b) => state.wrong[b.id].count - state.wrong[a.id].count)
      .slice(0, count);
  }
  const pool = questions.filter(q => matchesScope(q.ctx, scope, state));
  return weightedOrder(pool, q => KIND_WEIGHTS[q.kind] ?? 1, rng).slice(0, count);
}

export function cardStats(cards, state, now) {
  let seen = 0;
  let due = 0;
  let mastered = 0;
  for (const card of cards) {
    const cardState = state.cards[card.id];
    if (!cardState) continue;
    seen += 1;
    if (isDue(cardState, now)) due += 1;
    if (isMastered(cardState)) mastered += 1;
  }
  return { total: cards.length, seen, due, mastered };
}
