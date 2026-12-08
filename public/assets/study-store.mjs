// localStorage-backed store for study progress. Shared by the VI and EN editions.
import { emptyState, sanitizeState } from "./study-state.mjs";

const STORAGE_KEY = "saa-c03-study-v1";
const listeners = new Set();
let state = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeState(JSON.parse(raw)) : emptyState();
  } catch (error) {
    console.warn("[study] Could not read saved progress; starting fresh.", error);
    return emptyState();
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("[study] Could not save progress (storage full or disabled).", error);
  }
}

export const getState = () => state;

/** Applies a pure updater `(state) => newState`, persists, then notifies subscribers. */
export function update(updater) {
  const next = updater(state);
  if (next === state) return;
  state = next;
  persist();
  for (const listener of listeners) listener(state);
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const exportJson = () => JSON.stringify({ app: "aws-saa-c03-notebook", exportedAt: new Date().toISOString(), state }, null, 2);

/** Throws a SyntaxError/TypeError with a readable message when the file is not a progress backup. */
export function importJson(text) {
  const parsed = JSON.parse(text);
  if (parsed?.app !== "aws-saa-c03-notebook" || typeof parsed.state !== "object") {
    throw new TypeError("Not an AWS SAA-C03 notebook backup file");
  }
  update(() => sanitizeState(parsed.state));
}

export const resetProgress = () => update(() => emptyState());

// Keep tabs (e.g. VI and EN side by side) in sync.
window.addEventListener("storage", event => {
  if (event.key !== STORAGE_KEY) return;
  state = load();
  for (const listener of listeners) listener(state);
});
