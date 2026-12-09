/* File size limits and unreadable PDFs.
   A file over 100 MB is refused before it is read, a file over 25 MB still runs
   with a warning, and a locked or damaged PDF says so instead of nothing. */

import fs from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { test, expect } from "@playwright/test";
import { fixture, watchForErrors } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const { PDFDocument } = require("../vendor/pdf-lib.min.js");

const SOURCE = fixture("three-pages.pdf");
const LOCKED = fixture("locked.pdf");
const BROKEN = fixture("broken.pdf");

/* Every tool that takes a file. The pasted-HTML tool is not here: it has no
   upload, so the size limit does not apply to it. */
const FILE_TOOLS = [
  { page: "merge-pdf.html", error: "#merge-error" },
  { page: "split-pdf.html", error: "#tool-error" },
  { page: "compress-pdf.html", error: "#tool-error" },
  { page: "rotate-pdf.html", error: "#tool-error" },
  { page: "delete-pages.html", error: "#tool-error" },
  { page: "organize-pdf.html", error: "#tool-error" },
  { page: "crop-pdf.html", error: "#tool-error" },
  { page: "page-numbers.html", error: "#tool-error" },
  { page: "watermark.html", error: "#tool-error" },
  { page: "pdf-to-jpg.html", error: "#tool-error" },
  { page: "pdf-to-word.html", error: "#tool-error" },
  { page: "pdf-to-powerpoint.html", error: "#tool-error" },
  { page: "jpg-to-pdf.html", error: "#tool-error" },
  { page: "word-to-pdf.html", error: "#tool-error" },
  { page: "excel-to-pdf.html", error: "#tool-error" }
];

/* Builds the File inside the page: 101 MB is cheaper to make there than to
   move from the test process, and it goes through the real change handler. */
async function handOver(page, { name, type, megabytes }) {
  await page.evaluate(
    ({ name, type, megabytes }) => {
      const bytes = new Uint8Array(megabytes * 1024 * 1024);
      const file = new File([bytes], name, { type });
      const input = document.querySelector("#file-input");
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    },
    { name, type, megabytes }
  );
}

test("a file over 100 MB is refused on every tool that takes one", async ({ page }) => {
  const problems = watchForErrors(page);

  for (const tool of FILE_TOOLS) {
    await page.goto(tool.page);
    const isImage = tool.page === "jpg-to-pdf.html";
    await handOver(page, { name: "too-big" + (isImage ? ".png" : ".pdf"), type: isImage ? "image/png" : "application/pdf", megabytes: 101 });

    const error = page.locator(tool.error);
    await expect(error, tool.page).toBeVisible();
    await expect(error, tool.page).toContainText("100 MB");
    /* The big file must not be opened, and not added to a file list. */
    if (tool.page === "merge-pdf.html" || tool.page === "jpg-to-pdf.html") {
      await expect(page.locator("#file-list > *"), tool.page).toHaveCount(0);
    } else {
      await expect(page.locator("#doc-row"), tool.page).toBeHidden();
    }
  }

  expect(problems).toEqual([]);
});

test("a 26 MB PDF warns at 25 MB and the tool still works", async ({ page }) => {
  const problems = watchForErrors(page);

  const doc = await PDFDocument.load(fs.readFileSync(SOURCE));
  await doc.attach(crypto.randomBytes(26 * 1024 * 1024), "filler.bin", {
    mimeType: "application/octet-stream"
  });
  const buffer = Buffer.from(await doc.save());

  await page.goto("page-numbers.html");
  await page.setInputFiles("#file-input", { name: "large-report.pdf", mimeType: "application/pdf", buffer });

  const notice = page.locator("#file-warning");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("25 MB");

  /* A warning must not block the work. */
  await expect(page.locator("#doc-meta")).toContainText("3 pages");
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 45_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  expect(problems).toEqual([]);
});

test("a small file shows no size warning", async ({ page }) => {
  await page.goto("page-numbers.html");
  await page.setInputFiles("#file-input", SOURCE);
  /* The suite runs three engines at once and two of them convert long files, so
     a page can take a while to lay out. */
  await expect(page.locator("#doc-meta")).toContainText("3 pages", { timeout: 30_000 });
  await expect(page.locator("#file-warning")).toBeHidden();
});

for (const tool of ["rotate-pdf.html", "compress-pdf.html", "split-pdf.html"]) {
  test("a damaged PDF explains itself on " + tool, async ({ page }) => {
    const problems = watchForErrors(page);

    await page.goto(tool);
    await page.setInputFiles("#file-input", BROKEN);

    const error = page.locator("#tool-error");
    await expect(error).toBeVisible();
    await expect(error).toContainText(/damaged|could not be opened|not a PDF/i);
    await expect(page.locator("#doc-row")).toBeHidden();

    expect(problems).toEqual([]);
  });

  test("a locked PDF asks for the password to be removed on " + tool, async ({ page }) => {
    const problems = watchForErrors(page);

    await page.goto(tool);
    await page.setInputFiles("#file-input", LOCKED);

    const error = page.locator("#tool-error");
    await expect(error).toBeVisible();
    await expect(error).toContainText(/password-protected/i);
    await expect(page.locator("#doc-row")).toBeHidden();

    expect(problems).toEqual([]);
  });
}
