import { chromium } from "playwright";
import { spawn } from "node:child_process";

const PORT = 4297;
const BASE = "http://127.0.0.1:" + PORT + "/";
const OUT = "C:/Users/Kent/AppData/Local/Temp/";

const server = spawn(process.execPath, ["serve.mjs"], {
  env: { ...process.env, SMOKE_PORT: String(PORT) },
  stdio: "ignore"
});
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(BASE + "index.html")).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch();
const problems = [];

/* ---------- Light ---------- */
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
page.on("pageerror", (e) => problems.push("uncaught: " + e.message));
page.on("console", (m) => {
  if (m.type() === "error") problems.push("console: " + m.text());
});
await page.goto(BASE + "index.html");
await page.waitForTimeout(900);
await page.screenshot({ path: OUT + "c-hero-light.png", clip: { x: 0, y: 0, width: 1280, height: 760 } });

await page.locator("#tools").scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.locator(".tool-card").first().hover();
await page.waitForTimeout(400);
await page.screenshot({ path: OUT + "c-cards-light.png" });

const tiles = await page.evaluate(() => {
  const cards = [...document.querySelectorAll(".tool-grid > li")].slice(0, 6);
  return cards.map((li) => {
    const tile = li.querySelector(".card-icon");
    const style = getComputedStyle(tile);
    return {
      cat: li.getAttribute("data-category"),
      tile: style.backgroundColor,
      size: style.width + "x" + style.height,
      radius: style.borderRadius,
      icon: style.color
    };
  });
});
console.log("tiles:", JSON.stringify(tiles, null, 1));

/* Contrast for each active pill. */
const pills = await page.evaluate(() => {
  const lum = (rgb) => {
    const [r, g, b] = rgb.match(/\d+/g).map(Number).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const out = {};
  for (const pill of document.querySelectorAll("[data-filter]")) {
    pill.click();
    const style = getComputedStyle(pill);
    const a = lum(style.color);
    const b = lum(style.backgroundColor);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    out[pill.getAttribute("data-filter")] = ratio.toFixed(2) + " (" + style.backgroundColor + ")";
  }
  return out;
});
console.log("pill contrast:", JSON.stringify(pills));

/* Dark mode. */
await page.goto(BASE + "index.html");
await page.click("[data-theme-toggle]");
await page.waitForTimeout(500);
await page.screenshot({ path: OUT + "c-hero-dark.png", clip: { x: 0, y: 0, width: 1280, height: 760 } });
await page.locator("#tools").scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + "c-cards-dark.png" });
const darkTiles = await page.evaluate(() => {
  const li = document.querySelector('.tool-grid > li[data-category="security"]');
  const tile = li.querySelector(".card-icon");
  return { tile: getComputedStyle(tile).backgroundColor, icon: getComputedStyle(tile).color };
});
console.log("dark tile:", JSON.stringify(darkTiles));
await page.close();

/* ---------- Tool page, both themes ---------- */
for (const theme of ["light", "dark"]) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e.message)));
  await p.goto(BASE + "merge-pdf.html");
  if (theme === "dark") {
    await p.click("[data-theme-toggle]");
  }
  await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + "c-tool-" + theme + ".png", clip: { x: 0, y: 0, width: 1280, height: 820 } });
  const facts = await p.evaluate(() => {
    const dz = document.querySelector(".dropzone");
    const btn = document.querySelector("#merge-btn");
    return {
      body: document.body.getAttribute("data-cat"),
      dropBorder: getComputedStyle(dz).borderTopColor,
      dropIcon: getComputedStyle(document.querySelector(".dropzone-icon")).color,
      button: getComputedStyle(btn).backgroundColor,
      buttonImage: getComputedStyle(btn).backgroundImage.slice(0, 60)
    };
  });
  console.log(theme, "tool:", JSON.stringify(facts), "errors:", errs.length);
  await p.close();
}

/* ---------- Phone ---------- */
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
await phone.goto(BASE + "index.html");
await phone.waitForTimeout(700);
await phone.screenshot({ path: OUT + "c-phone.png" });
console.log(
  "phone overflow:",
  await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
);
await phone.close();

console.log("problems:", problems.length ? problems : "none");
await browser.close();
server.kill();
