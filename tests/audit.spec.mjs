/* Static audit of every page in the site.

   These checks read the files on disk, so they are fast and they cover all 232
   pages, not just the ones a browser test happens to open. They guard the
   things a visitor notices first: a label for a tool that is not ready, a
   footer without the legal pages, a page with no words on it, and a sitemap or
   hreflang link that points at a page which does not exist. */

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
/* The domain is written once, in CNAME, and read from there. */
const CNAME = fs.readFileSync(path.join(ROOT, "CNAME"), "utf8").trim();
const SITE = "https://" + CNAME + "/";
const FOOTER_PAGES = ["privacy.html", "terms.html", "about.html", "contact.html"];

const languages = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "languages.json"), "utf8"))
  .filter((language) => language.enabled)
  .map((language) => language.code);

/* Every page that is part of the site: the English root and one folder per
   enabled language. */
const pages = [];
for (const entry of fs.readdirSync(ROOT)) {
  if (entry.endsWith(".html")) pages.push(entry);
}
for (const code of languages) {
  if (code === "en") continue;
  const folder = path.join(ROOT, code);
  if (!fs.existsSync(folder)) continue;
  for (const entry of fs.readdirSync(folder)) {
    if (entry.endsWith(".html")) pages.push(code + "/" + entry);
  }
}

function read(page) {
  return fs.readFileSync(path.join(ROOT, page), "utf8");
}

function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

test("the page list is the whole site", () => {
  expect(pages.length).toBeGreaterThan(200);
});

test("no page offers a tool that is not ready", () => {
  const offenders = [];
  for (const page of pages) {
    const html = read(page);
    if (/>\s*(Soon|Coming soon)\s*</i.test(html) || /class="[^"]*soon/i.test(html)) {
      offenders.push(page);
    }
  }
  expect(offenders).toEqual([]);
});

test("no page carries an empty advertising or placeholder box", () => {
  const offenders = [];
  for (const page of pages) {
    const html = read(page);
    if (/class="[^"]*(ad-slot|advert-slot|ad-placeholder|placeholder-box|sponsored)/i.test(html)) {
      offenders.push(page);
    }
  }
  expect(offenders).toEqual([]);
});

test("every page has written content", () => {
  /* A 404 page is short on purpose: a heading, a sentence, the tools that do
     exist and the footer. Every other page carries a full page of words. */
  const thin = [];
  for (const page of pages) {
    const words = visibleText(read(page)).split(/\s+/).filter(Boolean).length;
    const floor = page.endsWith("404.html") ? 60 : 120;
    if (words < floor) thin.push(page + " (" + words + " words)");
  }
  expect(thin).toEqual([]);
});

test("every page links the four legal pages in its footer", () => {
  const missing = [];
  for (const page of pages) {
    const html = read(page);
    const footer = html.slice(html.lastIndexOf("<footer"));
    for (const name of FOOTER_PAGES) {
      if (!footer.includes('href="' + name + '"') && !footer.includes('href="../' + name + '"')) {
        missing.push(page + " misses " + name);
      }
    }
  }
  expect(missing).toEqual([]);
});

test("CNAME names the domain the site is served from", () => {
  expect(CNAME).toMatch(/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i);
  expect(CNAME).not.toContain("/");
  expect(CNAME).not.toContain(" ");
});

test("every page points its canonical and sharing tags at the new domain", () => {
  const wrong = [];
  for (const page of pages) {
    /* The error page is noindex and carries no canonical on purpose. */
    if (page.endsWith("404.html")) continue;
    const html = read(page);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/);
    if (!canonical) {
      wrong.push(page + " has no canonical");
      continue;
    }
    if (!canonical[1].startsWith(SITE)) wrong.push(page + " canonical is " + canonical[1]);

    for (const match of html.matchAll(/<meta property="og:url" content="([^"]+)"/g)) {
      if (!match[1].startsWith(SITE)) wrong.push(page + " og:url is " + match[1]);
    }
    for (const match of html.matchAll(/(?:og:image|twitter:image)" content="([^"]+)"/g)) {
      if (!match[1].startsWith(SITE)) wrong.push(page + " image is " + match[1]);
    }
    for (const match of html.matchAll(/"url":\s*"([^"]+)"/g)) {
      if (!match[1].startsWith(SITE)) wrong.push(page + " JSON-LD url is " + match[1]);
    }
    if (/burrell001-max\.github\.io/.test(html)) wrong.push(page + " still holds the old address");
  }
  expect(wrong).toEqual([]);
});

test("a page still served from github.io sends the visitor to the canonical address", () => {
  const nav = fs.readFileSync(path.join(ROOT, "js", "nav.js"), "utf8");
  const at = nav.indexOf("/\\.github\\.io$/i");
  expect(at, "nav.js needs the github.io guard").toBeGreaterThan(-1);
  const guard = nav.slice(at, at + 400);
  expect(guard).toContain("hostname");
  expect(guard).toContain('link[rel="canonical"]');
  expect(guard).toContain("location.replace");
  /* Every indexable page needs a canonical, or the redirect has no target.
     The error pages are noindex and carry none. */
  for (const page of pages) {
    if (page.endsWith("404.html")) continue;
    expect(read(page), page).toMatch(/<link rel="canonical" href="https:\/\//);
  }
});

test("robots.txt points at the sitemap on the new domain", () => {
  const robots = fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
  expect(robots).toContain("Sitemap: " + SITE + "sitemap.xml");
  expect(robots).toContain("User-agent: *");
  expect(robots).not.toContain("burrell001-max");
});

test("every sitemap URL is a page that exists", () => {
  const xml = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1].trim());
  expect(urls.length).toBeGreaterThan(200);
  expect(xml).not.toContain("burrell001-max");

  const broken = [];
  for (const url of urls) {
    if (!url.startsWith(SITE)) {
      broken.push(url + " is outside the site");
      continue;
    }
    let file = url.slice(SITE.length);
    if (file === "" || file.endsWith("/")) file += "index.html";
    if (!fs.existsSync(path.join(ROOT, file))) broken.push(url + " has no file");
  }
  expect(broken).toEqual([]);
});

test("every hreflang link points at a page that exists", () => {
  const broken = [];
  for (const page of pages) {
    const html = read(page);
    for (const match of html.matchAll(/hreflang="([^"]+)"[^>]*href="([^"]+)"/g)) {
      const href = match[2];
      if (!href.startsWith(SITE)) {
        broken.push(page + " -> " + href + " is outside the site");
        continue;
      }
      let file = href.slice(SITE.length);
      if (file === "" || file.endsWith("/")) file += "index.html";
      if (!fs.existsSync(path.join(ROOT, file))) broken.push(page + " -> " + href);
    }
  }
  expect(broken).toEqual([]);
});

test("no hreflang link names a language that is switched off", () => {
  const off = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "languages.json"), "utf8"))
    .filter((language) => !language.enabled)
    .map((language) => language.code);
  const found = [];
  for (const page of pages) {
    const html = read(page);
    for (const code of off) {
      if (html.includes('hreflang="' + code + '"')) found.push(page + " names " + code);
    }
  }
  expect(found).toEqual([]);
});
