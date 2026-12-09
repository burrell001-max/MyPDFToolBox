/* Shared helpers for the smoke tests. */

import path from "node:path";
import { expect } from "@playwright/test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument } = require("../vendor/pdf-lib.min.js");
export const JSZip = require("../vendor/jszip.min.js");

export const FIXTURES = path.join(import.meta.dirname, "fixtures");
export const fixture = (name) => path.join(FIXTURES, name);

/* Anything the page reports as broken is a failure, not noise. */
export function watchForErrors(page) {
  const problems = [];
  page.on("pageerror", (error) => problems.push("uncaught: " + error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push("console: " + message.text());
  });
  page.on("requestfailed", (request) =>
    problems.push("request failed: " + request.url() + " (" + request.failure().errorText + ")")
  );
  return problems;
}

/* The download is a blob: URL, so read it inside the page instead of relying on
   each engine's download plumbing. */
export async function readDownload(page, selector) {
  const base64 = await page.evaluate(async (sel) => {
    const link = document.querySelector(sel);
    const response = await fetch(link.href);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }, selector);
  return new Uint8Array(Buffer.from(base64, "base64"));
}

/* Same, for a tool that offers one link per produced file (PDF to JPG). */
export async function readDownloadAt(page, selector, index) {
  const hrefs = await page.locator(selector).evaluateAll((links) => links.map((link) => link.href));
  const href = hrefs[index];
  if (!href) {
    throw new Error("No download link at " + selector + "[" + index + "]");
  }
  const base64 = await page.evaluate(async (url) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }, href);
  return new Uint8Array(Buffer.from(base64, "base64"));
}

/* Text of each page of the downloaded file, read by the same pdf.js build the
   site uses. Returns { text, items } per page; items keeps one entry per
   drawText call, which is how the stamping tools add their text. */
export async function readPageTexts(page, selector) {
  return page.evaluate(async (sel) => {
    const link = document.querySelector(sel);
    const bytes = new Uint8Array(await (await fetch(link.href)).arrayBuffer());
    const doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    const out = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pdfPage = await doc.getPage(n);
      const content = await pdfPage.getTextContent();
      const items = content.items.map((item) => item.str).filter((str) => str.trim() !== "");
      out.push({ text: items.join(" "), items });
      pdfPage.cleanup();
    }
    await doc.destroy();
    return out;
  }, selector);
}

export async function expectValidPdf(bytes, pageCount) {
  expect(Buffer.from(bytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  const pdf = await PDFDocument.load(bytes);
  if (pageCount !== undefined) {
    expect(pdf.getPageCount()).toBe(pageCount);
  }
  return pdf;
}
