/* Edit PDF: the page loads, and the marks the user adds are written into a real
   PDF instead of being painted on a picture of one. */

import { test, expect } from "@playwright/test";
import { fixture, watchForErrors, readDownload, readPageTexts, expectValidPdf } from "./helpers.mjs";

test.setTimeout(120_000);

test("edit-pdf.html loads and initialises", async ({ page }) => {
  const problems = watchForErrors(page);

  const response = await page.goto("edit-pdf.html");
  expect(response.status()).toBe(200);

  await expect(page.getByRole("heading", { level: 1, name: "Edit PDF", exact: true })).toBeVisible();
  await expect(page.locator("#apply-btn")).toBeAttached();
  await expect(page.locator("header[data-js-nav='true']")).toBeAttached();

  const engines = await page.evaluate(() => ({
    pdfLib: typeof window.PDFLib === "object" && typeof window.PDFLib.PDFDocument === "function",
    pdfjs:
      typeof window.pdfjsLib === "object" &&
      /pdf\.worker\.min\.js$/.test(String((window.pdfjsLib.GlobalWorkerOptions || {}).workerSrc || "")),
    tools: typeof window.PDFTools === "object"
  }));
  expect(engines).toEqual({ pdfLib: true, pdfjs: true, tools: true });

  await page.locator("#dropzone").focus();
  const opened = page.waitForEvent("filechooser", { timeout: 5_000 }).then(
    () => true,
    () => false
  );
  await page.keyboard.press("Enter");
  expect(await opened).toBe(true);

  expect(problems).toEqual([]);
});

test("a password-protected PDF is refused with a clear message", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("edit-pdf.html");
  await page.setInputFiles("#file-input", fixture("protected.pdf"));

  await expect(page.locator("#tool-error")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#tool-error")).toContainText(/password/i);
  await expect(page.locator("#dropzone")).toBeVisible();
  await expect(page.locator("#editor-panel")).toBeHidden();

  /* A refused file is a handled case, not a broken page. */
  expect(problems).toEqual([]);
});

async function openSample(page) {
  await page.setInputFiles("#file-input", fixture("one-page.pdf"));
  await expect(page.locator("#editor-panel")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".ed-page canvas").first()).toBeVisible({ timeout: 30_000 });
}

/* Drag on the page from inside the page itself: the page is much taller than
window, and a coordinate read outside can go stale when an engine scrolls. */
async function dragOnPage(page, tool, from, to) {
  await page.click('[data-tool="' + tool + '"]');
  await page.evaluate(
    ([fromPoint, toPoint]) => {
      const layer = document.querySelector(".ed-layer");
      const rect = layer.getBoundingClientRect();
      const x = (value) => rect.left + rect.width * value;
      const y = (value) => rect.top + value;
      const options = (cx, cy, buttons) => ({
        bubbles: true,
        clientX: cx,
        clientY: cy,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        buttons
      });
      layer.dispatchEvent(new PointerEvent("pointerdown", options(x(fromPoint.x), y(fromPoint.y), 1)));
      for (let step = 1; step <= 5; step++) {
        const cx = x(fromPoint.x + ((toPoint.x - fromPoint.x) * step) / 5);
        const cy = y(fromPoint.y + ((toPoint.y - fromPoint.y) * step) / 5);
        window.dispatchEvent(new PointerEvent("pointermove", options(cx, cy, 1)));
      }
      window.dispatchEvent(new PointerEvent("pointerup", options(x(toPoint.x), y(toPoint.y), 0)));
    },
    [from, to]
  );
}

/* Puts the top of the page view at a known point, for the click test. */
async function visiblePageBox(page) {
  await page.evaluate(() => {
    const pages = document.getElementById("pages");
    pages.scrollTop = 0;
    const offset = pages.getBoundingClientRect().top - 280;
    window.scrollBy(0, offset);
  });
  await page.waitForTimeout(120);
  return page.evaluate(() => {
    const layer = document.querySelector(".ed-layer");
    const rect = layer.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
}

test("a typed note is saved as real text in the PDF", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("edit-pdf.html");
  await openSample(page);

  await page.click('[data-tool="text"]');
  await page.fill("#text-input", "Edited note 4471");

  const box = await visiblePageBox(page);
  await page.mouse.click(box.x + box.width * 0.22, box.y + 70);

  await expect(page.locator(".ed-item--text")).toHaveCount(1);
  await expect(page.locator(".ed-item--text")).toHaveText("Edited note 4471");

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  const pdf = await expectValidPdf(bytes);
  expect(pdf.getPageCount()).toBe(1);

  const pages = await readPageTexts(page, "#download-btn");
  expect(pages[0].text).toContain("Edited note 4471");

  expect(problems).toEqual([]);
});

test("a box and a highlight are saved without changing the page count", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("edit-pdf.html");
  await openSample(page);

  await dragOnPage(page, "highlight", { x: 0.2, y: 40 }, { x: 0.6, y: 70 });
  await expect(page.locator(".ed-item--highlight")).toHaveCount(1);

  await dragOnPage(page, "rect", { x: 0.25, y: 120 }, { x: 0.7, y: 220 });
  await expect(page.locator(".ed-item--rect")).toHaveCount(1);

  await expect(page.locator("#edit-summary")).toContainText("2 marks");

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const pdf = await expectValidPdf(await readDownload(page, "#download-btn"));
  expect(pdf.getPageCount()).toBe(1);

  /* The page still holds its own words: the marks sit on top, the text is not painted over. */
  const pages = await readPageTexts(page, "#download-btn");
  expect(pages[0].text.trim().length).toBeGreaterThan(0);

  expect(problems).toEqual([]);
});
