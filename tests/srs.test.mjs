import { test } from "node:test";
import assert from "node:assert/strict";
import { GRADES, newCardState, nextInterval, rate, isDue, isMastered, formatInterval, MASTERED_DAYS } from "../public/assets/srs.mjs";

const NOW = Date.UTC(2026, 11, 7, 9);
const DAY = 86_400_000;

test("new card rated Good is due tomorrow", () => {
  const next = rate(null, GRADES.GOOD, NOW);
  assert.equal(next.interval, 1);
  assert.equal(next.reps, 1);
  assert.equal(next.due, NOW + DAY);
});

test("Again schedules a relearn in minutes and records a lapse", () => {
  const learned = { ...newCardState(), reps: 3, interval: 10 };
  const next = rate(learned, GRADES.AGAIN, NOW);
  assert.equal(next.reps, 0);
  assert.equal(next.lapses, 1);
  assert.equal(next.interval, 0);
  assert.ok(next.due > NOW && next.due < NOW + DAY);
  assert.ok(next.ease < learned.ease);
});

test("Good grows interval: 1 → 3 → interval × ease", () => {
  let state = rate(null, GRADES.GOOD, NOW);
  state = rate(state, GRADES.GOOD, NOW);
  assert.equal(state.interval, 3);
  state = rate(state, GRADES.GOOD, NOW);
  assert.equal(state.interval, Math.round(3 * 2.5));
});

test("Easy beats Good, Hard is shortest of the passing grades", () => {
  const state = { ...newCardState(), reps: 2, interval: 6 };
  const hard = nextInterval(state, GRADES.HARD);
  const good = nextInterval(state, GRADES.GOOD);
  const easy = nextInterval(state, GRADES.EASY);
  assert.ok(hard < good && good < easy);
});

test("ease is clamped to its bounds", () => {
  let state = newCardState();
  for (let i = 0; i < 20; i += 1) state = rate(state, GRADES.AGAIN, NOW);
  assert.equal(state.ease, 1.3);
  for (let i = 0; i < 20; i += 1) state = rate(state, GRADES.EASY, NOW);
  assert.equal(state.ease, 3);
  assert.ok(state.interval <= 365);
});

test("rate does not mutate the input state", () => {
  const state = Object.freeze({ ...newCardState(), reps: 1, interval: 1 });
  rate(state, GRADES.GOOD, NOW);
  assert.equal(state.interval, 1);
});

test("unknown grade throws", () => {
  assert.throws(() => nextInterval(newCardState(), 9), RangeError);
});

test("isDue / isMastered / formatInterval", () => {
  assert.equal(isDue(null, NOW), false);
  assert.equal(isDue({ due: NOW - 1 }, NOW), true);
  assert.equal(isMastered({ interval: MASTERED_DAYS }), true);
  assert.equal(isMastered({ interval: 3 }), false);
  assert.deepEqual([0, 3, 60, 400].map(formatInterval), ["10m", "3d", "2mo", "1y"]);
});
