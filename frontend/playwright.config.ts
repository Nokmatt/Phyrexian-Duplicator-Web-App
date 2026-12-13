import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL: "http://127.0.0.1:15173", browserName: "chromium" },
  webServer: {
    command: "pnpm exec vite --host 127.0.0.1 --port 15173 --strictPort --bypass-lock",
    url: "http://127.0.0.1:15173",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
