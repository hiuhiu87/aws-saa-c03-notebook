import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyState, sanitizeState, toggleLearned, toggleBookmark, recordCard, recordAnswer,
  recordQuiz, setLast, streak, dayKey, recentAccuracy,
  dueRevisits, completeRevisit, setNote, recordExam, REVISIT_DAYS, MAX_NOTE_CHARS,
} from "../public/assets/study-state.mjs";

const NOW = new Date(2026, 11, 7, 10).getTime();
const DAY = 86_400_000;

test("sanitizeState returns an empty state for garbage", () => {
  for (const raw of [null, 42, "x", [], undefined]) assert.deepEqual(sanitizeState(raw), emptyState());
});

test("sanitizeState drops malformed entries but keeps valid ones", () => {
  const state = sanitizeState({
    learned: { a: 1, b: "no" },
    cards: { c1: { reps: 1, lapses: 0, ease: 2.5, interval: 1, due: 5 }, c2: { reps: 1 } },
    wrong: { q1: { count: 2, ts: 1 }, q2: { count: 0, ts: 1 } },
    quizHistory: [{ ts: 1, total: 10, correct: 7 }, { ts: "bad" }],
    activity: { "2026-12-07": 3, "2026-12-06": -1 },
    last: { hash: "iam", track: 5, ts: 1 },
  });
  assert.deepEqual(Object.keys(state.learned), ["a"]);
  assert.deepEqual(Object.keys(state.cards), ["c1"]);
  assert.deepEqual(Object.keys(state.wrong), ["q1"]);
  assert.equal(state.quizHistory.length, 1);
  assert.deepEqual(state.activity, { "2026-12-07": 3 });
  assert.deepEqual(state.last, { hash: "iam", track: null, ts: 1 });
});

test("toggleLearned adds then removes, without mutating, and logs activity", () => {
  const start = Object.freeze(emptyState());
  const on = toggleLearned(start, "T", NOW);
  assert.equal(on.learned.T, NOW);
  assert.equal(on.activity[dayKey(NOW)], 1);
  assert.deepEqual(start.learned, {});
  const off = toggleLearned(on, "T", NOW);
  assert.ok(!("T" in off.learned));
});

test("toggleBookmark toggles", () => {
  const on = toggleBookmark(emptyState(), "T", NOW);
  assert.ok("T" in on.bookmarks);
  assert.ok(!("T" in toggleBookmark(on, "T", NOW).bookmarks));
});

test("recordCard stores card state", () => {
  const state = recordCard(emptyState(), "c1", { reps: 1, lapses: 0, ease: 2.5, interval: 1, due: 9 }, NOW);
  assert.equal(state.cards.c1.interval, 1);
});

test("recordAnswer counts mistakes and forgives on correct answers", () => {
  let state = recordAnswer(emptyState(), "q", false, NOW);
  state = recordAnswer(state, "q", false, NOW);
  assert.equal(state.wrong.q.count, 2);
  state = recordAnswer(state, "q", true, NOW);
  assert.equal(state.wrong.q.count, 1);
  state = recordAnswer(state, "q", true, NOW);
  assert.ok(!("q" in state.wrong));
  assert.equal(state.activity[dayKey(NOW)], 4);
});

test("recordQuiz caps history at 50", () => {
  let state = emptyState();
  for (let i = 0; i < 60; i += 1) state = recordQuiz(state, { total: 10, correct: 5, now: i });
  assert.equal(state.quizHistory.length, 50);
  assert.equal(state.quizHistory.at(-1).ts, 59);
});

test("setLast records the position", () => {
  assert.deepEqual(setLast(emptyState(), { hash: "s3", track: "T", now: NOW }).last, { hash: "s3", track: "T", ts: NOW });
});

test("streak counts consecutive days and tolerates no activity yet today", () => {
  const act = { [dayKey(NOW - DAY)]: 1, [dayKey(NOW - 2 * DAY)]: 2, [dayKey(NOW - 4 * DAY)]: 1 };
  assert.equal(streak(act, NOW), 2);
  assert.equal(streak({ ...act, [dayKey(NOW)]: 1 }, NOW), 3);
  assert.equal(streak({ [dayKey(NOW - 3 * DAY)]: 1 }, NOW), 0);
});

test("recentAccuracy averages by question, null when empty", () => {
  assert.equal(recentAccuracy([]), null);
  assert.equal(recentAccuracy([{ total: 10, correct: 5 }, { total: 10, correct: 10 }]), 0.75);
});

test("learning a lesson schedules a re-read tomorrow; un-learning removes it", () => {
  const on = toggleLearned(emptyState(), "T", NOW);
  assert.deepEqual(on.revisits.T, { step: 0, due: NOW + DAY });
  assert.deepEqual(dueRevisits(on, NOW), []);
  assert.deepEqual(dueRevisits(on, NOW + DAY), ["T"]);
  assert.ok(!("T" in toggleLearned(on, "T", NOW).revisits));
});

test("completeRevisit walks the 1-3-7-21-60 day ladder then stops", () => {
  let state = toggleLearned(emptyState(), "T", NOW);
  for (let step = 1; step < REVISIT_DAYS.length; step += 1) {
    state = completeRevisit(state, "T", NOW);
    assert.equal(state.revisits.T.step, step);
    assert.equal(state.revisits.T.due, NOW + REVISIT_DAYS[step] * DAY);
  }
  state = completeRevisit(state, "T", NOW);
  assert.ok(!("T" in state.revisits));
  assert.equal(completeRevisit(state, "T", NOW), state);
});

test("setNote stores, caps and deletes notes", () => {
  const state = setNote(emptyState(), "T", "nhớ: SG stateful");
  assert.equal(state.notes.T, "nhớ: SG stateful");
  assert.ok(!("T" in setNote(state, "T", "   ").notes));
  assert.equal(setNote(emptyState(), "T", "x".repeat(MAX_NOTE_CHARS + 50)).notes.T.length, MAX_NOTE_CHARS);
});

test("recordExam keeps scores and sanitize keeps valid exam entries", () => {
  const domains = { secure: { correct: 10, total: 20 } };
  const state = recordExam(emptyState(), { total: 65, correct: 50, score: 792, domains, now: NOW });
  assert.equal(state.examHistory[0].score, 792);
  const clean = sanitizeState({ ...state, examHistory: [...state.examHistory, { ts: 1, total: 1, correct: 1 }] });
  assert.equal(clean.examHistory.length, 1);
});

test("sanitizeState validates notes and revisits", () => {
  const clean = sanitizeState({ notes: { a: "ok", b: "", c: 5 }, revisits: { a: { step: 1, due: 5 }, b: { step: 99, due: 5 } } });
  assert.deepEqual(clean.notes, { a: "ok" });
  assert.deepEqual(Object.keys(clean.revisits), ["a"]);
});
