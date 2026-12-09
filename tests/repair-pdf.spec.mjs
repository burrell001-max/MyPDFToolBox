/* Repair PDF: a file with a broken index comes back with its pages, a file with
   a password is reported as locked rather than damaged, and a badly broken file
   either comes back or is refused with an honest message. */

import { test, expect } from "@playwright/test";
import { fixture, watchForErrors, readDownload, expectValidPdf } from "./helpers.mjs";

test.setTimeout(240_000);

async function dropFile(page, name) {
  await page.goto("repair-pdf.html");
  await page.setInputFiles("#file-input", fixture(name));
  await expect(page.locator("#apply-btn")).toBeEnabled();
}

test("a damaged PDF is repaired and keeps both pages", async ({ page }) => {
  const problems = watchForErrors(page);
  await dropFile(page, "damaged.pdf");

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  const pdf = await expectValidPdf(bytes, 2);
  expect(pdf.getPageCount()).toBe(2);

  /* The first route copies the original pages, so the text survives. */
  await expect(page.locator("#result-title")).toContainText("repaired");
  expect(problems).toEqual([]);
});

test("a locked PDF is reported as locked, not as damaged", async ({ page }) => {
  const problems = watchForErrors(page);
  await dropFile(page, "protected.pdf");

  await page.click("#apply-btn");
  await expect(page.locator("#tool-error")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#tool-error")).toContainText(/password/i);
  await expect(page.locator("#download-btn")).toBeHidden();

  expect(problems).toEqual([]);
});

test("a badly broken PDF is repaired or refused with an honest message", async ({ page }) => {
  const problems = watchForErrors(page);
  await dropFile(page, "broken.pdf");

  await page.click("#apply-btn");

  const outcome = await Promise.race([
    page
      .locator("#download-btn")
      .waitFor({ state: "visible", timeout: 120_000 })
      .then(() => "download"),
    page
      .locator("#tool-error")
      .waitFor({ state: "visible", timeout: 120_000 })
      .then(() => "error")
  ]);

  if (outcome === "download") {
    const bytes = await readDownload(page, "#download-btn");
    const pdf = await expectValidPdf(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  } else {
    await expect(page.locator("#tool-error")).toContainText(/could not be repaired/i);
    await expect(page.locator("#download-btn")).toBeHidden();
  }

  expect(problems).toEqual([]);
});
