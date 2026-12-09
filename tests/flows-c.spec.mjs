/* Real file flows for the six conversion tools, in every engine.
   Each test uploads a committed sample, runs the tool, reads the produced file
   back out of the page, and checks its structure (pdf-lib for PDFs, JSZip for
   .pptx/.docx). Run with `npx playwright test flows-c.spec.mjs`. */

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import {
  fixture,
  watchForErrors,
  readDownload,
  expectValidPdf,
  measureInkOfBytes,
  JSZip
} from "./helpers.mjs";

/* html2pdf and PptxGenJS take their time, so these tests get more than 60s. */
test.setTimeout(180_000);

async function openTool(page, pageFile, problems) {
  const response = await page.goto(pageFile);
  expect(response.status()).toBe(200);
  return problems;
}

test("jpg-to-pdf builds two pages in upload order from two JPGs", async ({ page }) => {
  const problems = watchForErrors(page);
  await openTool(page, "jpg-to-pdf.html", problems);

  await page.setInputFiles("#file-input", [fixture("photo-a.jpg"), fixture("photo-b.jpg")]);
  await expect(page.locator("#file-summary")).toContainText("2 images");
  await expect(page.locator("#create-btn")).toBeEnabled();

  await page.click("#create-btn");
  await expect(page.locator("#result-meta")).toContainText("2 pages from 2 images", {
    timeout: 60_000
  });
  await expect(page.locator("#tool-error")).toBeHidden();

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"), 2);
  /* 96 CSS pixels per inch become 72 points per inch. */
  const first = pdf.getPage(0).getSize();
  expect(first.width).toBeCloseTo(450, 0);
  expect(first.height).toBeCloseTo(600, 0);
  const second = pdf.getPage(1).getSize();
  expect(second.width).toBeCloseTo(600, 0);
  expect(second.height).toBeCloseTo(450, 0);

  expect(problems).toEqual([]);
});

test("pdf-to-powerpoint turns three pages into three slides", async ({ page }) => {
  const problems = watchForErrors(page);
  await openTool(page, "pdf-to-powerpoint.html", problems);

  await page.setInputFiles("#file-input", [fixture("three-pages.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("3 pages");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#result-meta")).toContainText("3 slides from 3 pages", {
    timeout: 120_000
  });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  /* A .pptx is a ZIP of XML parts. */
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  const zip = await JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files);
  expect(names).toContain("ppt/presentation.xml");
  expect(names).toContain("ppt/slides/slide1.xml");
  expect(names).toContain("ppt/slides/slide2.xml");
  expect(names).toContain("ppt/slides/slide3.xml");
  expect(names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))).toHaveLength(3);
  const presentation = await zip.file("ppt/presentation.xml").async("string");
  expect(presentation).toContain("<p:presentation");

  expect(problems).toEqual([]);
});

test("pdf-to-word writes a docx with the text from three pages", async ({ page }) => {
  const problems = watchForErrors(page);
  await openTool(page, "pdf-to-word.html", problems);

  await page.setInputFiles("#file-input", [fixture("three-pages.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("3 pages");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#result-meta")).toContainText("3 pages", { timeout: 90_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  const zip = await JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files);
  expect(names).toContain("word/document.xml");
  expect(names).toContain("[Content_Types].xml");

  /* The sample PDF has a real text layer, so the words must survive the trip. */
  const documentXml = await zip.file("word/document.xml").async("string");
  expect(documentXml).toContain("<w:document");
  expect(documentXml).toContain("<w:t");
  const text = documentXml.replace(/<[^>]+>/g, "");
  expect(text).toContain("MyPDFToolBox");
  expect(text).toContain("Sample C - page 1 of 3");

  expect(problems).toEqual([]);
});

test("word-to-pdf turns a docx into a valid PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await openTool(page, "word-to-pdf.html", problems);

  await page.setInputFiles("#file-input", [fixture("sample.docx")]);
  await expect(page.locator("#pages-status")).toContainText("Ready to print");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#tool-error")).toBeHidden();
  await expect(page.locator("#result-meta")).toContainText("from sample.docx");

  const bytes = await readDownload(page, "#download-btn");
  const pdf = await expectValidPdf(bytes);
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);

  /* The markup is printed as a picture, so the page must hold some ink. */
  const reader = await page.context().newPage();
  await reader.goto("page-numbers.html");
  const ink = await measureInkOfBytes(reader, bytes);
  await reader.close();
  /* The sample is three short paragraphs, so a few tenths of a percent is
     normal; a blank page is exactly zero. */
  expect(ink[0], "the printed page is blank").toBeGreaterThan(0.1);

  expect(problems).toEqual([]);
});

test("excel-to-pdf turns a spreadsheet into a valid PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await openTool(page, "excel-to-pdf.html", problems);

  await page.setInputFiles("#file-input", [fixture("sample.xlsx")]);
  await expect(page.locator("#doc-meta")).toContainText("1 sheet");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#result-meta")).toContainText("1 sheet", { timeout: 90_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"));
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  /* A4 landscape, as the result line says. */
  const size = pdf.getPage(0).getSize();
  expect(size.width).toBeGreaterThan(size.height);

  expect(problems).toEqual([]);
});

test("html-to-pdf turns pasted markup into a valid PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await openTool(page, "html-to-pdf.html", problems);

  const snippet = fs.readFileSync(fixture("snippet.html"), "utf8");
  await page.fill("#html-input", snippet);
  await expect(page.locator("#html-preview")).toContainText("Quarterly report");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#tool-error")).toBeHidden();
  await expect(page.locator("#result-meta")).toContainText("A4");

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"));
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);

  expect(problems).toEqual([]);
});
