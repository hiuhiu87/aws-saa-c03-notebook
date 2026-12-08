#!/usr/bin/env node
// Cache-busting without a build step.
// Writes an import map that pins every /assets/*.mjs URL to "?v=<content hash>", and versions
// the entry scripts and stylesheets, in every HTML page. Browsers then never mix a stale cached
// module with a fresh one after a deploy (which previously crashed the page).
//
//   node scripts/stamp-assets.mjs          rewrite the HTML pages
//   node scripts/stamp-assets.mjs --check  exit 1 if any page is out of date (used by tests)
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const ASSETS = join(ROOT, "assets");
const PAGES = ["index.html", "en/index.html"];
const HASH_LENGTH = 10;
const IMPORT_MAP_RE = /<script type="importmap">[\s\S]*?<\/script>\n?/;
const ASSET_REF_RE = /(src|href)="\/assets\/([\w.-]+\.(?:mjs|css|js))(?:\?v=[\w]+)?"/g;

const hashOf = file => createHash("sha256").update(readFileSync(join(ASSETS, file))).digest("hex").slice(0, HASH_LENGTH);

export function assetVersions() {
  return Object.fromEntries(readdirSync(ASSETS).filter(f => /\.(mjs|css|js)$/.test(f)).sort().map(f => [f, hashOf(f)]));
}

export function stampHtml(html, versions) {
  const imports = Object.fromEntries(Object.entries(versions).filter(([f]) => f.endsWith(".mjs")).map(([f, v]) => [`/assets/${f}`, `/assets/${f}?v=${v}`]));
  const importMap = `<script type="importmap">${JSON.stringify({ imports })}</script>\n`;
  const withoutMap = html.replace(IMPORT_MAP_RE, "");
  const versioned = withoutMap.replace(ASSET_REF_RE, (match, attr, file) => (versions[file] ? `${attr}="/assets/${file}?v=${versions[file]}"` : match));
  // The import map must precede every module script, so it goes at the end of <head>.
  return versioned.replace("</head>", `${importMap}</head>`);
}

function main() {
  const check = process.argv.includes("--check");
  const versions = assetVersions();
  const stale = [];
  for (const page of PAGES) {
    const path = join(ROOT, page);
    const html = readFileSync(path, "utf8");
    const next = stampHtml(html, versions);
    if (next === html) continue;
    stale.push(page);
    if (!check) writeFileSync(path, next);
  }
  if (check && stale.length) {
    console.error(`Asset versions are stale in: ${stale.join(", ")}. Run: node scripts/stamp-assets.mjs`);
    process.exit(1);
  }
  console.log(check ? "Asset versions are up to date." : `Stamped ${stale.length} page(s).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
