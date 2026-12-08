/* Cross-browser smoke test: merge, split, compress and images-to-PDF.
   Each test drives the real page in a real browser, reads the produced bytes
   back out of the page, and checks the PDF structure with pdf-lib.
   Run it with `npm test` in this folder (see playwright.config.mjs for projects). */

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument } = require("../vendor/pdf-lib.min.js");

const FIXTURES = path.join(import.meta.dirname, "fixtures");
const fixture = (name) => path.join(FIXTURES, name);

/* Anything the page reports as broken is a failure, not noise. */
function watchForErrors(page) {
  const problems = [];
  page.on("pageerror", (error) => problems.push("uncaught: " + error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push("console: " + message.text());
  });
  page.on("requestfailed", (request) =>
    problems.push("request failed: " + request.url() + " (" + request.failure().errorText + ")")
  );
  return problems;
}

/* The download is a blob: URL, so read it inside the page instead of relying on
   each engine's download plumbing. */
async function readDownload(page, selector) {
  const base64 = await page.evaluate(async (sel) => {
    const link = document.querySelector(sel);
    const response = await fetch(link.href);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }, selector);
  return new Uint8Array(Buffer.from(base64, "base64"));
}

async function expectValidPdf(bytes, pageCount) {
  expect(Buffer.from(bytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(pageCount);
  return pdf;
}

test("merge combines two PDFs into one document", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("merge-pdf.html");

  await page.setInputFiles("#file-input", [fixture("two-pages.pdf"), fixture("one-page.pdf")]);
  await expect(page.locator("#file-summary")).toContainText("2 files");
  await expect(page.locator("#merge-btn")).toBeEnabled();

  await page.click("#merge-btn");
  await expect(page.locator("#result-meta")).toContainText("3 pages", { timeout: 30_000 });
  await expect(page.locator("#merge-error")).toBeHidden();

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"), 3);
  expect(pdf.getPage(0).getSize().width).toBeCloseTo(595, 0);
  expect(problems).toEqual([]);
});

test("split extracts one page from a two-page PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("split-pdf.html");

  await page.setInputFiles("#file-input", [fixture("two-pages.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("2 pages");

  await page.fill("#page-range", "2");
  await expect(page.locator("#split-btn")).toBeEnabled();
  await page.click("#split-btn");

  await expect(page.locator("#result-meta")).toContainText("1 of 2 pages", { timeout: 30_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  await expectValidPdf(await readDownload(page, "#download-btn"), 1);
  expect(problems).toEqual([]);
});

test("compress rebuilds an image-heavy PDF as a smaller file", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("compress-pdf.html");

  await page.setInputFiles("#file-input", [fixture("image-heavy.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("2 pages", { timeout: 30_000 });
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.selectOption("#quality", "smallest");
  await page.click("#apply-btn");

  /* The fixture is a heavy image PDF, so the tool must hand back a smaller one;
     refusing with "no gain" would mean compression stopped working. */
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 45_000 });
  await expect(page.locator("#tool-error")).toBeHidden();
  await expect(page.locator("#result-meta")).toContainText("% smaller");

  const bytes = await readDownload(page, "#download-btn");
  expect(bytes.length).toBeLessThan(fs.statSync(fixture("image-heavy.pdf")).size);
  await expectValidPdf(bytes, 2);
  expect(problems).toEqual([]);
});

test("images to PDF turns a PNG into a one-page PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("jpg-to-pdf.html");

  await page.setInputFiles("#file-input", [fixture("photo.png")]);
  await expect(page.locator("#file-summary")).toContainText("1 image");
  await expect(page.locator("#create-btn")).toBeEnabled();

  await page.click("#create-btn");
  await expect(page.locator("#result-meta")).toContainText("1 page", { timeout: 30_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"), 1);
  /* 300 × 400 CSS pixels become 225 × 300 PDF points. */
  const size = pdf.getPage(0).getSize();
  expect(size.width).toBeCloseTo(225, 0);
  expect(size.height).toBeCloseTo(300, 0);
  expect(problems).toEqual([]);
});
