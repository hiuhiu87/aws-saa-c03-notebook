import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGES, buildPath, nextLesson, lessonAfter, stageSummary, learnedToday, readingMinutes } from "../public/assets/learning-path.mjs";

const section = (hash, n) => ({ hash, name: hash.toUpperCase(), topics: Array.from({ length: n }, (_, i) => ({ track: `${hash}-${i + 1}`, title: `T${i + 1}`, words: 360 })) });
const sections = [section("ec2", 2), section("iam", 2), section("alb", 1), section("mystery", 1)];

test("every handbook section belongs to exactly one stage", () => {
  const all = STAGES.flatMap(stage => stage.sections);
  assert.equal(all.length, 22);
  assert.equal(new Set(all).size, 22);
});

test("buildPath orders lessons by stage, numbers them and appends unknown sections", () => {
  const path = buildPath(sections);
  assert.deepEqual(path.map(l => l.track), ["iam-1", "iam-2", "ec2-1", "ec2-2", "alb-1", "mystery-1"]);
  assert.deepEqual(path.map(l => l.number), [1, 2, 3, 4, 5, 6]);
  assert.equal(path[0].stage, "foundation");
  assert.equal(path[4].stage, "scale");
  assert.equal(path[5].stage, STAGES.at(-1).id);
  assert.equal(path[0].minutes, 3);
});

test("nextLesson returns the first unlearned lesson, null when done", () => {
  const path = buildPath(sections);
  assert.equal(nextLesson(path, {}).track, "iam-1");
  assert.equal(nextLesson(path, { "iam-1": 1, "ec2-1": 1 }).track, "iam-2");
  const all = Object.fromEntries(path.map(l => [l.track, 1]));
  assert.equal(nextLesson(path, all), null);
});

test("lessonAfter follows path order across sections", () => {
  const path = buildPath(sections);
  assert.equal(lessonAfter(path, "iam-2").track, "ec2-1");
  assert.equal(lessonAfter(path, "mystery-1"), null);
  assert.equal(lessonAfter(path, "nope"), null);
});

test("stageSummary marks done, current and todo stages", () => {
  const path = buildPath(sections);
  const learned = { "iam-1": 1, "iam-2": 1, "ec2-1": 1, "ec2-2": 1 };
  const [foundation, scale, storage] = stageSummary(path, learned);
  assert.equal(foundation.status, "done");
  assert.equal(foundation.learned, 4);
  assert.equal(scale.status, "current");
  assert.equal(storage.status, "todo");
});

test("learnedToday counts only today's lessons", () => {
  const now = new Date(2026, 11, 7, 15).getTime();
  const learned = { a: new Date(2026, 11, 7, 1).getTime(), b: new Date(2026, 11, 6, 23).getTime(), c: now };
  assert.equal(learnedToday(learned, now), 2);
});

test("readingMinutes is at least one minute", () => {
  assert.equal(readingMinutes(10), 1);
  assert.equal(readingMinutes(1100), 10);
});
