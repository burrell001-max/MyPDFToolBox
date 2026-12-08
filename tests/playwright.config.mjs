/* Run the smoke test in all three browser engines:
     npx playwright test                  (Chromium, Firefox, WebKit)
     npx playwright test --project=firefox  (just one)
   The pages are served from the repo root by serve.mjs. */

import { defineConfig } from "@playwright/test";

const PORT = 4173;
const URL = "http://127.0.0.1:" + PORT + "/index.html";

export default defineConfig({
  testDir: ".",
  testMatch: "smoke.spec.mjs",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:" + PORT + "/",
    trace: "retain-on-failure"
  },
  webServer: {
    command: "node serve.mjs",
    url: URL,
    reuseExistingServer: !process.env.CI,
    timeout: 20_000
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } }
  ]
});
