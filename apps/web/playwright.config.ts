import { defineConfig, devices } from "@playwright/test";

const webUrl = process.env.E2E_WEB_URL ?? "http://localhost:3000";
const mobileUrl = process.env.E2E_MOBILE_URL ?? "http://localhost:8081";
const demo = process.env.PLAYWRIGHT_DEMO === "1";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 300_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 30_000,
    navigationTimeout: 240_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: "setup/*.setup.ts",
      timeout: 600_000,
    },
    {
      name: "web",
      testMatch: "web/*.spec.ts",
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
      },
    },
    {
      name: "mobile",
      testMatch: "mobile/*.spec.ts",
      dependencies: ["setup"],
      use: {
        ...devices["Pixel 7"],
        baseURL: mobileUrl,
        storageState: "e2e/.auth/admin.json",
      },
    },
    ...(demo
      ? [
          {
            name: "demo",
            testMatch: "demo/*.spec.ts",
            dependencies: ["setup"],
            use: {
              ...devices["Desktop Chrome"],
              storageState: "e2e/.auth/admin.json",
              video: "on" as const,
              screenshot: "on" as const,
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: "bun run start",
      url: webUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      stdout: "pipe" as const,
      stderr: "pipe" as const,
    },
    {
      command: "bun e2e/mobile-server/serve.ts",
      url: mobileUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      stdout: "pipe" as const,
      stderr: "pipe" as const,
    },
  ],
});
