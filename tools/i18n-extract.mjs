/* Pull every visible English string out of the pages into i18n/en.json.
   Keys and values are the same English text; a translator replaces the values.
   Run from the site root:  node tools/i18n-extract.mjs */

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "i18n", "en.json");

const PAGES = fs
  .readdirSync(ROOT)
  .filter((name) => name.endsWith(".html"))
  .sort();

/* Text that never gets translated: brand, formats, bare numbers and symbols. */
const KEEP = [
  /^MyPDFToolBox$/,
  /^PDF$/,
  /^(JPG|PNG|DOCX|XLSX|PPTX|CSV|HTML|JPEG|DOC)$/,
  /^&?[a-zA-Z]?$/,
  /^[\d\s.,:/–—-]+$/,
  /^[^\p{L}]+$/u
];

function usable(text) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length < 2) return null;
  if (KEEP.some((rule) => rule.test(clean))) return null;
  if (!/\p{L}/u.test(clean)) return null;
  /* Sentence fragments from code, not page text. */
  if (/^[,;:.\u2014\u2013)\]}]/.test(clean)) return null;
  if (/[,;]$/.test(clean)) return null;
  /* Camel case in a single word means code. Sentences may hold product names
     such as PowerPoint, so they are left alone. */
  if (!/\s/.test(clean) && /[a-z][A-Z]/.test(clean.replace(/MyPDFToolBox/g, ""))) return null;
  if (/\bSvg\b|\bJSON\b|px\b|function\b/.test(clean)) return null;
  if (/^[a-z]+\.[a-z]+$/.test(clean)) return null;
  return clean;
}

const found = new Map();

for (const page of PAGES) {
  const html = fs.readFileSync(path.join(ROOT, page), "utf8");

  /* Strip scripts and styles: their contents are code, not page text. */
  const visible = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");

  /* Text between tags. */
  const textRe = />([^<>]+)</g;
  let match;
  while ((match = textRe.exec(visible))) {
    const clean = usable(match[1]);
    if (clean) found.set(clean, page);
  }

  /* Attributes visitors can read: titles, labels, descriptions, placeholders. */
  const attrRe = /\b(?:content|title|aria-label|placeholder|alt|value|download)="([^"]+)"/g;
  while ((match = attrRe.exec(visible))) {
    const clean = usable(match[1]);
    if (clean && !/^https?:/.test(clean) && !/^#/.test(clean)) found.set(clean, page);
  }
}

/* Strings that only appear in the scripts, so the tool messages can be translated too. */
const SCRIPTS = fs
  .readdirSync(path.join(ROOT, "js"))
  .filter((name) => name.endsWith(".js"));

const CODE_SKIP = /^(https?:|\/|#|\.|[a-z0-9-]+\.(html|js|css|pdf|png|jpg))$/i;

for (const script of SCRIPTS) {
  const source = fs.readFileSync(path.join(ROOT, "js", script), "utf8");
  const literalRe = /"([^"\\\n]{8,160})"|'([^'\\\n]{8,160})'/g;
  let match;
  while ((match = literalRe.exec(source))) {
    const value = (match[1] || match[2] || "").trim();
    if (CODE_SKIP.test(value)) continue;
    if (!/\s/.test(value)) continue;
    if (!/[a-z]{3,}/.test(value)) continue;
    if (/[{}();=<>|&$]/.test(value)) continue;
    if (/^(function|var |const |let |return |if |for |while )/.test(value)) continue;
    if (/^(text|html|pdf|application|image|button|submit|change|click|input)/i.test(value) && !/\s/.test(value)) continue;
    const clean = usable(value);
    if (clean) found.set(clean, "js/" + script);
  }
}

const sorted = [...found.keys()].sort((a, b) => a.localeCompare(b, "en"));
const dictionary = {};
for (const key of sorted) dictionary[key] = key;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(dictionary, null, 2) + "\n");
console.log("strings:", sorted.length);
console.log("pages:", PAGES.length);
