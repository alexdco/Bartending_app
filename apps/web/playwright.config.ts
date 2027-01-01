import { defineConfig, devices } from "@playwright/test";

// Shared Playwright base (spec 0058) plus the smoke project (spec 0101).
// It never builds: run `pnpm --filter web build` first, and a missing build
// fails with Next's own message. The four a11y variant projects run
// `**/*.spec.ts`; smoke files are `*.smoke.ts`, so the two
// suites never pick up each other's tests.
const PORT = 3100;
const STORAGE_STATE = "e2e/.auth/state.json";

// Spec 0058 AC-2: every a11y fixture page in four variants.
const A11Y_VARIANTS = [
  { name: "desktop-light", device: "Desktop Chrome", colorScheme: "light" },
  { name: "desktop-dark", device: "Desktop Chrome", colorScheme: "dark" },
  { name: "phone-light", device: "Pixel 7", colorScheme: "light" },
  { name: "phone-dark", device: "Pixel 7", colorScheme: "dark" },
] as const;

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
    ...A11Y_VARIANTS.map(({ name, device, colorScheme }) => ({
      name,
      testMatch: "**/*.spec.ts",
      use: {
        ...devices[device],
        colorScheme,
        // Fade ins would otherwise skew contrast mid animation.
        reducedMotion: "reduce" as const,
        storageState: STORAGE_STATE,
      },
      dependencies: ["setup"],
    })),
  ],
});
