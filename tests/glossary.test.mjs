import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMatcher, findTerms } from "../public/assets/glossary-core.mjs";
import { GLOSSARY } from "../public/assets/glossary-data.mjs";

const entries = [
  { match: ["VPC"] },
  { match: ["VPC Peering"] },
  { match: ["Availability Zone", "AZ"] },
];
const matcher = buildMatcher(entries);
const terms = (text, seen = new Set()) => findTerms(text, matcher, seen).map(m => text.slice(m.start, m.end));

test("prefers the longest spelling", () => {
  assert.deepEqual(terms("Dùng VPC Peering giữa hai VPC"), ["VPC Peering", "VPC"]);
});

test("explains each entry once, aliases included", () => {
  assert.deepEqual(terms("AZ khác nhau; mỗi Availability Zone độc lập; AZ"), ["AZ"]);
});

test("does not match inside other words, hyphenated names or different case", () => {
  assert.deepEqual(terms("Multi-AZ, AZs, az, MAZ"), []);
  assert.deepEqual(terms("Subnet thuộc một AZ."), ["AZ"]);
});

test("seen set carries across text nodes of the same lesson", () => {
  const seen = new Set();
  assert.deepEqual(terms("một VPC", seen), ["VPC"]);
  assert.deepEqual(terms("VPC nữa", seen), []);
});

test("glossary data is complete and unambiguous", () => {
  const spellings = GLOSSARY.flatMap(e => e.match);
  assert.equal(new Set(spellings).size, spellings.length, "a spelling belongs to one entry only");
  for (const entry of GLOSSARY) {
    assert.ok(entry.match.length && entry.vi && entry.en, JSON.stringify(entry.match));
  }
  assert.ok(GLOSSARY.length >= 80);
});
