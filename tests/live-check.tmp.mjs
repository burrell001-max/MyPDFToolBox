import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument } = require("../vendor/pdf-lib.min.js");

const BASE = "https://burrell001-max.github.io/MyPDFToolBox/";
const FIX = path.join(import.meta.dirname, "fixtures");
const OUT = "C:/Users/Kent/AppData/Local/Temp/";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("response", (r) => { if (r.status() >= 400) errors.push("http " + r.status() + " " + r.url()); });

await page.goto(BASE + "merge-pdf.html", { waitUntil: "load" });
await page.setInputFiles("#file-input", [path.join(FIX, "two-pages.pdf"), path.join(FIX, "one-page.pdf")]);
await page.waitForTimeout(1500);
console.log("summary:", await page.locator("#file-summary").textContent().catch(() => "(none)"));
console.log("merge enabled:", await page.locator("#merge-btn").isEnabled());
await page.click("#merge-btn");
try {
  await page.locator("#result").waitFor({ state: "visible", timeout: 45000 });
  console.log("RESULT BOX: visible");
} catch {
  console.log("RESULT BOX: did not appear");
}
console.log("heading:", await page.locator("#result h2").textContent().catch(() => "(none)"));
console.log("meta:", await page.locator("#result-meta").textContent().catch(() => "(none)"));

const href = await page.locator("#download-btn").getAttribute("href").catch(() => null);
const name = await page.locator("#download-btn").getAttribute("download").catch(() => null);
console.log("download href:", href ? href.slice(0, 20) : null, "name:", name);

if (href && href.startsWith("blob:")) {
  const base64 = await page.evaluate(async () => {
    const link = document.querySelector("#download-btn");
    const bytes = new Uint8Array(await (await fetch(link.href)).arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  });
  const bytes = Buffer.from(base64, "base64");
  fs.writeFileSync(OUT + "live-merged.pdf", bytes);
  console.log("bytes:", bytes.length, "header:", bytes.subarray(0, 5).toString("ascii"));
  const pdf = await PDFDocument.load(bytes);
  console.log("pages:", pdf.getPageCount());
}

await page.locator("#result").screenshot({ path: OUT + "live-merge-result.png" }).catch(() => {});

/* A real click, so the browser's own download path is used too. */
try {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.click("#download-btn")]);
  const saved = OUT + "live-download-" + download.suggestedFilename();
  await download.saveAs(saved);
  console.log("download:", download.suggestedFilename(), fs.statSync(saved).size, "bytes");
} catch (e) {
  console.log("download failed:", e.message);
}

console.log("merge errors:", errors.length ? errors : "none");

/* Every tool page: loads, shows its dropzone or input, and logs no error. */
const tools = [
  "merge-pdf", "split-pdf", "compress-pdf", "rotate-pdf", "organize-pdf", "delete-pages",
  "page-numbers", "watermark", "crop-pdf", "edit-pdf", "sign-pdf", "protect-pdf",
  "unlock-pdf", "redact-pdf", "ocr-pdf", "repair-pdf", "jpg-to-pdf", "pdf-to-jpg",
  "word-to-pdf", "excel-to-pdf", "html-to-pdf", "pdf-to-powerpoint", "pdf-to-word"
];

for (const tool of tools) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const bad = [];
  p.on("pageerror", (e) => bad.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error") bad.push("console: " + m.text()); });
  p.on("response", (r) => { if (r.status() >= 400) bad.push("http " + r.status() + " " + r.url()); });
  try {
    const res = await p.goto(BASE + tool + ".html", { waitUntil: "load", timeout: 30000 });
    await p.waitForTimeout(800);
    const hasInput = await p.locator("#file-input").count();
    const h1 = await p.locator("h1").textContent().catch(() => "");
    console.log(tool, "status", res.status(), "h1:", h1.trim().slice(0, 40), "input:", hasInput, bad.length ? "PROBLEMS " + bad.join(" | ") : "ok");
  } catch (e) {
    console.log(tool, "FAILED", e.message);
  }
  await p.close();
}

await browser.close();
