// Finds glossary terms in plain text. Pure; no DOM.

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One regex for all spellings, longest first so "VPC Peering" wins over "VPC". Case-sensitive. */
export function buildMatcher(entries) {
  const spellings = entries.flatMap((entry, index) => entry.match.map(text => ({ text, index })))
    .sort((a, b) => b.text.length - a.text.length);
  const lookup = new Map(spellings.map(s => [s.text, s.index]));
  const pattern = spellings.map(s => escapeRegExp(s.text)).join("|");
  // Not glued to other letters/digits/hyphens on either side (works with Vietnamese letters).
  const regex = new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${pattern})(?![\\p{L}\\p{N}_-])`, "gu");
  return { regex, lookup };
}

/**
 * Returns matches [{ start, end, index }] in `text`, skipping entries already in `seen`
 * (a Set of entry indexes that is updated), so each term is explained once per lesson.
 */
export function findTerms(text, matcher, seen) {
  const found = [];
  for (const match of text.matchAll(matcher.regex)) {
    const index = matcher.lookup.get(match[0]);
    if (index === undefined || seen.has(index)) continue;
    seen.add(index);
    found.push({ start: match.index, end: match.index + match[0].length, index });
  }
  return found;
}
