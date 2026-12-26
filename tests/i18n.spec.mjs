/* Translations: the language files, the translated pages and the language
   selector in the navbar. */

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));

const en = read("i18n/en.json");
const config = read("i18n/languages.json");
const enabled = config.filter((language) => language.enabled);
const disabled = config.filter((language) => !language.enabled);
const languageFiles = fs
  .readdirSync(path.join(ROOT, "i18n"))
  .filter((file) => /^[a-z]{2}\.json$/.test(file) && file !== "en.json")
  .sort();

const translatedPages = (code) =>
  fs
    .readdirSync(path.join(ROOT, code))
    .filter((file) => file.endsWith(".html"))
    .sort();

function pageText(file) {
  const html = fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* English text should never survive on a translated page. Names, formats,
   units and code values are the same in every language, so they are skipped. */
const SAME_IN_EVERY_LANGUAGE =
  /^(MyPDFToolBox|PDF|JPG|PNG|DOCX|XLSX|PPTX|CSV|HTML|JPEG|OCR PDF|XLS|Times New Roman|Web — 96 DPI|Standard — 150 DPI|\d+ pt|script, iframe.*|Cookies|Legal|English|Email|FAQ|Domain|Hosting|Position|Text|Type|Item|Contact|Contact — MyPDFToolBox)$/;

const englishSentences = Object.keys(en).filter(
  (key) => key.length >= 12 && /\s/.test(key) && !SAME_IN_EVERY_LANGUAGE.test(key)
);

test("every language file has exactly the English keys", () => {
  expect(languageFiles.length).toBeGreaterThan(0);
  const expected = Object.keys(en).sort();
  for (const file of languageFiles) {
    const dictionary = read("i18n/" + file);
    expect(Object.keys(dictionary).sort(), file).toEqual(expected);
    for (const key of expected) {
      expect(typeof dictionary[key], file + " " + key).toBe("string");
      expect(dictionary[key].trim().length, file + " " + key).toBeGreaterThan(0);
    }
  }
});

test("no translated page keeps an English sentence", () => {
  for (const file of languageFiles) {
    const code = file.replace(".json", "");
    const offenders = [];
    for (const page of translatedPages(code)) {
      const text = pageText(path.join(code, page));
      for (const sentence of englishSentences) {
        if (text.includes(sentence)) offenders.push(code + "/" + page + ": " + sentence.slice(0, 60));
      }
    }
    expect(offenders.slice(0, 15), file).toEqual([]);
  }
});

/* The check above only looks for text that already has a key, so a sentence
   with no key at all stays English and passes. This test compares the text of
   each translated page with the English page, node by node, and fails on any
   node that is still the English one. A brand, an address, a library name or a
   word that every language spells the same way is not a gap. */
const KEPT_AS_IS = new Set([
  "info@mypdftoolbox.xyz",
  "mypdftoolbox.com",
  "mypdftoolbox",
  "mypdftoolbox-theme",
  "mypdftoolbox-consent",
  /* The word "Guides" is the same in English and French. */
  "guides",
  "pdf-lib",
  "pdf.js",
  "pdfjs",
  "pptxgenjs",
  "mammoth",
  "sheetjs",
  "html2pdf",
  "tesseract",
  /* The ad slot keeps the same uppercase label on every page. */
  "advertisement",
  /* Cookie name used by Google ads. */
  "ide"
]);

const SAME_WORD =
  /^(pdf|pdfs|jpg|jpeg|png|gif|webp|svg|docx|doc|xlsx|xls|csv|pptx|ppt|html|css|ocr|api|faq|dpi|pt|a4|letter|blob|mypdftoolbox|contact|legal|cookies|cookie|email|domain|hosting|position|text|type|item|english|web|standard|edit)$/i;

/* The parts of a page a visitor reads, in document order. */
function textNodes(file) {
  const html = fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const out = [];
  for (const match of html.matchAll(/>([^<>]+)</g)) {
    const text = match[1].replace(/\s+/g, " ").trim();
    if (text) out.push(text);
  }
  return out;
}

function englishWordsLeft(text) {
  /* An address and a size preset read the same in every language. So do web
     addresses, cookie names and tracking IDs, so they are not English text. */
  const plain = text
    .replace(/[\w.+-]+@[\w.-]+/g, " ")
    .replace(/\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?/gi, " ")
    .replace(/__\S+/g, " ")
    .replace(/\S*\d\S*/g, " ")
    .replace(/&[a-z]+;|&#\d+;/gi, " ");
  return (plain.match(/[A-Za-z][A-Za-z'’-]{2,}/g) || []).filter(
    (word) => !SAME_WORD.test(word) && !KEPT_AS_IS.has(word.toLowerCase())
  );
}

test("no translated page keeps English text that has no key", () => {
  const englishPages = fs
    .readdirSync(ROOT)
    .filter((file) => file.endsWith(".html"))
    .sort();

  for (const file of languageFiles) {
    const code = file.replace(".json", "");
    const offenders = [];
    for (const page of translatedPages(code)) {
      if (!englishPages.includes(page)) continue;
      const source = textNodes(page);
      const built = textNodes(path.join(code, page));
      if (source.length !== built.length) {
        offenders.push(
          code + "/" + page + ": English has " + source.length + " text nodes, the page has " + built.length
        );
        continue;
      }
      for (let index = 0; index < source.length; index++) {
        if (source[index] !== built[index]) continue;
        if (!englishWordsLeft(built[index]).length) continue;
        offenders.push(code + "/" + page + ": " + built[index].slice(0, 70));
      }
    }
    expect(offenders.slice(0, 15), file).toEqual([]);
  }
});

test("translated pages declare their language, canonical and alternates", () => {
  const codes = languageFiles.map((file) => file.replace(".json", ""));
  for (const code of codes) {
    for (const page of translatedPages(code)) {
      const html = pageText(path.join(code, page));
      expect(html.length).toBeGreaterThan(0);
    }

    const home = fs.readFileSync(path.join(ROOT, code, "index.html"), "utf8");
    expect(home).toMatch(new RegExp('<html lang="' + code + '"'));
    expect(home).toContain('href="https://mypdftoolbox.xyz/' + code + '/index.html"');
    expect(home).toContain('hreflang="' + code + '"');
    expect(home).toContain('hreflang="en"');
    expect(home).toContain('hreflang="x-default"');
  }
});

test("every translated URL is in the sitemap", () => {
  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  for (const file of languageFiles) {
    const code = file.replace(".json", "");
    for (const page of translatedPages(code)) {
      /* The error page is deliberately kept out of the sitemap. */
      if (page === "404.html") continue;
      /* The home page is listed as a folder, not as index.html. */
      const url = page === "index.html" ? "/" + code + "/" : "/" + code + "/" + page;
      expect(sitemap, code + "/" + page).toContain(url);
    }
  }
});

test("the language button sits between the tool menu and the theme toggle", async ({ page }) => {
  await page.goto("/index.html");
  const button = page.locator(".nav-lang .lang-btn");
  await expect(button).toBeVisible();
  await expect(button).toContainText("English");
  await expect(button).toHaveAttribute("aria-expanded", "false");

  const order = await page.evaluate(() => {
    const navItems = Array.from(document.querySelectorAll(".nav-list > li"));
    const lang = document.querySelector(".nav-lang");
    const allTools = Array.from(document.querySelectorAll(".nav-dd")).pop();
    const toggle = document.querySelector(".theme-toggle");
    return {
      langAfterTools: navItems.indexOf(lang) > navItems.indexOf(allTools),
      langBeforeToggle: Boolean(lang.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING)
    };
  });
  expect(order).toEqual({ langAfterTools: true, langBeforeToggle: true });
});

test("the panel opens, shows the active language and closes on Escape", async ({ page }) => {
  await page.goto("/index.html");
  const button = page.locator(".nav-lang .lang-btn");
  const panel = page.locator(".lang-panel");

  await expect(panel).toHaveCSS("visibility", "hidden");
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(panel).toHaveCSS("visibility", "visible");
  await expect(panel.locator(".lang-opt")).toHaveCount(enabled.length);
  await expect(panel.locator(".lang-opt.is-active")).toContainText("English");
  await expect(panel.locator(".lang-opt.is-active .lang-tick")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toHaveCSS("visibility", "hidden");
});

test("the panel closes on an outside click and moves with the arrow keys", async ({ page }) => {
  await page.goto("/index.html");
  const button = page.locator(".nav-lang .lang-btn");
  await button.click();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".lang-opt").nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator(".lang-opt").nth(0)).toBeFocused();

  await page.locator(".site-footer").click({ position: { x: 10, y: 10 } });
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("choosing a language opens the translated page and is remembered", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator(".nav-lang .lang-btn").click();
  await page.locator('.lang-opt[hreflang="es"]').click();
  await page.waitForURL("**/es/index.html");

  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator(".lang-btn")).toContainText("Español");
  await expect(page.locator(".lang-opt.is-active")).toContainText("Español");
  const stored = await page.evaluate(() => localStorage.getItem("mypdftoolbox-lang"));
  expect(stored).toBe("es");
});

test("the selector works in the dark theme", async ({ page }) => {
  await page.goto("/index.html");
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.locator(".nav-lang .lang-btn").click();
  const panel = page.locator(".lang-panel");
  await expect(panel).toHaveCSS("visibility", "visible");
  const colours = await panel.evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, colour: style.color };
  });
  expect(colours.background).not.toBe("rgb(255, 255, 255)");
});

test("the selector lives inside the hamburger menu on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("/index.html");
  const button = page.locator(".nav-lang .lang-btn");
  await expect(button).toBeHidden();

  await page.locator(".nav-toggle").click();
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.locator(".lang-panel")).toBeVisible();
  const columns = await page
    .locator(".lang-panel")
    .evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(1);
});

test("the browser language is only suggested, never forced", async ({ browser }) => {
  const context = await browser.newContext({ locale: "es-ES" });
  const page = await context.newPage();
  await page.goto("/index.html");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const hint = page.locator(".lang-hint");
  await expect(hint).toBeVisible();
  await expect(hint.locator('a[hreflang="es"]')).toBeVisible();

  await hint.locator("[data-lang-hint-close]").click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".lang-hint")).toHaveCount(0);
  await context.close();
});

test("long translated words do not break buttons, cards or menus", async ({ page }) => {
  const codes = ["en", ...languageFiles.map((file) => file.replace(".json", ""))];

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const code of codes) {
      for (const name of ["index.html", "merge-pdf.html"]) {
        await page.goto("/" + (code === "en" ? "" : code + "/") + name);

        const bad = await page.evaluate(() => {
          const out = [];
          const viewport = document.documentElement.clientWidth;
          if (document.documentElement.scrollWidth > viewport + 1) {
            out.push("page scrolls sideways: " + document.documentElement.scrollWidth + " > " + viewport);
          }

          const nodes = document.querySelectorAll(
            ".lang-btn, .nav-dd-trigger, .nav-list > li > a, .filter-pill, .tool-card, .tool-card h3, .btn, .dropzone, .site-footer, .hero h1"
          );

          for (const node of nodes) {
            const box = node.getBoundingClientRect();
            if (!box.width) continue;
            const style = getComputedStyle(node);
            const clipped =
              node.scrollWidth > node.clientWidth + 1 &&
              (style.overflowX !== "visible" || style.whiteSpace === "nowrap");
            if (clipped || box.right > viewport + 1 || box.left < -1) {
              out.push((node.className || node.tagName) + ": " + node.textContent.trim().slice(0, 40));
            }
          }

          return out;
        });

        expect(bad, width + "px " + code + "/" + name).toEqual([]);
      }
    }
  }
});

test("the language config decides what is built and linked", async ({ page }) => {
  expect(config).toHaveLength(11);
  expect(new Set(config.map((language) => language.code)).size).toBe(11);
  expect(config[0].code).toBe("en");
  expect(enabled.length).toBeGreaterThan(0);

  const script = fs.readFileSync(path.join(ROOT, "js", "languages.js"), "utf8");
  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");

  for (const language of enabled) {
    expect(script, language.code).toContain('"code": "' + language.code + '"');
    if (language.code !== "en") {
      expect(fs.existsSync(path.join(ROOT, language.code, "index.html")), language.code).toBe(true);
      expect(Object.keys(read("i18n/" + language.code + ".json")).length, language.code).toBe(
        Object.keys(en).length
      );
    }
  }

  for (const language of disabled) {
    expect(script, language.code).not.toContain('"code": "' + language.code + '"');
    expect(sitemap, language.code).not.toContain("https://mypdftoolbox.xyz/" + language.code + "/");
    expect(fs.existsSync(path.join(ROOT, language.code)), language.code).toBe(false);
    for (const page of ["index.html", "merge-pdf.html", "privacy.html"]) {
      const html = fs.readFileSync(path.join(ROOT, page), "utf8");
      expect(html, page + " " + language.code).not.toContain('hreflang="' + language.code + '"');
    }
  }

  await page.goto("/index.html");
  await expect(page.locator(".lang-opt")).toHaveCount(enabled.length);
  expect(await page.locator(".lang-opt-name").allTextContents()).toEqual(
    enabled.map((language) => language.name)
  );
});

test("each page takes its direction from the config", async ({ page }) => {
  for (const language of enabled) {
    await page.goto("/" + (language.code === "en" ? "" : language.code + "/") + "index.html");
    await expect(page.locator("html"), language.code).toHaveAttribute("lang", language.code);
    await expect(page.locator("html"), language.code).toHaveAttribute("dir", language.dir);
  }

  const css = fs.readFileSync(path.join(ROOT, "css", "styles.css"), "utf8");
  expect(css).toContain('[dir="rtl"]');
});

test("every translated tool page loads with no script errors", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  const nativeName = {
    es: "Español",
    fr: "Français",
    de: "Deutsch",
    pt: "Português",
    it: "Italiano",
    ru: "Русский",
    id: "Bahasa Indonesia"
  };

  for (const file of languageFiles) {
    const code = file.replace(".json", "");
    const name = nativeName[code] || code;
    await page.goto("/" + code + "/merge-pdf.html");
    await expect(page.locator("h1"), code).toBeVisible();
    await expect(page.locator("html"), code).toHaveAttribute("lang", code);
    await expect(page.locator(".lang-btn"), code).toContainText(name);
  }

  expect(errors).toEqual([]);
});
