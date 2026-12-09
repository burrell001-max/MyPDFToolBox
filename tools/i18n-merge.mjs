/* Merge i18n/<lang>-1..4.json into i18n/<lang>.json and drop the entries that
   are code fragments rather than page text. The same filter runs on en.json so
   every language keeps the same keys.
   Run from the site root:  node tools/i18n-merge.mjs es */

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const lang = process.argv[2];
if (!lang) {
  console.error("Give a language code, for example: node tools/i18n-merge.mjs es");
  process.exit(1);
}

/* A key is kept only if it looks like something a person reads. */
function isPageText(text) {
  if (/[+'"=]/.test(text)) return false;
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(text)) return false; // css class names
  if (/^(high|low|eng|spa|fra|por|ita|deu|rus|ind|auto|none)$/i.test(text)) return false;
  if (/^(jsPDF|pdf-lib|summary_large_image|noindex|spa|use strict)$/.test(text)) return false;
  if (/^mypdftoolbox-/.test(text)) return false;
  if (/--/.test(text)) return false; // class names with modifiers
  if (/^(initializing|loading|no pdf\.js|diagonal|docx)$/i.test(text)) return false;
  if (/^(initializing|loading)\b/.test(text)) return false;
  if (/^[a-z-]+ [a-z-]+$/.test(text) && /(is-|notice|card|layer|item)/.test(text)) return false;
  if (/@/.test(text)) return false;
  if (!/\p{L}/u.test(text)) return false;
  return true;
}

const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", file), "utf8"));

/* Translated chunks live in i18n/work/<lang>-1.json, <lang>-2.json, ... */
const workDir = path.join(ROOT, "i18n", "work");
const parts = (fs.existsSync(workDir) ? fs.readdirSync(workDir) : [])
  .filter((file) => new RegExp(`^${lang}-\\d+\\.json$`).test(file))
  .sort((a, b) => Number(a.match(/-(\d+)\./)[1]) - Number(b.match(/-(\d+)\./)[1]))
  .map((file) => JSON.parse(fs.readFileSync(path.join(workDir, file), "utf8")));

/* With no chunks, the finished file is the source: this re-filters it after a
   change to the rules. */
const merged = parts.length
  ? Object.assign({}, ...parts)
  : JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", `${lang}.json`), "utf8"));
const en = read("en.json");

const keptEn = {};
for (const key of Object.keys(en)) {
  if (isPageText(key)) keptEn[key] = key;
}

const keptLang = {};
const missing = [];
for (const key of Object.keys(keptEn)) {
  if (typeof merged[key] !== "string" || !merged[key].trim()) {
    missing.push(key);
    keptLang[key] = key;
    continue;
  }
  keptLang[key] = merged[key];
}

fs.writeFileSync(path.join(ROOT, "i18n", "en.json"), JSON.stringify(keptEn, null, 2) + "\n");
fs.writeFileSync(path.join(ROOT, "i18n", `${lang}.json`), JSON.stringify(keptLang, null, 2) + "\n");

const translated = Object.keys(keptLang).filter((k) => keptLang[k] !== k).length;
console.log("keys:", Object.keys(keptLang).length, "translated:", translated);
if (missing.length) {
  console.log("missing translations:", missing.length, missing.slice(0, 5));
}
