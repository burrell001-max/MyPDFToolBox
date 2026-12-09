/* Unlock PDF: a really encrypted file (AES-256, password "secret123") is opened
   with the right password and comes back without the lock; the wrong password
   gets a clear message and no download. */

import { test, expect } from "@playwright/test";
import { fixture, watchForErrors, readDownload } from "./helpers.mjs";

test.setTimeout(120_000);

const PASSWORD = "secret123";

async function openProtected(page) {
  await page.goto("unlock-pdf.html");
  await page.setInputFiles("#file-input", fixture("protected.pdf"));
  await expect(page.locator("#file-status")).toContainText("password-protected", { timeout: 30_000 });
  await expect(page.locator("#apply-btn")).toBeEnabled();
}

test("the right password removes the lock", async ({ page }) => {
  const problems = watchForErrors(page);
  await openProtected(page);

  await page.fill("#password-input", PASSWORD);
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  expect(Buffer.from(bytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  expect(Buffer.from(bytes).includes(Buffer.from("/Encrypt")), "the copy is still encrypted").toBe(false);

  /* The real proof: pdf.js opens it with no password at all. */
  const pages = await page.evaluate(async (base64) => {
    const binary = atob(base64);
    const data = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
    const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
    const count = doc.numPages;
    await doc.destroy();
    return count;
  }, Buffer.from(bytes).toString("base64"));
  expect(pages).toBe(2);

  expect(problems).toEqual([]);
});

test("a wrong password says so and offers no download", async ({ page }) => {
  const problems = watchForErrors(page);
  await openProtected(page);

  await page.fill("#password-input", "not-the-password");
  await page.click("#apply-btn");

  await expect(page.locator("#tool-error")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("#tool-error")).toContainText("does not open this file");
  await expect(page.locator("#download-btn")).toBeHidden();
  await expect(page.locator("#result")).toBeHidden();

  expect(problems).toEqual([]);
});

test("a file with no password is reported, not unlocked", async ({ page }) => {
  await page.goto("unlock-pdf.html");
  await page.setInputFiles("#file-input", fixture("two-pages.pdf"));
  await expect(page.locator("#file-status")).toContainText("not password-protected", { timeout: 30_000 });
  await expect(page.locator("#apply-btn")).toBeDisabled();
});
