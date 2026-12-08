/* Real file flows for merge, split, crop, compress and PDF to JPG.
   Each test loads a fixture, runs the tool, reads the produced bytes back out of
   the page and checks the result. Run with `npm test` in this folder. */

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import {
  fixture,
  readDownload,
  readDownloadAt,
  expectValidPdf,
  watchForErrors,
  JSZip
} from "./helpers.mjs";

const JPEG_SOI = [0xff, 0xd8, 0xff];

function expectJpeg(bytes, label) {
  for (let i = 0; i < JPEG_SOI.length; i++) {
    expect(bytes[i], label + " is not a JPEG").toBe(JPEG_SOI[i]);
  }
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

test("split extracts pages 2-3 of a three-page PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("split-pdf.html");

  await page.setInputFiles("#file-input", [fixture("three-pages.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("3 pages");

  await page.fill("#page-range", "2-3");
  await expect(page.locator("#split-btn")).toBeEnabled();
  await page.click("#split-btn");

  await expect(page.locator("#result-meta")).toContainText("2 of 3 pages", { timeout: 30_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  await expectValidPdf(await readDownload(page, "#download-btn"), 2);
  expect(problems).toEqual([]);
});

test("crop trims margins from every page", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("crop-pdf.html");

  await page.setInputFiles("#file-input", [fixture("three-pages.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("3 pages");
  await expect(page.locator("#pages-status")).toContainText("3 pages previewed", {
    timeout: 30_000
  });

  /* 20 mm off each side: a visible trim that still leaves a printable page. */
  for (const field of ["#crop-top", "#crop-right", "#crop-bottom", "#crop-left"]) {
    await page.fill(field, "20");
  }
  await expect(page.locator("#options-error")).toBeHidden();
  await expect(page.locator("#apply-btn")).toBeEnabled();
  await page.click("#apply-btn");

  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"), 3);
  for (let i = 0; i < 3; i++) {
    const box = pdf.getPage(i).getMediaBox();
    expect(box.width, "page " + (i + 1) + " width").toBeLessThan(595);
    expect(box.height, "page " + (i + 1) + " height").toBeLessThan(842);
    expect(box.width).toBeGreaterThan(400);
    expect(box.height).toBeGreaterThan(600);
  }
  expect(problems).toEqual([]);
});

test("compress shrinks an image-heavy PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("compress-pdf.html");

  await page.setInputFiles("#file-input", [fixture("image-heavy.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("2 pages", { timeout: 30_000 });
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.selectOption("#quality", "smallest");
  await page.click("#apply-btn");

  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 45_000 });
  await expect(page.locator("#tool-error")).toBeHidden();
  await expect(page.locator("#result-meta")).toContainText("% smaller");

  const bytes = await readDownload(page, "#download-btn");
  expect(bytes.length).toBeLessThan(fs.statSync(fixture("image-heavy.pdf")).size);
  await expectValidPdf(bytes, 2);
  expect(problems).toEqual([]);
});

test("PDF to JPG turns each page into a JPEG and one ZIP", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("pdf-to-jpg.html");

  await page.setInputFiles("#file-input", [fixture("three-pages.pdf")]);
  await expect(page.locator("#doc-meta")).toContainText("3 pages");
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.selectOption("#image-size", "96");
  await page.click("#apply-btn");

  await expect(page.locator("#result-list a")).toHaveCount(3, { timeout: 45_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const names = await page.locator("#result-list a").evaluateAll((links) =>
    links.map((link) => link.getAttribute("download"))
  );
  expect(names).toEqual(["page-1.jpg", "page-2.jpg", "page-3.jpg"]);

  for (let i = 0; i < 3; i++) {
    expectJpeg(await readDownloadAt(page, "#result-list a", i), names[i]);
  }

  /* The ZIP holds the same three JPEGs, so one download is also valid. */
  const zip = await JSZip.loadAsync(await readDownload(page, "#download-btn"));
  const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  expect(entries.sort()).toEqual(["page-1.jpg", "page-2.jpg", "page-3.jpg"]);
  for (const name of entries) {
    expectJpeg(new Uint8Array(await zip.file(name).async("uint8array")), name);
  }

  expect(problems).toEqual([]);
});
