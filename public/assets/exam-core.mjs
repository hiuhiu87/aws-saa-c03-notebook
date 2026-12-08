// Mock exam: building a 65-question paper weighted like SAA-C03, and scoring it. Pure.
import { EXAM_DOMAINS, examDomainOf } from "./scenario-bank.mjs";
import { shuffle } from "./deck-core.mjs";

export const EXAM_QUESTIONS = 65;
export const EXAM_MINUTES = 130;
export const PASS_SCORE = 720;
export const MIN_SCORE = 100;
export const MAX_SCORE = 1000;
/** Generated recall questions ("key") are too easy for an exam paper, so they come last. */
const KIND_PRIORITY = { exam: 0, scenario: 1, need: 1, column: 2, key: 3 };

/** Questions per domain, summing exactly to total (largest remainder). */
export function domainQuotas(total = EXAM_QUESTIONS) {
  const raw = Object.entries(EXAM_DOMAINS).map(([domain, share]) => ({ domain, exact: share * total }));
  const quotas = Object.fromEntries(raw.map(r => [r.domain, Math.floor(r.exact)]));
  let left = total - Object.values(quotas).reduce((a, b) => a + b, 0);
  for (const r of [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
    if (left <= 0) break;
    quotas[r.domain] += 1;
    left -= 1;
  }
  return quotas;
}

const byPriority = (items, rng) => {
  const shuffled = shuffle(items, rng);
  return shuffled.sort((a, b) => (KIND_PRIORITY[a.kind] ?? 9) - (KIND_PRIORITY[b.kind] ?? 9));
};

/** Fills each domain's quota with its best questions, then tops up from whatever is left. */
export function buildExam(questions, { total = EXAM_QUESTIONS, rng = Math.random } = {}) {
  const quotas = domainQuotas(total);
  const picked = [];
  const used = new Set();
  for (const [domain, quota] of Object.entries(quotas)) {
    const pool = byPriority(questions.filter(q => examDomainOf(q) === domain), rng).slice(0, quota);
    pool.forEach(q => used.add(q.id));
    picked.push(...pool);
  }
  const rest = byPriority(questions.filter(q => !used.has(q.id)), rng).slice(0, Math.max(0, total - picked.length));
  return shuffle([...picked, ...rest], rng);
}

/** Linear estimate of the 100–1000 scaled score; AWS's real scaling is not public. */
export const scaledScore = (correct, total) =>
  total ? Math.round(MIN_SCORE + ((MAX_SCORE - MIN_SCORE) * correct) / total) : MIN_SCORE;

/** answers: { [questionId]: chosenOption }. Unanswered questions count as wrong. */
export function scoreExam(items, answers) {
  const domains = Object.fromEntries(Object.keys(EXAM_DOMAINS).map(d => [d, { correct: 0, total: 0 }]));
  const missedSections = new Map();
  let correct = 0;
  for (const q of items) {
    const isRight = answers[q.id] === q.answer;
    const bucket = domains[examDomainOf(q)];
    bucket.total += 1;
    if (isRight) { correct += 1; bucket.correct += 1; continue; }
    const key = q.ctx.sectionHash;
    missedSections.set(key, { sectionHash: key, sectionName: q.ctx.sectionName, count: (missedSections.get(key)?.count ?? 0) + 1 });
  }
  const score = scaledScore(correct, items.length);
  return {
    total: items.length, correct, score, passed: score >= PASS_SCORE, domains,
    weakSections: [...missedSections.values()].sort((a, b) => b.count - a.count),
  };
}

/** "mm:ss" (or "h:mm:ss") for the countdown. */
export function formatClock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const hh = Math.floor(seconds / 3600);
  const mm = Math.floor((seconds % 3600) / 60);
  const ss = String(seconds % 60).padStart(2, "0");
  return hh ? `${hh}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}
