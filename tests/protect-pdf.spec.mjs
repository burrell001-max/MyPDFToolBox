/* Protect PDF: the lock must be real. The written file must carry `/Encrypt`,
   and the same pdf.js build the site uses must refuse to open it without the
   password and open it with the password. */

import { test, expect } from "@playwright/test";
import { fixture, watchForErrors, readDownload } from "./helpers.mjs";

test.setTimeout(180_000);

async function openWithPassword(page, base64, password) {
  return page.evaluate(
    async ([data, pass]) => {
      const binary = atob(data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const out = {};
      /* pdf.js hands the buffer to its worker, which leaves it detached, so each
         attempt gets its own copy. */
      try {
        const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
        out.withoutPassword = "opened";
        await doc.destroy();
      } catch (error) {
        out.withoutPassword = error.name + ": " + error.message;
      }
      if (pass !== null) {
        try {
          const doc = await pdfjsLib.getDocument({
            data: bytes.slice(0),
            password: pass,
            isEvalSupported: false
          }).promise;
          const page = await doc.getPage(1);
          const text = await page.getTextContent();
          out.pages = doc.numPages;
          out.firstPageText = text.items.map((item) => item.str).join(" ").trim();
          await doc.destroy();
        } catch (error) {
          out.withPassword = "failed: " + error.name + ": " + error.message;
        }
      }
      return out;
    },
    [base64, password]
  );
}

test("protect-pdf locks the file with AES-256 and asks for the password", async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto("protect-pdf.html");

  await page.setInputFiles("#file-input", fixture("two-pages.pdf"));
  await expect(page.locator("#tool-controls")).toBeVisible();
  await expect(page.locator("#file-summary")).toContainText("2 pages");

  await page.fill("#user-password", "secret123");
  await page.click("#apply-btn");
  await expect(page.locator("#download-btn")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#tool-error")).toBeHidden();

  const bytes = await readDownload(page, "#download-btn");
  expect(Buffer.from(bytes.subarray(0, 5)).toString("ascii")).toBe("%PDF-");

  const raw = Buffer.from(bytes).toString("latin1");
  expect(raw).toContain("/Encrypt");
  /* AES-256, not the old 40-bit RC4. */
  expect(/\/V\s*5/.test(raw)).toBe(true);

  const check = await openWithPassword(page, Buffer.from(bytes).toString("base64"), "secret123");
  expect(check.withoutPassword, "a reader without the password must be turned away").toContain(
    "PasswordException"
  );
  expect(check.withPassword, "the right password must fail cleanly or not at all").toBeUndefined();
  expect(check.pages).toBe(2);

  expect(problems).toEqual([]);
});

test("protect-pdf says clearly when the password is empty", async ({ page }) => {
  await page.goto("protect-pdf.html");
  await page.setInputFiles("#file-input", fixture("one-page.pdf"));
  await expect(page.locator("#tool-controls")).toBeVisible();

  await page.click("#apply-btn");
  await expect(page.locator("#options-error")).toBeVisible();
  await expect(page.locator("#options-error")).toContainText("Type a password first");
  await expect(page.locator("#download-btn")).toBeHidden();
});

test("protect-pdf points a locked file at the Unlock tool", async ({ page }) => {
  await page.goto("protect-pdf.html");
  await page.setInputFiles("#file-input", fixture("protected.pdf"));
  await expect(page.locator("#tool-error")).toBeVisible();
  await expect(page.locator("#tool-error")).toContainText("Unlock PDF");
  await expect(page.locator("#apply-btn")).toBeDisabled();
});

test("protect-pdf explains the limits in its own words", async ({ page }) => {
  await page.goto("protect-pdf.html");
  await expect(
    page.getByRole("heading", { level: 2, name: "About the Protect PDF tool", exact: true })
  ).toBeVisible();
  await expect(page.locator(".tool-info .faq details")).toHaveCount(5);
  await expect(page.locator(".limits-note, #limits-note")).toContainText(
    "not a certified digital signature"
  );
  const words = await page.locator(".tool-info").evaluate((node) => {
    return node.innerText.trim().split(/\s+/).length;
  });
  expect(words).toBeGreaterThan(280);
  expect(words).toBeLessThan(560);
});
