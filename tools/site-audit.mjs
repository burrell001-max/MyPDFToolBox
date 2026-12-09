/* Crawl the live site and report what is broken.

   node tools/site-audit.mjs [base-url]

   It reads sitemap.xml, then every page in it, and checks:
   - the status of each sitemap URL
   - every internal link on every page
   - every external link on every page
   - every hreflang target
   - the four footer links on every page
   - that each page has real text
   - that robots.txt points at the sitemap

   Exit code is 1 when something is broken, so it can run in CI. */

const BASE = (process.argv[2] || "https://burrell001-max.github.io/MyPDFToolBox/").replace(/\/?$/, "/");
const ORIGIN = new URL(BASE).origin;
const FOOTER = ["privacy.html", "terms.html", "about.html", "contact.html"];

const problems = [];
const checked = new Map();

async function status(url, method = "GET") {
  const key = method + " " + url;
  if (checked.has(key)) return checked.get(key);
  let result;
  try {
    const response = await fetch(url, { method, redirect: "follow" });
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

/* A project site keeps its robots.txt inside the project folder, not at the
   domain root, so read the one that belongs to this site. */
const robotsResponse = await fetch(BASE + "robots.txt");
const robots = robotsResponse.status === 200 ? await robotsResponse.text() : "";
if (robotsResponse.status !== 200) {
  problems.push("robots.txt is " + robotsResponse.status + " at " + BASE + "robots.txt");
} else if (!robots.includes("Sitemap: " + BASE + "sitemap.xml")) {
  problems.push("robots.txt does not point at " + BASE + "sitemap.xml");
}

const pages = new Map();
for (const url of sitemapUrls) {
  const code = await status(url);
  if (code !== 200) problems.push("sitemap URL " + code + ": " + url);
  if (code !== 200) continue;
  pages.set(url, await (await fetch(url)).text());
}

const external = new Set();
for (const [url, html] of pages) {
  const pagePath = new URL(url).pathname;

  if (textOf(html).length < 400) problems.push("thin page (" + textOf(html).length + " chars): " + url);

  for (const match of html.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
    const href = match[1].trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
    if (href.startsWith("javascript:")) {
      problems.push("javascript: link on " + url);
      continue;
    }
    let target;
    try {
      target = new URL(href, url);
    } catch {
      problems.push("bad href " + href + " on " + url);
      continue;
    }
    if (target.origin !== ORIGIN) {
      external.add(target.href);
      continue;
    }
    if (!target.pathname.startsWith(new URL(BASE).pathname)) {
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
    const target = new URL(match[1], url);
    if (target.origin !== ORIGIN) continue;
    const code = await status(target.href);
    if (code !== 200) problems.push("image " + code + ": " + target.href + " on " + pagePath);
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

console.log("pages in sitemap: " + sitemapUrls.length);
console.log("external links: " + externalList.length);
console.log("problems: " + problems.length);
for (const problem of problems) console.log("  - " + problem);
process.exit(problems.length ? 1 : 0);
