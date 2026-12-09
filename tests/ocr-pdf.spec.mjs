/* OCR PDF: an image-only page gains a real text layer, and the picture stays.
   scan-text.pdf is a picture of printed words, so before OCR no text exists. */

import { test, expect } from "@playwright/test";
import {
  fixture,
  watchForErrors,
  readDownload,
  readPageTexts,
  expectValidPdf,
  measureInkOfBytes
} from "./helpers.mjs";

test.setTimeout(300_000);

test("ocr-pdf puts a searchable text layer over a scanned page", async ({ page }) => {
  const problems = watchForErrors(page);

  await page.goto("ocr-pdf.html");
  await expect(page.getByRole("heading", { level: 1, name: "OCR PDF", exact: true })).toBeVisible();

  await page.setInputFiles("#file-input", fixture("scan-text.pdf"));
  await expect(page.locator("#doc-row")).toBeVisible();
  await expect(page.locator("#file-summary")).toContainText("1 page");
  await expect(page.locator("#ocr-language")).toHaveValue("eng");

  await page.click("#apply-btn");
  await expect(page.locator("#progress-wrap")).toBeVisible();
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 240_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  await expectValidPdf(bytes, 1);

  const pages = await readPageTexts(page, "#download-btn");
  const text = pages.map((entry) => entry.text).join(" ").toLowerCase();
  expect(text, "no OCR words found").toContain("northwind");
  expect(text, "the invoice line is missing").toContain("invoice");

  /* The page is still the scan, not a blank sheet. */
  const ink = await measureInkOfBytes(page, bytes);
  expect(ink[0], "the page picture was lost").toBeGreaterThan(1);

  expect(problems).toEqual([]);
});
