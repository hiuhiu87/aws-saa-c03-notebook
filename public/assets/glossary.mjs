// Inline glossary: underlines the first use of each jargon term in a lesson and explains it
// in a small popover on hover, focus or tap. Lessons are processed lazily when first opened.
import { GLOSSARY } from "./glossary-data.mjs";
import { buildMatcher, findTerms } from "./glossary-core.mjs";
import { h } from "./dom.mjs";

const SKIP = "pre, code, kbd, summary, h1, h2, h3, h4, h5, h6, a, button, .lesson-foot, .term, .flow-arrow";
const TIP_GAP = 8;
const VIEWPORT_MARGIN = 12;
const HIDE_DELAY_MS = 120;
const matcher = buildMatcher(GLOSSARY);
let tip = null;
let activeTerm = null;
let hideTimer = 0;

function textNodesOf(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: node => (node.nodeValue.trim() && !node.parentElement.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  return nodes;
}

function wrapTerms(node, seen) {
  const text = node.nodeValue;
  const found = findTerms(text, matcher, seen);
  if (!found.length) return;
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const { start, end, index } of found) {
    fragment.append(text.slice(cursor, start));
    const term = h("button", { type: "button", class: "term", "aria-describedby": "termTip", "aria-expanded": "false", text: text.slice(start, end) });
    term.dataset.term = String(index);
    fragment.append(term);
    cursor = end;
  }
  fragment.append(text.slice(cursor));
  node.replaceWith(fragment);
}

function decorate(topic) {
  if (topic.dataset.glossed) return;
  topic.dataset.glossed = "1";
  const body = topic.querySelector(":scope > .body");
  if (!body) return;
  const seen = new Set();
  for (const node of textNodesOf(body)) wrapTerms(node, seen);
}

function place(term) {
  const rect = term.getBoundingClientRect();
  const width = tip.offsetWidth;
  const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.left + rect.width / 2 - width / 2), innerWidth - width - VIEWPORT_MARGIN);
  const below = rect.bottom + TIP_GAP;
  const fitsBelow = below + tip.offsetHeight < innerHeight - VIEWPORT_MARGIN;
  tip.style.left = `${left}px`;
  tip.style.top = `${fitsBelow ? below : Math.max(VIEWPORT_MARGIN, rect.top - TIP_GAP - tip.offsetHeight)}px`;
}

function show(term) {
  clearTimeout(hideTimer);
  if (activeTerm === term) return;
  activeTerm?.setAttribute("aria-expanded", "false");
  const entry = GLOSSARY[Number(term.dataset.term)];
  if (!entry) return;
  const lang = document.documentElement.lang === "en" ? "en" : "vi";
  tip.replaceChildren(h("strong", { text: entry.match[0] }), h("span", { text: entry[lang] }));
  tip.hidden = false;
  activeTerm = term;
  term.setAttribute("aria-expanded", "true");
  place(term);
}

function hide() {
  tip.hidden = true;
  activeTerm?.setAttribute("aria-expanded", "false");
  activeTerm = null;
}

const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hide, HIDE_DELAY_MS); };
/** Terms inside a masked "hide answers" cell must not leak the answer. */
const isMasked = term => document.body.classList.contains("recall-mode")
  && Boolean(term.closest(".study-table tbody td:not(:first-child):not(.revealed)"));
const termFrom = event => {
  const term = event.target.closest?.(".term");
  return term && !isMasked(term) ? term : null;
};

export function initGlossary() {
  tip = h("div", { id: "termTip", class: "term-tip", role: "tooltip", hidden: true });
  document.body.append(tip);
  document.addEventListener("toggle", event => { if (event.target.matches?.("details.topic") && event.target.open) decorate(event.target); }, true);
  document.querySelectorAll("details.topic[open]").forEach(decorate);
  document.addEventListener("pointerover", event => { const term = termFrom(event); if (term && event.pointerType === "mouse") show(term); });
  document.addEventListener("pointerout", event => { if (termFrom(event) && event.pointerType === "mouse") hideSoon(); });
  document.addEventListener("focusin", event => { const term = termFrom(event); if (term) show(term); });
  document.addEventListener("focusout", event => { if (termFrom(event)) hideSoon(); });
  document.addEventListener("click", event => {
    const term = termFrom(event);
    if (term) { event.preventDefault(); if (activeTerm === term && tip && !tip.hidden) hide(); else show(term); return; }
    if (!event.target.closest?.("#termTip")) hide();
  });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && activeTerm) { activeTerm.focus(); hide(); } });
  window.addEventListener("scroll", () => { if (activeTerm) place(activeTerm); }, { passive: true });
}
