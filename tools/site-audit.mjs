/* Crawl the live site and report what is broken.

   node tools/site-audit.mjs                 checks https://<CNAME>/
   node tools/site-audit.mjs http://127.0.0.1:4173/   checks a local copy

   It reads sitemap.xml, then every page in it, and checks:
   - the status of each sitemap URL
   - every internal link on every page
   - every external link on every page
   - every hreflang target
   - the four footer links on every page
   - that each page has real text
   - that each page's canonical points at the public domain
   - that robots.txt points at the sitemap

   The public address comes from the CNAME file at the repo root. When you give
   another base, links to the public domain are fetched from that base instead,
   so a local copy can be crawled before the DNS records are live.

   Exit code is 1 when something is broken, so it can run in CI. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CNAME = readFileSync(join(ROOT, "CNAME"), "utf8").trim();
const SITE = "https://" + CNAME + "/";
const SITE_ORIGIN = new URL(SITE).origin;
const SITE_PATH = new URL(SITE).pathname;

const BASE = (process.argv[2] || SITE).replace(/\/?$/, "/");
const ORIGIN = new URL(BASE).origin;
const BASE_PATH = new URL(BASE).pathname;
const FOOTER = ["privacy.html", "terms.html", "about.html", "contact.html"];

/* A public URL points at the copy we are crawling. */
const localise = (href) => (href.startsWith(SITE) ? BASE + href.slice(SITE.length) : href);

const problems = [];
const checked = new Map();

async function status(url, method = "GET") {
  const target = localise(url);
  const key = method + " " + target;
  if (checked.has(key)) return checked.get(key);
  let result;
  try {
    const response = await fetch(target, { method, redirect: "follow" });
    result = response.status;
  } catch (error) {
    result = "ERR " + (error.cause?.code || error.message);
  }
  checked.set(key, result);
  return result;
}

function textOf(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const sitemapXml = await (await fetch(BASE + "sitemap.xml")).text();
const sitemapUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());

/* robots.txt sits in the repo root, so it is served from the domain root. */
const robotsResponse = await fetch(BASE + "robots.txt");
const robots = robotsResponse.status === 200 ? await robotsResponse.text() : "";
if (robotsResponse.status !== 200) {
  problems.push("robots.txt is " + robotsResponse.status + " at " + BASE + "robots.txt");
} else if (!robots.includes("Sitemap: " + SITE + "sitemap.xml")) {
  problems.push("robots.txt does not point at " + SITE + "sitemap.xml");
}

for (const url of sitemapUrls) {
  if (!url.startsWith(SITE)) problems.push("sitemap URL outside the site: " + url);
}

const pages = new Map();
for (const url of sitemapUrls) {
  const code = await status(url);
  if (code !== 200) problems.push("sitemap URL " + code + ": " + url);
  if (code !== 200) continue;
  pages.set(url, await (await fetch(localise(url))).text());
}

const external = new Set();
for (const [url, html] of pages) {
  const pagePath = new URL(url).pathname;

  if (textOf(html).length < 400) problems.push("thin page (" + textOf(html).length + " chars): " + url);

  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/);
  const ownPath = url.slice(SITE.length).replace(/^\/+/, "");
  const wanted = SITE + (ownPath === "" || ownPath === "index.html" ? "" : ownPath);
  if (!canonical) {
    problems.push("no canonical: " + url);
  } else if (canonical[1] !== wanted && canonical[1] !== SITE + ownPath) {
    problems.push("canonical is " + canonical[1] + " on " + url + " (want " + wanted + ")");
  }

  for (const match of html.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
    const href = match[1].trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
    if (href.startsWith("javascript:")) {
      problems.push("javascript: link on " + url);
      continue;
    }
    let target;
    try {
      target = new URL(href, localise(url));
    } catch {
      problems.push("bad href " + href + " on " + url);
      continue;
    }
    if (target.origin !== ORIGIN && target.origin !== SITE_ORIGIN) {
      external.add(target.href);
      continue;
    }
    if (!target.pathname.startsWith(BASE_PATH) && !target.pathname.startsWith(SITE_PATH)) {
      problems.push("link leaves the site: " + target.href + " on " + url);
      continue;
    }
    const code = await status(target.href.split("#")[0]);
    if (code !== 200) problems.push("internal " + code + ": " + target.href + " on " + pagePath);
  }

  for (const match of html.matchAll(/<link\b[^>]*rel="alternate"[^>]*hreflang="([^"]+)"[^>]*href="([^"]+)"/g)) {
    const code = await status(match[2]);
    if (code !== 200) problems.push("hreflang " + match[1] + " " + code + ": " + match[2] + " on " + pagePath);
  }

  const footer = html.slice(html.lastIndexOf("<footer"));
  for (const name of FOOTER) {
    if (!footer.includes('href="' + name + '"') && !footer.includes('href="../' + name + '"')) {
      problems.push("footer misses " + name + " on " + pagePath);
    }
  }

  for (const match of html.matchAll(/<img\b[^>]*src="([^"]+)"/g)) {
    let target;
    try {
      target = new URL(match[1], localise(url));
    } catch {
      continue;
    }
    if (target.origin !== ORIGIN && target.origin !== SITE_ORIGIN) continue;
    const code = await status(target.href);
    if (code !== 200) problems.push("image " + code + ": " + target.href + " on " + pagePath);
  }

  for (const match of html.matchAll(/<script\b[^>]*src="([^"]+)"/g)) {
    let target;
    try {
      target = new URL(match[1], localise(url));
    } catch {
      continue;
    }
    if (target.origin !== ORIGIN && target.origin !== SITE_ORIGIN) continue;
    const code = await status(target.href);
    if (code !== 200) problems.push("script " + code + ": " + target.href + " on " + pagePath);
  }

  for (const match of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) {
    let target;
    try {
      target = new URL(match[1], localise(url));
    } catch {
      continue;
    }
    if (target.origin !== ORIGIN && target.origin !== SITE_ORIGIN) continue;
    const code = await status(target.href);
    if (code !== 200) problems.push("stylesheet " + code + ": " + target.href + " on " + pagePath);
  }
}

const externalList = [...external].sort();
for (const href of externalList) {
  let code = await status(href, "HEAD");
  if (code === 405 || code === 403 || code === 501 || String(code).startsWith("ERR")) {
    code = await status(href);
  }
  if (code !== 200 && code !== 206) problems.push("external " + code + ": " + href);
}

console.log("site: " + SITE);
console.log("crawled: " + BASE);
console.log("pages in sitemap: " + sitemapUrls.length);
console.log("external links: " + externalList.length);
console.log("problems: " + problems.length);
for (const problem of problems) console.log("  - " + problem);
process.exit(problems.length ? 1 : 0);
