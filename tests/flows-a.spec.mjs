/* Real file flows for the five page tools: rotate, delete, organize, page
   numbers and watermark. Each test loads a three-page PDF, uses the tool the
   way a visitor would, and checks the bytes it hands back. */

import { test, expect } from "@playwright/test";
import {
  fixture,
  readDownload,
  expectValidPdf,
  readPageTexts,
  watchForErrors
} from "./helpers.mjs";

const SOURCE = fixture("three-pages.pdf");

/* Each page of the fixture says which page it is, so the order of the text
   proves the order of the pages in the output. */
const PAGE_LABELS = ["page 1 of 3", "page 2 of 3", "page 3 of 3"];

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

  /* Page 1 and page 3 must be the two that came out, in that order. */
  const pages = await readPageTexts(page, "#download-btn");
  expect(pages).toHaveLength(2);
  expect(pages[0].text).toContain(PAGE_LABELS[0]);
  expect(pages[1].text).toContain(PAGE_LABELS[2]);
  expect(pages[0].text + pages[1].text).not.toContain(PAGE_LABELS[1]);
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

  /* The move key makes 1,2,3 into 2,1,3, so the text must follow. */
  const pages = await readPageTexts(page, "#download-btn");
  expect(pages).toHaveLength(3);
  expect(pages[0].text).toContain(PAGE_LABELS[1]);
  expect(pages[1].text).toContain(PAGE_LABELS[0]);
  expect(pages[2].text).toContain(PAGE_LABELS[2]);
  expect(problems).toEqual([]);
});

test("page numbers stamps all three pages", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("page-numbers.html");
  await openDocument(page, { status: "3 pages previewed" });

  /* Start at 7: then 7, 8, 9 cannot be confused with the numbers that are
     already printed on the sample pages. */
  await page.fill("#start-number", "7");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#result-meta")).toContainText("3 pages numbered");
  await expect(page.locator("#result-meta")).toContainText("7–9");
  await expect(page.locator("#tool-error")).toBeHidden();

  await expectValidPdf(await readDownload(page, "#download-btn"), 3);

  /* The stamp is the last text drawn on each page. */
  const pages = await readPageTexts(page, "#download-btn");
  expect(pages).toHaveLength(3);
  for (let i = 0; i < 3; i++) {
    expect(pages[i].text).toContain(PAGE_LABELS[i]);
    expect(pages[i].items[pages[i].items.length - 1]).toBe(String(7 + i));
  }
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

  /* The text must be on every page, and the page text must stay. */
  const pages = await readPageTexts(page, "#download-btn");
  expect(pages).toHaveLength(3);
  for (let i = 0; i < 3; i++) {
    expect(pages[i].text).toContain("CONFIDENTIAL");
    expect(pages[i].text).toContain(PAGE_LABELS[i]);
  }
  expect(problems).toEqual([]);
});
