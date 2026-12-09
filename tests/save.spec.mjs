/* Saving the finished file: its name, the success line under the result, and
   the warning on the editing tools when work is still unsaved. */

import { test, expect } from "@playwright/test";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument } = require("../vendor/pdf-lib.min.js");

const FIXTURES = path.join(import.meta.dirname, "fixtures");
const fixture = (name) => path.join(FIXTURES, name);

async function readDownload(page, selector) {
  const base64 = await page.evaluate(async (sel) => {
    const link = document.querySelector(sel);
    const bytes = new Uint8Array(await (await fetch(link.href)).arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }, selector);
  return new Uint8Array(Buffer.from(base64, "base64"));
}

test("merge names the file after the first source file", async ({ page }) => {
  await page.goto("merge-pdf.html");
  await page.setInputFiles("#file-input", [fixture("two-pages.pdf"), fixture("one-page.pdf")]);
  await page.click("#merge-btn");
  await expect(page.locator("#result")).toBeVisible({ timeout: 30_000 });

  const name = await page.locator("#download-btn").getAttribute("download");
  expect(name).toBe("two-pages-merged.pdf");
  expect(name.endsWith(".pdf")).toBe(true);

  const meta = (await page.locator("#result-meta").textContent()) || "";
  expect(meta).toContain("two-pages-merged.pdf");
  expect(meta).toMatch(/\d(\.\d)?\s?(B|KB|MB)/);

  const bytes = await readDownload(page, "#download-btn");
  expect(Buffer.from(bytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(3);
});

test("compress names the file after the source file", async ({ page }) => {
  await page.goto("compress-pdf.html");
  await page.setInputFiles("#file-input", [fixture("image-heavy.pdf")]);

  const button = page.locator("#apply-btn");
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 60_000 });

  const name = await page.locator("#download-btn").getAttribute("download");
  expect(name).toBe("image-heavy-compressed.pdf");

  const meta = (await page.locator("#result-meta").textContent()) || "";
  expect(meta).toContain("image-heavy-compressed.pdf");
});

test("split names the file after the source file", async ({ page }) => {
  await page.goto("split-pdf.html");
  await page.setInputFiles("#file-input", [fixture("two-pages.pdf")]);
  await page.waitForTimeout(1500);

  const name = await page.evaluate(() => window.PDFTools.fileName("extracted"));
  expect(name).toBe("two-pages-extracted.pdf");
});

test("editing tools mark loaded work as unsaved", async ({ page }) => {
  const pages = [
    "edit-pdf",
    "sign-pdf",
    "redact-pdf",
    "watermark",
    "page-numbers",
    "crop-pdf",
    "organize-pdf"
  ];

  for (const name of pages) {
    await page.goto(name + ".html");
    await expect(page.locator("html"), name).toHaveAttribute("data-unsaved", "false");
    await page.setInputFiles("#file-input", [fixture("two-pages.pdf")]);
    await expect(page.locator("html"), name).toHaveAttribute("data-unsaved", "true");
  }
});

test("tools that only read a file do not warn", async ({ page }) => {
  await page.goto("merge-pdf.html");
  await page.setInputFiles("#file-input", [fixture("two-pages.pdf")]);
  await expect(page.locator("html")).not.toHaveAttribute("data-unsaved", "true");

  await page.goto("compress-pdf.html");
  await page.setInputFiles("#file-input", [fixture("image-heavy.pdf")]);
  await expect(page.locator("html")).not.toHaveAttribute("data-unsaved", "true");
});

test("the warning clears once the finished file is downloaded", async ({ page }) => {
  await page.goto("watermark.html");
  await page.setInputFiles("#file-input", [fixture("two-pages.pdf")]);
  await expect(page.locator("html")).toHaveAttribute("data-unsaved", "true");

  await page.evaluate(() => {
    const button = document.getElementById("download-btn");
    button.click();
  });
  await expect(page.locator("html")).toHaveAttribute("data-unsaved", "false");
});
