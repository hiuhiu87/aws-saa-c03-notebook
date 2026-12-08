// Extracts flashcards and quiz questions from the rendered handbook content.
import { SECTIONS } from "./catalog.mjs";
import { t } from "./i18n.mjs";
import { scenarioQuestions } from "./scenario-bank.mjs";
import { cleanText, pairsFromTable, pairsFromSummary, cardsFromPairs, keyQuestions, questionsFromTable, tableHint } from "./deck-core.mjs";

const BLOCK_TAGS = new Set(["P", "DIV", "LI", "UL", "OL", "PRE", "TR", "BR"]);
const MAX_HEADING_LOOKBACK = 6;
const LABEL_MAX_CHARS = 70;
let cache = null;

/** Text content that keeps a space between block-level children (textContent glues them). */
function readableText(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const inner = [...node.childNodes].map(readableText).join("");
  return BLOCK_TAGS.has(node.tagName) ? ` ${inner} ` : inner;
}

function readTable(table) {
  const rowCells = tr => [...tr.children].filter(c => c.matches("th,td")).map(c => cleanText(readableText(c)));
  const headRow = table.querySelector("thead tr");
  const bodyRows = [...table.querySelectorAll("tbody tr")];
  const allRows = [...table.querySelectorAll("tr")];
  const headers = headRow ? rowCells(headRow) : rowCells(allRows[0] ?? document.createElement("tr"));
  const rows = (headRow ? bodyRows : allRows.slice(1)).map(rowCells);
  return { headers, rows };
}

function nearestHeading(table) {
  let node = table.closest(".table-wrap") ?? table;
  for (let i = 0; node && i < MAX_HEADING_LOOKBACK; i += 1) {
    node = node.previousElementSibling;
    if (node?.matches("h3,h4,h5,h6")) return cleanText(node.textContent);
  }
  return "";
}

function readSummaryItems(sectionEl) {
  return [...sectionEl.querySelectorAll(".exam-tips li")].map(li => {
    const strong = li.firstElementChild?.matches("strong") ? li.firstElementChild : null;
    if (strong) return { label: cleanText(strong.textContent).replace(/:$/, ""), text: cleanText(readableText(li)).slice(cleanText(strong.textContent).length) };
    const text = cleanText(readableText(li));
    const colon = text.indexOf(": ");
    return colon > 0 && colon < LABEL_MAX_CHARS ? { label: text.slice(0, colon), text: text.slice(colon + 2) } : { label: "", text };
  });
}

function collectTopic(topicEl, section, deck) {
  const track = topicEl.dataset.track;
  const ctx = {
    sectionHash: section.hash, sectionName: section.name, domain: section.domain, track,
    topicTitle: cleanText(topicEl.querySelector(":scope > summary .t-title")?.textContent) || track,
  };
  const tables = [...topicEl.querySelectorAll("table")].filter(t => t.closest("details.topic") === topicEl);
  for (const table of tables) {
    const data = readTable(table);
    deck.cards.push(...cardsFromPairs(pairsFromTable(data), ctx, { hint: tableHint(data, nearestHeading(table)) }));
    deck.questions.push(...questionsFromTable(data, ctx));
  }
  deck.topics.push(ctx);
}

function collectSection(section, deck) {
  const sectionEl = document.getElementById(section.el);
  if (!sectionEl) return;
  for (const topicEl of sectionEl.querySelectorAll(".content details.topic[data-track]")) collectTopic(topicEl, section, deck);
  const summaryCtx = { sectionHash: section.hash, sectionName: section.name, domain: section.domain, track: null, topicTitle: "" };
  const pairs = pairsFromSummary(readSummaryItems(sectionEl).filter(item => item.label));
  deck.cards.push(...cardsFromPairs(pairs, summaryCtx, { source: "summary" }));
  deck.questions.push(...keyQuestions(pairs, summaryCtx, { source: "summary" }));
}

function dedupe(items) {
  return [...new Map(items.map(item => [item.id, item])).values()];
}

/** Lazily built once per page load: { cards, questions, topics }. */
export function getDeck() {
  if (cache) return cache;
  const deck = { cards: [], questions: [], topics: [] };
  for (const section of SECTIONS) collectSection(section, deck);
  deck.questions.push(...scenarioQuestions(document.documentElement.lang, SECTIONS, t("scenarioLabel")));
  cache = { cards: dedupe(deck.cards), questions: dedupe(deck.questions), topics: deck.topics };
  return cache;
}

export const countFor = (items, track) => items.filter(item => item.ctx.track === track).length;
