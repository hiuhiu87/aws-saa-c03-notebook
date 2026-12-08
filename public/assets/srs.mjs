// Spaced-repetition scheduling (simplified SM-2). Pure functions only.
export const GRADES = Object.freeze({ AGAIN: 0, HARD: 1, GOOD: 2, EASY: 3 });
export const MASTERED_DAYS = 21;

const DAY_MS = 86_400_000;
const RELEARN_MS = 10 * 60 * 1000;
const START_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 3.0;
const MAX_INTERVAL_DAYS = 365;

const clampEase = ease => Math.min(MAX_EASE, Math.max(MIN_EASE, ease));

export function newCardState() {
  return { reps: 0, lapses: 0, ease: START_EASE, interval: 0, due: 0 };
}

/** Days until the next review for a grade; 0 means "relearn in a few minutes". */
export function nextInterval(state, grade) {
  const { reps, interval, ease } = state ?? newCardState();
  let days;
  switch (grade) {
    case GRADES.AGAIN: return 0;
    case GRADES.HARD: days = reps === 0 ? 1 : Math.max(1, Math.round(interval * 1.2)); break;
    case GRADES.GOOD: days = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, Math.round(interval * ease)); break;
    case GRADES.EASY: days = reps === 0 ? 4 : Math.max(interval + 1, Math.round(interval * ease * 1.3)); break;
    default: throw new RangeError(`Unknown grade: ${grade}`);
  }
  return Math.min(MAX_INTERVAL_DAYS, days);
}

export function rate(state, grade, now) {
  const current = state ?? newCardState();
  const interval = nextInterval(current, grade);
  if (grade === GRADES.AGAIN) {
    return { reps: 0, lapses: current.lapses + 1, ease: clampEase(current.ease - 0.2), interval: 0, due: now + RELEARN_MS };
  }
  const easeDelta = grade === GRADES.HARD ? -0.15 : grade === GRADES.EASY ? 0.15 : 0;
  return { reps: current.reps + 1, lapses: current.lapses, ease: clampEase(current.ease + easeDelta), interval, due: now + interval * DAY_MS };
}

export const isDue = (state, now) => Boolean(state) && state.due <= now;
export const isMastered = state => Boolean(state) && state.interval >= MASTERED_DAYS;

/** Compact interval label such as "10m", "3d", "2mo". */
export function formatInterval(days) {
  if (days <= 0) return "10m";
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${Math.round(days / 365)}y`;
}
