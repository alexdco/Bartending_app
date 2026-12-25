import { defineConfig, devices } from "@playwright/test";

// Shared Playwright base (spec 0058) plus the smoke project (spec 0101).
// It never builds: run `pnpm --filter web build` first, and a missing build
// fails with Next's own message. Spec 0058 adds its four a11y variant
// projects here (`**/*.spec.ts`); smoke files are `*.smoke.ts`, so the two
// suites never pick up each other's tests.
const PORT = 3100;
const STORAGE_STATE = "e2e/.auth/state.json";

export default defineConfig({
  testDir: "e2e",
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}/en`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: "setup",
      testMatch: "**/*.setup.ts",
      // A retry must never mint a second anonymous user.
      retries: 0,
    },
    {
      name: "smoke",
      testMatch: "**/*.smoke.ts",
      use: {
        ...devices["Desktop Chrome"],
        colorScheme: "light",
        reducedMotion: "reduce",
        storageState: STORAGE_STATE,
      },
      dependencies: ["setup"],
    },
  ],
});
