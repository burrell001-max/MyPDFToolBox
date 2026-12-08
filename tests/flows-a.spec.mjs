/* Real file flows for the five page tools: rotate, delete, organize, page
   numbers and watermark. Each test loads a three-page PDF, uses the tool the
   way a visitor would, and checks the bytes it hands back. */

import { test, expect } from "@playwright/test";
import {
  fixture,
  readDownload,
  expectValidPdf,
  watchForErrors
} from "./helpers.mjs";

const SOURCE = fixture("three-pages.pdf");

async function openDocument(page, options) {
  await page.setInputFiles("#file-input", [SOURCE]);
  await expect(page.locator("#doc-meta")).toContainText("3 pages");
  if (options && options.status) {
    await expect(page.locator("#pages-status")).toContainText(options.status, { timeout: 30_000 });
  }
}

test("rotate turns all three pages by 90 degrees", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("rotate-pdf.html");
  await openDocument(page, { status: "3 pages previewed" });

  await page.click("#rotate-all-right");
  await expect(page.locator("#file-summary")).toContainText("3 pages rotated");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#result-meta")).toContainText("3 pages rotated");
  await expect(page.locator("#tool-error")).toBeHidden();

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"), 3);
  for (let i = 0; i < 3; i++) {
    expect(pdf.getPage(i).getRotation().angle).toBe(90);
  }
  expect(problems).toEqual([]);
});

test("delete removes page 2 and keeps the other two", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("delete-pages.html");
  await openDocument(page, { status: "3 pages previewed" });

  await page.click('button.page-card[data-page="2"]');
  await expect(page.locator("#file-summary")).toContainText("1 page marked of 3");
  await expect(page.locator("#delete-btn")).toBeEnabled();

  await page.click("#delete-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#result-meta")).toContainText("3 pages → 2 pages");
  await expect(page.locator("#tool-error")).toBeHidden();

  await expectValidPdf(await readDownload(page, "#download-btn"), 2);
  expect(problems).toEqual([]);
});

test("organize saves the new page order", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("organize-pdf.html");
  await openDocument(page, { status: "drag a tile" });

  /* Move the first page one position later: 1,2,3 becomes 2,1,3. */
  await page.click('.page-card[data-page="1"] button[data-move="1"]');
  await expect(page.locator("#file-summary")).toContainText("order changed");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#result-meta")).toContainText("3 pages in the new order");
  await expect(page.locator("#tool-error")).toBeHidden();

  await expectValidPdf(await readDownload(page, "#download-btn"), 3);
  expect(problems).toEqual([]);
});

test("page numbers stamps all three pages", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("page-numbers.html");
  await openDocument(page, { status: "3 pages previewed" });
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#result-meta")).toContainText("3 pages numbered");
  await expect(page.locator("#tool-error")).toBeHidden();

  await expectValidPdf(await readDownload(page, "#download-btn"), 3);
  expect(problems).toEqual([]);
});

test("watermark stamps the given text on all three pages", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("watermark.html");
  await openDocument(page, { status: "3 pages previewed" });

  await page.fill("#watermark-text", "CONFIDENTIAL");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#result-meta")).toContainText("CONFIDENTIAL");
  await expect(page.locator("#result-meta")).toContainText("3 pages");
  await expect(page.locator("#tool-error")).toBeHidden();

  await expectValidPdf(await readDownload(page, "#download-btn"), 3);
  expect(problems).toEqual([]);
});
