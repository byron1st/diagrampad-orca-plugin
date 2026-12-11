import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:5173", trace: "off" },
  projects: [{ name: "chromium" }],
  webServer: { command: "pnpm dev", url: "http://localhost:5173/markdown.html", reuseExistingServer: true },
});
