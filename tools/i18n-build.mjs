/* Build the translated folders from i18n/<lang>.json and the English pages.
   For every page it copies the English HTML, swaps the page text for the
   translation, points assets at ../, and writes canonical and hreflang links.
   The English pages get the same hreflang links.
   Run from the site root:  node tools/i18n-build.mjs */

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SITE = "https://mypdftoolbox.xyz/";

/* The language list lives in i18n/languages.json. A language appears in the
   switcher, in the hreflang links and in the sitemap only when enabled is true.
   To add one: add i18n/<code>.json, set enabled, then run this script. */
const LANGUAGES = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "languages.json"), "utf8"));
const LIVE = LANGUAGES.filter((language) => language.enabled);

/* A language cannot be switched on before its file exists. */
for (const language of LIVE) {
  if (language.code === "en") continue;
  if (!fs.existsSync(path.join(ROOT, "i18n", language.code + ".json"))) {
    console.error("i18n/" + language.code + ".json is missing, so " + language.code + " cannot be enabled.");
    process.exit(1);
  }
}
const PAGES = fs
  .readdirSync(ROOT)
  /* Search-engine verification files are not pages. */
  .filter((name) => name.endsWith(".html") && !/^google[0-9a-f]+\.html$/i.test(name) && !name.startsWith("guide-"))
  .sort();

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", file), "utf8"));

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* A blank used for numbers, so "Page 12 is outside 1–40." still finds its key. */
const numberless = (text) => text.replace(/\d+(?:[.,]\d+)?/g, "#");

function makeDictionary(source) {
  const exact = new Map();
  const loose = new Map();
  for (const [english, translated] of Object.entries(source)) {
    if (translated === english) continue;
    exact.set(english, translated);
    const shape = numberless(english);
    if (!loose.has(shape)) loose.set(shape, translated);
  }
  return { exact, loose };
}

/* Some languages write ", dan" where English writes " and". The space that
   English needs before the word must not stay in front of a comma. */
function replaceTrimmed(text, trimmed, translated) {
  const at = text.indexOf(trimmed);
  if (at < 0) return text;
  const before = text.slice(0, at);
  const after = text.slice(at + trimmed.length);
  if (translated.startsWith(",")) return before.replace(/[ \t]+$/, "") + translated + after;
  return before + translated + after;
}

function translateText(text, dictionary) {
  const trimmed = text.trim();
  if (!trimmed) return text;
  const exact = dictionary.exact.get(trimmed);
  if (exact) return replaceTrimmed(text, trimmed, exact);

  /* Messages that carry a number: keep the number, translate the frame. */
  const shape = numberless(trimmed);
  const frame = dictionary.loose.get(shape);
  if (frame) {
    const numbers = trimmed.match(/\d+(?:[.,]\d+)?/g) || [];
    let index = 0;
    const filled = frame.replace(/#/g, () => numbers[index++] ?? "#");
    return text.replace(trimmed, filled);
  }
  return text;
}

/* Translate the parts of the page a visitor reads, never script or style. */
function translateHtml(html, dictionary) {
  const blocks = [];
  const stripped = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, (match) => {
    blocks.push(match);
    return "\u0000" + (blocks.length - 1) + "\u0000";
  });

  let out = stripped.replace(/>([^<>]+)</g, (match, text) => ">" + translateText(text, dictionary) + "<");
  /* "value" and "download" carry data the scripts compare or save, so the
     page text there stays as it is. Only readable attributes are swapped. */
  out = out.replace(/(content|title|aria-label|placeholder|alt)="([^"]*)"/g, (match, name, value) => {
    if (!value || /^https?:/.test(value) || value.startsWith("#")) return match;
    return name + '="' + translateText(value, dictionary) + '"';
  });

  return out.replace(/\u0000(\d+)\u0000/g, (match, index) => blocks[Number(index)]);
}

/* Assets live one folder up once a page sits in /es/ or /fr/. */
function fixAssets(html) {
  return html
    .replace(/(href|src)="(css|js|vendor|assets|i18n|guide-)/g, '$1="../$2')
    .replace(/url\('?(assets)\//g, "url('../$1/");
}

function headLinks(page, code) {
  const alternates = LIVE.map(
    (language) =>
      `  <link rel="alternate" hreflang="${language.code}" href="${SITE}${
        language.code === "en" ? "" : language.code + "/"
      }${page}">`
  );
  alternates.push(`  <link rel="alternate" hreflang="x-default" href="${SITE}${page}">`);
  return alternates.join("\n");
}

function setDocumentHead(html, page, code) {
  const language = LIVE.find((item) => item.code === code) || LANGUAGES[0];
  const ownUrl = SITE + (code === "en" ? "" : code + "/") + (page === "index.html" ? (code === "en" ? "" : "index.html") : page);

  /* Clear the tags this script owns, so a rebuild never stacks duplicates. */
  html = html.replace(/[ \t]*<link rel="alternate" hreflang="[^"]*" href="[^"]*">\r?\n?/g, "");

  html = html.replace(/<html[^>]*>/, (tag) => {
    const rest = tag
      .replace(/^<html/, "")
      .replace(/\s*\b(?:lang|dir|data-lang-base)="[^"]*"/g, "")
      .replace(/\s*>$/, "");
    return `<html lang="${code}" dir="${language.dir}" data-lang-base="${
      code === "en" ? "" : "../"
    }"${rest}>`;
  });

  html = html.replace(
    /[ \t]*<link rel="canonical" href="[^"]*">/,
    `  <link rel="canonical" href="${ownUrl}">\n${headLinks(page, code)}`
  );

  html = html.replace(
    /<meta property="og:url" content="[^"]*">/,
    `<meta property="og:url" content="${ownUrl}">`
  );

  /* The switcher reads the enabled list from this small file. */
  if (!/js\/languages\.js/.test(html)) {
    html = html.replace(
      /(<script src="(?:\.\.\/)?js\/nav\.js"><\/script>)/,
      (match) => `<script src="${code === "en" ? "" : "../"}js/languages.js"></script>\n  ` + match
    );
  }

  if (code !== "en" && !/js\/i18n-runtime\.js/.test(html)) {
    html = html.replace(
      /(<script src="(?:\.\.\/)?js\/pdf-tools-common\.js"><\/script>|<script src="(?:\.\.\/)?js\/nav\.js"><\/script>)/,
      (match) => match + '\n  <script src="../js/i18n-runtime.js"></script>'
    );
  }

  return html;
}

let written = 0;
for (const language of LIVE) {
  const dictionary = makeDictionary(language.code === "en" ? {} : readJson(language.code + ".json"));
  const folder = language.code === "en" ? ROOT : path.join(ROOT, language.code);
  if (language.code !== "en") fs.mkdirSync(folder, { recursive: true });

  for (const page of PAGES) {
    const source = fs.readFileSync(path.join(ROOT, page), "utf8");
    let html = language.code === "en" ? source : translateHtml(fixAssets(source), dictionary);
    html = setDocumentHead(html, page, language.code);
    fs.writeFileSync(path.join(folder, page), html);
    written++;
  }
}

/* Add the translated URLs to the sitemap. Old translated entries go first so a
   rebuild never stacks duplicates. */
const sitemapPath = path.join(ROOT, "sitemap.xml");
let sitemap = fs.readFileSync(sitemapPath, "utf8");
const translatedCodes = LIVE.filter((language) => language.code !== "en").map((language) => language.code);
/* Drop every entry that points into a language folder, including one that was
   built before and is switched off now, so a stale address cannot stay listed. */
sitemap = sitemap.replace(
  /[ \t]*<url>\s*<loc>[^<]*\/[a-z]{2}(?:-[a-z]{2})?\/[^<]*<\/loc>[\s\S]*?<\/url>\r?\n?/g,
  ""
);

/* A switched-off language keeps its old folder until it is removed by hand. */
for (const language of LANGUAGES) {
  if (!language.enabled && language.code !== "en" && fs.existsSync(path.join(ROOT, language.code))) {
    const leftovers = fs.readdirSync(path.join(ROOT, language.code)).filter((file) => file.endsWith(".html"));
    if (leftovers.length) {
      console.log("note: " + language.code + " is off but " + leftovers.length + " pages are still in /" + language.code + "");
    }
  }
}

const englishUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
let extra = "";
for (const code of translatedCodes) {
  for (const url of englishUrls) {
    if (!url.startsWith(SITE)) continue;
    const local = url.slice(SITE.length);
    /* Guides are written in English only. */
    if (local.startsWith("guide-")) continue;
    extra +=
      "  <url>\n    <loc>" + SITE + code + "/" + local + "</loc>\n" +
      "    <lastmod>2026-12-09</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n";
  }
}
sitemap = sitemap.replace("</urlset>", extra + "</urlset>");
fs.writeFileSync(sitemapPath, sitemap);

/* The switcher list, written once, so js/nav.js never holds its own copy. */
fs.writeFileSync(
  path.join(ROOT, "js", "languages.js"),
  "/* Built by tools/i18n-build.mjs from i18n/languages.json. Do not edit. */\n" +
    "window.MyPDFToolBoxLanguages = " +
    JSON.stringify(
      LIVE.map((language) => ({ code: language.code, name: language.name, dir: language.dir })),
      null,
      2
    ) +
    ";\n"
);

console.log("pages written:", written, "languages:", LIVE.map((l) => l.code).join(", "));
