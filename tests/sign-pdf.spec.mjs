/* Sign PDF: the page loads, a typed signature can be dragged onto a page, and
   the saved file carries a picture on that page. */

import { test, expect } from "@playwright/test";
import { fixture, watchForErrors, readDownload, expectValidPdf } from "./helpers.mjs";

test("sign-pdf.html loads with its engines and the visual-signature note", async ({ page }) => {
  const problems = watchForErrors(page);
  const response = await page.goto("sign-pdf.html");
  expect(response.status()).toBe(200);

  await expect(page.getByRole("heading", { level: 1, name: "Sign PDF", exact: true })).toBeVisible();
  await expect(page.locator("#apply-btn")).toBeAttached();
  await expect(page.locator("header[data-js-nav='true']")).toBeAttached();
  await expect(page.locator("#signature-note")).toContainText("not a certified digital signature");
  await expect(page.locator("#limits-note")).toBeVisible();

  const engines = await page.evaluate(() => ({
    pdfLib: typeof window.PDFLib === "object",
    pdfjs: /pdf\.worker\.min\.js$/.test(String((window.pdfjsLib.GlobalWorkerOptions || {}).workerSrc || "")),
    tools: typeof window.PDFTools === "object"
  }));
  expect(engines).toEqual({ pdfLib: true, pdfjs: true, tools: true });

  /* The page text is written for this tool: five questions, real steps. */
  await expect(page.locator("section.tool-info details")).toHaveCount(5);
  const words = await page.locator("section.tool-info").innerText();
  expect(words.split(/\s+/).filter(Boolean).length).toBeGreaterThanOrEqual(300);

  await page.locator("#dropzone").focus();
  const opened = page.waitForEvent("filechooser", { timeout: 5_000 }).then(
    () => true,
    () => false
  );
  await page.keyboard.press("Enter");
  expect(await opened).toBe(true);

  expect(problems).toEqual([]);
});

test("a typed signature dragged onto page 1 is saved as a picture", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("sign-pdf.html");
  await page.setInputFiles("#file-input", fixture("one-page.pdf"));
  await expect(page.locator("#editor")).toBeVisible();
  await expect(page.locator(".sign-page canvas")).toHaveCount(1);

  /* Type the signature. */
  await page.click('[data-mode="type"]');
  await page.fill("#sig-name", "Ada Lovelace");
  await expect(page.locator("#sig-preview-img")).toBeVisible();
  await expect(page.locator("#apply-btn")).toBeDisabled();

  /* Drag the preview onto the page. The pointer events are dispatched directly
     so neither browser scrolls between reading the box and pressing the mouse. */
  const from = await page.locator("#sig-preview").boundingBox();
  const to = await page.locator(".sign-page").boundingBox();
  expect(from && to).toBeTruthy();

  await page.evaluate(
    ({ from, to }) => {
      const preview = document.querySelector("#sig-preview");
      const pageBox = document.querySelector(".sign-page");
      const notCancelable = { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse" };
      preview.dispatchEvent(
        new PointerEvent("pointerdown", { ...notCancelable, clientX: from.x + from.width / 2, clientY: from.y + from.height / 2 })
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", { ...notCancelable, clientX: to.x + to.width / 2, clientY: to.y + to.height / 3 })
      );
      window.dispatchEvent(
        new PointerEvent(
          "pointerup",
          { ...notCancelable, clientX: to.x + to.width / 2, clientY: to.y + to.height / 3 }
        )
      );
      return pageBox.getBoundingClientRect().width;
    },
    { from, to }
  );

  await expect(page.locator(".sign-item")).toHaveCount(1);
  await expect(page.locator("#apply-btn")).toBeEnabled();

  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  const pdf = await expectValidPdf(bytes, 1);
  expect(pdf.getPageCount()).toBe(1);
  /* A picture plus nothing else: the page keeps its own text. */
  const text = Buffer.from(bytes).toString("latin1");
  expect(text).toContain("/Subtype /Image");
  expect(problems).toEqual([]);
});

test("the placement can be moved, resized and removed", async ({ page }) => {
  await page.goto("sign-pdf.html");
  await page.setInputFiles("#file-input", fixture("one-page.pdf"));
  await expect(page.locator("#editor")).toBeVisible();
  await page.click('[data-mode="type"]');
  await page.fill("#sig-name", "Ada Lovelace");

  /* The preview also places on page 1 from the keyboard. */
  await page.locator("#sig-preview").focus();
  await page.keyboard.press("Enter");
  const item = page.locator(".sign-item");
  await expect(item).toHaveCount(1);

  const before = await item.boundingBox();

  /* Drag the item 40 px to the right. */
  await page.evaluate(() => {
    const node = document.querySelector(".sign-item");
    const box = node.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, pointerId: 2, pointerType: "mouse" };
    node.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
    window.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: box.left + box.width / 2 + 40, clientY: box.top + box.height / 2 }));
    window.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: box.left + box.width / 2 + 40, clientY: box.top + box.height / 2 }));
  });
  const after = await item.boundingBox();
  expect(after.x).toBeGreaterThan(before.x + 20);

  /* Resize from the corner handle. */
  await page.evaluate(() => {
    const node = document.querySelector(".sign-item");
    const handle = node.querySelector(".sign-resize");
    const box = node.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, pointerId: 3, pointerType: "mouse" };
    handle.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: box.right - 4, clientY: box.bottom - 4 }));
    window.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: box.right + 60, clientY: box.bottom }));
    window.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: box.right + 60, clientY: box.bottom }));
  });
  const wider = await item.boundingBox();
  expect(wider.width).toBeGreaterThan(after.width + 20);

  /* Remove it with the cross, which puts the button back to disabled. */
  await page.click(".sign-item-delete");
  await expect(page.locator(".sign-item")).toHaveCount(0);
  await expect(page.locator("#apply-btn")).toBeDisabled();
});
