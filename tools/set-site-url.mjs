// ---------------------------------------------------------------------------
// The one place the site's public address lives.
//
// Change SITE_URL below, then run:  node tools/set-site-url.mjs
// It rewrites <link rel="canonical">, og:url, og:image, twitter:url,
// twitter:image, the JSON-LD "url", every <loc> in sitemap.xml and the
// Sitemap: line in robots.txt. Run it with a URL argument to override:
//   node tools/set-site-url.mjs https://example.com/
// ---------------------------------------------------------------------------
const SITE_URL = "https://YOUR-REAL-DOMAIN.com/";

// Pages that carry their own canonical/og:url. index.html maps to SITE_URL itself.
const PAGES = [
  "index.html",
  "merge-pdf.html",
  "split-pdf.html",
  "rotate-pdf.html",
  "delete-pages.html",
  "organize-pdf.html",
  "page-numbers.html",
  "watermark.html",
  "jpg-to-pdf.html",
  "pdf-to-jpg.html",
  "crop-pdf.html",
  "compress-pdf.html",
  "pdf-to-powerpoint.html",
  "word-to-pdf.html",
  "excel-to-pdf.html",
  "pdf-to-word.html",
  "html-to-pdf.html",
  "about.html",
  "contact.html",
  "privacy.html",
  "terms.html",
  "404.html",
];

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const raw = (process.argv[2] || SITE_URL).trim();
const base = raw.endsWith("/") ? raw : raw + "/";

/** Full public URL for a page file. */
const urlFor = (file) => (file === "index.html" ? base : base + file);

/** Public URL for a static asset such as an image, by file name. */
const assetUrl = (value) => base + value.split("/").pop().split(/[?#]/)[0];

let changed = 0;

for (const file of PAGES) {
  const path = resolve(root, file);
  let html;
  try {
    html = await readFile(path, "utf8");
  } catch {
    console.warn(`skip (missing): ${file}`);
    continue;
  }
  const before = html;

  html = html.replace(
    /(<link\s+rel="canonical"\s+href=")[^"]*(")/,
    (_, a, b) => a + urlFor(file) + b,
  );
  html = html.replace(
    /(<meta\s+property="og:url"\s+content=")[^"]*(")/,
    (_, a, b) => a + urlFor(file) + b,
  );
  html = html.replace(
    /(<meta\s+name="twitter:url"\s+content=")[^"]*(")/,
    (_, a, b) => a + urlFor(file) + b,
  );
  html = html.replace(
    /(<meta\s+(?:property|name)="(?:og:image|twitter:image)"\s+content=")([^"]*)(")/,
    (_, a, value, c) => a + assetUrl(value) + c,
  );
  html = html.replace(
    /(<script\s+type="application\/ld\+json">[\s\S]*?"url"\s*:\s*")[^"]*(")/,
    (_, a, b) => a + urlFor(file) + b,
  );

  if (html !== before) {
    await writeFile(path, html, "utf8");
    changed++;
    console.log(`updated: ${file} -> ${urlFor(file)}`);
  } else {
    console.log(`unchanged: ${file}`);
  }
}

// sitemap.xml — rebuild each <loc> by swapping the host and base path.
const basePath = new URL(base).pathname; // e.g. "/" when the site owns the domain

/** Drop the folder prefix an older address used, such as /MyPDFToolBox/. */
function stripBase(pathname) {
  for (const prefix of [basePath, "/MyPDFToolBox/"]) {
    if (prefix !== "/" && prefix !== "" && pathname.startsWith(prefix)) {
      return pathname.slice(prefix.length);
    }
  }
  return pathname.replace(/^\/+/, "");
}

/** Keep only the part of an old URL that follows the site base path. */
const locFor = (old) => {
  let pathname;
  try {
    pathname = new URL(old).pathname;
  } catch {
    pathname = old.replace(/^https?:\/\/[^/]*/i, "") || "/";
  }
  const rest = stripBase(pathname);
  return rest ? base + rest : base;
};

const sitemapPath = resolve(root, "sitemap.xml");
let xml = await readFile(sitemapPath, "utf8");
const xmlBefore = xml;
xml = xml.replace(/<loc>([^<]*)<\/loc>/g, (_, old) => `<loc>${locFor(old)}</loc>`);
if (xml !== xmlBefore) {
  await writeFile(sitemapPath, xml, "utf8");
  console.log("updated: sitemap.xml");
} else {
  console.log("unchanged: sitemap.xml");
}

// robots.txt — the Sitemap: line.
const robotsPath = resolve(root, "robots.txt");
let robots = await readFile(robotsPath, "utf8");
const robotsBefore = robots;
robots = robots.replace(
  /^Sitemap: .*$/m,
  `Sitemap: ${base}sitemap.xml`,
);
if (robots !== robotsBefore) {
  await writeFile(robotsPath, robots, "utf8");
  console.log("updated: robots.txt");
} else {
  console.log("unchanged: robots.txt");
}

console.log(`\nBase URL: ${base}`);
console.log(`HTML files changed: ${changed}/${PAGES.length}`);
