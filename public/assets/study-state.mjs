// Study-progress state: schema, validation and immutable updates. Pure; no DOM/localStorage.
export const STATE_VERSION = 1;
const MAX_HISTORY = 50;
const MAX_EXAM_HISTORY = 20;
export const MAX_NOTE_CHARS = 5000;
const DAY_MS = 86_400_000;
/** Days between re-reading a learned lesson: 1 → 3 → 7 → 21 → 60, then it is considered solid. */
export const REVISIT_DAYS = Object.freeze([1, 3, 7, 21, 60]);

export function emptyState() {
  return {
    version: STATE_VERSION, learned: {}, bookmarks: {}, cards: {}, wrong: {}, quizHistory: [], activity: {}, last: null,
    notes: {}, revisits: {}, examHistory: [],
  };
}

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isFiniteNumber = value => typeof value === "number" && Number.isFinite(value);

const pickEntries = (raw, isValid) =>
  isObject(raw) ? Object.fromEntries(Object.entries(raw).filter(([key, value]) => key && isValid(value))) : {};

const isCardState = v => isObject(v) && ["reps", "lapses", "ease", "interval", "due"].every(k => isFiniteNumber(v[k]));
const isWrongEntry = v => isObject(v) && isFiniteNumber(v.count) && v.count > 0 && isFiniteNumber(v.ts);
const isHistoryEntry = v => isObject(v) && isFiniteNumber(v.ts) && isFiniteNumber(v.total) && isFiniteNumber(v.correct);
const isRevisit = v => isObject(v) && Number.isInteger(v.step) && v.step >= 0 && v.step < REVISIT_DAYS.length && isFiniteNumber(v.due);
const isDomainScore = v => isObject(v) && isFiniteNumber(v.correct) && isFiniteNumber(v.total);
const isExamEntry = v => isHistoryEntry(v) && isFiniteNumber(v.score) && isObject(v.domains) && Object.values(v.domains).every(isDomainScore);
const isLast = v => isObject(v) && typeof v.hash === "string" && isFiniteNumber(v.ts);

/** Accepts anything (e.g. parsed JSON) and returns a valid state, dropping malformed entries. */
export function sanitizeState(raw) {
  if (!isObject(raw)) return emptyState();
  return {
    version: STATE_VERSION,
    learned: pickEntries(raw.learned, isFiniteNumber),
    bookmarks: pickEntries(raw.bookmarks, isFiniteNumber),
    cards: pickEntries(raw.cards, isCardState),
    wrong: pickEntries(raw.wrong, isWrongEntry),
    quizHistory: Array.isArray(raw.quizHistory) ? raw.quizHistory.filter(isHistoryEntry).slice(-MAX_HISTORY) : [],
    activity: pickEntries(raw.activity, v => isFiniteNumber(v) && v > 0),
    last: isLast(raw.last) ? { hash: raw.last.hash, track: typeof raw.last.track === "string" ? raw.last.track : null, ts: raw.last.ts } : null,
    notes: pickEntries(raw.notes, v => typeof v === "string" && v.trim() && v.length <= MAX_NOTE_CHARS),
    revisits: pickEntries(raw.revisits, isRevisit),
    examHistory: Array.isArray(raw.examHistory) ? raw.examHistory.filter(isExamEntry).slice(-MAX_EXAM_HISTORY) : [],
  };
}

/** Local calendar day, e.g. "2026-12-07". */
export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const bumpActivity = (state, now) => {
  const key = dayKey(now);
  return { ...state, activity: { ...state.activity, [key]: (state.activity[key] ?? 0) + 1 } };
};

const toggleEntry = (map, key, now) => {
  if (key in map) {
    const { [key]: _removed, ...rest } = map;
    return rest;
  }
  return { ...map, [key]: now };
};

/** Learning a lesson also schedules its first re-read; un-learning drops the schedule. */
export function toggleLearned(state, track, now) {
  const learned = toggleEntry(state.learned, track, now);
  if (!(track in learned)) {
    const { [track]: _dropped, ...revisits } = state.revisits;
    return { ...state, learned, revisits };
  }
  return bumpActivity({ ...state, learned, revisits: { ...state.revisits, [track]: { step: 0, due: now + REVISIT_DAYS[0] * DAY_MS } } }, now);
}

/** Lessons whose re-read is due, oldest first. */
export function dueRevisits(state, now) {
  return Object.entries(state.revisits)
    .filter(([track, r]) => track in state.learned && r.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([track]) => track);
}

/** Marks a re-read done and schedules the next one; after the last step the lesson leaves the schedule. */
export function completeRevisit(state, track, now) {
  const current = state.revisits[track];
  if (!current) return state;
  const step = current.step + 1;
  const { [track]: _done, ...rest } = state.revisits;
  const revisits = step < REVISIT_DAYS.length ? { ...rest, [track]: { step, due: now + REVISIT_DAYS[step] * DAY_MS } } : rest;
  return bumpActivity({ ...state, revisits }, now);
}

/** Stores a trimmed personal note (empty text deletes it). */
export function setNote(state, track, text) {
  const value = String(text ?? "").slice(0, MAX_NOTE_CHARS);
  const { [track]: _old, ...rest } = state.notes;
  return { ...state, notes: value.trim() ? { ...rest, [track]: value } : rest };
}

export const recordExam = (state, { total, correct, score, domains, now }) =>
  bumpActivity({ ...state, examHistory: [...state.examHistory, { ts: now, total, correct, score, domains }].slice(-MAX_EXAM_HISTORY) }, now);

export const toggleBookmark = (state, track, now) => ({ ...state, bookmarks: toggleEntry(state.bookmarks, track, now) });

export const recordCard = (state, cardId, cardState, now) =>
  bumpActivity({ ...state, cards: { ...state.cards, [cardId]: cardState } }, now);

/** Wrong answers accumulate a count; a correct answer later reduces it until it disappears. */
export function recordAnswer(state, questionId, isCorrect, now) {
  const prev = state.wrong[questionId];
  let wrong = state.wrong;
  if (!isCorrect) wrong = { ...wrong, [questionId]: { count: (prev?.count ?? 0) + 1, ts: now } };
  else if (prev && prev.count > 1) wrong = { ...wrong, [questionId]: { ...prev, count: prev.count - 1 } };
  else if (prev) {
    const { [questionId]: _removed, ...rest } = wrong;
    wrong = rest;
  }
  return bumpActivity({ ...state, wrong }, now);
}

export const recordQuiz = (state, { total, correct, now }) =>
  ({ ...state, quizHistory: [...state.quizHistory, { ts: now, total, correct }].slice(-MAX_HISTORY) });

export const setLast = (state, { hash, track = null, now }) => ({ ...state, last: { hash, track, ts: now } });

/** Consecutive active days ending today (or yesterday, so the streak survives until tonight). */
export function streak(activity, now) {
  let cursor = activity[dayKey(now)] ? now : now - DAY_MS;
  let days = 0;
  while (activity[dayKey(cursor)]) {
    days += 1;
    cursor -= DAY_MS;
  }
  return days;
}

/** Accuracy (0..1) across the most recent quiz sessions, or null when there is none. */
export function recentAccuracy(history, sessions = 10) {
  const recent = history.slice(-sessions);
  const total = recent.reduce((sum, h) => sum + h.total, 0);
  return total ? recent.reduce((sum, h) => sum + h.correct, 0) / total : null;
}
