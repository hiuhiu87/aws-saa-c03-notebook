import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assetVersions, stampHtml } from "../scripts/stamp-assets.mjs";

const page = `<html><head>
<link href="/assets/site.css" rel="stylesheet"/>
</head><body>
<script src="/assets/app.mjs" type="module"></script>
</body></html>`;
const versions = { "app.mjs": "aaa", "i18n.mjs": "bbb", "site.css": "ccc" };

test("stampHtml versions entry scripts, stylesheets and adds an import map in <head>", () => {
  const out = stampHtml(page, versions);
  assert.match(out, /src="\/assets\/app\.mjs\?v=aaa"/);
  assert.match(out, /href="\/assets\/site\.css\?v=ccc"/);
  const map = JSON.parse(out.match(/<script type="importmap">(.*?)<\/script>/)[1]);
  assert.equal(map.imports["/assets/i18n.mjs"], "/assets/i18n.mjs?v=bbb");
  assert.ok(out.indexOf("importmap") < out.indexOf("</head>"));
});

test("stampHtml is idempotent and replaces old versions", () => {
  const once = stampHtml(page, versions);
  assert.equal(stampHtml(once, versions), once);
  const updated = stampHtml(once, { ...versions, "app.mjs": "zzz" });
  assert.match(updated, /app\.mjs\?v=zzz/);
  assert.equal(updated.match(/importmap/g).length, 1);
});

test("published pages carry the current asset versions (run scripts/stamp-assets.mjs)", () => {
  const current = assetVersions();
  for (const path of ["public/index.html", "public/en/index.html"]) {
    const html = readFileSync(path, "utf8");
    assert.equal(stampHtml(html, current), html, `${path} is stale — run: node scripts/stamp-assets.mjs`);
  }
});
