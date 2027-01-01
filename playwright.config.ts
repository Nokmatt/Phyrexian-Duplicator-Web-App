import { defineConfig, devices } from "@playwright/test";

/** Chromium partout ; Safari et Firefox dans leur propre contrôle GitHub. */
const BROWSERS = {
  chromium: devices["Desktop Chrome"],
  webkit: devices["Desktop Safari"],
  firefox: devices["Desktop Firefox"],
};
const browser = (process.env.NAVIGATEUR ?? "chromium") as keyof typeof BROWSERS;

export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:4173", locale: "fr-FR" },
  projects: [{ name: browser, use: { ...BROWSERS[browser] } }],
  webServer: {
    command: "pnpm preview",
    url: "http://localhost:4173",
    reuseExistingServer: false,
  },
});
