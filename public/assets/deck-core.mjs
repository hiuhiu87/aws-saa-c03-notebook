// Builds flashcards and multiple-choice questions from plain table/summary data.
// Pure and DOM-free so it can be unit tested in Node.
const MAX_FIELD_CHARS = 420;
const MIN_ROWS_FOR_QUIZ = 3;
const MIN_OPTIONS = 3;
const MIN_CELL_CHARS = 6;
const MIN_PROMPT_CHARS = 12;
const MAX_NAME_CHARS = 60;
const CRITERIA_RE = /^(tiêu chí|criteria|criterion|khía cạnh|aspect)(\s|$|:|\()/i;
const NEED_RE = /^(nhu cầu|yêu cầu|tình huống|kịch bản|demand|need|requirement|situation|scenario)/i;
const USE_RE = /(dùng khi|use case|when (to )?use|when used|suitable|phù hợp|best for|trường hợp sử dụng|used (to|for))/i;
export const MAX_CHOICES = 4;

export const cleanText = value => String(value ?? "").replace(/\s+/g, " ").trim();
const norm = value => cleanText(value).toLowerCase();
const clip = value => (value.length > MAX_FIELD_CHARS ? `${value.slice(0, MAX_FIELD_CHARS - 1)}…` : value);

/** FNV-1a 32-bit hash rendered in base 36; stable across sessions. */
export function hashText(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Keeps only rows that align with the header and have a non-empty key cell. */
export function normalizeTable({ headers = [], rows = [] }) {
  const cleanHeaders = headers.map(cleanText);
  const cleanRows = rows
    .map(row => row.map(cleanText))
    .filter(row => row.length === cleanHeaders.length && row[0]);
  return { headers: cleanHeaders, rows: cleanRows };
}

/** A "pair" links a key (row label / summary label) to descriptive fields. */
export function pairsFromTable(table) {
  const { headers, rows } = normalizeTable(table);
  if (headers.length < 2) return [];
  return rows
    .map(row => ({
      key: row[0],
      fields: row.slice(1).map((value, i) => ({ label: headers[i + 1], value: clip(value) })).filter(f => f.value),
    }))
    .filter(pair => pair.fields.length);
}

export function pairsFromSummary(items) {
  return items
    .map(({ label, text }) => ({ key: cleanText(label), fields: [{ label: "", value: clip(cleanText(text)) }] }))
    .filter(pair => pair.key && pair.fields[0].value);
}

export function cardsFromPairs(pairs, ctx, { hint = "", source = "table" } = {}) {
  return pairs.map(pair => ({
    id: `c${hashText(`${source}|${ctx.sectionHash}|${ctx.track ?? ""}|${pair.key}|${fieldsText(pair.fields)}`)}`,
    source, front: pair.key, hint, back: pair.fields, ctx,
  }));
}

/** Answers must be names (services, options), not sentences — otherwise the "question" is nonsense. */
const isName = text => text.length <= MAX_NAME_CHARS && !/[.!?]$/.test(text);
const fieldsText = fields => fields.map(f => `${f.label}:${f.value}`).join("|");
const valueChars = fields => fields.reduce((sum, f) => sum + f.value.length, 0);
const describe = fields => fields.map(f => (f.label ? `${f.label}: ${f.value}` : f.value)).join(" · ");
const explainPairs = pairs => pairs.map(p => ({ key: p.key, text: describe(p.fields) }));

/**
 * Table shapes found in the handbook:
 * - compare: "Criteria | Option A | Option B …" — rows are criteria, columns are the things compared.
 * - need:    "Requirement | Choice …"            — rows map a requirement to the service to pick.
 * - entity:  "Service | Function | Use when …"   — rows are things, columns are attributes.
 */
export function classifyTable(headers) {
  const first = cleanText(headers[0]);
  if (CRITERIA_RE.test(first)) return "compare";
  if (NEED_RE.test(first)) return "need";
  return "entity";
}

/** "Which key matches these fields?" — distractors are the other keys of the same table. */
export function keyQuestions(pairs, ctx, { keyLabel = "", source = "table", kind = "key", explain = explainPairs(pairs) } = {}) {
  if (pairs.length < MIN_ROWS_FOR_QUIZ || !pairs.every(p => isName(p.key))) return [];
  const keys = pairs.map(p => norm(p.key));
  if (new Set(keys).size !== keys.length) return [];
  const seenPrompts = new Set();
  const questions = [];
  for (const pair of pairs) {
    const prompt = norm(fieldsText(pair.fields));
    if (valueChars(pair.fields) < MIN_PROMPT_CHARS || seenPrompts.has(prompt) || prompt.includes(norm(pair.key))) continue;
    seenPrompts.add(prompt);
    questions.push({
      id: `q${hashText(`${kind}|${source}|${ctx.sectionHash}|${ctx.track ?? ""}|${pair.key}|${prompt}`)}`,
      kind, source, keyLabel, fields: pair.fields, answer: pair.key,
      pool: pairs.filter(p => p !== pair).map(p => p.key), explain, ctx,
    });
  }
  return questions;
}

/** "Which option does this describe?" — only for compare tables with ≥3 options (no 50/50 guesses). */
export function columnQuestions(table, ctx) {
  const { headers, rows } = normalizeTable(table);
  const options = headers.slice(1);
  if (options.length < MIN_OPTIONS || options.some(h => !h)) return [];
  if (new Set(options.map(norm)).size !== options.length) return [];
  const questions = [];
  for (const row of rows) {
    const cells = row.slice(1);
    const explain = options.map((option, j) => ({ key: option, text: cells[j] }));
    cells.forEach((cell, i) => {
      const duplicated = cells.some((other, j) => j !== i && norm(other) === norm(cell));
      if (cell.length < MIN_CELL_CHARS || duplicated || norm(cell).includes(norm(options[i]))) return;
      questions.push({
        id: `q${hashText(`col|${ctx.sectionHash}|${ctx.track ?? ""}|${row[0]}|${options[i]}|${cell}`)}`,
        kind: "column", source: "table", criterion: headers[0], rowLabel: row[0],
        fields: [{ label: row[0], value: clip(cell) }], answer: options[i],
        pool: options.filter((_, j) => j !== i), explain, ctx,
      });
    });
  }
  return questions;
}

/** "Requirement → which choice?" for need tables; answers may repeat across rows. */
export function needQuestions(table, ctx) {
  const { headers, rows } = normalizeTable(table);
  if (headers.length < 2) return [];
  const answers = [...new Map(rows.filter(r => r[1]).map(r => [norm(r[1]), r[1]])).values()];
  if (answers.length < MIN_OPTIONS) return [];
  const explain = answers.map(answer => ({
    key: answer, text: rows.filter(r => norm(r[1]) === norm(answer)).map(r => r[0]).join("; "),
  }));
  return rows
    .filter(row => row[1] && !norm(row[0]).includes(norm(row[1])))
    .map(row => ({
      id: `q${hashText(`need|${ctx.sectionHash}|${ctx.track ?? ""}|${row[0]}|${row[1]}`)}`,
      kind: "need", source: "table", keyLabel: headers[1],
      fields: [{ label: headers[0], value: clip(row[0]) }, ...row.slice(2).map((v, i) => ({ label: headers[i + 2], value: clip(v) })).filter(f => f.value)],
      answer: row[1], pool: answers.filter(a => norm(a) !== norm(row[1])), explain, ctx,
    }));
}

/** Entity tables: a scenario question from the "use when" column, plus a recall question from the rest. */
function entityQuestions(table, ctx) {
  const { headers } = normalizeTable(table);
  const pairs = pairsFromTable(table);
  const explain = explainPairs(pairs);
  const keyLabel = headers[0];
  const useHeader = headers.slice(1).find(h => USE_RE.test(h));
  if (!useHeader) return keyQuestions(pairs, ctx, { keyLabel, explain });
  const pick = keep => pairs.map(p => ({ key: p.key, fields: p.fields.filter(f => (f.label === useHeader) === keep) }));
  const scenarios = pick(true).filter(p => p.fields.length);
  const facts = pick(false).filter(p => p.fields.length);
  return [
    ...(scenarios.length === pairs.length ? keyQuestions(scenarios, ctx, { keyLabel, kind: "scenario", explain }) : []),
    ...(facts.length === pairs.length ? keyQuestions(facts, ctx, { keyLabel, explain }) : []),
  ];
}

export function questionsFromTable(table, ctx) {
  switch (classifyTable(table.headers ?? [])) {
    case "compare": return columnQuestions(table, ctx);
    case "need": return needQuestions(table, ctx);
    default: return entityQuestions(table, ctx);
  }
}

/** Hint shown above a flashcard: what is being compared, or the table's heading. */
export function tableHint(table, heading) {
  const { headers } = normalizeTable(table);
  if (classifyTable(headers) === "compare" && headers.length > 2) return headers.slice(1).join(" vs ");
  return heading || headers[0] || "";
}

/** Fisher–Yates shuffle returning a new array; rng defaults to Math.random. */
export function shuffle(items, rng = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Picks distractors and returns shuffled options containing the answer exactly once. */
export function buildOptions(question, rng = Math.random) {
  const answerKey = norm(question.answer);
  const unique = [...new Map(question.pool.filter(o => norm(o) !== answerKey).map(o => [norm(o), o])).values()];
  const distractors = shuffle(unique, rng).slice(0, MAX_CHOICES - 1);
  return shuffle([question.answer, ...distractors], rng);
}
