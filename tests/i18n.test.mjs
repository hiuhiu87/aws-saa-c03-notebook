import { test } from "node:test";
import assert from "node:assert/strict";
import { messages, translate } from "../public/assets/i18n.mjs";

test("Vietnamese and English define the same message keys", () => {
  assert.deepEqual(Object.keys(messages.vi).sort(), Object.keys(messages.en).sort());
});

test("placeholders match between languages", () => {
  const holes = text => (text.match(/\{\d+\}/g) ?? []).sort().join();
  for (const key of Object.keys(messages.vi)) assert.equal(holes(messages.vi[key]), holes(messages.en[key]), key);
});

test("translate fills placeholders", () => {
  assert.equal(translate("en", "learnedCount", 2, 6), "2/6 learned");
});

test("translate falls back instead of throwing on unknown keys or languages", () => {
  assert.equal(translate("vi", "definitelyMissingKey"), "definitelyMissingKey");
  assert.equal(translate("fr", "learnedCount", 1, 2), "1/2 learned");
});
