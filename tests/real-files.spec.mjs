/* Realistic files through the converters.
   report.docx has headings, bullets, a numbered list, a table and an image;
   workbook.xlsx has two sheets, merged cells and formulas; scanned.pdf is a
   picture with no text layer; fifty-pages.pdf is long enough to show up any
   limit. The point is not only that a file comes out, but that the page really
   holds the content. */

import { test, expect } from "@playwright/test";
import {
  fixture,
  watchForErrors,
  readDownload,
  readDownloadAt,
  readPageTexts,
  readPageTextsOfBytes,
  expectValidPdf,
  measureInkOfBytes,
  JSZip
} from "./helpers.mjs";

test.setTimeout(240_000);

const EXCEL_TEXT = [
  "Quarterly costs",
  "Hosting",
  "Domain",
  "Total",
  "21",
  "23",
  "Notes",
  "All figures are in euros.",
  "22.05"
];

test("word-to-pdf prints the whole report, even when the page is scrolled", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("word-to-pdf.html");
  await page.setInputFiles("#file-input", fixture("report.docx"));
  await expect(page.locator("#apply-btn")).toBeEnabled();

  /* People scroll before they click Convert. html2canvas used to keep that
     scroll and print a blank sheet. */
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 150_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  const pdf = await expectValidPdf(bytes);
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);

  /* The print is one picture per page, so count the ink. The Word page has no
     pdf.js, so the drawing is done on a page tool. */
  const reader = await page.context().newPage();
  await reader.goto("page-numbers.html");
  const ink = await measureInkOfBytes(reader, bytes);
  await reader.close();
  expect(ink[0], "page 1 is blank").toBeGreaterThan(2);

  expect(problems).toEqual([]);
});

test("excel-to-pdf keeps both sheets, the merged title and the formula results", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("excel-to-pdf.html");
  await page.setInputFiles("#file-input", fixture("workbook.xlsx"));
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 150_000 });

  const bytes = await readDownload(page, "#download-btn");
  await expectValidPdf(bytes, 2);

  /* The sheet page has no pdf.js, so the text is read on a page tool. */
  const reader = await page.context().newPage();
  await reader.goto("page-numbers.html");
  const pages = await readPageTextsOfBytes(reader, bytes);
  await reader.close();

  const text = pages.map((entry) => entry.text).join(" ");
  for (const word of EXCEL_TEXT) {
    expect(text, "the PDF is missing " + word).toContain(word);
  }
  /* The merged title is printed once, not once per column. */
  expect(text.match(/Quarterly costs/g)).toHaveLength(1);
  /* A formula must show its result, not its own text. */
  expect(text).not.toContain("SUM(");
  expect(text).not.toContain("B5*");

  expect(problems).toEqual([]);
});

test("pdf-to-word says a scan has no text instead of writing an empty file", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("pdf-to-word.html");
  await page.setInputFiles("#file-input", fixture("scanned.pdf"));
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");

  await expect(page.locator("#result-meta")).toContainText("No text layer found", { timeout: 90_000 });
  await expect(page.locator("#download-btn")).toBeHidden();

  expect(problems).toEqual([]);
});

test("pdf-to-word carries fifty pages of text into the docx", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("pdf-to-word.html");
  await page.setInputFiles("#file-input", fixture("fifty-pages.pdf"));
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 180_000 });
  await expect(page.locator("#result-meta")).toContainText("50 pages");

  const zip = await JSZip.loadAsync(await readDownload(page, "#download-btn"));
  const xml = await zip.file("word/document.xml").async("string");
  const text = xml.replace(/<[^>]+>/g, " ");
  expect(text).toContain("page 1 of 50");
  expect(text).toContain("page 50 of 50");

  expect(problems).toEqual([]);
});

test("pdf-to-powerpoint turns fifty pages into fifty slides", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("pdf-to-powerpoint.html");
  await page.setInputFiles("#file-input", fixture("fifty-pages.pdf"));
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 240_000 });

  const zip = await JSZip.loadAsync(await readDownload(page, "#download-btn"));
  const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  expect(slides).toHaveLength(50);

  expect(problems).toEqual([]);
});

test("pdf-to-jpg makes one picture per page of a scan", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("pdf-to-jpg.html");
  await page.setInputFiles("#file-input", fixture("scanned.pdf"));
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");
  await expect(page.locator("#result-list a")).toHaveCount(2, { timeout: 120_000 });

  for (let i = 0; i < 2; i++) {
    const jpeg = await readDownloadAt(page, "#result-list a", i);
    expect(jpeg[0]).toBe(0xff);
    expect(jpeg[1]).toBe(0xd8);
    expect(jpeg.length).toBeGreaterThan(10_000);
  }

  expect(problems).toEqual([]);
});

test("page-numbers stamps the last of fifty pages with 50", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("page-numbers.html");
  await page.setInputFiles("#file-input", fixture("fifty-pages.pdf"));
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#result-meta")).toContainText("50 pages numbered");

  const pages = await readPageTexts(page, "#download-btn");
  expect(pages).toHaveLength(50);
  expect(pages[49].text).toContain("page 50 of 50");
  expect(pages[49].items[pages[49].items.length - 1]).toBe("50");

  expect(problems).toEqual([]);
});

test("rotate turns all fifty pages and keeps them", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("rotate-pdf.html");
  await page.setInputFiles("#file-input", fixture("fifty-pages.pdf"));
  await expect(page.locator("#doc-meta")).toContainText("50 pages");
  await page.click("#rotate-all-right");
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 120_000 });

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"), 50);
  expect(pdf.getPage(0).getRotation().angle).toBe(90);
  expect(pdf.getPage(49).getRotation().angle).toBe(90);

  expect(problems).toEqual([]);
});

test("compress explains that a text PDF cannot get smaller", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("compress-pdf.html");
  await page.setInputFiles("#file-input", fixture("fifty-pages.pdf"));
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");

  /* Turning fifty text pages into pictures makes the file bigger, so the tool
     keeps the original and says why. */
  await expect(page.locator("#no-gain")).toContainText("did not get smaller", { timeout: 120_000 });
  await expect(page.locator("#download-btn")).toBeHidden();

  expect(problems).toEqual([]);
});
