/* Load-and-initialise check for all sixteen tool pages, in every engine.
   A page passes when it loads without errors, its own script has wired the
   dropzone (pressing Enter opens the file picker), the PDF engine it depends on
   is present, and the controls the tool needs are in the page. This does not
   process a file for these twelve — smoke.spec.mjs covers that for four tools. */

import { test, expect } from "@playwright/test";
import { watchForErrors } from "./helpers.mjs";

/* Engine globals each page's script expects. Checking the global means the
   vendor bundle not only downloaded but parsed in this engine. */
const ENGINE_CHECKS = {
  pdfLib: "typeof window.PDFLib === 'object' && typeof window.PDFLib.PDFDocument === 'function'",
  pdfjs:
    "typeof window.pdfjsLib === 'object' && /pdf\\.worker\\.min\\.js$/.test(String((window.pdfjsLib.GlobalWorkerOptions || {}).workerSrc || ''))",
  tools: "typeof window.PDFTools === 'object'",
  jszip: "typeof window.JSZip === 'function'",
  pptx: "typeof window.PptxGenJS === 'function'",
  docx: "typeof window.docx === 'object'",
  mammoth: "typeof window.mammoth === 'object'",
  html2pdf: "typeof window.html2pdf === 'function'",
  xlsx: "typeof window.XLSX === 'object'",
  jspdf: "!!(window.jspdf && window.jspdf.jsPDF)",
  qpdf: "typeof window.Module === 'function'",
  tesseract: "typeof window.Tesseract === 'object'"
};

const TOOLS = [
  { page: "merge-pdf.html", heading: "Merge PDF files", primary: "#merge-btn", engines: ["pdfLib"] },
  { page: "split-pdf.html", heading: "Split PDF files", primary: "#split-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "rotate-pdf.html", heading: "Rotate PDF pages", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "delete-pages.html", heading: "Delete PDF pages", primary: "#delete-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "organize-pdf.html", heading: "Organize PDF pages", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "page-numbers.html", heading: "Add page numbers to a PDF", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "watermark.html", heading: "Watermark a PDF", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "jpg-to-pdf.html", heading: "JPG to PDF", primary: "#create-btn", engines: ["pdfLib", "tools"] },
  { page: "pdf-to-jpg.html", heading: "PDF to JPG", primary: "#apply-btn", engines: ["pdfjs", "jszip", "tools"] },
  { page: "crop-pdf.html", heading: "Crop PDF pages", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "compress-pdf.html", heading: "Compress PDF", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  {
    page: "pdf-to-powerpoint.html",
    heading: "PDF to PowerPoint",
    primary: "#apply-btn",
    engines: ["pdfjs", "pptx", "tools"]
  },
  { page: "word-to-pdf.html", heading: "Word to PDF", primary: "#apply-btn", engines: ["mammoth", "html2pdf"] },
  { page: "excel-to-pdf.html", heading: "Excel to PDF", primary: "#apply-btn", engines: ["xlsx", "jspdf"] },
  { page: "pdf-to-word.html", heading: "PDF to Word", primary: "#apply-btn", engines: ["pdfjs", "docx", "tools"] },
  { page: "html-to-pdf.html", heading: "HTML to PDF", primary: "#apply-btn", engines: ["html2pdf"], noDropzone: true },
  { page: "sign-pdf.html", heading: "Sign PDF", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "edit-pdf.html", heading: "Edit PDF", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "protect-pdf.html", heading: "Protect PDF", primary: "#apply-btn", engines: ["pdfjs", "qpdf"] },
  { page: "unlock-pdf.html", heading: "Unlock PDF files", primary: "#apply-btn", engines: ["pdfjs", "qpdf"] },
  { page: "redact-pdf.html", heading: "Redact PDF", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tools"] },
  { page: "ocr-pdf.html", heading: "OCR PDF", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "tesseract", "tools"] },
  { page: "repair-pdf.html", heading: "Repair PDF files Basic", primary: "#apply-btn", engines: ["pdfLib", "pdfjs", "qpdf", "tools"] }
];

for (const tool of TOOLS) {
  test(`${tool.page} loads and initialises`, async ({ page }) => {
    const problems = watchForErrors(page);

    const response = await page.goto(tool.page);
    expect(response.status()).toBe(200);
    /* By name, because HTML to PDF also previews a heading of its own. */
    await expect(page.getByRole("heading", { level: 1, name: tool.heading, exact: true })).toBeVisible();
    await expect(page.locator(tool.primary)).toBeAttached();

    /* nav.js builds the shared header; if it did not run, the page is half-dead. */
    await expect(page.locator("header[data-js-nav='true']")).toBeAttached();

    /* Every engine bundle this page needs must have parsed, not just downloaded. */
    const engines = await page.evaluate(
      (checks) => checks.map(([name, source]) => [name, Boolean(eval(source))]),
      tool.engines.map((name) => [name, ENGINE_CHECKS[name]])
    );
    for (const [name, ok] of engines) {
      expect(ok, `${tool.page}: ${name} did not initialise`).toBe(true);
    }

    if (tool.noDropzone) {
      /* HTML to PDF has no file picker: it previews the sample markup on load. */
      await expect(page.locator("#html-input")).not.toHaveValue("");
      await expect(page.locator("#html-preview")).toContainText("Quarterly report");
    } else {
      await expect(page.locator("#dropzone")).toBeVisible();
      await expect(page.locator("#file-input")).toBeAttached();

      /* Pressing Enter is handled by the tool's own script, so a file picker
         opening proves that script is attached and running, not merely present. */
      await page.locator("#dropzone").focus();
      const opened = page.waitForEvent("filechooser", { timeout: 5_000 }).then(
        () => true,
        () => false
      );
      await page.keyboard.press("Enter");
      expect(await opened, `${tool.page}: Enter on the dropzone did not open the file picker`).toBe(
        true
      );
    }

    expect(problems).toEqual([]);
  });
}
