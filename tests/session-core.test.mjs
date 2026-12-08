import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesScope, selectCards, selectQuestions, cardStats, weightedOrder } from "../public/assets/session-core.mjs";
import { emptyState } from "../public/assets/study-state.mjs";

const NOW = 1_000_000;
const ctxA = { sectionHash: "iam", domain: "security", track: "T1" };
const ctxB = { sectionHash: "s3", domain: "storage", track: "T2" };
const card = (id, ctx) => ({ id, ctx });
const cardState = (due, interval = 1) => ({ reps: 1, lapses: 0, ease: 2.5, interval, due });
const identityRng = () => 0.999;

test("matchesScope handles every scope type", () => {
  const state = { ...emptyState(), bookmarks: { T1: 1 }, learned: { T2: 1 } };
  assert.ok(matchesScope(ctxA, { type: "all" }, state));
  assert.ok(matchesScope(ctxA, { type: "domain", id: "security" }, state));
  assert.ok(!matchesScope(ctxB, { type: "domain", id: "security" }, state));
  assert.ok(matchesScope(ctxB, { type: "section", hash: "s3" }, state));
  assert.ok(matchesScope(ctxA, { type: "topic", track: "T1" }, state));
  assert.ok(matchesScope(ctxA, { type: "bookmarked" }, state));
  assert.ok(matchesScope(ctxB, { type: "learned" }, state));
  assert.ok(!matchesScope({ ...ctxA, track: null }, { type: "bookmarked" }, state));
  assert.ok(!matchesScope(ctxA, { type: "nope" }, state));
});

test("selectCards puts due cards (oldest first) before new ones", () => {
  const cards = [card("new1", ctxA), card("due2", ctxA), card("due1", ctxA), card("future", ctxA)];
  const state = { ...emptyState(), cards: { due1: cardState(NOW - 10), due2: cardState(NOW - 5), future: cardState(NOW + 99) } };
  const { items, ahead } = selectCards(cards, state, { scope: { type: "all" } }, NOW, identityRng);
  assert.deepEqual(items.map(c => c.id), ["due1", "due2", "new1"]);
  assert.equal(ahead, false);
});

test("selectCards dueOnly returns only due cards", () => {
  const cards = [card("new1", ctxA), card("due1", ctxA)];
  const state = { ...emptyState(), cards: { due1: cardState(NOW - 1) } };
  assert.deepEqual(selectCards(cards, state, { scope: { type: "all" }, dueOnly: true }, NOW).items.map(c => c.id), ["due1"]);
});

test("selectCards practices ahead when nothing is due or new", () => {
  const cards = [card("a", ctxA), card("b", ctxA)];
  const state = { ...emptyState(), cards: { a: cardState(NOW + 50), b: cardState(NOW + 10) } };
  const { items, ahead } = selectCards(cards, state, { scope: { type: "all" } }, NOW);
  assert.deepEqual(items.map(c => c.id), ["b", "a"]);
  assert.equal(ahead, true);
});

test("selectCards respects scope and count", () => {
  const cards = [card("a", ctxA), card("b", ctxB), card("c", ctxA)];
  const { items } = selectCards(cards, emptyState(), { scope: { type: "section", hash: "iam" }, count: 1 }, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].ctx.sectionHash, "iam");
});

test("selectQuestions wrong scope orders by miss count", () => {
  const questions = [card("q1", ctxA), card("q2", ctxA), card("q3", ctxB)];
  const state = { ...emptyState(), wrong: { q1: { count: 1, ts: 1 }, q3: { count: 4, ts: 1 } } };
  assert.deepEqual(selectQuestions(questions, state, { scope: { type: "wrong" } }).map(q => q.id), ["q3", "q1"]);
});

test("selectQuestions replays explicit ids", () => {
  const questions = [card("q1", ctxA), card("q2", ctxA), card("q3", ctxB)];
  const ids = selectQuestions(questions, emptyState(), { scope: { type: "all" }, ids: ["q3", "q1"] }).map(q => q.id).sort();
  assert.deepEqual(ids, ["q1", "q3"]);
});

test("cardStats counts seen, due and mastered", () => {
  const cards = [card("a", ctxA), card("b", ctxA), card("c", ctxA)];
  const state = { ...emptyState(), cards: { a: cardState(NOW - 1), b: cardState(NOW + 1, 30) } };
  assert.deepEqual(cardStats(cards, state, NOW), { total: 3, seen: 2, due: 1, mastered: 1 });
});

test("weightedOrder is a permutation that favours heavier items", () => {
  const items = Array.from({ length: 200 }, (_, i) => ({ id: i, heavy: i < 100 }));
  let seed = 5;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ordered = weightedOrder(items, it => (it.heavy ? 3 : 1), rng);
  assert.equal(new Set(ordered.map(it => it.id)).size, 200);
  const heavyInFirstHalf = ordered.slice(0, 100).filter(it => it.heavy).length;
  assert.ok(heavyInFirstHalf > 60, `expected heavy items first, got ${heavyInFirstHalf}`);
});
