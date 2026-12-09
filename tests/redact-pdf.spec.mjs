/* Redact PDF: the box must remove the text, not just cover it.
   one-page.pdf carries real words. After a box is drawn over the page and the
   file is exported, the download is read back with pdf.js: it must hold no text
   at all, because every page is now a picture. */

import fs from "node:fs";
import { test, expect } from "@playwright/test";
import {
  fixture,
  watchForErrors,
  readDownload,
  readPageTextsOfBytes,
  expectValidPdf
} from "./helpers.mjs";

test.setTimeout(150_000);

/* The page view is about 1070 px tall. A tall window keeps the whole page on
   screen, so a drag across it really covers every word. */
test.use({ viewport: { width: 1280, height: 1400 } });

const ORIGINAL_WORDS = ["MyPDFToolBox", "distinctive", "split result"];

async function loadSample(page, name = "one-page.pdf") {
  await page.goto("redact-pdf.html");
  await page.setInputFiles("#file-input", fixture(name));
  await expect(page.locator(".redact-page").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#apply-btn")).toBeEnabled({ timeout: 30_000 });
}

/* Cover the page from corner to corner, leaving a hair of margin so the drag
   is inside the overlay even in engines that round pointer positions. */
async function drawFullPageBox(page, pageIndex = 0) {
  const overlay = page.locator(".redact-overlay").nth(pageIndex);
  await overlay.scrollIntoViewIfNeeded();
  const box = await overlay.boundingBox();
  expect(box.y, "the page is above the window").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "the page runs past the window").toBeLessThanOrEqual(
    page.viewportSize().height + 1
  );
  await page.mouse.move(box.x + box.width * 0.03, box.y + box.height * 0.03);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.97, box.y + box.height * 0.97, { steps: 4 });
  await page.mouse.up();
}

test("a box over the page removes the text from the download", async ({ page }) => {
  const problems = watchForErrors(page);
  await loadSample(page);

  /* The sample really has text before we start. */
  const before = await readPageTextsOfBytes(page, fs.readFileSync(fixture("one-page.pdf")));
  const originalText = before.map((entry) => entry.text).join(" ");
  for (const word of ORIGINAL_WORDS) {
    expect(originalText).toContain(word);
  }

  /* The warning about pictures must be on screen. */
  await expect(page.locator("#image-warning")).toContainText("Pages become pictures");

  await drawFullPageBox(page);
  await expect(page.locator(".redact-box")).toHaveCount(1);
  await expect(page.locator("#file-summary")).toContainText("1 box");

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  const pdf = await expectValidPdf(bytes, 1);
  expect(pdf.getPageCount()).toBe(1);

  const after = await readPageTextsOfBytes(page, bytes);
  expect(after).toHaveLength(1);
  expect(after[0].text.trim(), "redacted page still holds text").toBe("");
  for (const word of ORIGINAL_WORDS) {
    expect(after[0].text).not.toContain(word);
  }

  expect(problems).toEqual([]);
});

test("a box can be removed before the file is written", async ({ page }) => {
  const problems = watchForErrors(page);
  await loadSample(page);

  await drawFullPageBox(page);
  await expect(page.locator(".redact-box")).toHaveCount(1);
  await expect(page.locator("#file-summary")).toContainText("1 box");

  /* A press without movement on the box takes it away again. */
  await page.locator(".redact-box").first().click();
  await expect(page.locator(".redact-box")).toHaveCount(0);
  await expect(page.locator("#undo-btn")).toBeDisabled();

  /* A second box can be drawn on top of the first one. */
  await drawFullPageBox(page);
  await drawFullPageBox(page);
  await expect(page.locator(".redact-box")).toHaveCount(2);

  /* Undo removes one box at a time, and Clear takes the rest. */
  await page.click("#undo-btn");
  await expect(page.locator(".redact-box")).toHaveCount(1);
  await page.click("#clear-boxes-btn");
  await expect(page.locator(".redact-box")).toHaveCount(0);
  await expect(page.locator("#file-summary")).toContainText("0 boxes");

  expect(problems).toEqual([]);
});

test("a password-protected file gets a clear message", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("redact-pdf.html");
  await page.setInputFiles("#file-input", fixture("protected.pdf"));
  await expect(page.locator("#tool-error")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#tool-error")).toContainText("Unlock PDF");
  await expect(page.locator("#apply-btn")).toBeDisabled();

  expect(problems).toEqual([]);
});
