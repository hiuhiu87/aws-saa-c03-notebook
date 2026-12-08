import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENARIOS, EXAM_DOMAINS, SECTION_EXAM_DOMAIN, scenarioQuestions, examDomainOf } from "../public/assets/scenario-bank.mjs";
import { domainQuotas, buildExam, scaledScore, scoreExam, formatClock, EXAM_QUESTIONS, PASS_SCORE } from "../public/assets/exam-core.mjs";
import { buildOptions } from "../public/assets/deck-core.mjs";

const SECTION_HASHES = Object.keys(SECTION_EXAM_DOMAIN);
const sections = SECTION_HASHES.map(hash => ({ hash, name: hash.toUpperCase(), domain: "x" }));
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

test("scenario bank is well formed and bilingual", () => {
  assert.ok(SCENARIOS.length >= 80, `only ${SCENARIOS.length} scenarios`);
  const ids = new Set();
  for (const item of SCENARIOS) {
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
    assert.ok(item.domain in EXAM_DOMAINS, `${item.id} domain`);
    assert.ok(SECTION_HASHES.includes(item.section), `${item.id} section`);
    for (const language of ["vi", "en"]) {
      const text = item[language];
      assert.equal(text.o.length, 4, `${item.id}/${language} needs 4 options`);
      assert.equal(new Set(text.o).size, 4, `${item.id}/${language} options must differ`);
      assert.ok(item.answer >= 0 && item.answer < 4);
      assert.ok(text.q.length > 20 && text.why.length > 20, `${item.id}/${language} text`);
    }
  }
});

test("every section and every exam domain has scenarios", () => {
  for (const hash of SECTION_HASHES) assert.ok(SCENARIOS.some(s => s.section === hash), hash);
  for (const domain of Object.keys(EXAM_DOMAINS)) assert.ok(SCENARIOS.filter(s => s.domain === domain).length >= 10, domain);
});

test("answer positions are spread out, not always the same letter", () => {
  const counts = [0, 0, 0, 0];
  SCENARIOS.forEach(s => { counts[s.answer] += 1; });
  for (const c of counts) assert.ok(c >= SCENARIOS.length * 0.15, `answer spread ${counts}`);
});

test("scenarioQuestions maps to the quiz question shape", () => {
  const questions = scenarioQuestions("vi", sections, "Tình huống");
  assert.equal(questions.length, SCENARIOS.length);
  const q = questions[0];
  assert.equal(q.kind, "exam");
  assert.equal(q.pool.length, 3);
  assert.ok(!q.pool.includes(q.answer));
  assert.equal(q.explain[0].key, q.answer);
  assert.equal(q.ctx.topicTitle, "Tình huống");
  const options = buildOptions(q, seeded());
  assert.equal(options.length, 4);
  assert.ok(options.includes(q.answer));
});

test("scenarioQuestions skips sections that are not in the catalog", () => {
  assert.equal(scenarioQuestions("en", [sections[0]]).length, SCENARIOS.filter(s => s.section === sections[0].hash).length);
});

test("domain quotas follow exam weights and sum to the total", () => {
  const quotas = domainQuotas(65);
  assert.equal(Object.values(quotas).reduce((a, b) => a + b, 0), 65);
  assert.deepEqual(quotas, { secure: 19, resilient: 17, performance: 16, cost: 13 });
});

const generated = (n, sectionHash, kind = "key") => Array.from({ length: n }, (_, i) => ({
  id: `g-${sectionHash}-${kind}-${i}`, kind, answer: "a", pool: ["b", "c"], ctx: { sectionHash, sectionName: sectionHash },
}));

test("buildExam picks 65 unique questions, bank first, near the domain weights", () => {
  const bank = scenarioQuestions("en", sections);
  const pool = [...bank, ...generated(40, "iam"), ...generated(40, "ec2", "column"), ...generated(5, "otherservices", "need")];
  const exam = buildExam(pool, { rng: seeded(7) });
  assert.equal(exam.length, EXAM_QUESTIONS);
  assert.equal(new Set(exam.map(q => q.id)).size, EXAM_QUESTIONS);
  const perDomain = d => exam.filter(q => examDomainOf(q) === d).length;
  assert.equal(perDomain("secure"), 19);
  assert.equal(perDomain("cost"), 13);
  assert.ok(exam.filter(q => q.kind === "exam").length >= 60);
});

test("buildExam tops up from other domains when one runs short", () => {
  const exam = buildExam(generated(100, "iam"), { rng: seeded(3) });
  assert.equal(exam.length, 65);
});

test("buildExam returns what exists when the pool is small", () => {
  assert.equal(buildExam(generated(10, "ec2")).length, 10);
});

test("scaled score is 100–1000 and the pass mark is 720", () => {
  assert.equal(scaledScore(0, 65), 100);
  assert.equal(scaledScore(65, 65), 1000);
  assert.equal(scaledScore(0, 0), 100);
  assert.equal(PASS_SCORE, 720);
  assert.ok(scaledScore(45, 65) >= 720);
  assert.ok(scaledScore(44, 65) < 720);
});

test("scoreExam breaks results down by domain and lists weak sections", () => {
  const items = [...generated(2, "iam"), ...generated(3, "ec2")];
  const answers = { [items[0].id]: "a", [items[2].id]: "b", [items[3].id]: "a" };
  const result = scoreExam(items, answers);
  assert.equal(result.correct, 2);
  assert.deepEqual(result.domains.secure, { correct: 1, total: 2 });
  assert.deepEqual(result.domains.performance, { correct: 1, total: 3 });
  assert.deepEqual(result.weakSections.map(s => [s.sectionHash, s.count]), [["ec2", 2], ["iam", 1]]);
  assert.equal(result.passed, false);
});

test("formatClock renders countdowns", () => {
  assert.equal(formatClock(130 * 60 * 1000), "2:10:00");
  assert.equal(formatClock(65_000), "1:05");
  assert.equal(formatClock(-5), "0:00");
});
